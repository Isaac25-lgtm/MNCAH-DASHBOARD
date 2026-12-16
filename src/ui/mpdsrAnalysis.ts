// MPDSR deep-dive analysis: derived tables and plain-language findings from the review-form summaries.
// Shared by the MPDSR page and the Word / PowerPoint / Excel exports so both always show the same numbers.
import { r1 } from '../engine/engine'
import { trendPeriods, type PeriodSets } from '../engine/periods'
import type { Period } from '../engine/types'
import { NR, type Avoid, type Bar, type MaternalFindings, type PerinatalFindings, type XTab } from '../data/reviews'
import { fint, fmt } from './format'

/** The unit MPDSR figures describe: the selected unit itself, including a facility once its facility-level MPDSR counts
 *  have loaded; otherwise (counts not available) the facility's district. */
export function mpdsrUnit(ds: { units: Record<string, { level: number; parent: string | null }>; agg: Record<string, unknown>; mpdsrFacOk?: Record<string, boolean> }, u: string): string {
    const x = ds.units[u]
    if (!x || x.level !== 6) return u
    return x.parent && ds.mpdsrFacOk?.[x.parent] && ds.agg[u] ? u : x.parent!
}

export const pc = (a: number, b: number) => (b ? r1((100 * a) / b) : null)
/** Small-number rule (OD-36 proposal): any MPDSR figure whose denominator is below SMALL completed reviews is withheld
 *  everywhere - screen, exports and AI facts. Facility rows below SMALL are pooled into one "other facilities" row. */
export const SMALL_N = 5
/** Quarters shown for MPDSR process trends - the same on screen and in exports: the latest four COMPLETE quarters of
 *  loaded data (owner request: a rolling last-4-quarters view, e.g. Oct–Dec 2025 to Jul–Sep 2026). */
export function mpdsrQuarters(M: string[], P: PeriodSets, _CUR?: Period) {
    return trendPeriods(M, P, 'q')
        .filter((p) => p.months.length === 3 && p.months.every((m) => M.includes(m)))
        .slice(-4)
}
export const okN = (d: number) => d >= SMALL_N
export const reviewShareCells = (count: number, recorded: number): [number | null, number | null, number | null] =>
    okN(recorded) ? [count, recorded, pc(count, recorded)] : [null, null, null]

export const reviewStatistic = (value: number | null, recorded: number): number | null =>
    okN(recorded) ? value : null
/** A statement quoting a share whose own denominator is below SMALL_N ("1 of 1 (100.0%)", "2/3, 66.7%") would point to
 *  individual deaths: it is withheld everywhere (screen findings, report facts, exports, AI evidence). */
export function smallShare(t: string): boolean {
    for (const m of t.matchAll(/(\d[\d,]*) of (\d[\d,]*)\b/g)) if (+m[2].replace(/,/g, '') < SMALL_N) return true
    for (const m of t.matchAll(/\b(\d[\d,]*)\/(\d[\d,]*), [\d.—-]+%/g)) if (+m[2].replace(/,/g, '') < SMALL_N) return true
    return false
}
export const suppressSmall = (items: string[]) => items.filter((t) => !smallShare(t))
/** "Facility A 12/40 (30.0%); Facility B ..." - the facilities with the most cases, among those whose denominator is >= SMALL_N. */
export function facList<T extends { name: string }>(rows: T[], num: (f: T) => number, den: (f: T) => number, k = 3, byRate = false): string {
    return rows
        .filter((f) => den(f) >= SMALL_N && num(f) > 0)
        .sort((a, b) => (byRate ? num(b) / den(b) - num(a) / den(a) : num(b) - num(a) || num(b) / den(b) - num(a) / den(a)))
        .slice(0, k)
        .map((f) => `${f.name} ${fint(num(f))}/${fint(den(f))} (${fmt(pc(num(f), den(f)))}%)`)
        .join('; ')
}
export function poolFacilities<T extends { name: string; n: number }>(rows: T[]): T[] {
    const big = rows.filter((r) => r.n >= SMALL_N)
    const small = rows.filter((r) => r.n < SMALL_N)
    if (!small.length) return big
    const pooled: any = { name: `Other facilities (${small.length}, each with fewer than ${SMALL_N} reviews)` }
    for (const r of small) for (const [k, v] of Object.entries(r)) if (typeof v === 'number') pooled[k] = (pooled[k] || 0) + v
    return okN(pooled.n) ? [...big, pooled as T] : big
}
export const ofTxt = (a: number, b: number) => `${fint(a)} of ${fint(b)} (${fmt(pc(a, b))}%)`
export const ofIn = (a: number, b: number) => `${fint(a)}/${fint(b)}, ${fmt(pc(a, b))}%`
const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
export const isNR = (l: string) => l === NR || l === 'Unknown' || /^Implausible|check\)$/.test(l) || l === "Don't Know"
export const TYPE_SHORT: Record<string, string> = { 'Neonatal Death': 'neonatal deaths', 'Fresh Still Birth': 'fresh stillbirths', 'Macerated still Birth': 'macerated stillbirths', 'Type not recorded': 'type not recorded' }
const NEO = 'Neonatal Death'
const FSB = 'Fresh Still Birth'

/** Share of rows matching `pick` among rows with a usable value (not recorded / implausible excluded). */
export function shareOf(x: XTab, pick: (l: string) => boolean, cols?: string[]) {
    const cs = cols ?? x.cols
    let n = 0
    let d = 0
    for (const r of x.rows) {
        if (isNR(r.label)) continue
        const v = cs.reduce((a, c) => a + (r.n[c] || 0), 0)
        d += v
        if (pick(r.label)) n += v
    }
    return { n, d }
}
export const totals = (x: XTab): Bar[] => x.rows.map((r) => ({ label: r.label, n: r.total }))

/** Probable cause x type of death, with a "No probable cause recorded" row. */
export function causeXTab(PF: PerinatalFindings) {
    const cols = PF.types.map((t) => t.type)
    const colN = Object.fromEntries(PF.types.map((t) => [t.type, t.n]))
    const tot: Record<string, number> = {}
    PF.types.forEach((t) => t.causes.forEach((c) => (tot[c.label] = (tot[c.label] || 0) + c.n)))
    const tail = ['Other (free text)', 'Unknown']
    const labels = Object.keys(tot).sort((a, b) => (tail.includes(a) ? 1 : 0) - (tail.includes(b) ? 1 : 0) || tot[b] - tot[a])
    const rows = labels.map((label) => ({ label: label === 'Unknown' ? 'Unknown (ticked on the form)' : label, n: Object.fromEntries(PF.types.map((t) => [t.type, t.causes.find((c) => c.label === label)?.n || 0])), total: tot[label] }))
    rows.push({ label: 'No probable cause recorded', n: Object.fromEntries(PF.types.map((t) => [t.type, t.noCause])), total: PF.types.reduce((a, t) => a + t.noCause, 0), strong: true } as any)
    return { cols, colN, rows }
}

export const DELAY_LABEL: Record<number, string> = { 1: 'Delay 1 — deciding to seek care', 2: 'Delay 2 — reaching care', 3: 'Delay 3 — receiving adequate care at the facility', 0: 'Other avoidable factors' }
export const LEVEL_LABEL: Record<string, string> = { community: 'woman / family / community', system: 'health system', worker: 'health worker', other: '' }
/** Avoidable factors as rows grouped under Delay 1 / 2 / 3 (group row = reviews with at least one factor of that delay). */
export function avoidRows(list: Avoid[], delayAny: [number, number, number]) {
    const out: { label: string; n: number; strong?: boolean; indent?: boolean; note?: string }[] = []
    for (const d of [1, 2, 3, 0] as const) {
        const items = list.filter((x) => x.delay === d && x.n > 0)
        if (!items.length && d === 0) continue
        out.push({ label: DELAY_LABEL[d], n: d ? delayAny[d - 1] : items.reduce((a, b) => a + b.n, 0), strong: true })
        items.forEach((x) => out.push({ label: x.label, n: x.n, indent: true, note: LEVEL_LABEL[x.level] ? `(${LEVEL_LABEL[x.level]})` : undefined }))
    }
    return out
}

/** Maternal cause groups, each followed by every specific cause ticked under it. */
export function maternalCauseRows(MF: MaternalFindings) {
    const out: { label: string; n: number; strong?: boolean; indent?: boolean; note?: string }[] = []
    for (const g of MF.groups) {
        out.push({ label: g.label, n: g.n, strong: true })
        MF.causeDetail
            .filter((c) => c.groups.includes(g.label))
            .forEach((c) => out.push({ label: c.label, n: c.n, indent: true, note: c.groups.length > 1 ? `(also counted under ${c.groups.filter((x) => x !== g.label).join(', ')})` : undefined }))
    }
    out.push({ label: 'No structured cause recorded', n: MF.n - MF.documented, strong: true })
    return out
}

// ------------------------------------------------------------------ findings (plain language)
export function perinatalCauseFindings(PF: PerinatalFindings, name: string, facMin: number): string[] {
    const out: string[] = []
    const neo = PF.types.find((t) => t.type === NEO)
    if (neo && neo.n >= 5 && neo.causes[0]) {
        const c = neo.causes.filter((x) => !/^Other|^Unknown/.test(x.label))
        out.push(`**Neonatal deaths in ${name} (${fint(neo.n)} reviewed):** the leading recorded cause is ${lc(c[0]?.label || neo.causes[0].label)} (${ofIn(c[0]?.n || neo.causes[0].n, neo.n)})${c[1] ? `, followed by ${lc(c[1].label)} (${fmt(pc(c[1].n, neo.n))}%)` : ''}${c[2] ? ` and ${lc(c[2].label)} (${fmt(pc(c[2].n, neo.n))}%)` : ''}.${/asphyx|prematur|preterm/i.test(c[0]?.label || '') ? ' This cause concerns care during labour, at birth and in the newborn unit.' : ''}`)
    }
    const neoFac = facList(PF.facilities, (f) => f.neo, (f) => f.n)
    if (neoFac) out.push(`**Where the neonatal deaths were reviewed:** ${neoFac} (neonatal deaths of all completed reviews at the facility).`)
    const asphFac = facList(PF.facilities, (f) => f.asph, (f) => f.neo)
    if (asphFac) out.push(`**Birth asphyxia among neonatal deaths, by facility:** ${asphFac}.`)
    const premFac = facList(PF.facilities, (f) => f.prem, (f) => f.neo)
    if (premFac) out.push(`**Prematurity complications among neonatal deaths, by facility:** ${premFac}.`)
    const fsb = PF.types.find((t) => t.type === FSB)
    if (fsb && fsb.n >= 5) {
        const a = fsb.causes.find((c) => c.label === 'Birth asphyxia')
        out.push(`**Fresh stillbirths (${fint(fsb.n)}):** ${a ? `birth asphyxia is recorded in ${ofTxt(a.n, fsb.n)}; ` : ''}no probable cause in ${ofTxt(fsb.noCause, fsb.n)}. Fresh stillbirths are deaths during labour — the most preventable group.`)
    }
    const sb = PF.types.filter((t) => /still/i.test(t.type) && t.n >= 5)
    if (sb.length) {
        const parts = sb.map((t) => {
            const o = t.causes.find((c) => c.label.startsWith('Other'))
            const u = t.causes.find((c) => c.label === 'Unknown')
            return `${TYPE_SHORT[t.type]}: "Other" ${fmt(pc(o?.n || 0, t.n))}%, "Unknown" ${fmt(pc(u?.n || 0, t.n))}%, nothing recorded ${fmt(pc(t.noCause, t.n))}%`
        })
        out.push(`**Cause is poorly classified for stillbirths** — ${parts.join('; ')}. The form offers few stillbirth-specific causes; agreeing a coding rule (for example ICD-PM groups) would make these reviews far more useful.`)
    }
    const q = PF.quarters.filter((x) => x.n >= 5)
    if (q.length > 1) {
        const a = pc(q[0].noCause, q[0].n)!
        const b = pc(q[q.length - 1].noCause, q[q.length - 1].n)!
        out.push(`**Reviews with no probable cause ${b > a ? 'rose' : b < a ? 'fell' : 'stayed'}** from ${fmt(a)}% (${q[0].label}) to ${fmt(b)}% (${q[q.length - 1].label}).`)
    }
    const big = PF.facilities.filter((f) => f.n >= facMin)
    const worst = big.slice().sort((x, y) => y.noCause / y.n - x.noCause / x.n)[0]
    if (worst && (pc(worst.noCause, worst.n) ?? 0) >= 40) out.push(`**Facility follow-up:** ${worst.name} recorded no probable cause in ${ofTxt(worst.noCause, worst.n)} completed reviews.`)
    return out
}

export function perinatalBabyFindings(PF: PerinatalFindings): string[] {
    const out: string[] = []
    const X = PF.byType
    const lbwN = shareOf(X.weight, (l) => !l.startsWith('≥'), [NEO])
    const ptN = shareOf(X.gestation, (l) => /preterm/.test(l), [NEO])
    if (lbwN.d >= 5) out.push(`**${lbwN.n * 2 > lbwN.d ? 'Most neonatal deaths were small babies' : 'Birth weight and gestation of neonatal deaths'}:** ${ofTxt(lbwN.n, lbwN.d)} neonatal deaths with a recorded weight were low birth weight (under 2,500 g)${ptN.d >= 5 ? `, and ${ofTxt(ptN.n, ptN.d)} with a recorded gestation were preterm (under 37 weeks)` : ''}.${lbwN.n * 2 > lbwN.d ? ' Small babies need Kangaroo Mother Care, thermal care, feeding support and newborn-unit capacity.' : ''}`)
    const vl = shareOf(X.weight, (l) => /extremely|very/.test(l), [NEO])
    if (vl.d >= 5 && vl.n) out.push(`${ofTxt(vl.n, vl.d)} neonatal deaths were under 1,500 g (very or extremely low birth weight), a group that needs level-2 newborn care (CPAP, KMC, IV fluids).`)
    const sbTerm = shareOf(X.weight, (l) => l.startsWith('≥'), [FSB])
    if (sbTerm.d >= 5) out.push(`**${ofTxt(sbTerm.n, sbTerm.d)} fresh stillbirths weighed 2,500 g or more** — mostly term babies who were alive when labour began; these are the deaths best prevented by good intrapartum monitoring.`)
    const recorded = PF.neoAge.filter((b) => !isNR(b.label)).reduce((a, b) => a + b.n, 0)
    const d0 = PF.neoAge.find((b) => b.label.startsWith('Within'))?.n || 0
    const d1 = PF.neoAge.find((b) => b.label.startsWith('1–6'))?.n || 0
    if (recorded >= 5) out.push(`**Timing of neonatal deaths:** ${ofTxt(d0, recorded)} with a recorded age died within 24 hours of birth and ${ofTxt(d0 + d1, recorded)} within the first week — the period covered by care at birth and in the newborn unit.`)
    const cs = shareOf(X.mode, (l) => l === 'Caesarean section')
    if (cs.d >= 5) out.push(`${ofTxt(cs.n, cs.d)} reviewed perinatal deaths with a recorded mode of delivery were born by caesarean section${shareOf(X.mode, (l) => l === 'Caesarean section', [FSB]).d >= 5 ? ` (fresh stillbirths: ${fmt(pc(shareOf(X.mode, (l) => l === 'Caesarean section', [FSB]).n, shareOf(X.mode, (l) => l === 'Caesarean section', [FSB]).d))}%)` : ''} — a high share often reflects late referral and late decisions rather than the operation itself.`)
    const out_fac = shareOf(X.place, (l) => l !== 'Health Facility')
    if (out_fac.d >= 5 && out_fac.n) out.push(`${ofTxt(out_fac.n, out_fac.d)} were born outside a health facility (home, traditional birth attendant or in transit).`)
    const mult = shareOf(X.pregType, (l) => l === 'Multiple')
    if (mult.d >= 5 && mult.n) out.push(`${ofTxt(mult.n, mult.d)} came from multiple pregnancies.`)
    return out
}

export function perinatalCareFindings(PF: PerinatalFindings): string[] {
    const out: string[] = []
    const f = PF.freshSB
    const fr = f.fhPresent + f.fhAbsent
    if (fr >= 5) out.push(`**${ofTxt(f.fhPresent, fr)} fresh stillbirths with a recorded fetal heart had a heartbeat on admission** — the baby was alive on arrival and died during labour in the facility. Each one is a potentially avoidable intrapartum death${f.fhUnknown ? ` (${fint(f.fhUnknown)} not recorded)` : ''}.`)
    const pg = shareOf(PF.byType.partograph, (l) => l === 'No', [FSB, NEO].filter((c) => PF.byType.partograph.cols.includes(c)))
    if (pg.d >= 5) out.push(`**The partograph was not used in ${ofTxt(pg.n, pg.d)}** fresh-stillbirth and neonatal-death reviews where use was recorded as yes or no${PF.partographCorrect.recorded >= 5 ? `; where it was used, it was filled correctly in ${ofTxt(PF.partographCorrect.yes, PF.partographCorrect.recorded)}` : ''}.`)
    const dr = PF.decision.reduce((a, b) => a + b.n, 0)
    const late = PF.decision.find((b) => b.label.startsWith('More'))?.n || 0
    const ok = PF.decision.find((b) => b.label.startsWith('Less'))?.n || 0
    if (dr >= 5) out.push(`**Decision-to-delivery interval** (caesarean or instrumental births, ${fint(dr)} recorded): within 30 minutes in ${fmt(pc(ok, dr))}%, more than 1 hour in ${fmt(pc(late, dr))}%. Long intervals for emergency caesarean section are a theatre-readiness problem (staff, anaesthesia, consumables).`)
    if (PF.vaginalDespiteCS.recorded >= 5 && PF.vaginalDespiteCS.yes) out.push(`In ${ofTxt(PF.vaginalDespiteCS.yes, PF.vaginalDespiteCS.recorded)} reviews the baby was born vaginally even though a caesarean section had been decided — the operation did not happen in time.`)
    if (PF.neonatal.resusRecorded >= 5) {
        const bm = PF.resusActions.find((a) => a.label.startsWith('Bag'))?.n || 0
        out.push(`**Resuscitation:** recorded as done for ${ofTxt(PF.neonatal.resus, PF.neonatal.resusRecorded)} neonatal deaths with an answer${PF.resusDone >= 5 ? `; bag-and-mask ventilation is ticked in ${ofTxt(bm, PF.resusDone)} of all reviews where resuscitation was done` : ''}.`)
    }
    if (PF.admission.length && PF.neonatal.n >= 5) out.push(`**Main problems on admission of babies who later died:** ${PF.admission.slice(0, 3).map((a) => `${lc(a.label)} (${fmt(pc(a.n, PF.neonatal.n))}%)`).join(', ')} — % of all neonatal deaths reviewed.`)
    const fh = facList(PF.facilities, (f) => f.fhPresent, (f) => f.fhRecorded)
    if (fh) out.push(`**Fresh stillbirths with a heartbeat on admission, by facility:** ${fh} — intrapartum deaths inside these facilities; review labour monitoring there first.`)
    const pgF = facList(PF.facilities, (f) => f.pgNo, (f) => f.pgRecorded)
    if (pgF) out.push(`**Partograph not used, by facility:** ${pgF} (of reviews with a yes/no answer).`)
    const dec = facList(PF.facilities, (f) => f.decLate, (f) => f.decRecorded)
    if (dec) out.push(`**Decision-to-delivery over 1 hour, by facility:** ${dec} (of caesarean / instrumental births with the interval recorded).`)
    const lowRes = PF.facilities.filter((f) => f.resusRecorded >= SMALL_N).sort((x, y) => x.resus / x.resusRecorded - y.resus / y.resusRecorded).slice(0, 3)
    if (lowRes.length > 1) out.push(`**Lowest recorded resuscitation for neonatal deaths:** ${lowRes.map((f) => `${f.name} ${fint(f.resus)}/${fint(f.resusRecorded)} (${fmt(pc(f.resus, f.resusRecorded))}%)`).join('; ')}.`)
    return out
}

export function avoidFindings(list: Avoid[], delayAny: [number, number, number], levels: { community: number; system: number; worker: number }, n: number, any: number, who: string, facs?: { name: string; n: number; d3: number; d1?: number }[]): string[] {
    if (n < 5) return []
    const out = [`**At least one avoidable factor was recorded in ${ofTxt(any, n)} ${who}.** Delay 1 (deciding to seek care): ${fmt(pc(delayAny[0], n))}%; Delay 2 (reaching care): ${fmt(pc(delayAny[1], n))}%; Delay 3 (receiving adequate care): ${fmt(pc(delayAny[2], n))}%.`]
    const top = list.filter((x) => x.delay).slice(0, 3)
    if (top.length) out.push(`Most frequent factors: ${top.map((x) => `${lc(x.label)} (${fmt(pc(x.n, n))}%)`).join(', ')}.`)
    if (facs && facs.length) {
        const d3 = facList(facs, (f) => f.d3, (f) => f.n)
        if (d3) out.push(`**Delay 3 (care at the facility), by facility:** ${d3}.`)
        const d1 = facList(facs as any[], (f: any) => f.d1 ?? 0, (f: any) => f.n)
        if (d1) out.push(`**Delay 1 (seeking care), by facility of review:** ${d1}.`)
    }
    out.push(`By level: woman / family / community ${fmt(pc(levels.community, n))}%, health system ${fmt(pc(levels.system, n))}%, health worker ${fmt(pc(levels.worker, n))}% of reviews. ${levels.system + levels.worker > levels.community ? 'Facility-side factors are recorded more often than community factors — they are within the health system’s direct control.' : 'Community factors dominate: birth preparedness, danger-sign awareness, transport and referral links need attention.'}`)
    return out
}

export function perinatalMotherFindings(PF: PerinatalFindings): string[] {
    const out: string[] = []
    const ad = shareOf(PF.byType.motherAge, (l) => l.startsWith('Under 20'))
    if (ad.d >= 5) out.push(`**${ofTxt(ad.n, ad.d)} mothers with a recorded age were adolescents (under 20).**`)
    const gm = shareOf(PF.byType.parity, (l) => l.startsWith('5'))
    if (gm.d >= 5 && gm.n) out.push(`${ofTxt(gm.n, gm.d)} mothers were grand multiparas (5 or more previous births).`)
    if (PF.anc.recorded >= 5) out.push(`**ANC:** ${ofTxt(PF.anc.attended, PF.anc.recorded)} mothers attended antenatal care${PF.anc.visitsRecorded >= 5 ? `; ${ofTxt(PF.anc.visits4, PF.anc.visitsRecorded)} had 4 or more visits` : ''}. Most of these babies were in contact with the health system before birth — a missed opportunity for risk identification.`)
    if (PF.hiv.positive.recorded >= 5) out.push(`HIV positive: ${ofTxt(PF.hiv.positive.yes, PF.hiv.positive.recorded)} mothers with a result${PF.hiv.onArv.recorded ? ` (on ARVs: ${ofTxt(PF.hiv.onArv.yes, PF.hiv.onArv.recorded)})` : ''}; syphilis positive: ${PF.syphilis.positive.recorded ? ofTxt(PF.syphilis.positive.yes, PF.syphilis.positive.recorded) : 'not recorded'}.`)
    if (PF.knownConditions.length) out.push(`Most frequent conditions in pregnancy: ${PF.knownConditions.slice(0, 3).map((k) => `${lc(k.label)} (${fmt(pc(k.n, PF.n))}%)`).join(', ')}.`)
    const ref = shareOf(PF.byType.referred, (l) => l === 'Referred in')
    if (ref.d >= 5) out.push(`**${ofTxt(ref.n, ref.d)} babies were referred in**${PF.referredFrom[0] ? `, most often from a ${lc(PF.referredFrom[0].label)}` : ''} — referral pathways and pre-referral care matter.`)
    return out
}

export function maternalCauseFindings(MF: MaternalFindings, name: string): string[] {
    const out: string[] = []
    const top = MF.groups.filter((g) => g.label !== 'Unknown').slice(0, 3)
    if (top.length) out.push(`**Leading causes in ${name}:** ${top.map((g) => `${lc(g.label)} (${ofIn(g.n, MF.n)})`).join('; ')} of completed maternal death reviews.`)
    const spec = MF.causeDetail.filter((c) => c.code !== 'CD14').slice(0, 4)
    if (spec.length) out.push(`Most frequent specific causes: ${spec.map((c) => `${lc(c.label)} (${fint(c.n)})`).join(', ')}.`)
    const indirect = MF.groups.filter((g) => /Indirect|Malaria|anaemia/i.test(g.label)).reduce((a, g) => a + g.n, 0)
    if (indirect) out.push(`Indirect causes (malaria, severe anaemia, HIV and pre-existing disease) are recorded ${fint(indirect)} times — these deaths depend on general medical care, not only obstetric care.`)
    if (MF.n - MF.documented) out.push(`**${ofTxt(MF.n - MF.documented, MF.n)} completed reviews had no structured cause** — these cannot inform cause-specific action.`)
    const big = MF.facilities.filter((f) => f.n >= SMALL_N).sort((x, y) => y.n - x.n).slice(0, 4)
    if (big.length) out.push(`**Maternal deaths reviewed, by facility:** ${big.map((f) => `${f.name} ${fint(f.n)} (haemorrhage ${fint(f.haem)}, hypertensive ${fint(f.hdp)}, sepsis ${fint(f.sepsis)})`).join('; ')}.`)
    return out
}
/** Kept for the export of the original deck-style findings. */
export function maternalFindings(MF: MaternalFindings, mat: { reviewActive: number }, name: string): string[] {
    const out = maternalCauseFindings(MF, name)
    if (okN(MF.n)) out.push(`**Delay 1 or 2 recorded:** delay in seeking care or in reaching a facility was documented in ${ofTxt(MF.anyDelay12, MF.n)} completed reviews.`)
    const nd = MF.n - MF.stay.unknown
    if (okN(nd)) out.push(`**Time from arrival to death:** of ${fint(nd)} women with a recorded stay, ${ofTxt(MF.stay.lt24, nd)} died within 24 hours of arrival.`)
    if (mat.reviewActive) out.push(`${fint(mat.reviewActive)} maternal death review${mat.reviewActive === 1 ? ' is' : 's are'} still active and not completed.`)
    return out
}

export function maternalTimingFindings(MF: MaternalFindings): string[] {
    const out: string[] = []
    const o = MF.outcome.filter((b) => b.label !== NR)
    if (o.length) out.push(`**Pregnancy outcome:** ${o.slice(0, 4).map((b) => `${lc(b.label)} ${ofTxt(b.n, MF.n)}`).join('; ')}.`)
    const nd = MF.n - MF.stay.unknown
    // descriptive only: what the selected reviews recorded, with no claim beyond them
    if (nd >= 5) out.push(`**Time from arrival to death:** among ${fint(nd)} women with a recorded stay, ${ofTxt(MF.stay.lt24, nd)} died within 24 hours of arrival and ${ofTxt(MF.stay.lt1 + MF.stay.h1_6, nd)} within 6 hours${MF.stay.medianHours != null ? ` (median stay ${fmt(MF.stay.medianHours)} hours)` : ''}.${MF.stay.lt24 * 2 > nd ? ' Most of these deaths followed a short stay, which is consistent with late arrival in a critical condition.' : ''}`)
    if (MF.referredRecorded >= 5) out.push(`**${ofTxt(MF.referred, MF.referredRecorded)} women were referred from another facility**${MF.referredFrom[0] ? `, most often from a ${MF.referredFrom[0].label}` : ''}. ${MF.deadOnArrival ? `${fint(MF.deadOnArrival)} arrived dead and ` : ''}${fint(MF.unconscious)} were unconscious on admission.`)
    const dd = MF.daysAfter.reduce((a, b) => a + b.n, 0)
    const early = (MF.daysAfter.find((b) => b.label.startsWith('Same'))?.n || 0) + (MF.daysAfter.find((b) => b.label === '1 day')?.n || 0)
    if (dd >= 5) out.push(`**Time from delivery to death:** among ${fint(dd)} women who delivered or aborted with a usable interval, ${ofTxt(early, dd)} died on the day of delivery or the next day.`)
    const earlyF = facList(MF.facilities, (f) => f.lt24, (f) => f.stayRecorded)
    if (earlyF) out.push(`**Deaths within 24 hours of arrival, by facility:** ${earlyF}.`)
    const ref = facList(MF.facilities, (f) => f.referred, (f) => f.n)
    if (ref) out.push(`**Women referred in before death, by receiving facility:** ${ref}.`)
    return out
}

export function maternalCareFindings(MF: MaternalFindings): string[] {
    const out: string[] = []
    const t = MF.targeted
    if (okN(t.hdp)) out.push(`**Pre-eclampsia / eclampsia / HELLP deaths:** an anticonvulsant was recorded for ${ofTxt(t.hdpAnticonv, t.hdp)}. Every woman with severe pre-eclampsia or eclampsia should receive magnesium sulphate; gaps here are missed opportunities (or missing documentation).`)
    if (okN(t.pph)) out.push(`**Postpartum haemorrhage deaths:** uterotonics recorded for ${ofTxt(t.pphUterotonic, t.pph)}.`)
    if (okN(t.haem)) out.push(`**Haemorrhage deaths (antepartum and postpartum):** blood transfusion recorded for ${ofTxt(t.haemTransfused, t.haem)}${MF.delays.find((d) => /blood/i.test(d.label)) ? `; lack of blood products is cited as an avoidable factor in ${fint(MF.delays.find((d) => /blood/i.test(d.label))!.n)} reviews` : ''}.`)
    const bp = MF.vitals.find((v) => v.label === 'Blood pressure')
    const tmp = MF.vitals.find((v) => v.label === 'Temperature')
    if (bp && bp.recorded >= 5) out.push(`**Basic observations on admission:** blood pressure recorded for ${ofTxt(bp.n, bp.recorded)}${tmp && tmp.recorded ? `, temperature for ${ofTxt(tmp.n, tmp.recorded)}` : ''} of women with an answer. Missing observations delay recognition of shock, sepsis and pre-eclampsia.`)
    const cs = MF.mode.filter((m) => /caesarean/i.test(m.label)).reduce((a, b) => a + b.n, 0)
    if (MF.delivered.yes >= 5 && cs) out.push(`${ofTxt(cs, MF.delivered.yes)} women who delivered had a caesarean section${MF.complications[0] ? `; the most frequent recorded complication was ${lc(MF.complications[0].label)} (${fmt(pc(MF.complications[0].n, MF.n))}% of reviews)` : ''}.`)
    if (MF.partogram.filled.recorded >= 5) out.push(`Partogram filled for ${ofTxt(MF.partogram.filled.yes, MF.partogram.filled.recorded)} women with an answer.`)
    const noMg = facList(MF.facilities, (f) => f.hdpNoAnticonv, (f) => f.hdpTargeted)
    if (noMg) out.push(`**Pre-eclampsia / eclampsia deaths with no anticonvulsant recorded, by facility:** ${noMg}.`)
    return out
}

export function qualityFindings(PF: PerinatalFindings | null, MF: MaternalFindings | null): string[] {
    const out: string[] = []
    if (PF && PF.n >= 5) {
        const nc = PF.types.reduce((a, t) => a + t.noCause, 0)
        out.push(`**Perinatal reviews:** probable cause recorded in ${ofTxt(PF.n - nc, PF.n)}; avoidable factors commented in ${ofTxt(PF.docs.comments, PF.n)}; agreed actions written in ${ofTxt(PF.docs.actions, PF.n)}. A review without agreed actions does not complete the MPDSR "response" step.`)
    }
    if (MF && MF.n >= 5) {
        const rec = MF.text.find((x) => /Recommendations/.test(x.label))
        out.push(`**Maternal reviews:** structured cause in ${ofTxt(MF.documented, MF.n)}${rec ? `; recommendations written in ${ofTxt(rec.n, MF.n)}` : ''}${MF.autopsy.requested.recorded ? `; autopsy requested in ${ofTxt(MF.autopsy.requested.yes, MF.autopsy.requested.recorded)} with an answer` : ''}.`)
    }
    if (PF && PF.n >= 5) {
        const noAct = PF.facilities.filter((f) => f.n >= SMALL_N && f.n - f.actions > 0).sort((x, y) => (y.n - y.actions) / y.n - (x.n - x.actions) / x.n).slice(0, 3)
        if (noAct.length) out.push(`**Perinatal reviews without agreed actions, by facility:** ${noAct.map((f) => `${f.name} ${fint(f.n - f.actions)}/${fint(f.n)} (${fmt(pc(f.n - f.actions, f.n))}%)`).join('; ')}.`)
    }
    return out
}

// ------------------------------------------------------------------ export tables (Word / PowerPoint / Excel)
export interface ExTable {
    title: string
    head: string[]
    rows: (string | number | null)[][]
}
const pctCell = (a: number, b: number) => pc(a, b)
const barTable = (title: string, items: { label: string; n: number }[], N: number, head = 'Category'): ExTable => ({ title, head: [head, 'n', '%'], rows: items.map((b) => [b.label, b.n, pctCell(b.n, N)]) })
const xTable = (title: string, x: { cols: string[]; colN: Record<string, number>; rows: { label: string; n: Record<string, number>; total: number }[] }, head: string): ExTable => {
    const N = x.cols.reduce((a, c) => a + (x.colN[c] || 0), 0)
    return {
        title,
        head: [head, ...x.cols.flatMap((c) => [`${TYPE_SHORT[c] || c} n`, `${TYPE_SHORT[c] || c} %`]), 'All n', 'All %'],
        rows: x.rows.map((r) => [r.label, ...x.cols.flatMap((c) => [r.n[c] || 0, pctCell(r.n[c] || 0, x.colN[c] || 0)]), r.total, pctCell(r.total, N)]),
    }
}

export function mpdsrExport(PF: PerinatalFindings | null, MF: MaternalFindings | null, name: string, facMin: number) {
    const tables: ExTable[] = []
    const findings: { heading: string; items: string[] }[] = []
    if (PF && PF.n >= 5) {
        tables.push(xTable(`Perinatal deaths — probable cause by type of death (n = ${PF.n})`, causeXTab(PF), 'Probable cause'))
        tables.push({ title: 'Perinatal reviews with no probable cause, by quarter', head: ['Quarter', 'Completed reviews', 'No probable cause', '%'], rows: PF.quarters.map((q) => {
            const [count, total, pct] = reviewShareCells(q.noCause, q.n)
            return [q.label, total, count, pct]
        }) })
        tables.push({ title: `Cause documentation and agreed actions by facility (≥${facMin} reviews)`, head: ['Facility', 'Completed reviews', "'Other' n", "'Other' %", 'No cause n', 'No cause %', 'Actions written n', 'Actions written %'], rows: PF.facilities.filter((f) => f.n >= facMin).map((f) => [f.name, f.n, f.other, pctCell(f.other, f.n), f.noCause, pctCell(f.noCause, f.n), f.actions, pctCell(f.actions, f.n)]) })
        findings.push({ heading: 'Perinatal deaths — causes', items: perinatalCauseFindings(PF, name, facMin) })
        tables.push(xTable('Perinatal deaths — birth weight by type of death', PF.byType.weight, 'Birth weight'))
        tables.push(xTable('Perinatal deaths — gestation by type of death', PF.byType.gestation, 'Weeks of amenorrhoea'))
        tables.push(barTable('Neonatal deaths — age at death', PF.neoAge, PF.neonatal.n, 'Age at death'))
        tables.push(xTable('Perinatal deaths — mode of delivery by type of death', PF.byType.mode, 'Mode of delivery'))
        tables.push(xTable('Perinatal deaths — place of delivery by type of death', PF.byType.place, 'Place of delivery'))
        findings.push({ heading: 'Perinatal deaths — the baby and the birth', items: perinatalBabyFindings(PF) })
        if (okN(PF.freshSB.fhPresent + PF.freshSB.fhAbsent)) tables.push({ title: 'Fresh stillbirths — fetal heart on admission', head: ['Fetal heart on admission', 'n', '% of fresh stillbirths'], rows: [['Present (died during labour in the facility)', PF.freshSB.fhPresent, pctCell(PF.freshSB.fhPresent, PF.freshSB.n)], ['Absent', PF.freshSB.fhAbsent, pctCell(PF.freshSB.fhAbsent, PF.freshSB.n)], ['Not recorded', PF.freshSB.fhUnknown, pctCell(PF.freshSB.fhUnknown, PF.freshSB.n)]] })
        tables.push(xTable('Partograph used, by type of death', PF.byType.partograph, 'Partograph used'))
        tables.push(barTable('Decision-to-delivery interval (caesarean / instrumental)', PF.decision, PF.decision.reduce((a, b) => a + b.n, 0), 'Interval'))
        tables.push(barTable(`Resuscitation actions (reviews where resuscitation was done, n = ${PF.resusDone})`, PF.resusActions, PF.resusDone, 'Action'))
        tables.push(barTable(`Neonatal deaths — problems on admission (n = ${PF.neonatal.n})`, PF.admission, PF.neonatal.n, 'Problem on admission'))
        findings.push({ heading: 'Perinatal deaths — care in labour and at birth', items: perinatalCareFindings(PF) })
        tables.push({ title: `Perinatal review findings by facility (facilities with ≥${SMALL_N} completed reviews; smaller ones pooled)`, head: ['Facility', 'Reviews', 'Neonatal deaths', 'Asphyxia (neonatal)', 'Fresh stillbirths', 'Heartbeat on admission', 'Partograph not used', 'Decision >1 h', 'Delay 3'], rows: poolFacilities(PF.facilities).map((f) => [f.name, f.n, f.neo, reviewStatistic(f.asph, f.neo), f.fsb, reviewStatistic(f.fhPresent, f.fhRecorded), reviewStatistic(f.pgNo, f.pgRecorded), reviewStatistic(f.decLate, f.decRecorded), f.d3]) })
        tables.push(barTable('Perinatal deaths — avoidable factors (grouped by delay)', avoidRows(PF.avoidable, PF.delayAny), PF.n, 'Avoidable factor'))
        findings.push({ heading: 'Perinatal deaths — avoidable factors', items: avoidFindings(PF.avoidable, PF.delayAny, PF.levels, PF.n, PF.avoidAny, 'perinatal death reviews', PF.facilities) })
        tables.push(xTable("Perinatal deaths — mother's age", PF.byType.motherAge, "Mother's age"))
        tables.push(barTable('Conditions in pregnancy (perinatal reviews)', PF.knownConditions, PF.n, 'Condition'))
        findings.push({ heading: 'Perinatal deaths — the mother', items: perinatalMotherFindings(PF) })
    }
    if (MF && MF.n >= 5) {
        tables.push(barTable(`Maternal deaths — cause groups and specific causes (n = ${MF.n})`, maternalCauseRows(MF), MF.n, 'Cause'))
        findings.push({ heading: 'Maternal deaths — causes', items: maternalCauseFindings(MF, name) })
        tables.push(barTable('Maternal deaths — outcome of pregnancy', MF.outcome, MF.n, 'Outcome'))
        tables.push({ title: 'Maternal deaths — stay in the facility before death', head: ['Stay', 'n', '% of recorded'], rows: [['Under 1 hour', MF.stay.lt1], ['1 to <6 hours', MF.stay.h1_6], ['6 to <24 hours', MF.stay.h6_24], ['24 to <48 hours', MF.stay.h24_48], ['48 hours or more', MF.stay.ge48]].map(([a, b]) => [a as string, b as number, pctCell(b as number, MF.n - MF.stay.unknown)]) })
        tables.push({ title: 'Maternal deaths — condition on admission by phase', head: ['Phase on admission', 'Reviews', 'Abnormal vital signs', 'Unconscious', 'Dead on arrival'], rows: MF.admission.filter((a) => okN(a.n)).map((a) => [a.phase, a.n, a.abnormal, a.unconscious, a.doa]) })
        findings.push({ heading: 'Maternal deaths — timing and pathway', items: maternalTimingFindings(MF) })
        tables.push({ title: 'Maternal deaths — interventions received, by phase', head: ['Intervention', 'Early pregnancy', 'Antenatal', 'Intrapartum', 'Postpartum', 'Any phase', '% of reviews'], rows: MF.interventions.map((i) => [i.label, ...i.phases, i.any, pctCell(i.any, MF.n)]) })
        tables.push(barTable('Maternal deaths — obstetric complications recorded', MF.complications, MF.n, 'Complication'))
        findings.push({ heading: 'Maternal deaths — care received', items: maternalCareFindings(MF) })
        tables.push({ title: `Maternal review findings by facility (facilities with ≥${SMALL_N} completed reviews; smaller ones pooled)`, head: ['Facility', 'Reviews', 'Haemorrhage', 'Hypertensive', 'Sepsis', 'Died <24 h of arrival', 'Referred in', 'HDP without anticonvulsant', 'No structured cause', 'Recommendations written'], rows: poolFacilities(MF.facilities).map((f) => [f.name, f.n, f.haem, f.hdp, f.sepsis, reviewStatistic(f.lt24, f.stayRecorded), f.referred, okN(f.hdpTargeted) ? `${f.hdpNoAnticonv} of ${f.hdpTargeted}` : '—', f.none, f.recs]) })
        tables.push(barTable('Maternal deaths — avoidable factors (grouped by delay)', avoidRows(MF.delays, MF.delayAny), MF.n, 'Avoidable factor'))
        findings.push({ heading: 'Maternal deaths — avoidable factors and delays', items: avoidFindings(MF.delays, MF.delayAny, MF.levels, MF.n, MF.anyFactor, 'maternal death reviews', MF.facilities) })
    }
    findings.push({ heading: 'Review quality', items: qualityFindings(PF, MF) })
    // statements and breakdowns whose own denominator is below SMALL_N are withheld
    const n1 = (t: ExTable) => (t.head[1] === 'n' ? t.rows.reduce((a, r) => a + (typeof r[1] === 'number' ? r[1] : 0), 0) : SMALL_N)
    return { tables: tables.filter((t) => n1(t) >= SMALL_N), findings: findings.map((f) => ({ ...f, items: suppressSmall(f.items) })).filter((f) => f.items.length) }
}
