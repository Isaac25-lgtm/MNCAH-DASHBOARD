// Calculation engine: a faithful TypeScript port of the signed-off mock-up engine, which was validated against the
// Python reference calculator (indicator_calc.py, 40 tests) and the owner's Acholi deck. Golden tests in test/.
//
// Rules carried over:
//  - ratio of sums: numerators and denominators are summed over leaves and months first, then divided;
//  - population (owner rule D-045): FY months use the FY base-year population /12; calendar-year presets use that year's
//    population x months/12; facilities use the user-entered annual catchment x months/12;
//  - IFA series break on 1 Jul 2025: AN21_2019 before, AN10b from July 2025;
//  - suspected outliers (>=5x the district's median month, median >=10) can be replaced by that median for viewing.
import { fyBase } from './periods'
import type {
    Aggregate,
    Band,
    Dataset,
    Indicator,
    Period,
    PopulationTable,
    Registry,
    ScoreCell,
} from './types'

export const r1 = (v: number): number => Math.round(v * 10 + (v >= 0 ? 1e-9 : -1e-9)) / 10
export const MULT: Record<string, number> = { pmr: 1000, fsbr: 1000, mmr: 100000 }
/** Target population as a share of total population, per antigen (R3). Default 4.3% (surviving infants). */
export const EPROP: Record<string, number> = { BCG: 0.0485, OPV0: 0.0485, 'HepB-BD': 0.0485, HPV1: 0.0153, Td1: 0.23 }
export const IFA_SWITCH = '202507'

export type OutlierType = 'extreme' | 'moderate' | 'zero'
export interface Outlier {
    l: string
    key: string
    label: string
    i: number
    v: number
    md: number
    type: OutlierType
}

export const ELEMENT_LABELS: Record<string, string> = {
    anc1: 'ANC1', anc1_u15: 'ANC1 <15 yrs', anc1_1519: 'ANC1 15-19 yrs', tri1: 'ANC1 1st trimester', anc4: 'ANC4', anc8: 'ANC8',
    ipt3: 'IPT3', hb: 'Hb test at ANC1', us: 'Ultrasound', ifa_new: 'IFA (AN10b)', ifa_old: 'IFA (AN21_2019)', deliv: 'Deliveries',
    lb: 'Live births', cs: 'Caesarean sections', kmc_n: 'LBW on KMC', lbw: 'LBW live births', asph: 'Birth asphyxia',
    resus: 'Resuscitated', fsb: 'Fresh stillbirths', msb: 'Macerated stillbirths', nd: 'Newborn deaths', md: 'Maternal deaths',
}

function median(arr: number[]): number {
    const v = arr.filter((x) => x > 0).sort((a, b) => a - b)
    return v.length ? v[Math.floor(v.length / 2)] : 0
}

export interface EngineOptions {
    outliers?: 'show' | 'replace'
    catchments?: Record<string, number>
}

export class Engine {
    readonly ds: Dataset
    readonly IND: Record<string, Indicator>
    readonly antigens: string[]
    readonly pop: PopulationTable
    outliers: 'show' | 'replace'
    catchments: Record<string, number>
    readonly OUT_LIST: Outlier[] = []
    private OUTL = new Map<string, Set<number>>()
    private MED = new Map<string, number>()
    private cache = new Map<string, Aggregate>()

    constructor(ds: Dataset, registry: Registry, pop: PopulationTable, opt: EngineOptions = {}) {
        this.ds = ds
        this.IND = Object.fromEntries(registry.indicators.map((i) => [i.key, i]))
        this.antigens = registry.antigens
        this.pop = pop
        this.outliers = opt.outliers ?? 'show'
        this.catchments = opt.catchments ?? {}
        this.scanOutliers()
    }

    setOutlierMode(mode: 'show' | 'replace'): void {
        if (mode !== this.outliers) {
            this.outliers = mode
            this.cache.clear()
        }
    }

    setCatchments(c: Record<string, number>): void {
        this.catchments = c
        this.cache.clear()
    }

    /** Call after facility data has been added to the dataset. Outlier scanning covers districts only (as the mock-up). */
    invalidate(): void {
        this.cache.clear()
    }

    get M(): string[] {
        return this.ds.months
    }

    leaves = (uid: string): string[] => {
        const u = this.ds.units[uid]
        if (!u) return []
        return u.level >= 3 ? [uid] : u.children.flatMap(this.leaves)
    }

    popFor(leaf: string, per: Period): number {
        const P = this.pop[leaf]
        if (!P) {
            const c = this.catchments[leaf]
            return c ? (c * per.months.length) / 12 : 0
        }
        if (per.cy) return ((P[String(per.cy)] || 0) * per.months.length) / 12
        return per.months.reduce((a, m) => a + (P[String(fyBase(m))] || 0) / 12, 0)
    }

    // ---------- suspected outliers ----------
    private scanOutliers(): void {
        const M = this.M
        const D = this.ds
        const gaps = new Map(['agg', 'epi'].map((source) => [source, new Set((D.loadGaps || []).filter((g) => g.source === source).flatMap((g) => g.months))]))
        const reg = (l: string, key: string, arr: number[], label: string) => {
            const missing = gaps.get(key.startsWith('epi:') ? 'epi' : 'agg')!
            const md = median(arr.filter((_, i) => !missing.has(M[i])))
            this.MED.set(l + '|' + key, md)
            if (md < 10) return
            arr.forEach((v, i) => {
                if (missing.has(M[i])) return
                const type: OutlierType | null =
                    v >= 5 * md
                        ? 'extreme'
                        : v >= 3 * md
                        ? 'moderate'
                        : v === 0 && !(key.startsWith('ifa') && (M[i] >= IFA_SWITCH) !== (key === 'ifa_new'))
                        ? 'zero'
                        : null
                if (!type) return
                if (type === 'extreme') {
                    const k = l + '|' + key
                    if (!this.OUTL.has(k)) this.OUTL.set(k, new Set())
                    this.OUTL.get(k)!.add(i)
                }
                this.OUT_LIST.push({ l, key, label, i, v, md, type })
            })
        }
        for (const l of Object.keys(D.agg)) {
            if (D.units[l] && D.units[l].level !== 3) continue
            for (const k of Object.keys(D.agg[l])) {
                const arr = D.agg[l][k]
                if (k === 'ifa_old' || k === 'ifa_new') {
                    const nw = k === 'ifa_new'
                    const inEra = arr.map((v, i) => ((M[i] >= IFA_SWITCH) === nw ? v : null)).filter((v) => v !== null)
                    reg(l, k, inEra.length ? arr.map((v, i) => ((M[i] >= IFA_SWITCH) === nw ? v : 0)) : arr, ELEMENT_LABELS[k])
                    continue
                }
                reg(l, k, arr, ELEMENT_LABELS[k] || k)
            }
            for (const an of Object.keys(D.epi[l] || {})) {
                if (an === 'HPV1' || an === 'Td1') continue
                reg(l, 'epi:' + an + ':u1', D.epi[l][an].u1, an + ' doses <1y')
            }
        }
        const rank: Record<OutlierType, number> = { extreme: 0, moderate: 1, zero: 2 }
        this.OUT_LIST.sort((a, b) => rank[a.type] - rank[b.type] || b.v / b.md - a.v / a.md)
    }

    private V(l: string, key: string, i: number, arr: number[] | undefined): number {
        if (!arr) return 0
        const o = this.OUTL.get(l + '|' + key)
        return this.outliers === 'replace' && o && o.has(i) ? this.MED.get(l + '|' + key)! : arr[i]
    }

    outliersIn(uid: string, per: Period, all: boolean): Outlier[] {
        const ls = new Set(this.leaves(uid))
        const ms = new Set(per.months.map((m) => this.M.indexOf(m)))
        return this.OUT_LIST.filter((o) => ls.has(o.l) && ms.has(o.i) && (all || o.type === 'extreme'))
    }

    medianOf(l: string, key: string): number {
        return this.MED.get(l + '|' + key) ?? 0
    }

    // ---------- aggregation ----------
    agg(uid: string, per: Period): Aggregate {
        const key = uid + '|' + per.months.join(',') + '|' + (per.cy || '') + '|' + this.outliers
        const hit = this.cache.get(key)
        if (hit) return hit
        const M = this.M
        const mi = per.months.map((m) => M.indexOf(m))
        const s: Record<string, number> = {}
        const e: Record<string, { u1: number; all: number }> = {}
        const mp: Record<string, number> = {}
        let P = 0
        let ifaNew = false
        let ifaOld = false
        for (const l of this.leaves(uid)) {
            P += this.popFor(l, per)
            const a = this.ds.agg[l] || {}
            for (const k of Object.keys(a)) for (const i of mi) s[k] = (s[k] || 0) + this.V(l, k, i, a[k])
            for (const i of mi) {
                const nw = M[i] >= IFA_SWITCH
                s.ifa = (s.ifa || 0) + (nw ? this.V(l, 'ifa_new', i, a.ifa_new) : this.V(l, 'ifa_old', i, a.ifa_old))
                if (nw) ifaNew = true
                else ifaOld = true
            }
            const ep = this.ds.epi[l] || {}
            for (const an of Object.keys(ep)) {
                e[an] = e[an] || { u1: 0, all: 0 }
                for (const i of mi) {
                    e[an].u1 += this.V(l, 'epi:' + an + ':u1', i, ep[an].u1)
                    e[an].all += this.V(l, 'epi:' + an + ':all', i, ep[an].all)
                }
            }
            const q = this.ds.mpdsr[l] || {}
            for (const k of Object.keys(q)) for (const i of mi) mp[k] = (mp[k] || 0) + (q[k][i] || 0)
        }
        const res: Aggregate = { s, e, mp, P, ifaBreak: ifaNew && ifaOld }
        this.cache.set(key, res)
        return res
    }

    classify(key: string, v: number | null): Band | null {
        if (v == null) return null
        const i = this.IND[key]
        const b = i.bands
        if (i.bounded && v > 100) return 'B'
        if (i.orientation === 'higher') return v >= b.green! ? 'G' : v >= b.yellow! ? 'Y' : 'R'
        if (i.orientation === 'lower') {
            const g = b.green_strict ? v < b.green_max! : v <= b.green_max!
            if (g) return 'G'
            return (b.yellow_strict ? v < b.yellow_max! : v <= b.yellow_max!) ? 'Y' : 'R'
        }
        if (b.green_lo! <= v && v <= b.green_hi!) return 'G'
        return (b.yellow_lo! <= v && v < b.green_lo!) || (b.green_hi! < v && v <= b.yellow_hi!) ? 'Y' : 'R'
    }

    /** true when a batch this source needs for `per` failed to load: its figures are withheld (never 0) */
    gapIn(source: 'agg' | 'epi' | 'rep', per: Period): boolean {
        return (this.ds.loadGaps || []).some((g) => g.source === source && g.months.some((m) => per.months.includes(m)))
    }

    scorecard(uid: string, per: Period | null): (Record<string, ScoreCell> & { _pop: number; _ifaBreak: boolean }) | null {
        if (!per || per.missing || !per.months.length) return null
        const { s, P, ifaBreak } = this.agg(uid, per)
        const gap = this.gapIn('agg', per)
        const g = (k: string) => s[k] || 0
        const ep = P * 0.05
        const ed = P * 0.0485
        const spec: Record<string, [number, number]> = {
            anc1: [g('anc1'), ep], anc_tri1: [g('tri1'), g('anc1')], anc4: [g('anc4'), ep], anc8: [g('anc8'), ep], ipt3: [g('ipt3'), ep],
            hb: [g('hb'), g('anc1')], ifa: [g('ifa'), g('anc1')], us: [g('us'), g('anc1')], teen: [g('anc1_u15') + g('anc1_1519'), g('anc1')],
            inst_del: [g('deliv'), ed], cs: [g('cs'), g('deliv')], kmc: [g('kmc_n'), g('lbw')], resus: [g('resus'), g('asph')],
            pmr: [g('fsb') + g('msb') + g('nd'), g('deliv')], fsbr: [g('fsb'), g('deliv')], mmr: [g('md'), g('lb')],
        }
        const out = { _pop: P, _ifaBreak: ifaBreak } as Record<string, ScoreCell> & { _pop: number; _ifaBreak: boolean }
        for (const k of Object.keys(spec)) {
            const [n, d] = spec[k]
            const v = d && !gap ? r1((n / d) * (MULT[k] || 100)) : null
            out[k] = [v, this.classify(k, v), gap ? NaN : n, gap ? NaN : d]
        }
        return out
    }

    epiCov(uid: string, per: Period): { cov: Record<string, number | null>; doses: Record<string, number>; dropout: number | null } {
        const { e, P } = this.agg(uid, per)
        const gap = this.gapIn('epi', per)
        const cov: Record<string, number | null> = {}
        const doses: Record<string, number> = {}
        this.antigens.forEach((an) => {
            const basis = an === 'HPV1' || an === 'Td1' ? 'all' : 'u1'
            const d = e[an] ? e[an][basis] : 0
            doses[an] = gap ? NaN : d
            cov[an] = d && P && !gap ? r1((d / (P * (EPROP[an] || 0.043))) * 100) : null
        })
        const d1 = e.DPT1 ? e.DPT1.u1 : 0
        const d3 = e.DPT3 ? e.DPT3.u1 : 0
        return { cov, doses, dropout: d1 && !gap ? r1(((d1 - d3) / d1) * 100) : null }
    }

    repFor(uid: string, per: Period) {
        const mi = per.months.map((m) => this.M.indexOf(m))
        const o = { r105: { act: 0, exp: 0, ont: 0 }, r108: { act: 0, exp: 0, ont: 0 } }
        // a failed reporting batch: completeness cannot be formed from the batches that did arrive
        if (this.gapIn('rep', per)) return o
        for (const l of this.leaves(uid)) {
            const r = this.ds.rep[l]
            if (!r) continue
            for (const k of ['r105', 'r108'] as const)
                for (const f of ['act', 'exp', 'ont'] as const) for (const i of mi) o[k][f] += r[k][f][i] || 0
        }
        return o
    }

    // ---------- helpers used by every view ----------
    isEpi = (k: string): boolean => k.startsWith('epi:')
    kLabel = (k: string): string => (this.isEpi(k) ? `${k.slice(4)} coverage` : this.IND[k].label)
    kUnit = (k: string): string => (this.isEpi(k) ? '%' : this.IND[k].unit)

    valueOf(uid: string, k: string, per: Period | null): number | null {
        if (!per || per.missing || !per.months.length) return null
        if (this.isEpi(k)) return this.epiCov(uid, per).cov[k.slice(4)]
        const s = this.scorecard(uid, per)
        return s && s[k] ? s[k][0] : null
    }

    bandOf(k: string, v: number | null): Band {
        if (v == null) return 'N'
        if (this.isEpi(k)) return v >= 90 ? 'G' : v >= 80 ? 'Y' : 'R'
        return this.classify(k, v) || 'N'
    }

    targetOf(k: string): { line?: number; band?: [number, number]; label: string } {
        if (this.isEpi(k)) return { line: 90, label: '90% (provisional)' }
        const b = this.IND[k].bands
        const o = this.IND[k].orientation
        if (o === 'higher') return { line: b.green, label: `target ${b.green}` }
        if (o === 'lower') return { line: b.green_max, label: `target ${b.green_strict ? '<' : '≤'}${b.green_max}` }
        return { band: [b.green_lo!, b.green_hi!], label: `desired ${b.green_lo}–${b.green_hi}` }
    }

    lowerBetter = (k: string): boolean => !this.isEpi(k) && this.IND[k]?.orientation === 'lower'
}

/** Band for reporting completeness (provisional): >=90 green, 80-89.9 yellow, <80 red, >100 blue. */
export const cband = (v: number | null): Band => (v == null ? 'N' : v > 100.05 ? 'B' : v >= 90 ? 'G' : v >= 80 ? 'Y' : 'R')
export const pctv = (a: number, b: number): number | null => (b ? r1((100 * a) / b) : null)
/** MPDSR bands from the owner's deck (OD-30/34): perinatal G>=90/Y75/R; maternal G100/Y90/R; blue >100. */
export function mband(v: number | null, kind: 'per' | 'mat'): Band {
    if (v == null) return 'N'
    if (v > 100.05) return 'B'
    return kind === 'per' ? (v >= 90 ? 'G' : v >= 75 ? 'Y' : 'R') : v >= 99.95 ? 'G' : v >= 90 ? 'Y' : 'R'
}
