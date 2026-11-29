// Synthetic-data unit tests (no MoH data): run everywhere, including public CI.
import { describe, expect, it } from 'vitest'
import { cband, Engine, mband, r1 } from '../src/engine/engine'
import { buildPeriods, comparePeriod, customPeriod, monthRange, shortPeriod } from '../src/engine/periods'
import type { Dataset, Registry } from '../src/engine/types'
import { parseLooseDate } from '../src/data/transform'
import registry from '../src/assets/registry.json'

const M = monthRange('202407', '202606') // FY2024/25 + FY2025/26
const z = (v = 0) => M.map(() => v)
function ds(): Dataset {
    return {
        months: M,
        root: 'NAT',
        units: {
            NAT: { id: 'NAT', name: 'Nation', level: 1, parent: null, children: ['R1'] },
            R1: { id: 'R1', name: 'Region', level: 2, parent: 'NAT', children: ['D1', 'D2'] },
            D1: { id: 'D1', name: 'District One', level: 3, parent: 'R1', children: [] },
            D2: { id: 'D2', name: 'District Two', level: 3, parent: 'R1', children: [] },
            F1: { id: 'F1', name: 'Facility', level: 6, parent: 'D1', children: [] },
        },
        agg: {
            D1: { anc1: z(100), anc4: z(50), deliv: z(80), lb: z(79), fsb: z(1), msb: z(0), nd: z(1), md: z(0), cs: z(8), ifa_old: z(90), ifa_new: z(200) },
            D2: { anc1: z(300), anc4: z(240), deliv: z(200), lb: z(198), fsb: z(2), msb: z(1), nd: z(1), md: M.map((_, i) => (i === 20 ? 1 : 0)), cs: z(40), ifa_old: z(250), ifa_new: z(600) },
            F1: { anc1: z(10) },
        },
        epi: { D1: { DPT1: { u1: z(40), all: z(40) }, DPT3: { u1: z(36), all: z(36) } } },
        mpdsr: {},
        rep: {},
    }
}
const POP = { D1: { '2024': 24000, '2025': 26400 }, D2: { '2024': 60000, '2025': 60000 } }

describe('engine (synthetic)', () => {
    const e = new Engine(ds(), registry as Registry, POP, { catchments: { F1: 2400 } })
    const P = buildPeriods(M)
    const fy25 = P.fy.find((p) => p.id === 'fy2025')!
    it('ratio of sums across districts, not mean of ratios', () => {
        const s = e.scorecard('R1', fy25)!
        // ANC4 / expected pregnancies (5% of population): (50+240)*12 / ((26400+60000)*0.05)
        expect(s.anc4[2]).toBe(290 * 12)
        expect(s.anc4[3]).toBeCloseTo((26400 + 60000) * 0.05, 9)
        expect(s.anc4[0]).toBe(r1((3480 / 4320) * 100))
    })
    it('D-045: FY months use the FY base-year population /12; calendar year uses that year', () => {
        expect(e.popFor('D1', fy25)).toBeCloseTo(26400, 9)
        const cy = P.cy.find((p) => p.id === 'cy2025')!
        expect(e.popFor('D1', cy)).toBeCloseTo((26400 * cy.months.length) / 12, 9)
        const h1 = customPeriod(M, '2024-07', '2024-12')
        expect(e.popFor('D1', h1)).toBeCloseTo(12000, 9)
    })
    it('IFA switches element on 1 July 2025 and flags a period crossing the break', () => {
        const fy24 = P.fy.find((p) => p.id === 'fy2024')!
        expect(e.agg('D1', fy24).s.ifa).toBe(90 * 12)
        expect(e.agg('D1', fy25).s.ifa).toBe(200 * 12)
        expect(e.agg('D1', customPeriod(M, '2025-05', '2025-08')).ifaBreak).toBe(true)
    })
    it('bands: higher, lower, range (C-section 5-15%) and bounded >100% = blue', () => {
        expect(e.classify('anc1', 96)).toBe('G')
        expect(e.classify('pmr', 12)).toBe('G')
        expect(e.classify('cs', 10)).toBe('G')
        expect(e.classify('cs', 20)).not.toBe('G')
        expect(e.classify('resus', 101)).toBe('B')
        expect(cband(101)).toBe('B')
        expect(mband(100, 'mat')).toBe('G')
        expect(mband(95, 'mat')).toBe('Y')
    })
    it('EPI coverage, drop-out and facility catchment', () => {
        const c = e.epiCov('D1', fy25)
        expect(c.cov.DPT3).toBe(r1(((36 * 12) / (26400 * 0.043)) * 100))
        expect(c.dropout).toBe(10)
        expect(e.scorecard('F1', fy25)!.anc1[0]).toBe(r1(((10 * 12) / (2400 * 0.05)) * 100))
        e.setCatchments({})
        expect(e.scorecard('F1', fy25)!.anc1[0]).toBeNull()
    })
    it('comparison periods and short labels', () => {
        const prev = comparePeriod(M, fy25, 'yoy')!
        expect(prev.months[0]).toBe('202407')
        expect(comparePeriod(M, P.fy.find((p) => p.id === 'fy2024')!, 'yoy')!.missing).toBe(true)
        expect(shortPeriod(fy25)).toBe('FY2025/26')
    })
    it('outliers: a 5x month is flagged extreme and can be replaced by the median for viewing', () => {
        const d = ds()
        d.agg.D1.anc1[5] = 1000
        const e2 = new Engine(d, registry as Registry, POP)
        const o = e2.OUT_LIST.find((x) => x.l === 'D1' && x.key === 'anc1' && x.i === 5)!
        expect(o.type).toBe('extreme')
        const fy24 = P.fy.find((p) => p.id === 'fy2024')!
        expect(e2.agg('D1', fy24).s.anc1).toBe(100 * 11 + 1000)
        e2.setOutlierMode('replace')
        expect(e2.agg('D1', fy24).s.anc1).toBe(100 * 12)
    })
})

describe('typed dates of death (E33 shapes)', () => {
    const iso = (s: string) => parseLooseDate(s)?.toISOString().slice(0, 10) ?? null
    it('reads the calendar date from the formats found in eHMIS', () => {
        expect(iso('2026-01-05 03:30 PM')).toBe('2026-01-05')
        expect(iso('2025-10-10 at 14:00')).toBe('2025-10-10')
        expect(iso('2025-11-03 (Time: 9am)')).toBe('2025-11-03')
        expect(iso('05/11/2025, 10.30')).toBe('2025-11-05')
        expect(iso('9/FEB/2026 10:00 HOURS')).toBe('2026-02-09')
        expect(iso('05/11/2026 10:00HOURS')).toBe('2026-11-05')
    })
    it('rejects malformed, impossible and time-only entries', () => {
        expect(iso('2025-08-2025 10:30')).toBeNull()
        expect(iso('2026-06-31')).toBeNull()
        expect(iso('2026-13-01')).toBeNull()
        expect(iso('10:30')).toBeNull()
    })
})
