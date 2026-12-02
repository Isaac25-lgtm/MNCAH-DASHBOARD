// Full reports (overall and section-specific), MoH report format:
//   front matter (title page, contents, abbreviations, acknowledgements) ·
//   1 Executive summary · 2 Introduction and background · 3 Results by programme area (figures + tables) ·
//   4 Overall performance (scorecard) · 5 Data quality issues · 6 Discussion · 7 Challenges and constraints ·
//   8 Progress on previous recommendations · 9 Conclusions · 10 Recommendations and action plan · 11 Way forward ·
//   references · annexes.  (No methodology section - owner decision, 1 Dec 2026.)
// Every number in the plan is computed by the dashboard engine. The AI writes the narrative and the figure insights from
// these facts only, and every sentence it writes is checked against them before it is shown.
import { mband, type Engine } from '../engine/engine'
import { mlab, trendPeriods, type PeriodSets } from '../engine/periods'
import type { Band, Dataset, Period } from '../engine/types'
import type { ReviewFindings } from '../data/reviews'
import type { Cell } from '../export/model'
import { fint, fmt, shortName } from './format'
import { mpdsrExport, mpdsrQuarters, okN, pc, qualityFindings, SMALL_N } from './mpdsrAnalysis'
import { pcts, processRow } from './pages/Mpdsr'
import { buildReportFacts, EREG_START, FLAG_COUNTS, flaggedLastQuarter, rankKey, tlabel } from './reportFacts'
import { MODS, type Page } from './store'

export type RepScope = 'overall' | 'anc' | 'deliv' | 'epi' | 'mpdsr' | 'dq'
export const SCOPES: Record<RepScope, { title: string; short: string; areas: string[]; reviews: boolean }> = {
    overall: { title: 'MNCAH & EPI Performance Report', short: 'Overall report', areas: ['anc', 'deliv', 'outcomes', 'mpdsr', 'epi'], reviews: true },
    anc: { title: 'Antenatal Care Performance Report', short: 'Antenatal care report', areas: ['anc'], reviews: false },
    deliv: { title: 'Delivery & Newborn Care Performance Report', short: 'Delivery & newborn report', areas: ['deliv', 'outcomes'], reviews: true },
    epi: { title: 'Immunisation (EPI) Performance Report', short: 'Immunisation report', areas: ['epi'], reviews: false },
    mpdsr: { title: 'Maternal & Perinatal Death Surveillance and Response (MPDSR) Report', short: 'MPDSR report', areas: ['outcomes', 'mpdsr', 'mp_pcause', 'mp_pbaby', 'mp_pcare', 'mp_pavoid', 'mp_pmother', 'mp_mcause', 'mp_mtiming', 'mp_mcare', 'mp_mavoid'], reviews: true },
    dq: { title: 'Data Quality Report', short: 'Data quality report', areas: ['dqr'], reviews: false },
}
export const REP_SCOPES = Object.keys(SCOPES) as RepScope[]
/** The report a page offers: the Overview offers the overall report (it covers everything); each section offers only its
 *  own report; child deaths (no data yet) and the map offer none. */
export const pageScope = (p: Page): RepScope | null =>
    p === 'overview' ? 'overall' : p === 'anc' ? 'anc' : p === 'deliv' || p === 'outcomes' ? 'deliv' : p === 'epi' ? 'epi' : p === 'mpdsr' ? 'mpdsr' : p === 'dq' ? 'dq' : null

const EPI_MAIN = ['BCG', 'OPV3', 'DPT1', 'DPT3', 'PCV3', 'Rota2', 'MR1', 'Malaria1', 'YF'].map((a) => 'epi:' + a)
const AREA: Record<string, { title: string; keys: string[] }> = {
    anc: { title: 'Antenatal care', keys: MODS.anc.keys },
    deliv: { title: 'Delivery and newborn care', keys: ['inst_del', 'cs', 'kmc', 'resus'] },
    outcomes: { title: 'Maternal and perinatal outcomes', keys: ['pmr', 'fsbr', 'mmr'] },
    mpdsr: { title: 'Maternal and perinatal death surveillance and response', keys: [] },
    mp_pcause: { title: 'Perinatal deaths — causes', keys: [] },
    mp_pbaby: { title: 'Perinatal deaths — the baby and the birth', keys: [] },
    mp_pcare: { title: 'Perinatal deaths — care in labour and at birth', keys: [] },
    mp_pavoid: { title: 'Perinatal deaths — avoidable factors and the three delays', keys: [] },
    mp_pmother: { title: 'Perinatal deaths — the mother', keys: [] },
    mp_mcause: { title: 'Maternal deaths — causes', keys: [] },
    mp_mtiming: { title: 'Maternal deaths — timing and pathway to care', keys: [] },
    mp_mcare: { title: 'Maternal deaths — care received', keys: [] },
    mp_mavoid: { title: 'Maternal deaths — avoidable factors and the three delays', keys: [] },
    epi: { title: 'Immunisation', keys: EPI_MAIN },
    dqr: { title: 'Data quality', keys: [] },
}
const SCORE_KEYS: Record<RepScope, string[]> = {
    overall: ['anc1', 'anc4', 'ipt3', 'teen', 'inst_del', 'cs', 'pmr', 'fsbr', 'mmr', 'epi:DPT3', 'epi:MR1'],
    anc: MODS.anc.keys,
    deliv: MODS.deliv.keys,
    epi: EPI_MAIN,
    mpdsr: ['pmr', 'fsbr', 'mmr'],
    dq: [],
}

export type FigSpec =
    | { kind: 'line'; pers: (Period & { short: string })[]; series: { name: string; vals: (number | null)[] }[]; unit: string; line?: number; band?: [number, number]; label?: string }
    | { kind: 'hbars'; items: { label: string; value: number | null; cls?: Band | null }[]; target?: number; band?: [number, number]; label?: string; pct: boolean }
    | { kind: 'vbars'; items: { label: string; value: number | null; cls?: Band | null }[]; line?: number }
    | { kind: 'grouped'; cats: string[]; series: { name: string; values: (number | null)[]; color: string }[]; target?: number; targetLabel?: string }
    | { kind: 'count'; items: { label: string; n: number }[]; N: number; head: string }
export interface RFig {
    id: string
    title: string
    spec: FigSpec
    /** the plotted values in words: given to the AI for the figure insight, and used to check it */
    fact: string
}
export interface RTable {
    id: string
    title: string
    head: string[]
    rows: Cell[][]
}
export interface RSection {
    id: string
    title: string
    /** which AI request writes it: A = summary to data quality, B = discussion to way forward, null = not AI-written */
    ai: 'A' | 'B' | null
    facts: string[]
    figs: RFig[]
    tables: RTable[]
    sub?: RSection[]
}
export interface ReportPlan {
    scope: RepScope
    title: string
    unit: string
    unitId: string
    period: string
    comparison: string | null
    sections: RSection[]
    annexes: RTable[]
    abbreviations: [string, string][]
    references: string[]
    allFacts: string[]
}

export interface PlanIn {
    eng: Engine
    ds: Dataset
    M: string[]
    P: PeriodSets
    CUR: Period
    CMP: Period | null
    u: string
    rf: ReviewFindings | null
    rfUnit: string
    scope: RepScope
    /** state of the review-form load: loaded, failed (no count established), denied (no access), or not needed */
    rfStatus?: 'ok' | 'failed' | 'denied' | 'na'
}

const COLORS = ['#1f4e9e', '#e07b00', '#1d8a4a', '#8e5bb5']

export function buildPlan(inp: PlanIn): ReportPlan {
    const { eng, ds, M, P, CUR, CMP, u, rf, rfUnit, scope, rfStatus = 'ok' } = inp
    const unit = ds.units[u]
    const name = unit.name
    const cmpOk = !!CMP && !CMP.missing
    const kids = unit.children.filter((c) => ds.units[c])
    const noun = unit.level === 1 ? 'regions' : unit.level === 2 ? 'districts/cities' : 'sub-units'
    const vt = (k: string, v: number | null) => (v == null ? '—' : eng.kUnit(k) === '%' ? `${fmt(v)}%` : `${fmt(v)} ${eng.kUnit(k)}`)
    const flagCounts = scope === 'overall' || scope === 'dq' ? undefined : FLAG_COUNTS[scope]
    const base = buildReportFacts({ eng, ds, M, P, CUR, CMP, u, rf, rfUnit, flagCounts })
    const scoped = (keys: string[]) => buildReportFacts({ eng, ds, M, P, CUR, CMP, u, rf: null, rfUnit, keys, flagCounts })
    const allPers = trendPeriods(M, P, 'q').filter((p) => p.months.length === 3)
    const flag = flaggedLastQuarter(eng, u, allPers, flagCounts)
    const pq = (flag ? allPers.slice(0, -1) : allPers).slice(-8)
    let fno = 0
    let tno = 0
    const figId = () => `f${++fno}`
    const tabId = () => `t${++tno}`

    // ---------- building blocks
    const indTable = (title: string, keys: string[]): RTable => ({
        id: tabId(),
        title,
        head: ['Indicator', CUR.label, 'Target', ...(cmpOk ? [CMP!.label, 'Change'] : [])],
        rows: keys
            .filter((k) => eng.valueOf(u, k, CUR) != null)
            .map((k) => {
                const v = eng.valueOf(u, k, CUR)
                const pv = cmpOk ? eng.valueOf(u, k, CMP!) : null
                const d = v != null && pv != null ? Math.round((v - pv) * 10) / 10 : null
                return [
                    { v: eng.kLabel(k) },
                    { v: vt(k, v), band: eng.bandOf(k, v) },
                    { v: tlabel(eng, k) },
                    ...(cmpOk ? [{ v: vt(k, pv) }, { v: d == null ? '—' : `${d > 0 ? '+' : ''}${fmt(d)}${eng.kUnit(k) === '%' ? ' pts' : ''}` }] : []),
                ]
            }),
    })
    const lineFig = (title: string, keys: string[]): RFig | null => {
        const series = keys.map((k) => ({ name: eng.kLabel(k), vals: pq.map((p) => eng.valueOf(u, k, p)) }))
        if (pq.length < 2 || !series.some((s) => s.vals.filter((v) => v != null).length >= 2)) return null
        const tg = eng.targetOf(keys[0])
        const same = keys.every((k) => eng.targetOf(k).line === tg.line && !eng.targetOf(k).band)
        const fact = `${title}: ${keys.map((k, j) => `${eng.kLabel(k)} — ${pq.map((p, i) => `${p.short} ${vt(k, series[j].vals[i])}`).join(', ')}`).join('; ')}.`
        return {
            id: figId(),
            title,
            fact,
            spec: { kind: 'line', pers: pq, series, unit: eng.kUnit(keys[0]), ...(keys.length === 1 || same ? { line: tg.line, band: tg.band, label: tg.label } : {}) },
        }
    }
    const rankFig = (k: string): RFig | null => {
        if (kids.length < 2) return null
        const rows = kids.map((c) => ({ c, v: eng.valueOf(c, k, CUR) })).filter((r): r is { c: string; v: number } => r.v != null)
        if (rows.length < 2) return null
        rows.sort((a, b) => rankKey(eng, k, a.v) - rankKey(eng, k, b.v))
        const tg = eng.targetOf(k)
        const title = `${eng.kLabel(k)} by ${noun.replace('districts/cities', 'district/city').replace(/s$/, '')}, ${CUR.label}`
        const pick = rows.length > 12 ? [...rows.slice(0, 5), ...rows.slice(-5)] : rows
        return {
            id: figId(),
            title,
            fact: `${title} (best first): ${pick.map((r) => `${shortName(ds.units[r.c].name)} ${vt(k, r.v)}`).join(', ')}${rows.length > 12 ? ` (top 5 and bottom 5 of ${rows.length})` : ''}; ${name} overall ${vt(k, eng.valueOf(u, k, CUR))}.`,
            spec: { kind: 'hbars', items: rows.map((r) => ({ label: shortName(ds.units[r.c].name), value: r.v, cls: eng.bandOf(k, r.v) })), target: tg.line, band: tg.band, label: tg.label, pct: eng.kUnit(k) === '%' },
        }
    }
    const scoreTable = (title: string, keys: string[]): RTable => {
        const rows = [...(kids.length > 1 ? kids : []), u]
        return {
            id: tabId(),
            title,
            head: [unit.level === 1 ? 'Region' : unit.level === 2 ? 'District / city' : 'Unit', ...keys.map((k) => `${eng.kLabel(k)}${eng.kUnit(k) === '%' ? ' (%)' : ` (${eng.kUnit(k)})`}`)],
            rows: rows.map((r) => [{ v: ds.units[r].name, bold: r === u }, ...keys.map((k) => { const v = eng.valueOf(r, k, CUR); return { v, band: eng.bandOf(k, v), bold: r === u } })]),
        }
    }
    const comp = (r: string) => {
        const R = eng.repFor(r, CUR)
        return { c105: pc(R.r105.act, R.r105.exp), t105: pc(R.r105.ont, R.r105.exp), c108: pc(R.r108.act, R.r108.exp), R }
    }
    const cmpBand = (v: number | null): Band => (v == null ? 'N' : v >= 90 ? 'G' : v >= 80 ? 'Y' : 'R')
    // outliers counted for this report: every programme in the overall and data-quality reports, otherwise only the
    // programme's own data elements (EPI: the engine's antigen series)
    const ELS: Record<string, string[]> = {
        anc: ['anc1', 'anc1_u15', 'anc1_1519', 'tri1', 'anc4', 'anc8', 'ipt3', 'hb', 'us', 'ifa_new', 'ifa_old'],
        deliv: ['deliv', 'lb', 'cs', 'kmc_n', 'lbw', 'asph', 'resus', 'fsb', 'msb', 'nd', 'md'],
        mpdsr: ['deliv', 'lb', 'fsb', 'msb', 'nd', 'md'],
    }
    const progKey = (key: string) => (scope === 'overall' || scope === 'dq' ? true : scope === 'epi' ? key.startsWith('epi:') : (ELS[scope] || []).includes(key))
    const completenessTable = (): RTable => ({
        id: tabId(),
        title: `Reporting completeness and timeliness, ${CUR.label}`,
        head: ['Unit', 'HMIS 105 completeness (%)', 'HMIS 105 on time (%)', 'HMIS 108 completeness (%)', scope === 'overall' || scope === 'dq' ? 'Suspected outliers' : 'Suspected outliers (this programme)'],
        rows: [...(kids.length > 1 ? kids : []), u].map((r) => {
            const c = comp(r)
            return [{ v: ds.units[r].name, bold: r === u }, { v: c.c105, band: cmpBand(c.c105), bold: r === u }, { v: c.t105, band: cmpBand(c.t105), bold: r === u }, { v: c.c108, band: cmpBand(c.c108), bold: r === u }, { v: eng.outliersIn(r, CUR, true).filter((o) => progKey(o.key)).length, bold: r === u }]
        }),
    })
    const completenessFig = (): RFig | null => {
        if (kids.length < 2) return null
        const rows = kids.map((c) => ({ c, v: comp(c).c105 })).filter((r): r is { c: string; v: number } => r.v != null).sort((a, b) => b.v - a.v)
        if (rows.length < 2) return null
        const title = `HMIS 105 reporting completeness by ${noun.replace('districts/cities', 'district/city').replace(/s$/, '')}, ${CUR.label}`
        const pick = rows.length > 12 ? [...rows.slice(0, 5), ...rows.slice(-5)] : rows
        return {
            id: figId(),
            title,
            fact: `${title} (highest first): ${pick.map((r) => `${shortName(ds.units[r.c].name)} ${fmt(r.v)}%`).join(', ')}.`,
            spec: { kind: 'hbars', items: rows.map((r) => ({ label: shortName(ds.units[r.c].name), value: r.v, cls: cmpBand(r.v) })), target: 90, label: 'target 90%', pct: true },
        }
    }
    // MPDSR process (district level for a facility)
    const mpU = rfUnit && ds.units[rfUnit] ? rfUnit : u
    const unav = ds.mpdsrUnavailable || []
    const procRow = (r: string, per: Period, kind: 'per' | 'mat') => {
        const a = eng.agg(r, per)
        const p = processRow(a.s, a.mp, kind, [...unav, ...(eng.gapIn('agg', per) ? ['agg'] : [])])
        return { p, q: pcts(p) }
    }
    const mpdsrProcessTable = (): RTable => ({
        id: tabId(),
        title: `MPDSR notification and review, ${ds.units[mpU].name}, ${CUR.label} (% of reported deaths)`,
        head: ['Deaths', 'Reported', 'Notified (%)', 'Notified within 1 day (%)', 'Reviewed (%)', 'Reviewed within 7 days (%)'],
        rows: (['per', 'mat'] as const).map((kind) => {
            const { p, q } = procRow(mpU, CUR, kind)
            return [{ v: kind === 'per' ? 'Perinatal' : 'Maternal', bold: true }, { v: p.reported }, { v: q.notified, band: mband(q.notified, kind) }, { v: q.notifOnTime, band: mband(q.notifOnTime, kind) }, { v: q.reviewed, band: mband(q.reviewed, kind) }, { v: q.reviewOnTime, band: mband(q.reviewOnTime, kind) }]
        }),
    })
    const mpdsrQuarterFig = (kind: 'per' | 'mat'): RFig | null => {
        const qs = mpdsrQuarters(M, P, CUR)
        if (qs.length < 2) return null
        const rows = qs.map((q) => procRow(mpU, q, kind).q)
        const names: [keyof (typeof rows)[number], string][] = [['notified', 'Notified'], ['notifOnTime', 'Notified within 1 day'], ['reviewed', 'Reviewed'], ['reviewOnTime', 'Reviewed within 7 days']]
        const series = names.map(([k, n], i) => ({ name: n, values: rows.map((r) => r[k]), color: COLORS[i] })).filter((s) => s.values.some((v) => v != null))
        if (!series.length) return null
        const word = kind === 'per' ? 'Perinatal' : 'Maternal'
        const title = `${word} deaths notified and reviewed by quarter, ${ds.units[mpU].name} (% of reported deaths)`
        return {
            id: figId(),
            title,
            fact: `${title}: ${qs.map((q, i) => `${q.short}: ${series.map((s) => `${s.name.toLowerCase()} ${s.values[i] == null ? 'not available' : fmt(s.values[i]!) + '%'}`).join(', ')}`).join('; ')}; target ${kind === 'per' ? '90%' : '100%'}.`,
            spec: { kind: 'grouped', cats: qs.map((q) => q.short), series, target: kind === 'per' ? 90 : 100, targetLabel: `target ${kind === 'per' ? '90' : '100'}%` },
        }
    }
    const countFig = (title: string, items: { label: string; n: number }[], N: number, head: string): RFig | null => {
        if (!okN(N) || !items.length) return null
        return { id: figId(), title, fact: `${title} (of ${fint(N)}): ${items.map((x) => `${x.label} ${fint(x.n)} (${fmt(pc(x.n, N) || 0)}%)`).join('; ')}.`, spec: { kind: 'count', items, N, head } }
    }

    // ---------- 3. Results by programme area
    // MPDSR report: the review-form deep dive, from the same analysis as the MPDSR page (facilities with >= 5 reviews only)
    const PF = rf?.perinatal && okN(rf.perinatal.n) ? rf.perinatal : null
    const MF = rf?.maternal && okN(rf.maternal.n) ? rf.maternal : null
    const mpx = scope === 'mpdsr' ? mpdsrExport(PF, MF, ds.units[mpU].name, SMALL_N) : null
    const MPT: Record<string, RegExp> = {
        mp_pcause: /probable cause|Cause documentation/i,
        mp_pbaby: /birth weight|gestation|age at death|mode of delivery|place of delivery/i,
        mp_pcare: /fetal heart|Partograph|Decision-to-delivery|Resuscitation|problems on admission|Perinatal review findings by facility/i,
        mp_pavoid: /^Perinatal deaths — avoidable/i,
        mp_pmother: /mother's age|Conditions in pregnancy/i,
        mp_mcause: /^Maternal deaths — cause groups/i,
        mp_mtiming: /outcome of pregnancy|stay in the facility|condition on admission/i,
        mp_mcare: /interventions received|obstetric complications|Maternal review findings by facility/i,
        mp_mavoid: /^Maternal deaths — avoidable/i,
    }
    const MPF: Record<string, RegExp> = {
        mp_pcause: /^Perinatal deaths — causes/, mp_pbaby: /the baby and the birth/, mp_pcare: /care in labour/, mp_pavoid: /^Perinatal deaths — avoidable/, mp_pmother: /the mother/,
        mp_mcause: /^Maternal deaths — causes/, mp_mtiming: /timing and pathway/, mp_mcare: /care received/, mp_mavoid: /^Maternal deaths — avoidable/,
    }
    const exTable = (t: { title: string; head: string[]; rows: (string | number | null)[][] }): RTable => ({ id: tabId(), title: t.title, head: t.head, rows: t.rows.map((r) => r.map((v, i) => ({ v, bold: i === 0 && /total|other facilities/i.test(String(v)) }))) })
    const delayFig = (title: string, d: [number, number, number], n: number) =>
        countFig(title, [{ label: 'Delay 1 — deciding to seek care', n: d[0] }, { label: 'Delay 2 — reaching care', n: d[1] }, { label: 'Delay 3 — receiving adequate care at the facility', n: d[2] }], n, 'Delay')
    const areaSec = (id: string): RSection => {
        const A = AREA[id]
        const sec: RSection = { id: `area:${id}`, title: id === 'mpdsr' && scope === 'mpdsr' ? 'Death notification and review' : A.title, ai: 'A', facts: [], figs: [], tables: [] }
        if (id.startsWith('mp_')) {
            const add = (f: RFig | null) => f && sec.figs.push(f)
            const kind = id.startsWith('mp_p') ? 'perinatal' : 'maternal'
            const got = kind === 'perinatal' ? rf?.perinatal : rf?.maternal
            if (rfStatus === 'denied' || (rfStatus === 'ok' && !got && rf)) {
                sec.facts.push(`The ${kind} death review form is not available to this eHMIS account, so this analysis is not shown.`)
                return sec
            }
            if (rfStatus === 'failed' || !rf) {
                sec.facts.push(`The ${kind} death review records could not be loaded from eHMIS for this report; this analysis is not shown. Generate the report again later.`)
                return sec
            }
            if (!mpx || (kind === 'perinatal' ? !PF : !MF)) {
                sec.facts.push(`Fewer than 5 completed ${kind} death reviews are available for ${ds.units[mpU].name} in ${CUR.label}, so this analysis is not shown.`)
                return sec
            }
            mpx.findings.filter((f) => MPF[id].test(f.heading)).forEach((f) => sec.facts.push(...f.items.map((x) => x.replace(/\*\*/g, ''))))
            mpx.tables.filter((t) => MPT[id].test(t.title)).forEach((t) => sec.tables.push(exTable(t)))
            const where = ds.units[mpU].name
            if (id === 'mp_pcause')
                PF!.types.filter((t) => t.type !== 'Type not recorded' && okN(t.n)).forEach((t) => add(countFig(`Probable causes — ${t.type.toLowerCase()}s reviewed, ${where}`, t.causes.slice(0, 7).map((c) => ({ label: c.label, n: c.n })), t.n, 'Probable cause')))
            if (id === 'mp_pbaby') {
                const w = PF!.byType.weight.rows.map((r) => ({ label: r.label, n: r.total })).filter((x) => x.n)
                add(countFig(`Birth weight of perinatal deaths reviewed, ${where}`, w, w.reduce((a, b) => a + b.n, 0), 'Birth weight'))
            }
            if (id === 'mp_pavoid') add(delayFig(`Perinatal deaths reviewed with each delay, ${where}`, PF!.delayAny, PF!.n))
            if (id === 'mp_mcause') add(countFig(`Causes of maternal deaths reviewed (cause groups), ${where}`, MF!.groups.slice(0, 8).map((g) => ({ label: g.label, n: g.n })), MF!.n, 'Cause group'))
            if (id === 'mp_mtiming') {
                const st = MF!.stay
                const items = [{ label: 'Under 1 hour', n: st.lt1 }, { label: '1 to under 6 hours', n: st.h1_6 }, { label: '6 to under 24 hours', n: st.h6_24 }, { label: '24 to under 48 hours', n: st.h24_48 }, { label: '48 hours or more', n: st.ge48 }]
                add(countFig(`Time from arrival at the facility to maternal death, ${where}`, items, MF!.n - st.unknown, 'Stay before death'))
            }
            if (id === 'mp_mavoid') add(delayFig(`Maternal deaths reviewed with each delay, ${where}`, MF!.delayAny, MF!.n))
            return sec
        }
        const add = (f: RFig | null) => f && sec.figs.push(f)
        if (id === 'anc') {
            const F = scoped(A.keys)
            sec.facts.push(...F.summary, ...F.trends, ...F.equity)
            sec.tables.push(indTable(`Antenatal care indicators, ${name}`, A.keys))
            add(lineFig('ANC1, ANC4 and IPTp3 coverage by quarter', ['anc1', 'anc4', 'ipt3']))
            add(rankFig('anc4'))
        } else if (id === 'deliv') {
            const F = scoped(A.keys)
            sec.facts.push(...F.summary, ...F.trends, ...F.equity)
            sec.tables.push(indTable(`Delivery and newborn care indicators, ${name}`, A.keys))
            add(lineFig('Institutional delivery coverage by quarter', ['inst_del']))
            add(lineFig('Caesarean section rate by quarter', ['cs']))
            add(rankFig('inst_del'))
        } else if (id === 'outcomes') {
            const F = scoped(A.keys)
            sec.facts.push(...base.outcomes, ...F.trends, ...F.equity)
            sec.tables.push(indTable(`Maternal and perinatal outcome indicators, ${name}`, A.keys))
            add(lineFig('Perinatal mortality rate and fresh stillbirth rate by quarter', ['pmr', 'fsbr']))
            add(lineFig('Maternal mortality ratio (facility) by quarter', ['mmr']))
            add(rankFig('pmr'))
        } else if (id === 'mpdsr') {
            sec.facts.push(...base.mpdsr)
            sec.tables.push(mpdsrProcessTable())
            add(mpdsrQuarterFig('per'))
            add(mpdsrQuarterFig('mat'))
            const PF = rf?.perinatal
            const neo = PF?.types.find((t) => t.type === 'Neonatal Death')
            if (neo && okN(neo.n)) add(countFig(`Probable causes of neonatal deaths reviewed, ${ds.units[mpU].name}`, neo.causes.slice(0, 7).map((c) => ({ label: c.label, n: c.n })), neo.n, 'Probable cause'))
            const MF = rf?.maternal
            if (MF && okN(MF.n)) add(countFig(`Causes of maternal deaths reviewed (cause groups), ${ds.units[mpU].name}`, MF.groups.slice(0, 7).map((g) => ({ label: g.label, n: g.n })), MF.n, 'Cause group'))
        } else if (id === 'epi') {
            const F = scoped(A.keys)
            sec.facts.push(...F.summary, ...F.trends, ...F.equity)
            const a = eng.agg(u, CUR).e as Record<string, { u1?: number } | undefined>
            const d1 = a.DPT1?.u1 || 0
            const d3 = a.DPT3?.u1 || 0
            const m1 = a.MR1?.u1 || 0
            if (d1 > 0 && !eng.gapIn('epi', CUR)) sec.facts.push(`Dropout ${name}, ${CUR.label}: DPT1 to DPT3 ${fmt(Math.round((1000 * (d1 - d3)) / d1) / 10)}% (DPT1 doses ${fint(d1)}, DPT3 doses ${fint(d3)}); DPT1 to MR1 ${fmt(Math.round((1000 * (d1 - m1)) / d1) / 10)}% (MR1 doses ${fint(m1)}); a dropout above 10% signals children who start but do not complete the schedule.`)
            sec.tables.push(indTable(`Immunisation coverage by antigen, ${name}`, MODS.epi.keys))
            const items = EPI_MAIN.map((k) => ({ label: k.slice(4), value: eng.valueOf(u, k, CUR), cls: eng.bandOf(k, eng.valueOf(u, k, CUR)) }))
            if (items.some((x) => x.value != null))
                sec.figs.push({ id: figId(), title: `Immunisation coverage by antigen, ${name}, ${CUR.label}`, fact: `Immunisation coverage by antigen, ${name}, ${CUR.label}: ${items.map((x) => `${x.label} ${x.value == null ? '—' : fmt(x.value) + '%'}`).join(', ')}; target 90%.`, spec: { kind: 'vbars', items, line: 90 } })
            add(lineFig('DPT1, DPT3 and MR1 coverage by quarter', ['epi:DPT1', 'epi:DPT3', 'epi:MR1']))
            add(rankFig('epi:DPT3'))
        } else if (id === 'dqr') {
            sec.facts.push(...base.dq)
            if (kids.length > 1) {
                const low = kids.map((c) => ({ c, v: comp(c).c105 })).filter((r): r is { c: string; v: number } => r.v != null).sort((a, b) => a.v - b.v)
                if (low.length) sec.facts.push(`Lowest HMIS 105 reporting completeness, ${CUR.label}: ${low.slice(0, 5).map((r) => `${shortName(ds.units[r.c].name)} ${fmt(r.v)}%`).join(', ')}; ${low.filter((r) => r.v < 90).length} of ${low.length} ${noun} below 90%.`)
            }
            const ol = eng.outliersIn(u, CUR, false).sort((a, b) => b.v / Math.max(1, b.md) - a.v / Math.max(1, a.md))
            if (ol.length) sec.facts.push(`Largest suspected outliers (monthly value against the usual value): ${ol.slice(0, 6).map((o) => `${o.label}, ${ds.units[o.l]?.name || 'a facility'}, ${mlab(M[o.i])}: ${fint(o.v)} (usual ${fint(o.md)})`).join('; ')}.`)
            sec.tables.push(completenessTable())
            add(completenessFig())
            const qs = allPers.slice(-8)
            const tr = qs.map((q) => {
                const R = eng.repFor(u, q)
                return pc(R.r105.act, R.r105.exp)
            })
            if (qs.length >= 2 && tr.filter((v) => v != null).length >= 2)
                sec.figs.push({ id: figId(), title: `HMIS 105 reporting completeness by quarter, ${name}`, fact: `HMIS 105 reporting completeness by quarter, ${name}: ${qs.map((q, i) => `${q.short} ${tr[i] == null ? '—' : fmt(tr[i]!) + '%'}`).join(', ')}.`, spec: { kind: 'line', pers: qs, series: [{ name: 'HMIS 105 completeness', vals: tr }], unit: '%', line: 90, label: 'target 90%' } })
        }
        return sec
    }

    // data-quality facts for a section report: reporting, this programme's outliers, and (MPDSR) review-record quality
    function scopedDq(): string[] {
        const out: string[] = []
        const R = comp(u)
        if (R.c105 != null) out.push(`HMIS 105 reporting completeness ${fmt(R.c105)}% (${fint(R.R.r105.act)} of ${fint(R.R.r105.exp)} expected reports); on time ${fmt(R.t105 ?? 0)}%.`)
        const EL: Record<string, string[]> = {
            anc: ['anc1', 'anc1_u15', 'anc1_1519', 'tri1', 'anc4', 'anc8', 'ipt3', 'hb', 'us', 'ifa_new', 'ifa_old'],
            deliv: ['deliv', 'lb', 'cs', 'kmc_n', 'lbw', 'asph', 'resus', 'fsb', 'msb', 'nd', 'md'],
            mpdsr: ['deliv', 'lb', 'fsb', 'msb', 'nd', 'md'],
            epi: [],
        }
        const els = EL[scope] || []
        const mine = (key: string) => (scope === 'epi' ? key.startsWith('epi:') : els.includes(key))
        const ol = eng.outliersIn(u, CUR, true).filter((o) => mine(o.key))
        if (ol.length) {
            const big = ol.filter((o) => o.type === 'extreme').sort((a, b) => b.v / Math.max(1, b.md) - a.v / Math.max(1, a.md))
            out.push(`${fint(ol.length)} suspected outliers or unexpected zeros in this programme's monthly data (${fint(big.length)} extreme)${big.length ? `; largest: ${big.slice(0, 4).map((o) => `${o.label}, ${ds.units[o.l]?.name || 'a facility'}, ${mlab(M[o.i])}: ${fint(o.v)} (usual ${fint(o.md)})`).join('; ')}` : ''}.`)
        }
        const bounded = SCORE_KEYS[scope].filter((k) => ['anc_tri1', 'teen', 'cs', 'kmc', 'resus', 'hb', 'ifa', 'us'].includes(k))
        const over = kids.length > 1 ? bounded.map((k) => ({ k, n: kids.filter((c) => eng.bandOf(k, eng.valueOf(c, k, CUR)) === 'B').length })).filter((x) => x.n) : []
        if (over.length) out.push(`Service ratios above 100% (a register or reporting problem): ${over.map((x) => `${eng.kLabel(x.k)} in ${x.n} ${noun}`).join('; ')}.`)
        if (flag && scope !== 'mpdsr') out.push(flag.text)
        if (scope === 'mpdsr') {
            out.push(...base.dq.filter((f) => /MPDSR|review|impossible/i.test(f)))
            out.push(...qualityFindings(PF, MF).map((x) => x.replace(/\*\*/g, '')))
        }
        if (CUR.partial) out.push('The selected period is partial: the latest months are still receiving late reports.')
        return out
    }

    // ---------- context (background)
    const ctx: string[] = []
    ctx.push(`This report covers ${name}${unit.level === 1 ? ' (national level)' : unit.level === 2 ? ' (region)' : unit.level === 3 ? ' (district/city)' : ''} for ${CUR.label}${cmpOk ? `, compared with ${CMP!.label}` : ''}.`)
    ctx.push(`Programme areas covered: ${SCOPES[scope].areas.map((a) => AREA[a].title.toLowerCase()).join('; ')}.`)
    if (kids.length > 1) ctx.push(`${name} has ${kids.length} ${noun}, each assessed in this report.`)
    const C = comp(u)
    if (C.c105 != null) ctx.push(`HMIS 105 reporting completeness for ${name} in ${CUR.label} is ${fmt(C.c105)}% (${fint(C.R.r105.act)} of ${fint(C.R.r105.exp)} expected monthly reports).`)
    if (CUR.months.some((m) => m >= EREG_START)) ctx.push('Health facilities began using electronic registers (e-registers) in July 2026.')

    // ---------- assemble sections
    const sections: RSection[] = []
    const headKeys = scope === 'overall' ? ['anc1', 'anc4', 'ipt3', 'inst_del', 'cs', 'pmr', 'fsbr', 'mmr', 'epi:DPT3', 'epi:MR1'] : scope === 'dq' ? [] : SCORE_KEYS[scope].length ? SCORE_KEYS[scope] : []
    const summary: RSection = { id: 'summary', title: 'Executive summary', ai: 'A', facts: headKeys.length ? scoped(headKeys).summary : [], figs: [], tables: [] }
    if (headKeys.length) summary.tables.push(indTable(`Key indicators, ${name}, ${CUR.label}`, headKeys))
    if (scope === 'mpdsr' || scope === 'dq') summary.facts.push(...(scope === 'mpdsr' ? base.mpdsr.slice(0, 4) : base.dq))
    sections.push(summary)
    sections.push({ id: 'background', title: 'Introduction and background', ai: 'A', facts: ctx, figs: [], tables: [] })
    const areas = SCOPES[scope].areas.map(areaSec)
    sections.push({ id: 'results', title: scope === 'dq' ? 'Data quality results' : scope === 'overall' ? 'Results by programme area' : 'Results', ai: null, facts: [], figs: [], tables: [], sub: areas })
    // 4. overall performance
    const perf: RSection = { id: 'scorecard', title: 'Overall performance — scorecard', ai: 'A', facts: [], figs: [], tables: [] }
    if (scope === 'dq') {
        perf.tables.push(completenessTable())
        perf.facts.push(...base.dq.slice(0, 3))
    } else if (scope === 'mpdsr') {
        const isFac = unit.level === 6
        const rows = isFac ? [mpU] : [...(kids.length > 1 ? kids : []), u]
        perf.tables.push({
            id: tabId(),
            title: isFac
                ? `Mortality and MPDSR performance, ${ds.units[mpU].name} (the district of ${name}: MPDSR is analysed at district level), ${CUR.label}`
                : `Mortality and MPDSR performance by ${kids.length > 1 ? noun.replace('districts/cities', 'district/city').replace(/s$/, '') : 'unit'}, ${CUR.label}`,
            head: ['Unit', 'PMR (/1,000)', 'FSBR (/1,000)', 'MMR (/100,000)', 'Perinatal reviewed (%)', 'Perinatal reviewed ≤7 days (%)', 'Maternal reviewed (%)', 'Maternal reviewed ≤7 days (%)'],
            rows: rows.map((r) => {
                const pp = procRow(r, CUR, 'per').q
                const mm = procRow(r, CUR, 'mat').q
                const kv = (k: string) => { const v = eng.valueOf(r, k, CUR); return { v, band: eng.bandOf(k, v), bold: r === u } }
                return [{ v: ds.units[r].name, bold: r === u || isFac }, kv('pmr'), kv('fsbr'), kv('mmr'), { v: pp.reviewed, band: mband(pp.reviewed, 'per'), bold: r === u }, { v: pp.reviewOnTime, band: mband(pp.reviewOnTime, 'per'), bold: r === u }, { v: mm.reviewed, band: mband(mm.reviewed, 'mat'), bold: r === u }, { v: mm.reviewOnTime, band: mband(mm.reviewOnTime, 'mat'), bold: r === u }]
            }),
        })
        perf.facts.push(...scoped(['pmr', 'fsbr', 'mmr']).equity)
    } else {
        perf.tables.push(scoreTable(`Scorecard — ${name}${kids.length > 1 ? ` and its ${noun}` : ''}, ${CUR.label}`, SCORE_KEYS[scope]))
        perf.facts.push(...scoped(SCORE_KEYS[scope]).equity)
        if (kids.length > 1) {
            const rk = kids
                .map((c) => ({ c, g: SCORE_KEYS[scope].filter((k) => eng.bandOf(k, eng.valueOf(c, k, CUR)) === 'G').length, r: SCORE_KEYS[scope].filter((k) => eng.bandOf(k, eng.valueOf(c, k, CUR)) === 'R').length }))
                .sort((a, b) => b.g - a.g || a.r - b.r)
            perf.facts.push(`Scorecard ranking by number of green results among ${SCORE_KEYS[scope].length} indicators — strongest: ${rk.slice(0, 3).map((x) => `${shortName(ds.units[x.c].name)} (${x.g} green, ${x.r} red)`).join(', ')}; weakest: ${rk.slice(-3).reverse().map((x) => `${shortName(ds.units[x.c].name)} (${x.g} green, ${x.r} red)`).join(', ')}.`)
        }
    }
    sections.push(perf)
    // 5. data quality issues (the data quality report has them as its results)
    if (scope !== 'dq') {
        const dq: RSection = { id: 'dq', title: 'Data quality issues', ai: 'A', facts: scope === 'overall' ? [...base.dq] : scopedDq(), figs: [], tables: [] }
        const cf = completenessFig()
        if (cf) dq.figs.push(cf)
        sections.push(dq)
    }
    const useLinks = scope === 'overall' || scope === 'deliv' || scope === 'mpdsr'
    const fcKeys = scope === 'overall' ? null : SCORE_KEYS[scope]
    const outlook = fcKeys ? (fcKeys.length ? scoped(fcKeys).forecast : []) : base.forecast
    sections.push({ id: 'discussion', title: 'Discussion', ai: 'B', facts: [...(useLinks ? base.linkages : []), ...outlook, ...(flag ? [flag.text] : [])], figs: [], tables: [] })
    sections.push({ id: 'challenges', title: 'Challenges and constraints', ai: 'B', facts: [], figs: [], tables: [] })
    sections.push({ id: 'previous', title: 'Progress on previous recommendations', ai: null, facts: [], figs: [], tables: [] })
    sections.push({ id: 'conclusions', title: 'Conclusions', ai: 'B', facts: [], figs: [], tables: [] })
    sections.push({ id: 'recommendations', title: 'Recommendations and action plan', ai: 'B', facts: [], figs: [], tables: [] })
    sections.push({ id: 'wayforward', title: 'Way forward', ai: 'B', facts: [], figs: [], tables: [] })

    // ---------- annexes
    const annexes: RTable[] = []
    if (kids.length > 1) {
        const groups: [string, string[]][] =
            scope === 'overall'
                ? [['Antenatal care', MODS.anc.keys], ['Delivery, newborn care and outcomes', MODS.deliv.keys], ['Immunisation', EPI_MAIN]]
                : scope === 'epi'
                  ? [['Immunisation, all antigens', MODS.epi.keys]]
                  : scope === 'anc' || scope === 'deliv'
                    ? [[AREA[scope].title, MODS[scope].keys]]
                    : []
        groups.forEach(([t, ks]) => annexes.push(scoreTable(`${t} indicators by ${noun.replace('districts/cities', 'district/city').replace(/s$/, '')}, ${CUR.label}`, ks)))
        annexes.push(completenessTable())
    }

    const allFacts = [
        ...sections.flatMap((s) => [...s.facts, ...s.figs.map((f) => f.fact), ...(s.sub || []).flatMap((x) => [...x.facts, ...x.figs.map((f) => f.fact)])]),
    ]
    const text = allFacts.join(' ') + ' ' + sections.flatMap((s) => [s.title, ...(s.sub || []).map((x) => x.title)]).join(' ')
    return {
        scope,
        title: SCOPES[scope].title,
        unit: name,
        unitId: u,
        period: CUR.label,
        comparison: cmpOk ? CMP!.label : null,
        sections,
        annexes,
        abbreviations: ABBR.filter(([a]) => new RegExp(`\\b${a.replace(/[()]/g, '\\$&')}`).test(text) || ALWAYS.includes(a)),
        references: REFS[scope],
        allFacts,
    }
}

const ALWAYS = ['eHMIS', 'HMIS', 'MoH', 'UBOS']
const ABBR: [string, string][] = [
    ['ANC', 'Antenatal care'], ['ANC1', 'First antenatal care contact'], ['ANC4', 'Fourth antenatal care contact'], ['ANC8', 'Eighth antenatal care contact'],
    ['BCG', 'Bacille Calmette-Guérin (tuberculosis) vaccine'], ['CS', 'Caesarean section'], ['DPT', 'Diphtheria, pertussis and tetanus (pentavalent) vaccine'],
    ['eHMIS', 'Electronic Health Management Information System (DHIS2)'], ['EPI', 'Expanded Programme on Immunisation'], ['FSBR', 'Fresh stillbirth rate'],
    ['FY', 'Financial year'], ['Hb', 'Haemoglobin'], ['HMIS', 'Health Management Information System'], ['IFA', 'Iron and folic acid'],
    ['IPTp', 'Intermittent preventive treatment of malaria in pregnancy'], ['KMC', 'Kangaroo mother care'], ['MMR', 'Maternal mortality ratio'],
    ['MoH', 'Ministry of Health'], ['MPDSR', 'Maternal and perinatal death surveillance and response'], ['MR', 'Measles-rubella vaccine'],
    ['OPV', 'Oral polio vaccine'], ['PCV', 'Pneumococcal conjugate vaccine'], ['PMR', 'Perinatal mortality rate'], ['UBOS', 'Uganda Bureau of Statistics'],
    ['YF', 'Yellow fever vaccine'],
]
const R_MPDSR = 'Ministry of Health Uganda. National Guidelines for Maternal and Perinatal Death Surveillance and Response.'
const R_WHO_MDSR = 'World Health Organization. Maternal death surveillance and response: technical guidance. Geneva: WHO.'
const R_WHO_PER = 'World Health Organization. Making every baby count: audit and review of stillbirths and neonatal deaths. Geneva: WHO.'
const R_WHO_ANC = 'World Health Organization. WHO recommendations on antenatal care for a positive pregnancy experience. Geneva: WHO.'
const R_EHMIS = 'Ministry of Health Uganda. Electronic Health Management Information System (eHMIS, DHIS2): HMIS 105 and HMIS 108 monthly reports and MPDSR programme data.'
const R_UBOS = 'Uganda Bureau of Statistics. Population projections by district.'
const R_DQR = 'World Health Organization. Data quality review: a toolkit for facility data quality assessment. Geneva: WHO.'
const R_IA = 'World Health Organization. Immunization Agenda 2030: a global strategy to leave no one behind. Geneva: WHO.'
const REFS: Record<RepScope, string[]> = {
    overall: [R_EHMIS, R_UBOS, R_MPDSR, R_WHO_ANC, R_WHO_MDSR, R_WHO_PER, R_IA, R_DQR],
    anc: [R_EHMIS, R_UBOS, R_WHO_ANC],
    deliv: [R_EHMIS, R_UBOS, R_MPDSR, R_WHO_PER],
    epi: [R_EHMIS, R_UBOS, R_IA],
    mpdsr: [R_EHMIS, R_MPDSR, R_WHO_MDSR, R_WHO_PER],
    dq: [R_EHMIS, R_DQR],
}
