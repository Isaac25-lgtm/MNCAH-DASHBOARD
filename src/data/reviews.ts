// MPDSR review findings ("critical obstetric analysis"): structured answers on MCH 017 (perinatal) and MCH 020 (maternal)
// death review forms, for the selected unit and period. Definitions validated against the owner's Acholi deck (E34);
// the fields used were chosen from a field-by-field completeness audit of every data element on both forms (E35).
// Privacy: completed reviews only; structured fields only; free-text fields are only tested for presence ON THE SERVER
// (filter NE:NV) - their content is never requested. Event lines are reduced to counts here and then discarded.
import { MDR, maternalCauseGroups, PDR } from '../config/reviewForms'
import type { DataEngineLike } from './loader'

type Row = Record<string, string>
const yes = (v?: string) => v === '1' || v === 'true' || v === 'TRUE' || v === 'Yes'
const no = (v?: string) => v === '0' || v === 'false' || v === 'FALSE' || v === 'No'
const has = (v?: string) => v != null && v !== ''
const num = (v?: string) => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v))

/** F9 rule: count first, then ONE page large enough for every row, ordered; audit distinct = total. */
async function pull(eng: DataEngineLike, program: string, stage: string, ous: string[], start: string, end: string, cols: string[], filter?: string, signal?: AbortSignal) {
    const base: Record<string, unknown> = {
        dimension: [`ou:${ous.join(';')}`, ...cols.map((c) => `${stage}.${c}`)], stage, startDate: start, endDate: end,
        ouMode: 'DESCENDANTS', outputType: 'EVENT', eventStatus: 'COMPLETED',
    }
    if (filter) base.filter = `${stage}.${filter}:NE:NV`
    const head = (await eng.query({ r: { resource: `analytics/events/query/${program}`, params: { ...base, pageSize: 1, page: 1, totalPages: true } } }, { signal })).r
    const tot = head.metaData?.pager?.total ?? head.pager?.total
    if (typeof tot !== 'number') return { rows: [] as Row[], complete: false } // no pager: cannot be audited
    const total: number = tot
    // a "zero" count must not come with rows
    if (!total) return { rows: [] as Row[], complete: !(head.rows || []).length }
    const d = (await eng.query({ r: { resource: `analytics/events/query/${program}`, params: { ...base, pageSize: total, page: 1, asc: 'eventdate' } } }, { signal })).r
    const names: string[] = (d.headers || []).map((h: { name: string }) => h.name.replace(`${stage}.`, ''))
    // the reply must carry the event ID and every requested column, exactly `total` rows, each with its own non-empty ID
    if (!names.includes('psi') || cols.some((c) => !names.includes(c))) return { rows: [] as Row[], complete: false }
    const rows: Row[] = (d.rows || []).map((r: string[]) => Object.fromEntries(names.map((n, i) => [n, r[i]])))
    const ids = rows.map((r) => r.psi).filter((x) => typeof x === 'string' && x.length > 0)
    return { rows, complete: rows.length === total && ids.length === total && new Set(ids).size === total }
}
/** Many columns: pulled in batches (short URLs), joined by event ID. Every batch must return exactly the same, complete
 *  set of events; otherwise the whole pull is retried once and, if still inconsistent, reported as incomplete. */
async function pullWide(eng: DataEngineLike, program: string, stage: string, ous: string[], start: string, end: string, cols: string[], signal?: AbortSignal, onBatch: (done: number, total: number) => void = () => {}) {
    const uniq = [...new Set(cols)]
    for (let attempt = 0; attempt < 2; attempt++) {
        const by = new Map<string, Row>()
        let complete = true
        let firstIds: string | null = null
        for (let i = 0; i < uniq.length; i += 45) {
            const p = await pull(eng, program, stage, ous, start, end, uniq.slice(i, i + 45), undefined, signal)
            onBatch(Math.min(uniq.length, i + 45), uniq.length)
            complete = complete && p.complete
            const ids = [...new Set(p.rows.map((r) => r.psi))].sort().join(',')
            if (firstIds == null) firstIds = ids
            else if (ids !== firstIds) complete = false // data changed between batches
            for (const r of p.rows) by.set(r.psi, { ...(by.get(r.psi) || {}), ...r })
        }
        if (complete) return { rows: [...by.values()], complete: true }
    }
    return { rows: [] as Row[], complete: false }
}
/** Server-side presence test of a free-text field (content never requested). Retried once if the pull is incomplete. */
async function presence(eng: DataEngineLike, program: string, stage: string, ous: string[], start: string, end: string, de: string, signal?: AbortSignal) {
    for (let attempt = 0; attempt < 2; attempt++) {
        const p = await pull(eng, program, stage, ous, start, end, [], de, signal)
        if (p.complete) return { set: new Set(p.rows.map((r) => r.psi)), complete: true }
    }
    return { set: new Set<string>(), complete: false }
}
/** Raised when eHMIS returns an inconsistent set of review records: figures are withheld rather than shown wrong. */
export class IncompleteReviewData extends Error {}

export interface Bar {
    label: string
    n: number
}
export type Avoid = Bar & { delay: 0 | 1 | 2 | 3; level: string }
/** Cross-tabulation: rows (categories) x columns (type of perinatal death). */
export interface XTab {
    cols: string[]
    colN: Record<string, number>
    rows: { label: string; n: Record<string, number>; total: number }[]
}
export interface Yn {
    yes: number
    recorded: number
}
/** Per-facility counts behind the facility-specific findings (counts only; shown only for facilities with >= SMALL reviews). */
export interface PerFacility {
    name: string
    n: number
    other: number
    noCause: number
    actions: number
    neo: number
    asph: number
    prem: number
    fsb: number
    fhPresent: number
    fhRecorded: number
    pgNo: number
    pgRecorded: number
    decLate: number
    decRecorded: number
    resus: number
    resusRecorded: number
    avoid: number
    d1: number
    d2: number
    d3: number
}
export interface MatFacility {
    name: string
    n: number
    none: number
    recs: number
    haem: number
    hdp: number
    sepsis: number
    lt24: number
    stayRecorded: number
    referred: number
    hdpNoAnticonv: number
    /** pre-eclampsia / eclampsia / HELLP deaths at the facility (denominator for the anticonvulsant finding) */
    hdpTargeted: number
    anyFactor: number
    d3: number
}
export interface PerinatalFindings {
    n: number
    complete: boolean
    types: { type: string; n: number; causes: Bar[]; noCause: number }[]
    typeNotRecorded: number
    otherEntries: number
    quarters: { label: string; n: number; noCause: number }[]
    facilities: PerFacility[]
    byType: Record<'weight' | 'gestation' | 'place' | 'mode' | 'sex' | 'pregType' | 'partograph' | 'referred' | 'motherAge' | 'parity', XTab>
    neoAge: Bar[]
    freshSB: { n: number; fhPresent: number; fhAbsent: number; fhUnknown: number }
    partographCorrect: Yn
    decision: Bar[]
    vaginalDespiteCS: Yn
    neonatal: { n: number; resus: number; resusRecorded: number }
    resusDone: number
    resusActions: Bar[]
    resusBy: Bar[]
    admission: Bar[]
    admissionAny: number
    avoidable: Avoid[]
    avoidAny: number
    delayAny: [number, number, number]
    levels: { community: number; system: number; worker: number }
    anc: { attended: number; recorded: number; visits4: number; visitsRecorded: number }
    ancInterventions: Bar[]
    hiv: { tested: Yn; positive: Yn; onArv: Yn }
    syphilis: { tested: Yn; positive: Yn }
    hb: Yn
    hepB: Yn
    knownConditions: Bar[]
    referredFrom: Bar[]
    docs: { comments: number; actions: number }
    fields: { label: string; recorded: number }[]
}
export interface MaternalFindings {
    n: number
    complete: boolean
    groups: Bar[]
    causes: Bar[]
    causeDetail: { code: string; label: string; groups: string[]; n: number }[]
    documented: number
    facilities: MatFacility[]
    delays: Avoid[]
    anyDelay12: number
    anyFactor: number
    delayAny: [number, number, number]
    levels: { community: number; system: number; worker: number }
    stay: { lt24: number; h24_48: number; ge48: number; unknown: number; lt1: number; h1_6: number; h6_24: number; medianHours: number | null }
    referred: number
    referredRecorded: number
    referredFrom: Bar[]
    deadOnArrival: number
    unconscious: number
    admission: { phase: string; n: number; abnormal: number; unconscious: number; doa: number }[]
    outcome: Bar[]
    daysAfter: Bar[]
    labour: Bar[]
    delivered: Yn
    mode: Bar[]
    place: Bar[]
    assistant: Bar[]
    partogram: { filled: Yn; correct: Yn }
    complications: Bar[]
    vitals: (Bar & { recorded: number })[]
    interventions: { label: string; phases: [number, number, number, number]; any: number }[]
    targeted: { hdp: number; hdpAnticonv: number; pph: number; pphUterotonic: number; haem: number; haemTransfused: number }
    autopsy: { requested: Yn; performed: Yn }
    legibility: Bar[]
    age: Bar[]
    marital: Bar[]
    gravida: Bar[]
    para: Bar[]
    ancBooked: Bar[]
    ancVisits4: number
    ancVisitsRecorded: number
    text: Bar[]
    fields: { label: string; recorded: number }[]
}

const qOf = (d: string) => {
    const m = +d.slice(5, 7)
    const y = +d.slice(0, 4)
    const fy = m >= 7 ? y : y - 1
    const q = m >= 7 ? (m <= 9 ? 1 : 2) : m <= 3 ? 3 : 4
    const range = ['Jul–Sep', 'Oct–Dec', 'Jan–Mar', 'Apr–Jun'][q - 1]
    return { key: `${fy}${q}`, label: `${range} ${q <= 2 ? fy : fy + 1}` }
}
const bars = (c: Record<string, number>) => Object.entries(c).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n)
/** keep a fixed order (bands); drop empty "not recorded"-type rows only if zero */
const ordered = (c: Record<string, number>) => Object.entries(c).map(([label, n]) => ({ label, n }))
const inc = (c: Record<string, number>, k: string, by = 1) => (c[k] = (c[k] || 0) + by)

export const NR = 'Not recorded'
export const weightBand = (w: number | null) => (w == null || w <= 0 ? NR : w < 300 || w > 6500 ? 'Implausible value (check)' : w < 1000 ? '< 1,000 g (extremely low)' : w < 1500 ? '1,000–1,499 g (very low)' : w < 2500 ? '1,500–2,499 g (low)' : '≥ 2,500 g (normal)')
export const WEIGHT_BANDS = ['< 1,000 g (extremely low)', '1,000–1,499 g (very low)', '1,500–2,499 g (low)', '≥ 2,500 g (normal)', 'Implausible value (check)', NR]
export const gestBand = (g: number | null) => (g == null || g <= 0 ? NR : g < 20 || g > 45 ? 'Implausible value (check)' : g < 28 ? '< 28 weeks (extremely preterm)' : g < 32 ? '28–31 weeks (very preterm)' : g < 37 ? '32–36 weeks (moderate / late preterm)' : g < 42 ? '37–41 weeks (term)' : '≥ 42 weeks (post-term)')
export const GEST_BANDS = ['< 28 weeks (extremely preterm)', '28–31 weeks (very preterm)', '32–36 weeks (moderate / late preterm)', '37–41 weeks (term)', '≥ 42 weeks (post-term)', 'Implausible value (check)', NR]
const ageBand = (a: number | null) => (a == null ? NR : a < 10 || a > 55 ? 'Implausible value (check)' : a < 20 ? 'Under 20 (adolescent)' : a < 35 ? '20–34' : '35 and over')
const AGE_BANDS = ['Under 20 (adolescent)', '20–34', '35 and over', 'Implausible value (check)', NR]
const parityBand = (p: number | null) => (p == null ? NR : p < 0 || p > 20 ? 'Implausible value (check)' : p === 0 ? '0 (first birth)' : p <= 4 ? '1–4' : '5 or more (grand multipara)')
const PARITY_BANDS = ['0 (first birth)', '1–4', '5 or more (grand multipara)', 'Implausible value (check)', NR]
const modeLabel = (v: string) => (!v ? NR : /caes/i.test(v) ? 'Caesarean section' : /normal|svd|spontan/i.test(v) ? 'Spontaneous vaginal' : /vacuum|forceps/i.test(v) ? 'Vacuum / forceps' : /assist/i.test(v) ? 'Assisted vaginal (other)' : /other/i.test(v) ? 'Other' : v)
const placeLabel = (v: string) => (!v ? NR : v === "Don't Know" ? 'Unknown' : v)
export const TYPE_ORDER = ['Neonatal Death', 'Fresh Still Birth', 'Macerated still Birth', 'Type not recorded']

function xtabber(order?: string[]) {
    const cells: Record<string, Record<string, number>> = {}
    return {
        add(row: string, col: string) {
            cells[row] = cells[row] || {}
            inc(cells[row], col)
        },
        done(colN: Record<string, number>): XTab {
            const cols = TYPE_ORDER.filter((t) => colN[t])
            const labels = order ? order.filter((l) => cells[l]).concat(Object.keys(cells).filter((l) => !order.includes(l))) : Object.keys(cells).sort((a, b) => sum(cells[b]) - sum(cells[a]))
            // keep "not recorded"-type rows last
            const last = (l: string) => (l === NR || l === 'Unknown' || /^Implausible/.test(l) ? 1 : 0)
            labels.sort((a, b) => last(a) - last(b))
            return { cols, colN, rows: labels.map((label) => ({ label, n: cells[label], total: sum(cells[label]) })) }
        },
    }
}
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

export function summarisePerinatal(rows: Row[], sets: { other: Set<string>; prem: Set<string>; comments?: Set<string>; actions?: Set<string> }, complete = true): PerinatalFindings {
    const { other, prem } = sets
    const comments = sets.comments || new Set<string>()
    const actions = sets.actions || new Set<string>()
    const types = new Map<string, { n: number; causes: Record<string, number>; noCause: number }>()
    const quarters = new Map<string, { label: string; n: number; noCause: number }>()
    const fac = new Map<string, PerFacility>()
    const X = {
        weight: xtabber(WEIGHT_BANDS), gestation: xtabber(GEST_BANDS), place: xtabber(), mode: xtabber(), sex: xtabber(), pregType: xtabber(),
        partograph: xtabber(['Yes', 'No', 'Unknown', NR]), referred: xtabber(['Referred in', 'Not referred', NR]), motherAge: xtabber(AGE_BANDS), parity: xtabber(PARITY_BANDS),
    }
    const colN: Record<string, number> = {}
    const neoAge: Record<string, number> = { 'Within 24 hours of birth': 0, '1–6 days (rest of the first week)': 0, '7–27 days (late neonatal)': 0, '28 days or more (outside neonatal period — check)': 0, 'Age recorded as 0 (check)': 0, [NR]: 0 }
    const fsb = { n: 0, fhPresent: 0, fhAbsent: 0, fhUnknown: 0 }
    const pCorrect: Yn = { yes: 0, recorded: 0 }
    const decision: Record<string, number> = { 'Less than 30 minutes': 0, '30 minutes - 1 hour': 0, 'Greater than 1 hour': 0 }
    const vdcs: Yn = { yes: 0, recorded: 0 }
    const neo = { n: 0, resus: 0, resusRecorded: 0 }
    let resusDone = 0
    const rAct: Record<string, number> = {}
    const rBy: Record<string, number> = {}
    const adm: Record<string, number> = {}
    let admAny = 0
    const avoid: Record<string, number> = {}
    let avoidAny = 0
    const delayAny: [number, number, number] = [0, 0, 0]
    const levels = { community: 0, system: 0, worker: 0 }
    const anc = { attended: 0, recorded: 0, visits4: 0, visitsRecorded: 0 }
    const ancInt: Record<string, number> = {}
    const hiv = { tested: { yes: 0, recorded: 0 }, positive: { yes: 0, recorded: 0 }, onArv: { yes: 0, recorded: 0 } }
    const syph = { tested: { yes: 0, recorded: 0 }, positive: { yes: 0, recorded: 0 } }
    const hb: Yn = { yes: 0, recorded: 0 }
    const hepB: Yn = { yes: 0, recorded: 0 }
    const known: Record<string, number> = {}
    const refFrom: Record<string, number> = {}
    const filled: Record<string, number> = {}
    const FIELDS: [string, string][] = [
        ['Type of perinatal death', PDR.type], ['Birth weight', PDR.weight], ['Weeks of amenorrhoea at delivery', PDR.weeks], ['Place of delivery', PDR.place], ['Mode of delivery', PDR.mode],
        ['Sex of baby', PDR.sex], ['Type of pregnancy', PDR.pregType], ['Baby referred', PDR.referred], ["Mother's age", PDR.motherAge], ["Mother's parity", PDR.parity],
        ['ANC attended', PDR.anc], ['Number of ANC visits', PDR.ancVisits], ['HIV test done', PDR.hivTest], ['HIV test result', PDR.hivResult], ['Syphilis test done', PDR.syphilisTest],
        ['Fetal heart on admission', PDR.fetalHeart], ['Partograph used', PDR.partograph], ['Partograph used correctly', PDR.partographCorrect], ['Decision-to-delivery interval', PDR.decisionInterval],
        ['Resuscitation done', PDR.resus], ['Baby age at death (days)', PDR.babyAgeDays],
    ]
    let typeNotRecorded = 0
    for (const r of rows) {
        const t = r[PDR.type] || ''
        if (!t) typeNotRecorded++
        const key = t || 'Type not recorded'
        inc(colN, key)
        if (!types.has(key)) types.set(key, { n: 0, causes: {}, noCause: 0 })
        const T = types.get(key)!
        T.n++
        let hit = false
        for (const [name, de] of Object.entries(PDR.causeFlags))
            if (yes(r[de])) {
                inc(T.causes, name)
                hit = true
            }
        if (prem.has(r.psi)) {
            inc(T.causes, 'Prematurity complications')
            hit = true
        }
        if (other.has(r.psi)) {
            inc(T.causes, 'Other (free text)')
            hit = true
        }
        if (!hit) T.noCause++
        const q = qOf(r.eventdate || '')
        const Q = quarters.get(q.key) || { label: q.label, n: 0, noCause: 0 }
        Q.n++
        if (!hit) Q.noCause++
        quarters.set(q.key, Q)
        const F = fac.get(r.ou) || { name: r.ouname || r.ou, n: 0, other: 0, noCause: 0, actions: 0, neo: 0, asph: 0, prem: 0, fsb: 0, fhPresent: 0, fhRecorded: 0, pgNo: 0, pgRecorded: 0, decLate: 0, decRecorded: 0, resus: 0, resusRecorded: 0, avoid: 0, d1: 0, d2: 0, d3: 0 }
        F.n++
        if (other.has(r.psi)) F.other++
        if (!hit) F.noCause++
        if (actions.has(r.psi)) F.actions++
        fac.set(r.ou, F)
        for (const [l, de] of FIELDS) if (has(r[de])) inc(filled, l)

        X.weight.add(weightBand(num(r[PDR.weight])), key)
        X.gestation.add(gestBand(num(r[PDR.weeks])), key)
        X.place.add(placeLabel(r[PDR.place] || ''), key)
        X.mode.add(modeLabel(r[PDR.mode] || ''), key)
        X.sex.add(r[PDR.sex] || NR, key)
        X.pregType.add(r[PDR.pregType] || NR, key)
        X.partograph.add(r[PDR.partograph] || NR, key)
        X.referred.add(yes(r[PDR.referred]) ? 'Referred in' : no(r[PDR.referred]) ? 'Not referred' : NR, key)
        X.motherAge.add(ageBand(num(r[PDR.motherAge])), key)
        X.parity.add(parityBand(num(r[PDR.parity])), key)

        if (r[PDR.partograph] === 'Yes' && has(r[PDR.partographCorrect])) {
            pCorrect.recorded++
            if (yes(r[PDR.partographCorrect])) pCorrect.yes++
        }
        const di = r[PDR.decisionInterval]
        if (di) inc(decision, di)
        if (has(r[PDR.vaginalDespiteCS])) {
            vdcs.recorded++
            if (yes(r[PDR.vaginalDespiteCS])) vdcs.yes++
        }
        if (/fresh/i.test(t)) {
            fsb.n++
            const fh = r[PDR.fetalHeart]
            if (!has(fh)) fsb.fhUnknown++
            else if (yes(fh)) fsb.fhPresent++
            else fsb.fhAbsent++
        }
        if (/neonatal/i.test(t)) {
            neo.n++
            if (has(r[PDR.resus])) {
                neo.resusRecorded++
                if (yes(r[PDR.resus])) neo.resus++
            }
            const d = num(r[PDR.babyAgeDays])
            const h = num(r[PDR.babyAgeHours])
            const m = num(r[PDR.babyAgeMin])
            if (d == null && h == null && m == null) neoAge[NR]++
            else {
                const mins = (d || 0) * 1440 + (h || 0) * 60 + (m || 0)
                neoAge[mins === 0 ? 'Age recorded as 0 (check)' : mins < 1440 ? 'Within 24 hours of birth' : mins < 7 * 1440 ? '1–6 days (rest of the first week)' : mins < 28 * 1440 ? '7–27 days (late neonatal)' : '28 days or more (outside neonatal period — check)']++
            }
            let any = false
            for (const [name, de] of Object.entries(PDR.admissionReasons))
                if (yes(r[de])) {
                    inc(adm, name)
                    any = true
                }
            if (any) admAny++
        }
        if (yes(r[PDR.resus])) {
            resusDone++
            for (const [name, de] of Object.entries(PDR.resusActions)) if (yes(r[de])) inc(rAct, name)
            for (const [name, de] of Object.entries(PDR.resusBy)) if (yes(r[de])) inc(rBy, name)
        }
        let anyA = false
        const dl = [false, false, false]
        const lv = { community: false, system: false, worker: false }
        for (const [label, [de, d, level]] of Object.entries(PDR.avoidable))
            if (yes(r[de])) {
                inc(avoid, label)
                anyA = true
                if (d) dl[d - 1] = true
                if (level !== 'other') lv[level] = true
            }
        if (anyA) avoidAny++
        dl.forEach((x, i) => x && delayAny[i]++)
        // per-facility tallies for facility-specific findings
        if (anyA) F.avoid++
        if (dl[0]) F.d1++
        if (dl[1]) F.d2++
        if (dl[2]) F.d3++
        if (/neonatal/i.test(t)) {
            F.neo++
            if (yes(r[PDR.causeFlags['Birth asphyxia']])) F.asph++
            if (prem.has(r.psi)) F.prem++
            if (has(r[PDR.resus])) {
                F.resusRecorded++
                if (yes(r[PDR.resus])) F.resus++
            }
        }
        if (/fresh/i.test(t)) {
            F.fsb++
            if (has(r[PDR.fetalHeart])) {
                F.fhRecorded++
                if (yes(r[PDR.fetalHeart])) F.fhPresent++
            }
        }
        if (r[PDR.partograph] === 'Yes' || r[PDR.partograph] === 'No') {
            F.pgRecorded++
            if (r[PDR.partograph] === 'No') F.pgNo++
        }
        if (r[PDR.decisionInterval]) {
            F.decRecorded++
            if (/greater/i.test(r[PDR.decisionInterval])) F.decLate++
        }
        ;(Object.keys(lv) as (keyof typeof lv)[]).forEach((k) => lv[k] && levels[k]++)
        const at = r[PDR.anc]
        if (has(at)) {
            anc.recorded++
            if (yes(at)) {
                anc.attended++
                for (const [name, de] of Object.entries(PDR.ancInterventions)) if (yes(r[de])) inc(ancInt, name)
            }
        }
        const v = num(r[PDR.ancVisits])
        if (v != null && v >= 0 && v <= 30) {
            anc.visitsRecorded++
            if (v >= 4) anc.visits4++
        }
        if (has(r[PDR.hivTest])) {
            hiv.tested.recorded++
            if (yes(r[PDR.hivTest])) hiv.tested.yes++
        }
        const hr = r[PDR.hivResult]
        if (hr === 'Positive' || hr === 'Negative') {
            hiv.positive.recorded++
            if (hr === 'Positive') {
                hiv.positive.yes++
                if (has(r[PDR.arv])) {
                    hiv.onArv.recorded++
                    if (r[PDR.arv] === 'ARVs') hiv.onArv.yes++
                }
            }
        }
        if (has(r[PDR.syphilisTest])) {
            syph.tested.recorded++
            if (yes(r[PDR.syphilisTest])) syph.tested.yes++
        }
        const sr = r[PDR.syphilisResult]
        if (sr === 'Positive' || sr === 'Negative') {
            syph.positive.recorded++
            if (sr === 'Positive') syph.positive.yes++
        }
        if (has(r[PDR.hbTest])) {
            hb.recorded++
            if (yes(r[PDR.hbTest])) hb.yes++
        }
        const hbv = r[PDR.hepB]
        if (hbv === 'Positive' || hbv === 'Negative') {
            hepB.recorded++
            if (hbv === 'Positive') hepB.yes++
        }
        for (const [name, de] of Object.entries(PDR.knownConditions)) if (yes(r[de])) inc(known, name)
        if (yes(r[PDR.referred])) inc(refFrom, r[PDR.referredFrom] ? ({ HC: 'Health centre', Hospital: 'Hospital', TBA: 'Traditional birth attendant', VHT: 'Village health team' } as Record<string, string>)[r[PDR.referredFrom]] || r[PDR.referredFrom] : 'Source not recorded')
    }
    return {
        n: rows.length,
        complete,
        types: [...types.entries()]
            .sort((a, b) => ((TYPE_ORDER.indexOf(a[0]) + 99) % 99) - ((TYPE_ORDER.indexOf(b[0]) + 99) % 99))
            .map(([type, v]) => ({ type, n: v.n, causes: bars(v.causes), noCause: v.noCause })),
        typeNotRecorded,
        otherEntries: rows.filter((r) => other.has(r.psi)).length,
        quarters: [...quarters.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, v]) => v),
        facilities: [...fac.values()].sort((a, b) => b.n - a.n),
        byType: Object.fromEntries(Object.entries(X).map(([k, x]) => [k, x.done(colN)])) as PerinatalFindings['byType'],
        neoAge: ordered(neoAge).filter((b) => b.n || b.label === NR),
        freshSB: fsb,
        partographCorrect: pCorrect,
        decision: ordered(decision).map((b) => ({ ...b, label: b.label.replace('30 minutes - 1 hour', '30 minutes to 1 hour').replace('Greater than', 'More than') })),
        vaginalDespiteCS: vdcs,
        neonatal: neo,
        resusDone,
        resusActions: bars(rAct),
        resusBy: bars(rBy),
        admission: bars(adm),
        admissionAny: admAny,
        avoidable: bars(avoid).map((b) => ({ ...b, delay: PDR.avoidable[b.label][1], level: PDR.avoidable[b.label][2] })),
        avoidAny,
        delayAny,
        levels,
        anc,
        ancInterventions: Object.keys(PDR.ancInterventions).map((label) => ({ label, n: ancInt[label] || 0 })),
        hiv,
        syphilis: syph,
        hb,
        hepB,
        knownConditions: bars(known),
        referredFrom: bars(refFrom),
        docs: { comments: rows.filter((r) => comments.has(r.psi)).length, actions: rows.filter((r) => actions.has(r.psi)).length },
        fields: FIELDS.map(([label]) => ({ label, recorded: filled[label] || 0 })),
    }
}

const PPH = /^CD06/
const HAEM = /^CD0[56]/
const HDP = /^CD08[ab]$/
export function summariseMaternal(rows: Row[], complete = true, text: Record<string, Set<string>> = {}): MaternalFindings {
    const groups: Record<string, number> = {}
    const causes: Record<string, number> = {}
    const byCode: Record<string, number> = {}
    const fac = new Map<string, MatFacility>()
    const delays: Record<string, number> = {}
    const levels = { community: 0, system: 0, worker: 0 }
    const delayAny: [number, number, number] = [0, 0, 0]
    const stay = { lt24: 0, h24_48: 0, ge48: 0, unknown: 0, lt1: 0, h1_6: 0, h6_24: 0, medianHours: null as number | null }
    const stayH: number[] = []
    const age: Record<string, number> = Object.fromEntries(AGE_BANDS.map((b) => [b, 0]))
    const ancB: Record<string, number> = {}
    const refFrom: Record<string, number> = {}
    const outcome: Record<string, number> = {}
    const daysAfter: Record<string, number> = { 'Same day (day 0)': 0, '1 day': 0, '2–7 days': 0, '8–42 days': 0, 'More than 42 days': 0 }
    const labour: Record<string, number> = {}
    const delivered: Yn = { yes: 0, recorded: 0 }
    const mode: Record<string, number> = {}
    const place: Record<string, number> = {}
    const assistant: Record<string, number> = {}
    const pFilled: Yn = { yes: 0, recorded: 0 }
    const pCorrect: Yn = { yes: 0, recorded: 0 }
    const comp: Record<string, number> = {}
    const vit: Record<string, Yn> = {}
    const inter: Record<string, { phases: [number, number, number, number]; any: number }> = {}
    const targeted = { hdp: 0, hdpAnticonv: 0, pph: 0, pphUterotonic: 0, haem: 0, haemTransfused: 0 }
    const autopsy = { requested: { yes: 0, recorded: 0 }, performed: { yes: 0, recorded: 0 } }
    const leg: Record<string, number> = {}
    const marital: Record<string, number> = {}
    const grav: Record<string, number> = { '1 (first pregnancy)': 0, '2–4': 0, '5 or more': 0 }
    const para: Record<string, number> = Object.fromEntries(PARITY_BANDS.map((b) => [b, 0]))
    const adm: Record<string, { n: number; abnormal: number; unconscious: number; doa: number }> = {}
    const textN: Record<string, number> = {}
    const filled: Record<string, number> = {}
    const FIELDS: [string, string][] = [
        ['Outcome of pregnancy', MDR.outcome], ['Age', MDR.age], ['Marital status', MDR.marital], ['Gravida', MDR.gravida], ['Para', MDR.para], ['Referred', MDR.referred], ['Referred from', MDR.referredFrom],
        ['Booked for ANC', MDR.ancBooked], ['Stay before death (hours)', MDR.stayHours], ['Blood pressure recorded on admission', MDR.vitals['Blood pressure']], ['Did labour occur', MDR.labour],
        ['Did delivery take place', MDR.delivered], ['Days after delivery / abortion', MDR.daysAfter], ['Place of delivery', MDR.place], ['Partogram filled', MDR.partogramFilled],
        ['Autopsy requested', MDR.autopsyRequested], ['Legibility of the file', MDR.legibility],
    ]
    let documented = 0
    let anyDelay12 = 0
    let anyFactor = 0
    let referred = 0
    let refRec = 0
    let doa = 0
    let unc = 0
    let v4 = 0
    let vRec = 0
    for (const r of rows) {
        const gs = new Set<string>()
        const codes: string[] = []
        for (const [code, de] of Object.entries(MDR.causes))
            if (yes(r[de])) {
                codes.push(code)
                inc(byCode, code)
                inc(causes, MDR.causeLabels[code])
                maternalCauseGroups(code).forEach((g) => gs.add(g))
            }
        gs.forEach((g) => inc(groups, g))
        const structured = [...gs].some((g) => g !== 'Unknown')
        if (structured) documented++
        const F = fac.get(r.ou) || { name: r.ouname || r.ou, n: 0, none: 0, recs: 0, haem: 0, hdp: 0, sepsis: 0, lt24: 0, stayRecorded: 0, referred: 0, hdpNoAnticonv: 0, hdpTargeted: 0, anyFactor: 0, d3: 0 }
        F.n++
        if (!structured) F.none++
        if (text['Recommendations & follow-up actions written']?.has(r.psi)) F.recs++
        fac.set(r.ou, F)
        for (const [l, de] of FIELDS) if (has(r[de])) inc(filled, l)
        for (const [l, set] of Object.entries(text)) if (set.has(r.psi)) inc(textN, l)

        const lv = { community: false, system: false, worker: false }
        const dl = [false, false, false]
        let anyF = false
        for (const [label, [de, d, level]] of Object.entries(MDR.delays))
            if (yes(r[de])) {
                inc(delays, label)
                lv[level] = true
                dl[d - 1] = true
                anyF = true
            }
        if (anyF) anyFactor++
        if (anyF) F.anyFactor++
        if (dl[2]) F.d3++
        if (gs.has('Obstetric haemorrhage')) F.haem++
        if (gs.has('Hypertensive disorders')) F.hdp++
        if (gs.has('Pregnancy-related sepsis')) F.sepsis++
        if (yes(r[MDR.referred])) F.referred++
        if (yes(r[MDR.delays['Delay before seeking care'][0]]) || yes(r[MDR.delays['Delay reaching a health facility'][0]])) anyDelay12++
        ;(Object.keys(lv) as (keyof typeof lv)[]).forEach((k) => lv[k] && levels[k]++)
        dl.forEach((x, i) => x && delayAny[i]++)

        const dd = num(r[MDR.stayDays])
        const hh = num(r[MDR.stayHours])
        const mm = num(r[MDR.stayMins])
        if (dd == null && hh == null && mm == null) stay.unknown++
        else {
            const h = (dd || 0) * 24 + (hh || 0) + (mm || 0) / 60
            stayH.push(h)
            F.stayRecorded++
            if (h < 24) F.lt24++
            if (h < 24) stay.lt24++
            else if (h < 48) stay.h24_48++
            else stay.ge48++
            if (h < 1) stay.lt1++
            else if (h < 6) stay.h1_6++
            else if (h < 24) stay.h6_24++
        }
        if (has(r[MDR.referred])) {
            refRec++
            if (yes(r[MDR.referred])) {
                referred++
                inc(refFrom, r[MDR.referredFrom] || 'Source not recorded')
            }
        }
        if (MDR.deadOnArrival.some((de) => yes(r[de]))) doa++
        if (MDR.unconscious.some((de) => yes(r[de]))) unc++
        for (const [phase, [ab, un, da]] of Object.entries(MDR.admission)) {
            const a = yes(r[ab])
            const u = yes(r[un])
            const d = yes(r[da])
            if (a || u || d) {
                const P = (adm[phase] = adm[phase] || { n: 0, abnormal: 0, unconscious: 0, doa: 0 })
                P.n++
                if (a) P.abnormal++
                if (u) P.unconscious++
                if (d) P.doa++
            }
        }
        inc(outcome, (r[MDR.outcome] || NR).replace('Mercerated', 'Macerated'))
        const da = num(r[MDR.daysAfter])
        if (da != null && da >= 0 && da < 99) inc(daysAfter, da === 0 ? 'Same day (day 0)' : da === 1 ? '1 day' : da <= 7 ? '2–7 days' : da <= 42 ? '8–42 days' : 'More than 42 days')
        inc(labour, r[MDR.labour] || NR)
        if (has(r[MDR.delivered])) {
            delivered.recorded++
            if (yes(r[MDR.delivered])) delivered.yes++
        }
        for (const [l, de] of Object.entries(MDR.mode)) if (yes(r[de])) inc(mode, l)
        if (r[MDR.place]) inc(place, r[MDR.place])
        for (const [l, de] of Object.entries(MDR.assistant)) if (yes(r[de])) inc(assistant, l)
        if (has(r[MDR.partogramFilled])) {
            pFilled.recorded++
            if (yes(r[MDR.partogramFilled])) {
                pFilled.yes++
                if (has(r[MDR.partogramCorrect])) {
                    pCorrect.recorded++
                    if (yes(r[MDR.partogramCorrect])) pCorrect.yes++
                }
            }
        }
        for (const [l, de] of Object.entries(MDR.complications)) if (yes(r[de])) inc(comp, l)
        for (const [l, de] of Object.entries(MDR.vitals))
            if (has(r[de])) {
                const V = (vit[l] = vit[l] || { yes: 0, recorded: 0 })
                V.recorded++
                if (yes(r[de])) V.yes++
            }
        const got: Record<string, boolean> = {}
        for (const [l, des] of Object.entries(MDR.interventions)) {
            const I = (inter[l] = inter[l] || { phases: [0, 0, 0, 0], any: 0 })
            let any = false
            des.forEach((de, i) => {
                if (yes(r[de])) {
                    I.phases[i]++
                    any = true
                }
            })
            if (any) I.any++
            got[l] = any
        }
        if (codes.some((c) => HDP.test(c))) {
            targeted.hdp++
            F.hdpTargeted++
            if (got.Anticonvulsants) targeted.hdpAnticonv++
            else F.hdpNoAnticonv++
        }
        if (codes.some((c) => PPH.test(c))) {
            targeted.pph++
            if (got.Uterotonics) targeted.pphUterotonic++
        }
        if (codes.some((c) => HAEM.test(c))) {
            targeted.haem++
            if (got['Blood transfusion']) targeted.haemTransfused++
        }
        for (const [k, de] of [['requested', MDR.autopsyRequested], ['performed', MDR.autopsyPerformed]] as const)
            if (has(r[de])) {
                autopsy[k].recorded++
                if (yes(r[de])) autopsy[k].yes++
            }
        if (r[MDR.legibility]) inc(leg, r[MDR.legibility])
        inc(marital, r[MDR.marital] || NR)
        const g = num(r[MDR.gravida])
        if (g != null && g >= 1 && g <= 20) inc(grav, g === 1 ? '1 (first pregnancy)' : g <= 4 ? '2–4' : '5 or more')
        para[parityBand(num(r[MDR.para]))]++
        age[ageBand(num(r[MDR.age]))]++
        inc(ancB, r[MDR.ancBooked] || NR)
        const v = num(r[MDR.ancVisits])
        if (v != null && v >= 0) {
            vRec++
            if (v >= 4) v4++
        }
    }
    stayH.sort((a, b) => a - b)
    const mid = stayH.length >> 1
    stay.medianHours = !stayH.length ? null : stayH.length % 2 ? stayH[mid] : Math.round(((stayH[mid - 1] + stayH[mid]) / 2) * 10) / 10
    return {
        n: rows.length,
        complete,
        groups: bars(groups).filter((g) => g.label !== 'Unknown').concat(groups.Unknown ? [{ label: 'Unknown', n: groups.Unknown }] : []),
        causes: bars(causes),
        causeDetail: Object.entries(byCode).map(([code, n]) => ({ code, label: MDR.causeLabels[code], groups: maternalCauseGroups(code), n })).sort((a, b) => b.n - a.n),
        documented,
        facilities: [...fac.values()].sort((a, b) => b.n - a.n),
        delays: bars(delays).map((b) => ({ ...b, delay: MDR.delays[b.label][1], level: MDR.delays[b.label][2] })),
        anyDelay12,
        anyFactor,
        delayAny,
        levels,
        stay,
        referred,
        referredRecorded: refRec,
        referredFrom: bars(refFrom),
        deadOnArrival: doa,
        unconscious: unc,
        admission: Object.keys(MDR.admission).filter((p) => adm[p]).map((phase) => ({ phase, ...adm[phase] })),
        outcome: bars(outcome),
        daysAfter: ordered(daysAfter),
        labour: bars(labour),
        delivered,
        mode: bars(mode),
        place: bars(place),
        assistant: bars(assistant),
        partogram: { filled: pFilled, correct: pCorrect },
        complications: bars(comp),
        vitals: Object.keys(MDR.vitals).map((label) => ({ label, n: vit[label]?.yes || 0, recorded: vit[label]?.recorded || 0 })),
        interventions: Object.entries(inter).map(([label, v]) => ({ label, ...v })).sort((a, b) => b.any - a.any),
        targeted,
        autopsy,
        legibility: bars(leg),
        age: ordered(age),
        marital: bars(marital),
        gravida: ordered(grav),
        para: ordered(para),
        ancBooked: bars(ancB),
        ancVisits4: v4,
        ancVisitsRecorded: vRec,
        text: Object.keys(MDR.textPresence).map((label) => ({ label, n: textN[label] || 0 })),
        fields: FIELDS.map(([label]) => ({ label, recorded: filled[label] || 0 })),
    }
}

export interface ReviewFindings {
    perinatal: PerinatalFindings | null
    maternal: MaternalFindings | null
    activeByFacility: { pdn: Bar[]; pdr: Bar[]; mdn: Bar[]; mdr: Bar[] }
}

/** Load and summarise review findings for org units (with descendants) and a date range. */
export async function loadReviewFindings(eng: DataEngineLike, ous: string[], start: string, end: string, access: boolean | { per: boolean; mat: boolean }, onStep: (s: string, pct?: number) => void = () => {}, signal?: AbortSignal): Promise<ReviewFindings> {
    // each review form is read only if the account can read it (perinatal and maternal are separate programmes)
    const canPer = typeof access === 'boolean' ? access : access.per
    const canMat = typeof access === 'boolean' ? access : access.mat
    const canReviews = canPer || canMat
    const out: ReviewFindings = { perinatal: null, maternal: null, activeByFacility: { pdn: [], pdr: [], mdn: [], mdr: [] } }
    // active (not completed) events by facility
    const ACT = { pdn: ['gMC8hUMD4Zi', 'XO582jJT6aP'], pdr: ['HjkGOlFiGij', 'CGz50G2MY16'], mdn: ['ZJRDIb1joXP', 'vdKfzGrAVXa'], mdr: ['k7i7qPFQV5n', 'YXed7PnLRco'] } as const
    onStep('Active (not completed) events by facility', 2)
    for (const [k, [prog, stg]] of Object.entries(ACT) as [keyof typeof ACT, readonly [string, string]][]) {
        if ((k === 'pdr' && !canPer) || (k === 'mdr' && !canMat)) continue
        try {
            const d = (await eng.query({ r: { resource: `analytics/events/aggregate/${prog}`, params: { dimension: [`ou:${ous.join(';')};LEVEL-6`], stage: stg, startDate: start, endDate: end, outputType: 'EVENT', eventStatus: 'ACTIVE', showHierarchy: false } } }, { signal })).r
            const ix = (n: string) => d.headers.findIndex((h: { name: string }) => h.name === n)
            const names = d.metaData?.items || {}
            out.activeByFacility[k] = (d.rows || []).map((r: string[]) => ({ label: names[r[ix('ou')]]?.name || r[ix('ou')], n: Math.round(+r[ix('value')]) })).filter((b: Bar) => b.n > 0).sort((a: Bar, b: Bar) => b.n - a.n)
        } catch {
            /* facility level not available: leave empty */
        }
    }
    if (!canReviews) return out
    if (canPer) {
    onStep('Perinatal death reviews (structured answers)', 8)
    const cols = [
        PDR.type, ...Object.values(PDR.causeFlags), PDR.weight, PDR.weeks, PDR.fetalHeart, PDR.partograph, PDR.partographCorrect, PDR.resus, PDR.anc, PDR.ancVisits,
        PDR.hivTest, PDR.syphilisTest, PDR.hbTest, PDR.referred, PDR.referredFrom, ...Object.values(PDR.knownConditions), PDR.babyAgeMin, PDR.babyAgeHours, PDR.babyAgeDays,
        PDR.sex, PDR.pregType, PDR.place, PDR.mode, PDR.motherAge, PDR.parity, PDR.hivResult, PDR.arv, PDR.syphilisResult, PDR.hepB, PDR.decisionInterval, PDR.vaginalDespiteCS,
        ...Object.values(PDR.ancInterventions), ...Object.values(PDR.resusActions), ...Object.values(PDR.resusBy), ...Object.values(PDR.admissionReasons), ...Object.values(PDR.avoidable).map((a) => a[0]),
    ]
    const p = await pullWide(eng, PDR.program, PDR.stage, ous, start, end, cols, signal, (d, t) => onStep('Perinatal death reviews (structured answers)', 8 + Math.round((42 * d) / t)))
    if (!p.complete) throw new IncompleteReviewData('eHMIS returned an inconsistent set of perinatal review records (checked twice). Figures are withheld rather than shown incomplete — please reload in a few minutes.')
    onStep('Perinatal reviews: which free-text fields are filled in (presence only)', 52)
    const pres = await Promise.all([PDR.otherText, PDR.prematuritySpecify, PDR.avoidableComments, PDR.agreedActions].map((de) => presence(eng, PDR.program, PDR.stage, ous, start, end, de, signal)))
    if (pres.some((x) => !x.complete)) throw new IncompleteReviewData('eHMIS returned an inconsistent set of perinatal review records (free-text presence checks). Figures are withheld — please reload in a few minutes.')
    const [other, prem, comments, actions] = pres.map((x) => x.set)
    out.perinatal = summarisePerinatal(p.rows, { other, prem, comments, actions }, true)
    }
    if (!canMat) return out
    onStep('Maternal death reviews (structured answers)', 62)
    const mcols = [
        ...Object.values(MDR.causes), ...Object.values(MDR.delays).map((d) => d[0]), MDR.stayDays, MDR.stayHours, MDR.stayMins, MDR.referred, MDR.referredFrom, ...MDR.deadOnArrival, ...MDR.unconscious,
        MDR.age, MDR.gravida, MDR.para, MDR.ancBooked, MDR.ancVisits, MDR.outcome, MDR.marital, MDR.labour, MDR.delivered, MDR.daysAfter, MDR.place, MDR.partogramFilled, MDR.partogramCorrect,
        MDR.autopsyRequested, MDR.autopsyPerformed, MDR.legibility, ...Object.values(MDR.vitals), ...Object.values(MDR.mode), ...Object.values(MDR.assistant), ...Object.values(MDR.complications),
        ...Object.values(MDR.admission).flat(), ...Object.values(MDR.interventions).flat(),
    ]
    const m = await pullWide(eng, MDR.program, MDR.stage, ous, start, end, mcols, signal, (d, t) => onStep('Maternal death reviews (structured answers)', 62 + Math.round((28 * d) / t)))
    if (!m.complete) throw new IncompleteReviewData('eHMIS returned an inconsistent set of maternal review records (checked twice). Figures are withheld rather than shown incomplete — please reload in a few minutes.')
    onStep('Maternal reviews: which free-text fields are filled in (presence only)', 92)
    const tl = Object.entries(MDR.textPresence)
    const sets = await Promise.all(tl.map(([, de]) => presence(eng, MDR.program, MDR.stage, ous, start, end, de, signal)))
    if (sets.some((x) => !x.complete)) throw new IncompleteReviewData('eHMIS returned an inconsistent set of maternal review records (free-text presence checks). Figures are withheld — please reload in a few minutes.')
    out.maternal = summariseMaternal(m.rows, true, Object.fromEntries(tl.map(([l], i) => [l, sets[i].set])))
    return out
}

/** The findings currently on screen (set by the MPDSR page) so exports use exactly the same numbers. */
export const lastReviewFindings: { current: { unit: string; period: string; data: ReviewFindings } | null } = { current: null }
