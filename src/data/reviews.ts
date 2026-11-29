// MPDSR review findings ("critical obstetric analysis"): structured answers on MCH 017 (perinatal) and MCH 020 (maternal)
// death review forms, for the selected unit and period. Definitions validated against the owner's Acholi deck (E34).
// Privacy: completed reviews only; structured fields only; free-text fields are only tested for presence ON THE SERVER
// (filter NE:NV) - their content is never requested. Event lines are reduced to counts here and then discarded.
import { MDR, maternalCauseGroups, PDR } from '../config/reviewForms'
import type { DataEngineLike } from './loader'

type Row = Record<string, string>
const yes = (v?: string) => v === '1' || v === 'true' || v === 'TRUE' || v === 'Yes'
const num = (v?: string) => (v == null || v === '' ? null : Number(v))

/** F9 rule: count first, then ONE page large enough for every row, ordered; audit distinct = total. */
async function pull(eng: DataEngineLike, program: string, stage: string, ous: string[], start: string, end: string, cols: string[], filter?: string, signal?: AbortSignal) {
    const base: Record<string, unknown> = {
        dimension: [`ou:${ous.join(';')}`, ...cols.map((c) => `${stage}.${c}`)], stage, startDate: start, endDate: end,
        ouMode: 'DESCENDANTS', outputType: 'EVENT', eventStatus: 'COMPLETED',
    }
    if (filter) base.filter = `${stage}.${filter}:NE:NV`
    const head = (await eng.query({ r: { resource: `analytics/events/query/${program}`, params: { ...base, pageSize: 1, page: 1, totalPages: true } } }, { signal })).r
    const total: number = head.metaData?.pager?.total ?? head.pager?.total ?? 0
    if (!total) return { rows: [] as Row[], complete: true }
    const d = (await eng.query({ r: { resource: `analytics/events/query/${program}`, params: { ...base, pageSize: total, page: 1, asc: 'eventdate' } } }, { signal })).r
    const names: string[] = d.headers.map((h: { name: string }) => h.name.replace(`${stage}.`, ''))
    const rows: Row[] = d.rows.map((r: string[]) => Object.fromEntries(names.map((n, i) => [n, r[i]])))
    return { rows, complete: new Set(rows.map((r) => r.psi)).size === total }
}

export interface Bar {
    label: string
    n: number
}
export interface PerinatalFindings {
    n: number
    complete: boolean
    types: { type: string; n: number; causes: Bar[]; noCause: number }[]
    typeNotRecorded: number
    otherEntries: number
    quarters: { label: string; n: number; noCause: number }[]
    facilities: { name: string; n: number; other: number; noCause: number }[]
    weight: Bar[]
    gestation: Bar[]
    freshSB: { n: number; fhPresent: number; fhAbsent: number; fhUnknown: number }
    partograph: Bar[]
    neonatal: { n: number; resus: number; resusRecorded: number; apgarLow: number; apgarRecorded: number }
    anc: { attended: number; recorded: number; visits4: number; visitsRecorded: number; hiv: number; syphilis: number; hb: number }
    knownConditions: Bar[]
    referred: number
}
export interface MaternalFindings {
    n: number
    complete: boolean
    groups: Bar[]
    causes: Bar[]
    documented: number
    facilities: { name: string; n: number; none: number }[]
    delays: (Bar & { delay: 1 | 2 | 3; level: string })[]
    anyDelay12: number
    delayAny: [number, number, number]
    levels: { community: number; system: number; worker: number }
    stay: { lt24: number; h24_48: number; ge48: number; unknown: number }
    referred: number
    deadOnArrival: number
    unconscious: number
    age: Bar[]
    ancBooked: Bar[]
    ancVisits4: number
    ancVisitsRecorded: number
}

const qOf = (d: string) => {
    const m = +d.slice(5, 7)
    const y = +d.slice(0, 4)
    const fy = m >= 7 ? y : y - 1
    const q = m >= 7 ? (m <= 9 ? 1 : 2) : m <= 3 ? 3 : 4
    return { key: `${fy}${q}`, label: `Q${q} ${String(fy).slice(2)}/${String(fy + 1).slice(2)}` }
}
const bars = (c: Record<string, number>) => Object.entries(c).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n)

export function summarisePerinatal(rows: Row[], other: Set<string>, prem: Set<string>, complete = true): PerinatalFindings {
    const types = new Map<string, { n: number; causes: Record<string, number>; noCause: number }>()
    const quarters = new Map<string, { label: string; n: number; noCause: number }>()
    const fac = new Map<string, { name: string; n: number; other: number; noCause: number }>()
    const weight: Record<string, number> = { '< 1,000 g': 0, '1,000–1,499 g': 0, '1,500–2,499 g': 0, '≥ 2,500 g': 0, 'Not recorded': 0 }
    const gest: Record<string, number> = { '< 28 weeks': 0, '28–33 weeks': 0, '34–36 weeks': 0, '≥ 37 weeks': 0, 'Not recorded': 0 }
    const parto: Record<string, number> = {}
    const known: Record<string, number> = {}
    const fsb = { n: 0, fhPresent: 0, fhAbsent: 0, fhUnknown: 0 }
    const neo = { n: 0, resus: 0, resusRecorded: 0, apgarLow: 0, apgarRecorded: 0 }
    const anc = { attended: 0, recorded: 0, visits4: 0, visitsRecorded: 0, hiv: 0, syphilis: 0, hb: 0 }
    let typeNotRecorded = 0
    let referred = 0
    for (const r of rows) {
        const t = r[PDR.type] || ''
        if (!t) typeNotRecorded++
        const key = t || 'Type not recorded'
        if (!types.has(key)) types.set(key, { n: 0, causes: {}, noCause: 0 })
        const T = types.get(key)!
        T.n++
        let hit = false
        for (const [name, de] of Object.entries(PDR.causeFlags))
            if (yes(r[de])) {
                T.causes[name] = (T.causes[name] || 0) + 1
                hit = true
            }
        if (prem.has(r.psi)) {
            T.causes['Prematurity complications'] = (T.causes['Prematurity complications'] || 0) + 1
            hit = true
        }
        if (other.has(r.psi)) {
            T.causes['Other / free-text'] = (T.causes['Other / free-text'] || 0) + 1
            hit = true
        }
        if (!hit) T.noCause++
        const q = qOf(r.eventdate || '')
        const Q = quarters.get(q.key) || { label: q.label, n: 0, noCause: 0 }
        Q.n++
        if (!hit) Q.noCause++
        quarters.set(q.key, Q)
        const F = fac.get(r.ou) || { name: r.ouname || r.ou, n: 0, other: 0, noCause: 0 }
        F.n++
        if (other.has(r.psi)) F.other++
        if (!hit) F.noCause++
        fac.set(r.ou, F)
        const w = num(r[PDR.weight])
        weight[w == null || w <= 0 ? 'Not recorded' : w < 1000 ? '< 1,000 g' : w < 1500 ? '1,000–1,499 g' : w < 2500 ? '1,500–2,499 g' : '≥ 2,500 g']++
        const g = num(r[PDR.weeks])
        gest[g == null || g <= 0 || g > 45 ? 'Not recorded' : g < 28 ? '< 28 weeks' : g < 34 ? '28–33 weeks' : g < 37 ? '34–36 weeks' : '≥ 37 weeks']++
        const pv = r[PDR.partograph] || 'Not recorded'
        parto[pv] = (parto[pv] || 0) + 1
        for (const [name, de] of Object.entries(PDR.knownConditions)) if (yes(r[de])) known[name] = (known[name] || 0) + 1
        if (/fresh/i.test(t)) {
            fsb.n++
            const fh = r[PDR.fetalHeart]
            if (fh === '' || fh == null) fsb.fhUnknown++
            else if (yes(fh)) fsb.fhPresent++
            else fsb.fhAbsent++
        }
        if (/neonatal/i.test(t)) {
            neo.n++
            if (r[PDR.resus] !== '' && r[PDR.resus] != null) {
                neo.resusRecorded++
                if (yes(r[PDR.resus])) neo.resus++
            }
            const a5 = num(r[PDR.apgar5])
            if (a5 != null && a5 >= 0 && a5 <= 10) {
                neo.apgarRecorded++
                if (a5 < 7) neo.apgarLow++
            }
        }
        const at = r[PDR.anc]
        if (at !== '' && at != null) {
            anc.recorded++
            if (yes(at)) anc.attended++
        }
        const v = num(r[PDR.ancVisits])
        if (v != null && v >= 0) {
            anc.visitsRecorded++
            if (v >= 4) anc.visits4++
        }
        if (yes(r[PDR.hivTest])) anc.hiv++
        if (yes(r[PDR.syphilisTest])) anc.syphilis++
        if (yes(r[PDR.hbTest])) anc.hb++
        if (yes(r[PDR.referred])) referred++
    }
    const order = ['Neonatal Death', 'Fresh Still Birth', 'Macerated still Birth']
    return {
        n: rows.length,
        complete,
        types: [...types.entries()]
            .filter(([k]) => k !== 'Type not recorded')
            .sort((a, b) => (order.indexOf(a[0]) + 99) % 99 - (order.indexOf(b[0]) + 99) % 99)
            .map(([type, v]) => ({ type, n: v.n, causes: bars(v.causes), noCause: v.noCause })),
        typeNotRecorded,
        otherEntries: rows.filter((r) => other.has(r.psi)).length,
        quarters: [...quarters.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, v]) => v),
        facilities: [...fac.values()].sort((a, b) => b.n - a.n),
        weight: Object.entries(weight).map(([label, n]) => ({ label, n })),
        gestation: Object.entries(gest).map(([label, n]) => ({ label, n })),
        freshSB: fsb,
        partograph: bars(parto),
        neonatal: neo,
        anc,
        knownConditions: bars(known),
        referred,
    }
}

export function summariseMaternal(rows: Row[], complete = true): MaternalFindings {
    const groups: Record<string, number> = {}
    const causes: Record<string, number> = {}
    const fac = new Map<string, { name: string; n: number; none: number }>()
    const delays: Record<string, number> = {}
    const levels = { community: 0, system: 0, worker: 0 }
    const delayAny: [number, number, number] = [0, 0, 0]
    const stay = { lt24: 0, h24_48: 0, ge48: 0, unknown: 0 }
    const age: Record<string, number> = { 'Under 20': 0, '20–34': 0, '35 and over': 0, 'Not recorded': 0 }
    const ancB: Record<string, number> = {}
    let documented = 0
    let anyDelay12 = 0
    let referred = 0
    let doa = 0
    let unc = 0
    let v4 = 0
    let vRec = 0
    for (const r of rows) {
        const gs = new Set<string>()
        for (const [code, de] of Object.entries(MDR.causes))
            if (yes(r[de])) {
                causes[MDR.causeLabels[code]] = (causes[MDR.causeLabels[code]] || 0) + 1
                maternalCauseGroups(code).forEach((g) => gs.add(g))
            }
        gs.forEach((g) => (groups[g] = (groups[g] || 0) + 1))
        const structured = [...gs].some((g) => g !== 'Unknown')
        if (structured) documented++
        const F = fac.get(r.ou) || { name: r.ouname || r.ou, n: 0, none: 0 }
        F.n++
        if (!structured) F.none++
        fac.set(r.ou, F)
        const lv = { community: false, system: false, worker: false }
        const dl = [false, false, false]
        for (const [label, [de, d, level]] of Object.entries(MDR.delays))
            if (yes(r[de])) {
                delays[label] = (delays[label] || 0) + 1
                lv[level] = true
                dl[d - 1] = true
            }
        if (yes(r[MDR.delays['Delay before seeking care'][0]]) || yes(r[MDR.delays['Delay reaching a health facility'][0]])) anyDelay12++
        ;(Object.keys(lv) as (keyof typeof lv)[]).forEach((k) => lv[k] && levels[k]++)
        dl.forEach((x, i) => x && delayAny[i]++)
        const dd = num(r[MDR.stayDays])
        const hh = num(r[MDR.stayHours])
        const mm = num(r[MDR.stayMins])
        if (dd == null && hh == null && mm == null) stay.unknown++
        else {
            const h = (dd || 0) * 24 + (hh || 0) + (mm || 0) / 60
            if (h < 24) stay.lt24++
            else if (h < 48) stay.h24_48++
            else stay.ge48++
        }
        if (yes(r[MDR.referred])) referred++
        if (MDR.deadOnArrival.some((de) => yes(r[de]))) doa++
        if (MDR.unconscious.some((de) => yes(r[de]))) unc++
        const a = num(r[MDR.age])
        age[a == null || a < 10 || a > 60 ? 'Not recorded' : a < 20 ? 'Under 20' : a < 35 ? '20–34' : '35 and over']++
        const b = r[MDR.ancBooked] || 'Not recorded'
        ancB[b] = (ancB[b] || 0) + 1
        const v = num(r[MDR.ancVisits])
        if (v != null && v >= 0) {
            vRec++
            if (v >= 4) v4++
        }
    }
    return {
        n: rows.length, complete, groups: bars(groups).filter((g) => g.label !== 'Unknown').concat(groups.Unknown ? [{ label: 'Unknown', n: groups.Unknown }] : []),
        causes: bars(causes), documented, facilities: [...fac.values()].sort((a, b) => b.n - a.n),
        delays: bars(delays).map((b) => ({ ...b, delay: MDR.delays[b.label][1], level: MDR.delays[b.label][2] })),
        anyDelay12, delayAny, levels, stay, referred, deadOnArrival: doa, unconscious: unc,
        age: Object.entries(age).map(([label, n]) => ({ label, n })), ancBooked: bars(ancB), ancVisits4: v4, ancVisitsRecorded: vRec,
    }
}

export interface ReviewFindings {
    perinatal: PerinatalFindings | null
    maternal: MaternalFindings | null
    activeByFacility: { pdn: Bar[]; pdr: Bar[]; mdn: Bar[]; mdr: Bar[] }
}

/** Load and summarise review findings for org units (with descendants) and a date range. */
export async function loadReviewFindings(eng: DataEngineLike, ous: string[], start: string, end: string, canReviews: boolean, onStep: (s: string) => void = () => {}, signal?: AbortSignal): Promise<ReviewFindings> {
    const out: ReviewFindings = { perinatal: null, maternal: null, activeByFacility: { pdn: [], pdr: [], mdn: [], mdr: [] } }
    // active (not completed) events by facility
    const ACT = { pdn: ['gMC8hUMD4Zi', 'XO582jJT6aP'], pdr: ['HjkGOlFiGij', 'CGz50G2MY16'], mdn: ['ZJRDIb1joXP', 'vdKfzGrAVXa'], mdr: ['k7i7qPFQV5n', 'YXed7PnLRco'] } as const
    onStep('Active (not completed) events by facility')
    for (const [k, [prog, stg]] of Object.entries(ACT) as [keyof typeof ACT, readonly [string, string]][]) {
        if (!canReviews && (k === 'pdr' || k === 'mdr')) continue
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
    onStep('Perinatal death reviews (structured answers)')
    const cols = [PDR.type, ...Object.values(PDR.causeFlags), PDR.weight, PDR.weeks, PDR.fetalHeart, PDR.partograph, PDR.partographCorrect, PDR.resus, PDR.apgar5, PDR.anc, PDR.ancVisits, PDR.hivTest, PDR.syphilisTest, PDR.hbTest, PDR.referred, ...Object.values(PDR.knownConditions)]
    const p = await pull(eng, PDR.program, PDR.stage, ous, start, end, cols, undefined, signal)
    onStep('Perinatal reviews with "Other" / prematurity text (presence only)')
    const other = new Set((await pull(eng, PDR.program, PDR.stage, ous, start, end, [], PDR.otherText, signal)).rows.map((r) => r.psi))
    const prem = new Set((await pull(eng, PDR.program, PDR.stage, ous, start, end, [], PDR.prematuritySpecify, signal)).rows.map((r) => r.psi))
    out.perinatal = summarisePerinatal(p.rows, other, prem, p.complete)
    onStep('Maternal death reviews (structured answers)')
    const mcols = [...Object.values(MDR.causes), ...Object.values(MDR.delays).map((d) => d[0]), MDR.stayDays, MDR.stayHours, MDR.stayMins, MDR.referred, ...MDR.deadOnArrival, ...MDR.unconscious, MDR.age, MDR.gravida, MDR.para, MDR.ancBooked, MDR.ancVisits]
    const m = await pull(eng, MDR.program, MDR.stage, ous, start, end, mcols, undefined, signal)
    out.maternal = summariseMaternal(m.rows, m.complete)
    return out
}

/** The findings currently on screen (set by the MPDSR page) so exports use exactly the same numbers. */
export const lastReviewFindings: { current: { unit: string; period: string; data: ReviewFindings } | null } = { current: null }
