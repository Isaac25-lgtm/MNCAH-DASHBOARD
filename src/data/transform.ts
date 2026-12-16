// Pure transformations from DHIS2 API responses to the engine's Dataset. No network here (unit-tested).
import { ANTIGENS, DATASETS, DX, REPORT_METRICS } from '../config/elements'
import type { Dataset, OrgUnit, RepSeries } from '../engine/types'

export interface AnalyticsResponse {
    headers: { name: string }[]
    rows: string[][]
    metaData?: { items?: Record<string, { name?: string }> }
}

const zeros = (n: number) => new Array(n).fill(0)
const col = (r: AnalyticsResponse, name: string) => r.headers.findIndex((h) => h?.name === name)

/** A structurally invalid analytics reply is rejected (the batch then counts as not loaded), never read as zeros. */
export class InvalidResponse extends Error {}
function need(r: AnalyticsResponse, names: string[]): number[] {
    if (!r || !Array.isArray(r.headers) || (r.rows != null && !Array.isArray(r.rows))) throw new InvalidResponse('analytics reply without headers/rows')
    const ix = names.map((n) => col(r, n))
    const miss = names.filter((_, i) => ix[i] < 0)
    if (miss.length) throw new InvalidResponse(`analytics reply missing column(s): ${miss.join(', ')}`)
    return ix
}
function num(v: unknown): number {
    const x = typeof v === 'number' ? v : parseFloat(String(v))
    if (!Number.isFinite(x)) throw new InvalidResponse(`non-numeric analytics value: ${String(v).slice(0, 20)}`)
    return x
}
function month(MI: Map<string, number>, pe: string): number {
    const i = MI.get(pe)
    if (i == null) throw new InvalidResponse(`analytics period outside the request: ${String(pe).slice(0, 12)}`)
    return i
}

/** HMIS 105/108 rows (dx, ou, pe, value) -> agg[leaf][key][monthIndex] (summed). */
export function addAggRows(ds: Dataset, r: AnalyticsResponse): void {
    const inv = Object.fromEntries(Object.entries(DX).map(([k, v]) => [v, k]))
    const MI = new Map(ds.months.map((m, i) => [m, i]))
    const [dx, ou, pe, val] = need(r, ['dx', 'ou', 'pe', 'value'])
    for (const row of r.rows || []) {
        const key = inv[row[dx]]
        if (!key || !ds.units[row[ou]]) continue
        const i = month(MI, row[pe])
        const a = (ds.agg[row[ou]] = ds.agg[row[ou]] || {})
        ;(a[key] = a[key] || zeros(ds.months.length))[i] += num(row[val])
    }
}

/** EPI rows with the category option combo dimension: u1 = options whose name contains "<1"; all = every option. */
export function addEpiRows(ds: Dataset, r: AnalyticsResponse): void {
    const inv = Object.fromEntries(Object.entries(ANTIGENS).map(([k, v]) => [v, k]))
    const MI = new Map(ds.months.map((m, i) => [m, i]))
    const names = r.metaData?.items || {}
    const [dx, co, ou, pe, val] = need(r, ['dx', 'co', 'ou', 'pe', 'value'])
    for (const row of r.rows || []) {
        const an = inv[row[dx]]
        if (!an || !ds.units[row[ou]]) continue
        const i = month(MI, row[pe])
        const e = (ds.epi[row[ou]] = ds.epi[row[ou]] || {})
        const x = (e[an] = e[an] || { u1: zeros(ds.months.length), all: zeros(ds.months.length) })
        const v = num(row[val])
        x.all[i] += v
        if ((names[row[co]]?.name || '').includes('<1')) x.u1[i] += v
    }
}

/** Reporting rate metrics rows (dx = dataset.METRIC). */
export function addRepRows(ds: Dataset, r: AnalyticsResponse): void {
    const MI = new Map(ds.months.map((m, i) => [m, i]))
    const map: Record<string, ['r105' | 'r108', keyof RepSeries]> = {}
    for (const [k, id] of Object.entries(DATASETS))
        for (const [f, metric] of Object.entries(REPORT_METRICS)) map[`${id}.${metric}`] = [k as 'r105' | 'r108', f as keyof RepSeries]
    const [dx, ou, pe, val] = need(r, ['dx', 'ou', 'pe', 'value'])
    const blank = () => ({ act: zeros(ds.months.length), exp: zeros(ds.months.length), ont: zeros(ds.months.length) })
    for (const row of r.rows || []) {
        const m = map[row[dx]]
        if (!m || !ds.units[row[ou]]) continue
        const i = month(MI, row[pe])
        const rep = (ds.rep[row[ou]] = ds.rep[row[ou]] || { r105: blank(), r108: blank() })
        rep[m[0]][m[1]][i] += Math.round(num(row[val]))
    }
}

/** Event aggregate rows (ou, pe, value) for one programme and status -> mpdsr[leaf][`${key}_${com|act}`]. */
export function addEventCountRows(ds: Dataset, r: AnalyticsResponse, key: string, status: 'COMPLETED' | 'ACTIVE'): void {
    const MI = new Map(ds.months.map((m, i) => [m, i]))
    const [ou, pe, val] = need(r, ['ou', 'pe', 'value'])
    const name = `${key}_${status.slice(0, 3).toLowerCase()}`
    for (const row of r.rows || []) {
        if (!ds.units[row[ou]]) continue
        const i = month(MI, row[pe])
        const q = (ds.mpdsr[row[ou]] = ds.mpdsr[row[ou]] || {})
        ;(q[name] = q[name] || zeros(ds.months.length))[i] += Math.round(num(row[val]))
    }
}

const d10 = (s?: string | null): Date | null => {
    if (!s) return null
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (!m) return null
    const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
    return date.toISOString().slice(0, 10) === m[0] ? date : null
}

/** A blank death date or certificate link is valid. The event itself still needs a date and a mapped unit. */
export function completeTimelinessPage(r: AnalyticsResponse, total: number, timingColumn: string, leafOf: (ou: string) => string | null): boolean {
    if (!Array.isArray(r?.headers) || !Array.isArray(r.rows) || r.rows.length !== total) return false
    const [event, date, unit, timing] = ['psi', 'eventdate', 'ou', timingColumn].map((name) => col(r, name))
    if ([event, date, unit, timing].some((i) => i < 0)) return false
    const ids = new Set<string>()
    for (const row of r.rows) {
        if (!Array.isArray(row) || [event, date, unit, timing].some((i) => !(i in row))) return false
        const id = row[event]
        if (typeof id !== 'string' || !id.trim() || ids.has(id) || !d10(row[date]) || !row[unit] || !leafOf(row[unit])) return false
        ids.add(id)
    }
    return true
}
/** Dates typed into text fields come in many shapes (as found in eHMIS). */
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
/**
 * Dates of death typed into text fields come in many shapes in eHMIS ("2026-01-05 03:30 PM", "2025-10-10 at 14:00",
 * "05/11/2025, 10.30", "9/FEB/2026 10:00 HOURS"). The calendar date is taken from the start of the text; malformed or
 * impossible dates (e.g. "2025-08-2025", month 13, 31 June) and time-only entries are rejected (counted as unknown).
 * Validated against the owner's private validation deck (maternal notifications on time) - E33.
 */
export function parseLooseDate(s?: string | null): Date | null {
    if (!s) return null
    const t = String(s).trim().toUpperCase()
    const ok = (y: number, mo: number, d: number) => {
        if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null
        const dt = new Date(Date.UTC(y, mo - 1, d))
        return dt.getUTCMonth() === mo - 1 ? dt : null
    }
    let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/)
    if (m) return ok(+m[1], +m[2], +m[3])
    m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/)
    if (m) return ok(+m[3], +m[2], +m[1])
    m = t.match(/^(\d{1,2})[ /.-]?([A-Z]{3})[A-Z]*[ /.-]?(\d{4})(?!\d)/)
    if (m && MONTHS.includes(m[2])) return ok(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1])
    return null
}
const days = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 86400000)

/**
 * Timeliness categories from minimised event lines: in (<= limit days), late, unk (no usable date), neg (impossible:
 * event before death). Only aggregates are kept; lines are discarded by the caller.
 */
export function addTimelinessRows(
    ds: Dataset,
    r: AnalyticsResponse,
    opt: { stage: string; column: string; metric: string; limitDays: number; via: 'date' | 'mccd'; mccd?: Map<string, Date>; leafOf: (ouUid: string) => string | null; facOf?: (ouUid: string) => string | null }
): { rows: number; distinct: number } {
    const MI = new Map(ds.months.map((m, i) => [m, i]))
    const ix = (n: string) => col(r, n)
    const [cEv, cOu, cPsi, cVal, cOuName] = [ix('eventdate'), ix('ou'), ix('psi'), ix(`${opt.stage}.${opt.column}`), ix('ouname')]
    const seen = new Set<string>()
    for (const row of r.rows || []) {
        if (cPsi >= 0) {
            if (seen.has(row[cPsi])) continue // each event counted once, even if a row is repeated
            seen.add(row[cPsi])
        }
        const uid = opt.leafOf(row[cOu] || '')
        const ev = d10(row[cEv])
        if (!uid || !ev) continue
        const mk = `${ev.getUTCFullYear()}${String(ev.getUTCMonth() + 1).padStart(2, '0')}`
        const i = MI.get(mk)
        if (i == null) continue
        const v = row[cVal]
        let death: Date | null = null
        if (opt.via === 'date') death = parseLooseDate(v)
        else if (v && opt.mccd) death = opt.mccd.get(String(v).trim()) || null
        const delta = death ? days(ev, death) : null
        const cat = delta == null ? 'unk' : delta < 0 ? 'neg' : delta <= opt.limitDays ? 'in' : 'late'
        const q = (ds.mpdsr[uid] = ds.mpdsr[uid] || {})
        const name = `${opt.metric}_${cat}`
        ;(q[name] = q[name] || zeros(ds.months.length))[i] += 1
        {
            // per-facility counts (aggregate only): the "wrong dates" list and facility-level MPDSR timeliness.
            // Records entered below facility level count for their facility; records above facility level are kept per
            // district as "above facility" so district = facilities + above-facility exactly.
            const raw = row[cOu]
            const fo = opt.facOf ? opt.facOf(raw) : raw
            if (!fo) {
                ds.mpdsrAbove = ds.mpdsrAbove || {}
                const ab = (ds.mpdsrAbove[uid] = ds.mpdsrAbove[uid] || {})
                ;(ab[name] = ab[name] || zeros(ds.months.length))[i] += 1
                continue
            }
            ds.mpdsrFac = ds.mpdsrFac || {}
            ds.facNames = ds.facNames || {}
            const f = (ds.mpdsrFac[fo] = ds.mpdsrFac[fo] || {})
            ;(f[name] = f[name] || zeros(ds.months.length))[i] += 1
            if (cOuName >= 0 && row[cOuName] && (raw === fo || !ds.facNames[fo])) ds.facNames[fo] = row[cOuName] // a sub-unit's name never replaces its facility's
            ds.facDistrict = ds.facDistrict || {}
            ds.facDistrict[fo] = uid
        }
    }
    return { rows: (r.rows || []).length, distinct: seen.size }
}

/** Build the org-unit tree (levels 1-3, or the user's subtree) from organisationUnits API rows. */
export function buildUnits(rows: { id: string; name: string; level: number; parent?: { id: string } | null }[], root: string): Record<string, OrgUnit> {
    const units: Record<string, OrgUnit> = {}
    for (const r of rows) units[r.id] = { id: r.id, name: r.name.trim(), level: r.level, parent: r.parent?.id ?? null, children: [] }
    for (const u of Object.values(units)) {
        if (u.id === root) u.parent = null
        else if (u.parent && units[u.parent]) units[u.parent].children.push(u.id)
        else u.parent = null
    }
    for (const u of Object.values(units)) u.children.sort((a, b) => units[a].name.localeCompare(units[b].name))
    return units
}
