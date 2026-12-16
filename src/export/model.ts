// One "section model" per dashboard section, computed from the same engine results as the screen. Word, PowerPoint and
// Excel are generated from this model only, so the numbers in every file equal the numbers on screen.
import { cband, mband, MULT, pctv, r1, type Engine } from '../engine/engine'
import { mlab, shortPeriod, trendPeriods, type PeriodSets } from '../engine/periods'
import type { Band, Dataset, Period } from '../engine/types'
import { deckRows, DECK_GROUPS } from '../ui/common'
import { fint, fmt } from '../ui/format'
import { benchTxt, deckFindings, mapInsights, overviewExtras, unitLong, type Ctx } from '../ui/insights'
import { KPIS, OV_SCORE_KEYS } from '../ui/pages/Overview'
import { mapPageInsights } from '../ui/pages/MapPage'
import { MODS, type Page } from '../ui/store'
import { lastReviewFindings } from '../data/reviews'
import { pcts, processRow, unavFor } from '../ui/pages/Mpdsr'
import { maternalFindings, mpdsrExport, mpdsrQuarters, mpdsrUnit } from '../ui/mpdsrAnalysis'
import { lastFull } from '../ui/reportStore'

export interface Cell {
    v: string | number | null
    band?: Band | null
    bold?: boolean
}
export interface TableModel {
    title: string
    head: string[]
    rows: Cell[][]
    note?: string
}
export interface ChartModel {
    title: string
    kind: 'line' | 'bar'
    categories: string[]
    series: { name: string; values: (number | null)[] }[]
    unit: string
    target?: number
}
export interface IndicatorRow {
    unit: string
    indicator: string
    numerator: number
    denominator: number
    multiplier: number
    value: number | null
    band: string
}
export interface SectionModel {
    page: Page
    title: string
    unit: string
    period: string
    comparison: string | null
    generatedBy: string
    generatedAt: string
    kpis: { label: string; value: string; band: Band; sub: string }[]
    tables: TableModel[]
    charts: ChartModel[]
    findings: { heading: string; items: string[] }[]
    notes: string[]
    indicators: IndicatorRow[]
    mapSvg?: string
}
export interface ModelInput {
    page: Page
    eng: Engine
    ds: Dataset
    P: PeriodSets
    CUR: Period
    CMP: Period | null
    cmpMode: 'yoy' | 'prev' | 'none'
    unit: string
    focus: Record<string, string>
    rowsFor: (u: string) => string[]
    subUnits: (u: string) => string[]
    user: string
    mapSvg?: string
    mapInd?: string
    hasMpdsr: boolean
}

const TITLES: Record<Page, string> = {
    overview: 'MNCAH & EPI performance — overview', anc: 'Antenatal care', deliv: 'Delivery & immediate newborn care', outcomes: 'Maternal & perinatal outcomes',
    epi: 'Immunisation (EPI)', mpdsr: 'MPDSR — notification & review', cdsr: 'Child death surveillance & review', map: 'Map', dq: 'Data quality & definitions', predict: 'Advanced analytics', report: 'Full report',
}
const NOTES = [
    'Source: eHMIS (DHIS2) analytics, read live with the user\'s own eHMIS permissions. Population: UBOS district/city projections (owner rule D-045).',
    'Blue = a service ratio above 100% (e.g. Hb, IFA, ultrasound, KMC, resuscitation): a reporting problem, not performance. Coverage based on UBOS population can legitimately exceed 100%.',
    'IFA series break on 1 July 2025 (105-AN21_2019 → 105-AN10b): trends across the break are not comparable.',
    'EPI colour bands are provisional (≥90% green, 80–89.9% yellow, <80% red) until UNEPI confirms targets (OD-34).',
    'Blank values: in eHMIS aggregate data a blank (nothing entered) counts as zero, as in DHIS2. Where eHMIS could not deliver a batch of data at all (a failed request), the figures that depend on it are withheld and marked as not loaded, rather than shown as zero.',
]

function deckTable(c: Ctx, inp: ModelInput, t: string, ks: string[]): { table: TableModel; findings: string[] } {
    const { eng, ds } = c
    const u = inp.unit
    const { kids, hidden } = deckRows(c, inp.subUnits(u), u, ks)
    const rows: Cell[][] = [[{ v: 'Benchmark', bold: true }, ...ks.map((k) => ({ v: benchTxt(eng, k), bold: true }))]]
    ;[...kids, u].forEach((r) => {
        rows.push([{ v: ds.units[r].name, bold: r === u }, ...ks.map((k) => { const v = eng.valueOf(r, k, c.CUR); return { v, band: eng.bandOf(k, v), bold: r === u } })])
    })
    return {
        table: {
            title: `${t} — ${ds.units[u].name}, ${shortPeriod(c.CUR)}`,
            head: [ds.units[u].level === 1 ? 'Region' : ds.units[u].level === 3 && kids.length ? 'Health facility' : kids.length ? 'District / city' : 'Unit', ...ks.map((k) => `${eng.kLabel(k)} (${unitLong(eng, k)})`)],
            rows,
            note: hidden ? `${hidden} facilities with nothing reported for these indicators not shown.` : undefined,
        },
        findings: deckFindings(c, ks, kids, u),
    }
}

function indicatorRows(inp: ModelInput, keys: string[]): IndicatorRow[] {
    const out: IndicatorRow[] = []
    inp.rowsFor(inp.unit).forEach((u) => {
        const s = inp.eng.scorecard(u, inp.CUR)
        if (!s) return
        keys.filter((k) => !inp.eng.isEpi(k)).forEach((k) => {
            const [v, b, n, d] = s[k]
            out.push({ unit: inp.ds.units[u].name, indicator: inp.eng.IND[k].label, numerator: n, denominator: d, multiplier: MULT[k] || 100, value: v, band: b || 'N' })
        })
        keys.filter((k) => inp.eng.isEpi(k)).forEach((k) => {
            const an = k.slice(4)
            const e = inp.eng.epiCov(u, inp.CUR)
            const v = e.cov[an]
            const den = v ? (e.doses[an] / v) * 100 : 0
            out.push({ unit: inp.ds.units[u].name, indicator: `${an} coverage`, numerator: e.doses[an], denominator: den, multiplier: 100, value: v, band: inp.eng.bandOf(k, v) })
        })
    })
    return out
}

function trendChart(inp: ModelInput, k: string, gran: 'm' | 'q'): ChartModel {
    const { eng, ds, P } = inp
    const pers = trendPeriods(ds.months, P, gran)
    const u = inp.unit
    const par = ds.units[u].parent
    const series = [{ name: ds.units[u].name, values: pers.map((p) => eng.valueOf(u, k, p)) }]
    if (par) series.push({ name: ds.units[par].name, values: pers.map((p) => eng.valueOf(par, k, p)) })
    const tg = eng.targetOf(k)
    return { title: `${eng.kLabel(k)} — ${gran === 'm' ? 'monthly' : 'quarterly'} trend`, kind: 'line', categories: pers.map((p) => p.short), series, unit: eng.kUnit(k), target: tg.line }
}

export function buildSection(inp: ModelInput): SectionModel {
    const { eng, ds, CUR, CMP, unit: u, page } = inp
    const c: Ctx = { eng, ds, CUR, CMP, cmpMode: inp.cmpMode }
    const m: SectionModel = {
        page,
        title: TITLES[page],
        unit: ds.units[page === 'mpdsr' ? mpdsrUnit(ds, u) : u].name,
        period: CUR.label,
        comparison: CMP && !CMP.missing ? CMP.label : null,
        generatedBy: inp.user,
        generatedAt: new Date().toLocaleString('en-GB'),
        kpis: [],
        tables: [],
        charts: [],
        findings: [],
        notes: [...NOTES],
        indicators: [],
        mapSvg: inp.mapSvg,
    }
    const kpi = (k: string) => {
        const v = eng.valueOf(u, k, CUR)
        const pv = CMP && !CMP.missing ? eng.valueOf(u, k, CMP) : null
        return { label: eng.kLabel(k), value: v == null ? '—' : `${fmt(v)}${eng.kUnit(k) === '%' ? '%' : ' ' + eng.kUnit(k)}`, band: eng.bandOf(k, v), sub: `${eng.targetOf(k).label}${pv != null ? ` · was ${fmt(pv)}` : ''}` }
    }
    if (page === 'report') {
        const r = lastFull.current
        if (r && r.plan.unitId === u && r.plan.period === CUR.label && r.plan.comparison === (CMP && !CMP.missing ? CMP.label : null)) {
            m.title = r.plan.title
            const walk = (secs: typeof r.plan.sections, pre = '') =>
                secs.forEach((s, i) => {
                    const no = pre ? `${pre}.${i + 1}` : String(i + 1)
                    const t = r.text[s.id]
                    const items = t ? [...t.paragraphs, ...t.points.map((p) => 'Key finding: ' + p), ...Object.values(t.figures || {}).map((f) => 'Figure insight: ' + f), ...(t.actions || []).map((a) => `Action (${a.level}; ${a.responsible}; ${a.timeline}): ${a.action}`)] : s.facts
                    if (items.length) m.findings.push({ heading: `${no}. ${s.title}`, items })
                    s.tables.forEach((tb) => m.tables.push({ title: `Table ${r.tabNo[tb.id]}. ${tb.title}`, head: tb.head, rows: tb.rows }))
                    if (s.sub) walk(s.sub, no)
                })
            walk(r.plan.sections)
            r.plan.annexes.forEach((tb, i) => m.tables.push({ title: `Annex ${String.fromCharCode(65 + i)}. ${tb.title}`, head: tb.head, rows: tb.rows }))
        }
        if (r?.hasAi) m.notes.push('The narrative was written with AI assistance from the aggregated figures in this dashboard. Every figure quoted was checked against the dashboard. The interpretation, links, projections and recommendations are not verified conclusions and require further investigation and validation before any decision is taken.')
    } else if (page === 'overview') {
        m.kpis = KPIS.map(([k]) => kpi(k))
        const ex = overviewExtras(c, u, eng.outliersIn(u, CUR, false).length)
        m.tables.push({
            title: `Scorecard — ${ds.units[u].name}, ${CUR.label}`,
            head: ['Unit', ...OV_SCORE_KEYS.map((k) => `${eng.kLabel(k)} (${eng.kUnit(k)})`)],
            rows: inp.rowsFor(u).map((r) => [{ v: ds.units[r].name, bold: r === u }, ...OV_SCORE_KEYS.map((k) => { const v = eng.valueOf(r, k, CUR); return { v, band: eng.bandOf(k, v), bold: r === u } })]),
        })
        m.tables.push({ title: 'Alerts', head: ['Alert', 'Units'], rows: ex.alerts.map((a) => [{ v: a.text }, { v: a.of != null ? `${a.n} of ${a.of}` : String(a.n) }]) })
        if (ex.gains) m.tables.push({ title: `Biggest changes vs ${CMP!.label}`, head: ['Indicator', 'Change', 'Direction'], rows: ex.gains.map((g) => [{ v: g.label }, { v: g.delta }, { v: g.up ? 'Improved' : 'Worsened', band: g.up ? 'G' : 'R' }]) })
        const pers = trendPeriods(ds.months, inp.P, 'q').filter((p) => p.months.length === 3)
        m.charts.push({ title: 'Key trends — ANC1 and ANC4 coverage (quarterly)', kind: 'line', categories: pers.map((p) => p.short), series: ['anc1', 'anc4'].map((k) => ({ name: eng.kLabel(k), values: pers.map((p) => eng.valueOf(u, k, p)) })), unit: '%' })
        m.charts.push({ title: 'Key trends — institutional delivery (quarterly)', kind: 'line', categories: pers.map((p) => p.short), series: [{ name: eng.kLabel('inst_del'), values: pers.map((p) => eng.valueOf(u, 'inst_del', p)) }], unit: '%', target: 65 })
        m.charts.push({ title: 'Key trends — DPT3 and MR1 coverage (quarterly)', kind: 'line', categories: pers.map((p) => p.short), series: ['epi:DPT3', 'epi:MR1'].map((k) => ({ name: eng.kLabel(k), values: pers.map((p) => eng.valueOf(u, k, p)) })), unit: '%', target: 90 })
        const ants = ['BCG', 'OPV3', 'DPT1', 'DPT3', 'PCV3', 'Rota2', 'MR1', 'Malaria1', 'YF']
        m.charts.push({ title: 'EPI coverage by antigen', kind: 'bar', categories: ants, series: [{ name: ds.units[u].name, values: ants.map((a) => eng.valueOf(u, 'epi:' + a, CUR)) }], unit: '%', target: 90 })
        const lvl = ds.units[u].level
        const ids = lvl === 1 ? ds.units[u].children : ds.units[lvl === 2 ? u : ds.units[u].parent || u]?.children || []
        m.findings.push({ heading: 'Insights (rule-based draft)', items: ex.insights.map((x) => x.text) })
        m.findings.push({ heading: `Map insights — ${eng.kLabel(inp.mapInd || 'anc1')}`, items: mapInsights(c, inp.mapInd || 'anc1', ids, lvl === 1 ? 'regions' : 'districts') })
        m.indicators = indicatorRows(inp, OV_SCORE_KEYS)
    } else if (page === 'anc' || page === 'deliv' || page === 'outcomes' || page === 'epi') {
        m.kpis = MODS[page].keys.map(kpi)
        DECK_GROUPS[page].forEach((g) => {
            const d = deckTable(c, inp, g.t, g.ks)
            m.tables.push(d.table)
            m.findings.push({ heading: `Key findings — ${g.t}`, items: d.findings })
        })
        const k = inp.focus[page]
        m.charts.push(trendChart(inp, k, 'q'))
        m.charts.push(trendChart(inp, k, 'm'))
        const rows = inp.subUnits(u).length ? inp.subUnits(u) : inp.rowsFor(u)
        const ranked = rows.map((r) => ({ r, v: eng.valueOf(r, k, CUR) })).sort((a, b) => (eng.lowerBetter(k) ? (a.v ?? 1e9) - (b.v ?? 1e9) : (b.v ?? -1) - (a.v ?? -1)))
        m.charts.push({ title: `${eng.kLabel(k)} — ranking (${CUR.label})`, kind: 'bar', categories: ranked.map((x) => ds.units[x.r].name.replace(' District', '').replace(' region', '')), series: [{ name: eng.kLabel(k), values: ranked.map((x) => x.v) }], unit: eng.kUnit(k), target: eng.targetOf(k).line })
        m.indicators = indicatorRows(inp, MODS[page].keys)
    } else if (page === 'mpdsr') {
        const self = mpdsrUnit(ds, u)
        const rows = ds.units[self].children.length ? [self, ...ds.units[self].children] : inp.rowsFor(self).filter((r) => r === self || ds.units[r].level <= 3)
        ;(['per', 'mat'] as const).forEach((kind) => {
            const t: TableModel = { title: `${kind === 'per' ? 'Perinatal' : 'Maternal'} deaths — notification and review (${CUR.label})`, head: ['Unit', 'Deaths reported', 'Notified', '% notified', 'Notified by the next day', 'Reviewed', '% reviewed', 'Reviewed on time (≤7 days)'], rows: [] }
            rows.forEach((r) => {
                const { s, mp } = eng.agg(r, CUR)
                const p = processRow(s, mp, kind, unavFor(eng, ds, CUR))
                // facility row: counts 1-4 and rates on fewer than 5 reported deaths are withheld (same rule as the page)
                const fac = ds.units[r].level === 6
                const small = (n: number) => fac && n > 0 && n < 5
                const q = fac && small(p.reported) ? { notified: null, notifOnTime: null, reviewed: null, reviewOnTime: null } : pcts(p)
                const cnt = (ok: boolean, n: number) => (!ok ? null : small(n) ? '<5' : n)
                t.rows.push([{ v: ds.units[r].name, bold: r === self }, { v: small(p.reported) ? '<5' : p.reported }, { v: cnt(p.notifLoaded, p.notified) }, { v: q.notified, band: mband(q.notified, kind) }, { v: q.notifOnTime, band: mband(q.notifOnTime, kind) }, { v: cnt(p.reviewLoaded, p.reviewed) }, { v: q.reviewed, band: mband(q.reviewed, kind) }, { v: q.reviewOnTime, band: mband(q.reviewOnTime, kind) }])
            })
            m.tables.push(t)
        })
        const pers = mpdsrQuarters(ds.months, inp.P, CUR) // same quarters as the MPDSR page (rolling last four)
        ;(['per', 'mat'] as const).forEach((kind) => {
            const rowsQ = pers.map((p) => { const a = eng.agg(self, p); const r = processRow(a.s, a.mp, kind, unavFor(eng, ds, p)); return { r, q: pcts(r) } })
            const word = kind === 'per' ? 'Perinatal' : 'Maternal'
            m.charts.push({
                title: `${word} MPDSR process — last 4 quarters (% of reported deaths)`, kind: 'bar', categories: pers.map((p) => p.short), unit: '%', target: kind === 'per' ? 90 : 100,
                series: [
                    { name: 'Notified', values: rowsQ.map((x) => x.q.notified) },
                    { name: 'Notified on time', values: rowsQ.map((x) => x.q.notifOnTime) },
                    { name: 'Reviewed', values: rowsQ.map((x) => x.q.reviewed) },
                    { name: 'Reviewed on time', values: rowsQ.map((x) => x.q.reviewOnTime) },
                ],
            })
            const cell = (ok: boolean, n: number, v: number | null) => ({ v: ok && v != null ? `${n} (${fmt(v)}%)` : 'not available' })
            m.tables.push({
                title: `${word} MPDSR process — last 4 quarters`,
                head: ['Quarter', 'Deaths reported', 'Notified', 'Notified on time', 'Reviewed', 'Reviewed within 7 days'],
                rows: rowsQ.map(({ r, q }, k) => [{ v: pers[k].short }, { v: r.reported }, cell(r.notifLoaded, r.notified, q.notified), cell(r.notifTimed, r.notifOnTime, q.notifOnTime), cell(r.reviewLoaded, r.reviewed, q.reviewed), cell(r.reviewTimed, r.reviewOnTime, q.reviewOnTime)]),
            })
        })
        const rfc = lastReviewFindings.current
        if (rfc && rfc.unit === self && rfc.period === CUR.label) {
            const PF = rfc.data.perinatal
            const MF = rfc.data.maternal
            const facMin = ds.units[self].level <= 2 ? 30 : 10
            const ex = mpdsrExport(PF, MF, ds.units[self].name, facMin)
            ex.tables.forEach((t) => m.tables.push({ title: t.title, head: t.head, rows: t.rows.map((r) => r.map((v) => ({ v }))) }))
            ex.findings.forEach((f) => f.items.length && m.findings.push({ heading: `Key findings — ${f.heading}`, items: f.items }))
            if (MF && MF.n >= 5) {
                const ag = eng.agg(self, CUR)
                m.findings.push({ heading: 'Key findings — maternal death deep dive (summary)', items: maternalFindings(MF, processRow(ag.s, ag.mp, 'mat', ds.mpdsrUnavailable), ds.units[self].name) })
            }
        }
        m.notes.push('MPDSR review findings: completed reviews only; structured answers only (free text is never read, only whether it was filled in); fields chosen from a national completeness audit of every form field; percentages are of the denominator named in each table title; panels suppressed below 5 reviews (OD-36 proposal).')
        m.notes.push('MPDSR: notification/review counts use completed events; timeliness uses the death-certificate date of death; impossible (negative) intervals are reported, never clipped. Aggregates only — no case data.')
    } else if (page === 'dq') {
        const R = eng.repFor(u, CUR)
        const c105 = pctv(R.r105.act, R.r105.exp)
        const t105 = pctv(R.r105.ont, R.r105.exp)
        const c108 = pctv(R.r108.act, R.r108.exp)
        m.kpis = [
            { label: 'Reporting completeness — HMIS 105', value: c105 == null ? '—' : fmt(c105) + '%', band: cband(c105), sub: `${fint(R.r105.act)} of ${fint(R.r105.exp)} reports` },
            { label: 'Reported on time — HMIS 105', value: t105 == null ? '—' : fmt(t105) + '%', band: cband(t105), sub: `${fint(R.r105.ont)} on time` },
            { label: 'Reporting completeness — HMIS 108', value: c108 == null ? '—' : fmt(c108) + '%', band: cband(c108), sub: `${fint(R.r108.act)} of ${fint(R.r108.exp)} reports` },
        ]
        m.tables.push({
            title: `Reporting completeness & timeliness (${CUR.label})`,
            head: ['Unit', 'HMIS 105 complete %', '105 on time %', 'HMIS 108 complete %', 'Reports received (105)', 'Reports expected (105)'],
            rows: inp.rowsFor(u).map((r) => { const x = eng.repFor(r, CUR); const a = pctv(x.r105.act, x.r105.exp); const b = pctv(x.r105.ont, x.r105.exp); const d = pctv(x.r108.act, x.r108.exp); return [{ v: ds.units[r].name, bold: r === u }, { v: a, band: cband(a) }, { v: b, band: cband(b) }, { v: d, band: cband(d) }, { v: x.r105.act }, { v: x.r105.exp }] }),
        })
        const ol = eng.outliersIn(u, CUR, true)
        m.tables.push({ title: `Outliers and unexpected zeros (${CUR.label}) — ${ol.length} found`, head: ['District', 'Data element', 'Month', 'Type', 'Reported', 'Usual (median)'], rows: ol.slice(0, 500).map((o) => [{ v: ds.units[o.l].name }, { v: o.label }, { v: mlab(ds.months[o.i]) }, { v: o.type, band: ({ extreme: 'R', moderate: 'Y', zero: 'B' } as Record<string, Band>)[o.type] }, { v: o.v }, { v: o.md }]) })
    } else if (page === 'map') {
        const k = inp.mapInd || 'anc1'
        m.title = `Map — ${eng.kLabel(k)}`
        m.findings.push({ heading: 'Map insights (rule-based draft)', items: mapPageInsights(c, k, u) })
        const leaves = eng.leaves(ds.units[u].level === 6 ? ds.units[u].parent! : u)
        m.tables.push({ title: `${eng.kLabel(k)} by district/city (${CUR.label})`, head: ['District / city', `${eng.kLabel(k)} (${eng.kUnit(k)})`], rows: leaves.map((l) => { const v = eng.valueOf(l, k, CUR); return [{ v: ds.units[l].name }, { v, band: eng.bandOf(k, v) }] }) })
    }
    if (!inp.hasMpdsr) m.tables = m.tables.filter((t) => !/MPDSR|notification/i.test(t.title))
    return m
}

/** Indicator values (cells carrying a colour band) always show one decimal, as on screen; counts show as integers. */
export const fmtCell = (v: Cell['v'], band?: Band | null): string => (v == null ? '—' : typeof v === 'number' ? (band ? fmt(v) : Number.isInteger(v) ? fint(v) : fmt(v)) : v)
export const BAND_HEX: Record<string, string> = { G: '16A116', Y: 'FFF200', R: 'E31A1C', B: '1F78D1', N: 'EEF1F5' }
/** Text on a band: white on green / red / blue, black on yellow and no-data (as in DHIS2). */
export const BAND_TEXT = (b?: string | null) => (b === 'G' || b === 'R' || b === 'B' ? 'FFFFFF' : '0B0B0B')
export { r1 }
