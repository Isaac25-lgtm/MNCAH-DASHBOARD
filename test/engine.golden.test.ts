// Golden tests: the TypeScript engine must reproduce, to 1e-9, every number of the signed-off mock-up engine
// (itself validated against the Python reference calculator and the owner's private validation deck) for 162 units x 6 periods.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Engine } from '../src/engine/engine'
import { buildPeriods } from '../src/engine/periods'
import type { Dataset, Period } from '../src/engine/types'
import registry from '../src/assets/registry.json'
import population from '../src/assets/population.json'

// Real eHMIS extracts are NOT in the repository (MoH data). Generate them locally (see README > Testing); without them these tests skip.
const FX = join(__dirname, 'fixtures')
const HAVE = existsSync(join(FX, 'dataset_2026-11-29.js')) && existsSync(join(FX, 'golden_mockup_engine.json'))
const load = (f: string) => readFileSync(join(FX, f), 'utf8')
const raw = HAVE ? load('dataset_2026-11-29.js') : 'x={"units":{},"months":[],"agg":{},"epi":{},"mpdsr":{},"rep":{}}'
const D = JSON.parse(raw.slice(raw.indexOf('=') + 1).trim().replace(/;$/, ''))
const golden = HAVE ? JSON.parse(load('golden_mockup_engine.json')) : { periods: {}, results: {} }
const goldenRepl = HAVE ? JSON.parse(load('golden_mockup_engine_outliers_replaced_fy2025.json')) : {}

export function fixtureDataset(): Dataset {
    const units: Dataset['units'] = {}
    for (const [id, u] of Object.entries<any>(D.units)) units[id] = { id, name: u.name, level: u.level, parent: u.parent ?? null, children: u.children ?? [] }
    return { months: D.months, units, root: 'akV6429SUqu', agg: D.agg, epi: D.epi, mpdsr: D.mpdsr, rep: D.rep }
}

const close = (a: number | null, b: number | null) => {
    if (a == null || b == null) return expect(a).toBe(b)
    expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(b)))
}

describe.skipIf(!HAVE)('engine reproduces the mock-up engine (golden)', () => {
    const eng = new Engine(fixtureDataset(), registry as any, (population as any).pop)
    for (const [pk, pdef] of Object.entries<any>(golden.periods)) {
        const per: Period = { label: pk, months: pdef.months, cy: pdef.cy }
        it(`all units, period ${pk}`, () => {
            let checked = 0
            for (const [u, g] of Object.entries<any>(golden.results[pk])) {
                const sc = eng.scorecard(u, per)!
                close(sc._pop, g.pop)
                expect(sc._ifaBreak).toBe(g.ifaBreak)
                for (const k of Object.keys(g.sc)) {
                    close(sc[k][0], g.sc[k][0])
                    // owner rule (30 Nov 2026): Hb, IFA and ultrasound are ratios to ANC1 visits, so above 100% is a
                    // data-quality flag ('B'), unlike the mock-up; all other bands must match the mock-up exactly.
                    if (['hb', 'ifa', 'us'].includes(k) && (g.sc[k][0] ?? 0) > 100) expect(sc[k][1]).toBe('B')
                    else expect(sc[k][1]).toBe(g.sc[k][1])
                    close(sc[k][2], g.sc[k][2])
                    close(sc[k][3], g.sc[k][3])
                    checked++
                }
                const e = eng.epiCov(u, per)
                for (const an of Object.keys(g.cov)) {
                    close(e.cov[an], g.cov[an])
                    close(e.doses[an], g.doses[an])
                }
                close(e.dropout, g.dropout)
                const a = eng.agg(u, per)
                expect(Object.keys(a.mp).sort()).toEqual(Object.keys(g.mp).sort())
                for (const k of Object.keys(g.mp)) close(a.mp[k], g.mp[k])
                expect(eng.repFor(u, per)).toEqual(g.rep)
            }
            expect(checked).toBeGreaterThan(2500)
        })
    }
    it('outlier detection matches (count, extremes, ordering of the top 20)', () => {
        expect(eng.OUT_LIST.length).toBe(golden.outliers)
        expect(eng.OUT_LIST.filter((o) => o.type === 'extreme').length).toBe(golden.extreme)
        golden.outlierSample.forEach((o: any, i: number) => {
            const t = eng.OUT_LIST[i]
            expect([t.l, t.key, t.i, t.v, t.md, t.type]).toEqual([o.l, o.key, o.i, o.v, o.md, o.type])
        })
    })
    it('outlier replacement view matches (FY2025/26)', () => {
        const e2 = new Engine(fixtureDataset(), registry as any, (population as any).pop, { outliers: 'replace' })
        const per: Period = { label: 'fy2025', months: golden.periods.fy2025.months }
        for (const [u, g] of Object.entries<any>(goldenRepl)) {
            const sc = e2.scorecard(u, per)!
            for (const k of Object.keys(g.sc)) close(sc[k][0], g.sc[k][0])
            const c = e2.epiCov(u, per).cov
            for (const an of Object.keys(g.cov)) close(c[an], g.cov[an])
        }
    })
    // the real expected values live only in the private fixture folder (no MoH figures in the public repository)
    const KF = join(FX, 'known_figures.json')
    it.skipIf(!existsSync(KF))('known figures: national and regional results match the private validation record', () => {
        const k = JSON.parse(readFileSync(KF, 'utf8'))
        const per: Period = { label: 'fy2025', months: golden.periods.fy2025.months }
        const nat = eng.scorecard('akV6429SUqu', per)!
        expect(nat.anc1[2]).toBe(k.nationalAnc1Numerator)
        expect(nat.anc1[0]).toBe(k.nationalAnc1)
        const region = Object.keys(D.units).find((u) => D.units[u].name === k.regionName)!
        const rs = eng.scorecard(region, per)!
        expect([rs.pmr[0], rs.fsbr[0], rs.mmr[0]]).toEqual(k.regionPmrFsbrMmr)
    })
})

describe.skipIf(!HAVE)('periods', () => {
    it('builds FY, quarters, months and calendar years like the mock-up', () => {
        const P = buildPeriods(D.months)
        expect(P.fy.map((p) => p.id)).toEqual(['fy2026', 'fy2025', 'fy2024'])
        expect(P.fy[1].months).toEqual(golden.periods.fy2025.months)
        expect(P.q.find((p) => p.id === 'q20251')!.months).toEqual(golden.periods.q20251.months)
        expect(P.cy.find((p) => p.id === 'cy2025')!.cy).toBe(2025)
        expect(P.m[0].id).toBe(D.months[D.months.length - 1])
    })
})
