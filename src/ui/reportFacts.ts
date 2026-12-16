// Verified facts for the full reports (see fullReport.ts), grouped by topic. Every number here is computed by the dashboard
// engine; the AI may only quote these numbers (checked again in the browser before anything is shown).
import type { Engine } from '../engine/engine'
import { trendPeriods, type PeriodSets } from '../engine/periods'
import type { Dataset, Period } from '../engine/types'
import type { ReviewFindings } from '../data/reviews'
import { linearProjection, nextQuarterLabel } from './forecast'
import { pcts, processRow, unavFor } from './pages/Mpdsr'
import { fint, fmt, shortName } from './format'
import { facList, isNR, ofTxt, okN, pc, shareOf, smallShare, suppressSmall } from './mpdsrAnalysis'

export const REPORT_SECTIONS: [string, string][] = [
    ['summary', 'Executive summary'],
    ['trends', 'Trends in coverage and quality of care'],
    ['equity', 'Geographic variation'],
    ['outcomes', 'Mortality outcomes'],
    ['mpdsr', 'MPDSR deep dive — what the death reviews explain'],
    ['linkages', 'How the findings connect'],
    ['dq', 'Data quality and reliability'],
    ['forecast', 'Outlook and projections'],
    ['recommendations', 'Recommendations'],
]
export const TREND_KEYS = ['anc1', 'anc4', 'anc8', 'ipt3', 'teen', 'inst_del', 'cs', 'kmc', 'resus', 'pmr', 'fsbr', 'mmr', 'epi:BCG', 'epi:DPT3', 'epi:MR1']

interface In {
    eng: Engine
    ds: Dataset
    M: string[]
    P: PeriodSets
    CUR: Period
    CMP: Period | null
    u: string
    rf?: ReviewFindings | null
    /** the unit the review findings were loaded for (a facility's district when a facility is selected) */
    rfUnit?: string
    /** limit the headline, trend, projection and geographic facts to these indicators (section reports) */
    keys?: string[]
    /** the counts that decide the flagged quarter (a section report uses its own programme's counts) */
    flagCounts?: string[]
}
const val = (eng: Engine, k: string, v: number | null) => (v == null ? 'no value' : eng.kUnit(k) === '%' ? `${fmt(v)}%` : `${fmt(v)} ${eng.kUnit(k)}`)
/** Target label with the unit written out ("target 75%", "target ≤12 /1,000"), so report text quoting it can be checked. */
export const tlabel = (eng: Engine, k: string) => {
    let l = eng.targetOf(k).label
    if (eng.kUnit(k) === '%') l = l.replace(/(\d+(?:\.\d+)?)(?![\d.%])/g, '$1%')
    return /^(target|desired)\b/i.test(l) ? l : `target ${l}`
}
const colour: Record<string, string> = { G: 'green', Y: 'yellow', R: 'red', B: 'blue (service ratio above 100%, data-quality flag)', N: 'no data' }

/** Distance from the desired band (0 inside it), or null for indicators without a band. */
export function bandDist(eng: Engine, k: string, v: number): number | null {
    const b = eng.targetOf(k).band
    return b ? (v < b[0] ? b[0] - v : v > b[1] ? v - b[1] : 0) : null
}
/** Is `b` better than `a` for indicator k? Band indicators: closer to the desired band; others: target direction. */
export function isBetter(eng: Engine, k: string, a: number, b: number): boolean {
    const da = bandDist(eng, k, a)
    if (da != null) return bandDist(eng, k, b)! < da
    return eng.lowerBetter(k) ? b < a : b > a
}
/** Sort key for "best first" rankings (ascending). */
export const rankKey = (eng: Engine, k: string, v: number) => bandDist(eng, k, v) ?? (eng.lowerBetter(k) ? v : -v)

/** Quarterly trend statement + indicative projection for one indicator. */
export function trendFact(eng: Engine, u: string, k: string, pers: (Period & { short: string })[]) {
    const vals = pers.map((p) => eng.valueOf(u, k, p))
    const pts = vals.map((v, i) => ({ v, l: pers[i].short, i })).filter((x) => x.v != null) as { v: number; l: string; i: number }[]
    if (pts.length < 2) return null
    const last = pts[pts.length - 1]
    const prev = pts[pts.length - 2]
    const yr = pts.find((p) => p.i === last.i - 4) || null // the same quarter one year earlier, or no comparison
    const pr = linearProjection(vals)
    const recent = pts.slice(-6).map((x) => `${x.l} ${val(eng, k, x.v)}`).join(', ')
    const cmp = (a: number, b: number) =>
        a === b ? 'unchanged' : isBetter(eng, k, a, b) ? 'better' : isBetter(eng, k, b, a) ? 'worse' : 'equally placed against the target'
    let text = `${eng.kLabel(k)} by quarter: ${recent}. Latest quarter ${last.l} ${val(eng, k, last.v)} (${colour[eng.bandOf(k, last.v)]}; ${tlabel(eng, k)}); ${cmp(prev.v, last.v)} compared with ${prev.l}${yr ? ` and ${cmp(yr.v, last.v)} compared with the same quarter a year earlier (${yr.l} ${val(eng, k, yr.v)})` : ''}.`
    let proj: string | null = null
    if (pr && eng.bandOf(k, last.v) !== 'B') {
        proj = `Indicative projection for ${eng.kLabel(k)} in ${nextQuarterLabel(last.l)} if the trend of the last ${pr.n} quarters continues: ${val(eng, k, pr.next)} (plausible range ${val(eng, k, pr.lo)} to ${val(eng, k, pr.hi)}); the trend is ${Math.abs(pr.slope) < 0.05 ? 'flat' : isBetter(eng, k, last.v, pr.next) ? 'improving' : isBetter(eng, k, pr.next, last.v) ? 'worsening' : 'stable against the target'}.`
        text += ` ${proj}`
    }
    return { text, proj, last, prev }
}

/** Facilities moved to e-registers from July 2026 (owner, 30 Nov 2026); HMIS 105 counts were under-captured during the transition (E36). */
export const EREG_START = '202607'

/** The latest quarter is flagged when at least two key reported counts (ANC1, ANC4, deliveries, DPT1 and MR1 doses) are
 *  more than 12% below their average over the previous four quarters: usually late data entry or a reporting-tool change
 *  rather than a real fall in service use. Trends and projections then leave that quarter out. */
/** The counts that decide whether the latest quarter is flagged, per programme (undefined = all five, overall). */
export const FLAG_COUNTS: Record<string, string[] | undefined> = { anc: ['ANC1', 'ANC4'], deliv: ['deliveries'], outcomes: ['deliveries'], mpdsr: ['deliveries'], epi: ['DPT1 doses', 'MR1 doses'] }
export function flaggedLastQuarter(eng: Engine, u: string, pers: (Period & { short: string })[], which?: string[]) {
    if (pers.length < 5) return null // needs the latest quarter plus a full four-quarter baseline
    const counts = (p: Period) => {
        const a = eng.agg(u, p)
        return { ANC1: a.s.anc1 || 0, ANC4: a.s.anc4 || 0, deliveries: a.s.deliv || 0, 'DPT1 doses': a.e.DPT1?.u1 || 0, 'MR1 doses': a.e.MR1?.u1 || 0 } as Record<string, number>
    }
    const last = pers[pers.length - 1]
    const prev = pers.slice(-5, -1).map(counts)
    const cur = counts(last)
    const window = { label: '', months: pers.slice(-5).flatMap((p) => p.months) }
    const low = Object.keys(cur)
        .filter((k) => !which || which.includes(k))
        .filter((k) => !eng.gapIn(k.endsWith('doses') ? 'epi' : 'agg', window))
        .map((k) => {
            const base = prev.reduce((x, c) => x + c[k], 0) / prev.length
            return { k, drop: base ? 1 - cur[k] / base : 0 }
        })
        .filter((x) => x.drop > 0.12)
    if (low.length < (which ? Math.min(2, which.length) : 2)) return null
    const R = eng.repFor(u, last)
    const comp = R.r105.exp ? Math.round((1000 * R.r105.act) / R.r105.exp) / 10 : null
    return {
        label: last.short,
        short: `${last.short} left out: ${low.map((x) => `${x.k.replace(' doses', '')} −${fmt(Math.round(1000 * x.drop) / 10)}%`).join(', ')} vs the previous four quarters${last.months[0] >= EREG_START ? ' (likely e-register transition, not a real fall)' : ' (likely late or incomplete reporting)'}.`,
        text: `${last.short} is not used for trends or projections: reported ${low.map((x) => `${x.k} (${fmt(Math.round(1000 * x.drop) / 10)}% lower)`).join(', ')} are well below the average of the previous four quarters${comp != null ? ` while HMIS 105 reporting completeness is ${fmt(comp)}%` : ''}. ${last.months[0] >= EREG_START ? 'Facilities began using e-registers in July 2026; the fall most likely reflects incomplete capture during the transition rather than a real fall in service use' : 'This usually means late data entry or a change in reporting tools rather than a real fall in service use'} — verify before interpreting.`,
    }
}

export function buildReportFacts({ eng, ds, M, P, CUR, CMP, u, rf, rfUnit, keys, flagCounts }: In): Record<string, string[]> {
    const F: Record<string, string[]> = { summary: [], trends: [], equity: [], outcomes: [], mpdsr: [], linkages: [], dq: [], forecast: [] }
    const name = ds.units[u].name
    const s = eng.scorecard(u, CUR)
    const cmpOk = CMP && !CMP.missing
    // ---- summary (headline indicators for the selected period)
    for (const k of keys || ['anc1', 'anc4', 'anc8', 'ipt3', 'teen', 'inst_del', 'cs', 'kmc', 'resus', 'pmr', 'fsbr', 'mmr', 'epi:BCG', 'epi:DPT3', 'epi:MR1']) {
        const v = eng.valueOf(u, k, CUR)
        if (v == null) continue
        const pv = cmpOk ? eng.valueOf(u, k, CMP) : null
        F.summary.push(`${eng.kLabel(k)}, ${name}, ${CUR.label}: ${val(eng, k, v)} — ${colour[eng.bandOf(k, v)]} against the ${tlabel(eng, k)}${pv != null ? `; ${CMP!.label}: ${val(eng, k, pv)}` : ''}.`)
    }
    // ---- trends + forecast
    const allPers = trendPeriods(M, P, 'q').filter((p) => p.months.length === 3)
    const flag = flaggedLastQuarter(eng, u, allPers, flagCounts)
    const pers = flag ? allPers.slice(0, -1) : allPers
    if (flag) {
        F.trends.push(flag.text)
        F.dq.push(flag.text)
    }
    for (const k of keys || TREND_KEYS) {
        const t = trendFact(eng, u, k, pers)
        if (!t) continue
        F.trends.push(t.text.replace(/ Indicative projection.*$/, ''))
        if (t.proj) F.forecast.push(t.proj)
    }
    // ---- equity across sub-units
    const kids = ds.units[u].children.filter((c) => ds.units[c])
    if (kids.length > 1) {
        const noun = ds.units[u].level === 1 ? 'regions' : ds.units[u].level === 2 ? 'districts/cities' : 'sub-units'
        for (const k of keys || ['anc1', 'anc4', 'ipt3', 'teen', 'inst_del', 'cs', 'pmr', 'fsbr', 'mmr', 'epi:DPT3', 'epi:MR1']) {
            const rows = kids.map((c) => ({ c, v: eng.valueOf(c, k, CUR) })).filter((r): r is { c: string; v: number } => r.v != null)
            if (rows.length < 2) continue
            const band = (b: string) => rows.filter((r) => eng.bandOf(k, r.v) === b).length
            const ok = rows.filter((r) => eng.bandOf(k, r.v) !== 'B')
            const sorted = ok.slice().sort((a, b) => rankKey(eng, k, a.v) - rankKey(eng, k, b.v))
            const nm = (r: { c: string; v: number }) => `${shortName(ds.units[r.c].name)} ${val(eng, k, r.v)}`
            F.equity.push(`${eng.kLabel(k)} across ${rows.length} ${noun}: ${band('G')} green, ${band('Y')} yellow, ${band('R')} red${band('B') ? `, ${band('B')} above 100%` : ''}. Best: ${sorted.slice(0, 3).map(nm).join(', ')}. Weakest: ${sorted.slice(-3).reverse().map(nm).join(', ')}.`)
        }
        const redKeys = keys || ['anc1', 'anc4', 'ipt3', 'inst_del', 'pmr', 'fsbr', 'epi:DPT3', 'epi:MR1']
        const redCount = kids.map((c) => ({ c, n: redKeys.filter((k) => eng.bandOf(k, eng.valueOf(c, k, CUR)) === 'R').length })).sort((a, b) => b.n - a.n)
        if (redCount[0]?.n) F.equity.push(`${noun.charAt(0).toUpperCase() + noun.slice(1)} with the most red results among ${redKeys.length} key indicators: ${redCount.slice(0, 4).filter((x) => x.n).map((x) => `${shortName(ds.units[x.c].name)} (${x.n} red)`).join(', ')}.`)
    }
    // ---- outcomes
    if (s) {
        const o = (k: 'pmr' | 'fsbr' | 'mmr', what: string) => {
            const c = s[k]
            const pv = cmpOk ? eng.valueOf(u, k, CMP) : null
            F.outcomes.push(`${eng.kLabel(k)}: ${val(eng, k, c[0])} (${fint(c[2])} ${what}; denominator ${fint(c[3])})${pv != null ? `; ${CMP!.label}: ${val(eng, k, pv)}` : ''}; ${tlabel(eng, k)}.`)
        }
        o('pmr', 'perinatal deaths')
        o('fsbr', 'fresh stillbirths')
        o('mmr', 'maternal deaths')
        const a = eng.agg(u, CUR).s
        // counts from a failed HMIS batch are unknown: the statement is withheld (never "0 deaths")
        if (!eng.gapIn('agg', CUR)) F.outcomes.push(`Reported deaths in ${CUR.label}: ${fint(a.fsb || 0)} fresh stillbirths, ${fint(a.msb || 0)} macerated stillbirths, ${fint(a.nd || 0)} early neonatal deaths, ${fint(a.md || 0)} maternal deaths.`)
    }
    // ---- MPDSR process (aggregate)
    // MPDSR is analysed at district level: for a facility, process counts, review findings and their links all use the
    // facility's district, and are labelled as such - never presented as the facility's own results.
    const mpU = rfUnit && ds.units[rfUnit] ? rfUnit : u
    if (mpU !== u) {
        const note = `MPDSR figures in this section are for ${ds.units[mpU].name}, the district of ${name}: MPDSR is analysed at district level, so these are not results of ${name} itself.`
        F.mpdsr.push(note)
        F.linkages.push(`${note} Links below compare ${ds.units[mpU].name} indicators with ${ds.units[mpU].name} reviews.`)
    }
    const ag = eng.agg(mpU, CUR)
    const mp = ag.mp
    const unavailable = unavFor(eng, ds, CUR)
    // process facts only for measures that could be read; missing ones are stated as not available (never 0)
    for (const kind of ['per', 'mat'] as const) {
        const p = processRow(ag.s, mp, kind, unavailable)
        if (!Number.isFinite(p.reported)) {
            F.mpdsr.push(`${kind === 'per' ? 'Perinatal' : 'Maternal'} death reporting and dependent rates are unavailable because a selected HMIS batch failed to load.`)
            continue
        }
        const rep = p.reported
        if (!rep) continue
        const q = pcts(p)
        const part = (ok: boolean, n: number, v: number | null, what: string) => (ok && v != null ? `${what} ${fint(n)} (${fmt(v)}%)` : `${what}: not available`)
        F.mpdsr.push(`${kind === 'per' ? 'Perinatal' : 'Maternal'} deaths reported ${fint(rep)}; ${part(p.notifLoaded, p.notified, q.notified, 'notifications completed')}; ${part(p.notifTimed, p.notifOnTime, q.notifOnTime, 'notified within 1 day')}; ${part(p.reviewLoaded, p.reviewed, q.reviewed, 'reviews completed')}; ${part(p.reviewTimed, p.reviewOnTime, q.reviewOnTime, 'reviewed within 7 days')} (target ${kind === 'per' ? '90%' : '100%'}).`)
    }
    // ---- MPDSR review findings + linkages to aggregate indicators
    const PF = rf?.perinatal
    const MF = rf?.maternal
    const v = (k: string) => eng.valueOf(mpU, k, CUR)
    if (PF && PF.n >= 5) {
        PF.types.filter((t) => t.type !== 'Type not recorded' && t.n >= 5).forEach((t) => F.mpdsr.push(`Completed ${t.type.toLowerCase()} reviews: ${fint(t.n)}. Probable causes: ${t.causes.slice(0, 5).map((c) => `${c.label} ${ofTxt(c.n, t.n)}`).join('; ')}; no probable cause recorded ${ofTxt(t.noCause, t.n)}.`))
        const fr = PF.freshSB.fhPresent + PF.freshSB.fhAbsent
        if (fr) F.mpdsr.push(`Fresh stillbirths with fetal heart present on admission (alive on arrival, died in labour): ${ofTxt(PF.freshSB.fhPresent, fr)} of those with the fetal heart recorded.`)
        const lbw = shareOf(PF.byType.weight, (l) => !l.startsWith('≥'), ['Neonatal Death'])
        if (lbw.d) F.mpdsr.push(`Neonatal deaths with low birth weight (under 2,500 g): ${ofTxt(lbw.n, lbw.d)} of those with a weight; preterm (under 37 weeks): ${(() => { const p = shareOf(PF.byType.gestation, (l) => /preterm/.test(l), ['Neonatal Death']); return ofTxt(p.n, p.d) })()}.`)
        const age = PF.neoAge.filter((b) => !isNR(b.label))
        const ar = age.reduce((a, b) => a + b.n, 0)
        if (ar) F.mpdsr.push(`Neonatal deaths within 24 hours of birth: ${ofTxt(age.find((b) => b.label.startsWith('Within'))?.n || 0, ar)} of those with a recorded age.`)
        const dr = PF.decision.reduce((a, b) => a + b.n, 0)
        if (dr) F.mpdsr.push(`Decision-to-delivery interval for caesarean / instrumental births: ${PF.decision.map((d) => `${d.label} ${ofTxt(d.n, dr)}`).join('; ')}.`)
        const pg = shareOf(PF.byType.partograph, (l) => l === 'No')
        if (pg.d) F.mpdsr.push(`Partograph not used in ${ofTxt(pg.n, pg.d)} perinatal reviews with a yes/no answer.`)
        if (PF.neonatal.resusRecorded) F.mpdsr.push(`Resuscitation done for ${ofTxt(PF.neonatal.resus, PF.neonatal.resusRecorded)} neonatal deaths with an answer.`)
        F.mpdsr.push(`Perinatal avoidable factors: at least one in ${ofTxt(PF.avoidAny, PF.n)}; Delay 1 ${ofTxt(PF.delayAny[0], PF.n)}; Delay 2 ${ofTxt(PF.delayAny[1], PF.n)}; Delay 3 ${ofTxt(PF.delayAny[2], PF.n)}. Most frequent: ${PF.avoidable.filter((a) => a.delay).slice(0, 4).map((a) => `${a.label} ${fint(a.n)}`).join('; ')}.`)
        const fa = facList(PF.facilities, (f) => f.asph, (f) => f.neo)
        if (fa) F.mpdsr.push(`Birth asphyxia among neonatal deaths, by facility: ${fa}.`)
        const ff = facList(PF.facilities, (f) => f.fhPresent, (f) => f.fhRecorded)
        if (ff) F.mpdsr.push(`Fresh stillbirths with a heartbeat on admission, by facility: ${ff}.`)
        const fp = facList(PF.facilities, (f) => f.pgNo, (f) => f.pgRecorded)
        if (fp) F.mpdsr.push(`Partograph not used, by facility: ${fp}.`)
        const fd = facList(PF.facilities, (f) => f.decLate, (f) => f.decRecorded)
        if (fd) F.mpdsr.push(`Decision-to-delivery over 1 hour, by facility: ${fd}.`)
        if (PF.anc.recorded) F.mpdsr.push(`Mothers of perinatal deaths: attended ANC ${ofTxt(PF.anc.attended, PF.anc.recorded)}; 4 or more ANC visits ${ofTxt(PF.anc.visits4, PF.anc.visitsRecorded)}.`)
        // linkages
        const fsbr = v('fsbr')
        if (fsbr != null && fr) F.linkages.push(`Link — fresh stillbirth rate ${fmt(fsbr)} per 1,000 deliveries (aggregate) and, in the reviews, ${ofTxt(PF.freshSB.fhPresent, fr)} fresh stillbirths had a heartbeat on admission (the baby was alive on arrival at the facility).`)
        const kmc = v('kmc')
        if (kmc != null && lbw.d) F.linkages.push(`Link — KMC coverage of low-birth-weight babies ${fmt(kmc)}% (aggregate) while low birth weight is present in ${ofTxt(lbw.n, lbw.d)} neonatal deaths reviewed.`)
        const resus = v('resus')
        if (resus != null && PF.neonatal.resusRecorded) F.linkages.push(`Link — newborn resuscitation indicator ${fmt(resus)}% (aggregate) and resuscitation recorded for ${ofTxt(PF.neonatal.resus, PF.neonatal.resusRecorded)} neonatal deaths reviewed${(() => { const neo = PF.types.find((t) => t.type === 'Neonatal Death'); const c = neo?.causes.filter((x) => !/^Other|^Unknown/.test(x.label))[0]; return neo && c ? `; the most frequently recorded cause of neonatal death in these reviews is ${c.label.toLowerCase()} (${ofTxt(c.n, neo.n)})` : '' })()}.`)
        const cs = v('cs')
        if (cs != null && dr) F.linkages.push(`Link — caesarean section rate ${fmt(cs)}% (aggregate) and decision-to-delivery interval more than 1 hour in ${ofTxt(PF.decision.find((d) => d.label.startsWith('More'))?.n || 0, dr)} reviewed births with the interval recorded.`)
        const anc4 = v('anc4')
        if (anc4 != null && PF.anc.visitsRecorded) F.linkages.push(`Link — ANC4 coverage ${fmt(anc4)}% (aggregate) and ${ofTxt(PF.anc.visits4, PF.anc.visitsRecorded)} mothers of reviewed perinatal deaths had 4 or more ANC visits.`)
        const inst = v('inst_del')
        const fac = shareOf(PF.byType.place, (l) => l === 'Health Facility')
        if (inst != null && fac.d) F.linkages.push(`Link — institutional delivery coverage ${fmt(inst)}% (aggregate) and ${ofTxt(fac.n, fac.d)} reviewed perinatal deaths were born in a health facility (reviews are facility-based, so community deaths are under-represented).`)
    }
    if (MF && MF.n >= 5) {
        F.mpdsr.push(`Completed maternal death reviews: ${fint(MF.n)}. Cause groups: ${MF.groups.slice(0, 6).map((g) => `${g.label} ${ofTxt(g.n, MF.n)}`).join('; ')}. No structured cause: ${ofTxt(MF.n - MF.documented, MF.n)}.`)
        const mfac = MF.facilities.filter((f) => okN(f.n)).sort((x, y) => y.n - x.n).slice(0, 4)
        if (mfac.length) F.mpdsr.push(`Maternal deaths reviewed by facility: ${mfac.map((f) => `${f.name} ${fint(f.n)} (haemorrhage ${fint(f.haem)}, hypertensive ${fint(f.hdp)}, sepsis ${fint(f.sepsis)}, died within 24 hours ${fint(f.lt24)})`).join('; ')}.`)
        F.mpdsr.push(`Most frequent specific maternal causes: ${MF.causeDetail.slice(0, 6).map((c) => `${c.label} ${fint(c.n)}`).join('; ')}.`)
        const nd = MF.n - MF.stay.unknown
        if (nd) F.mpdsr.push(`Maternal deaths within 24 hours of arrival: ${ofTxt(MF.stay.lt24, nd)} of those with a recorded stay; referred from another facility ${ofTxt(MF.referred, MF.referredRecorded)}.`)
        const t = MF.targeted
        if (okN(t.hdp)) F.mpdsr.push(`Pre-eclampsia / eclampsia / HELLP deaths with an anticonvulsant recorded: ${ofTxt(t.hdpAnticonv, t.hdp)}.`)
        if (okN(t.pph)) F.mpdsr.push(`Postpartum haemorrhage deaths with uterotonics recorded: ${ofTxt(t.pphUterotonic, t.pph)}.`)
        if (okN(t.haem)) F.mpdsr.push(`Haemorrhage deaths transfused: ${ofTxt(t.haemTransfused, t.haem)}.`)
        F.mpdsr.push(`Maternal avoidable factors: at least one in ${ofTxt(MF.anyFactor, MF.n)}; Delay 1 ${ofTxt(MF.delayAny[0], MF.n)}; Delay 2 ${ofTxt(MF.delayAny[1], MF.n)}; Delay 3 ${ofTxt(MF.delayAny[2], MF.n)}. Most frequent: ${MF.delays.slice(0, 4).map((a) => `${a.label} ${fint(a.n)}`).join('; ')}.`)
        const mmr = v('mmr')
        const ipt3 = v('ipt3')
        if (mmr != null) F.linkages.push(`Link — maternal mortality ratio ${fmt(mmr)} per 100,000 live births (aggregate) while the reviews show ${ofTxt(MF.stay.lt24, MF.n - MF.stay.unknown)} women died within 24 hours of arrival and ${ofTxt(MF.referred, MF.referredRecorded)} were referred from another facility; delay to reach care is recorded in ${ofTxt(MF.delayAny[1], MF.n)} reviews.`)
        const mal = MF.groups.find((g) => g.label === 'Malaria')
        if (ipt3 != null && mal) F.linkages.push(`Link — IPTp3 coverage ${fmt(ipt3)}% (aggregate) and malaria recorded as a cause in ${ofTxt(mal.n, MF.n)} maternal death reviews.`)
        const reported = processRow(ag.s, mp, 'mat', unavailable).reported
        if (Number.isFinite(reported) && reported > 0) F.linkages.push(`Link — ${fint(reported)} maternal deaths reported in HMIS 105 versus ${fint(MF.n)} completed maternal death reviews dated in the period.`)
    }
    // ---- data quality
    const R = eng.repFor(u, CUR)
    if (R.r105.exp) F.dq.push(`HMIS 105 reporting completeness ${fmt(pc(R.r105.act, R.r105.exp))}% (${fint(R.r105.act)} of ${fint(R.r105.exp)} expected reports); on time ${fmt(pc(R.r105.ont, R.r105.exp))}%.`)
    if (R.r108.exp) F.dq.push(`HMIS 108 reporting completeness ${fmt(pc(R.r108.act, R.r108.exp))}%.`)
    const ol = eng.outliersIn(u, CUR, true)
    if (ol.length) F.dq.push(`${fint(ol.length)} suspected outliers or unexpected zeros in monthly values (${fint(ol.filter((o) => o.type === 'extreme').length)} extreme, ${fint(ol.filter((o) => o.type === 'zero').length)} unexpected zeros); most affected data elements: ${[...new Set(ol.map((o) => o.label))].slice(0, 4).join(', ')}.`)
    const over = kids.length > 1 ? ['anc_tri1', 'cs', 'kmc', 'resus'].map((k) => ({ k, n: kids.filter((c) => eng.bandOf(k, eng.valueOf(c, k, CUR)) === 'B').length })).filter((x) => x.n) : []
    if (over.length) F.dq.push(`Service ratios above 100% (count above its own denominator - register check; population-based coverage above 100% is not a flag): ${over.map((x) => `${eng.kLabel(x.k)} in ${x.n} sub-units`).join('; ')}.`)
    const negN = (mp.per_notif_neg || 0) + (mp.per_review_neg || 0) + (mp.mat_notif_neg || 0) + (mp.mat_review_neg || 0)
    if (negN) F.dq.push(`${fint(negN)} MPDSR notification or review records are dated before the death itself (impossible dates).`)
    if (PF && PF.n >= 5) F.dq.push(`Perinatal reviews: no probable cause recorded in ${ofTxt(PF.types.reduce((a, t) => a + t.noCause, 0), PF.n)}; agreed actions written in ${ofTxt(PF.docs.actions, PF.n)}; fetal heart not recorded for ${fint(PF.freshSB.fhUnknown)} fresh stillbirths.`)
    if (MF && MF.n >= 5) F.dq.push(`Maternal reviews: no structured cause in ${ofTxt(MF.n - MF.documented, MF.n)}; facility stay not recorded in ${fint(MF.stay.unknown)}.`)
    if (CUR.partial) F.dq.push('The selected period is partial: the latest months are still receiving late reports.')
    const gaps = (ds.loadGaps || []).filter((g) => g.months.some((m) => CUR.months.includes(m)))
    if (gaps.length) F.dq.unshift(`Some ${[...new Set(gaps.map((g) => (g.source === 'agg' ? 'HMIS 105/108' : g.source === 'epi' ? 'immunisation' : 'reporting-completeness')))].join(' and ')} data for ${CUR.label} could not be loaded from eHMIS; the figures that depend on them are withheld rather than shown as zero.`)
    // MPDSR statements whose own denominator is below SMALL_N are withheld (also in links and data quality)
    F.mpdsr = suppressSmall(F.mpdsr)
    F.linkages = suppressSmall(F.linkages)
    F.dq = F.dq.filter((f) => !smallShare(f))
    return F
}
