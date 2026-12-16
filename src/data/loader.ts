// Live data loading through the DHIS2 App Runtime (same-origin, the signed-in user's own session and permissions).
// Everything is read-only GET. Line-level MPDSR rows are reduced to monthly counts in memory and discarded (OD-07).
import { ANTIGENS, DATASETS, DX, MCCD_PROGRAM, MPDSR_PROGRAMS, NATIONAL, REPORT_METRICS, TIMELINESS } from '../config/elements'
import { monthRange } from '../engine/periods'
import type { Dataset, OrgUnit } from '../engine/types'
import {
    addAggRows,
    addEpiRows,
    addEventCountRows,
    addRepRows,
    addTimelinessRows,
    buildUnits,
    completeTimelinessPage,
    type AnalyticsResponse,
} from './transform'

export interface DataEngineLike {
    query: (q: Record<string, { resource: string; id?: string; params?: Record<string, unknown> }>, opts?: { signal?: AbortSignal }) => Promise<any>
}

export interface UserScope {
    username: string
    displayName: string
    roots: { id: string; name: string; level: number; path: string }[]
    /** read access to each MPDSR programme (sharing in eHMIS) */
    mpdsr: { notifications: boolean; reviews: boolean; certificates: boolean; programs?: { pdn: boolean; pdr: boolean; mdn: boolean; mdr: boolean } }
}

export type Progress = (done: number, total: number, label: string) => void

const get = async (eng: DataEngineLike, resource: string, params: Record<string, unknown>, signal?: AbortSignal) =>
    (await eng.query({ r: { resource, params } }, { signal })).r

/** Who is signed in and what they may see (data-view org units take precedence, as in DHIS2 analytics). */
export async function loadUserScope(eng: DataEngineLike, signal?: AbortSignal): Promise<UserScope> {
    const me = await get(eng, 'me', {
        fields: 'username,displayName,organisationUnits[id,displayName,level,path],dataViewOrganisationUnits[id,displayName,level,path]',
    }, signal)
    const raw: any[] = (me.dataViewOrganisationUnits?.length ? me.dataViewOrganisationUnits : me.organisationUnits) || []
    // keep only top-most roots (drop any root that sits under another root)
    const roots = raw
        .filter((o) => !raw.some((p) => p.id !== o.id && String(o.path).includes(`/${p.id}/`)))
        .map((o) => ({ id: o.id, name: o.displayName, level: o.level, path: o.path }))
        .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
    const ids = [...Object.values(MPDSR_PROGRAMS).map((p) => p.program), MCCD_PROGRAM]
    let readable = new Set<string>()
    try {
        const pr = await get(eng, 'programs', { filter: `id:in:[${ids.join(',')}]`, fields: 'id,access[data[read]]', paging: false }, signal)
        readable = new Set((pr.programs || []).filter((p: any) => p.access?.data?.read).map((p: any) => p.id))
    } catch {
        /* no metadata access: MPDSR hidden */
    }
    return {
        username: me.username,
        displayName: me.displayName,
        roots,
        mpdsr: {
            // each programme is used if it is readable on its own; the others are "not available"
            notifications: readable.has(MPDSR_PROGRAMS.pdn.program) || readable.has(MPDSR_PROGRAMS.mdn.program),
            reviews: readable.has(MPDSR_PROGRAMS.pdr.program) || readable.has(MPDSR_PROGRAMS.mdr.program),
            certificates: readable.has(MCCD_PROGRAM),
            programs: {
                pdn: readable.has(MPDSR_PROGRAMS.pdn.program),
                pdr: readable.has(MPDSR_PROGRAMS.pdr.program),
                mdn: readable.has(MPDSR_PROGRAMS.mdn.program),
                mdr: readable.has(MPDSR_PROGRAMS.mdr.program),
            },
        },
    }
}

/** Default window: from July two financial years before the current one, to the last complete month. */
export function defaultWindow(today = new Date()): string[] {
    // the calendar month in Uganda (East Africa Time, UTC+3, no daylight saving), whatever the browser's timezone
    const ug = new Date(today.getTime() + 3 * 3600 * 1000)
    const y = ug.getUTCFullYear()
    const m = ug.getUTCMonth() + 1
    const last = m === 1 ? `${y - 1}12` : `${y}${String(m - 1).padStart(2, '0')}`
    const fyStart = m >= 7 ? y : y - 1
    return monthRange(`${fyStart - 2}07`, last)
}

const chunk = <T,>(a: T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

async function pool<T>(tasks: (() => Promise<T>)[], size: number): Promise<T[]> {
    const out: T[] = new Array(tasks.length)
    let next = 0
    await Promise.all(
        Array.from({ length: Math.min(size, tasks.length) }, async () => {
            while (next < tasks.length) {
                const i = next++
                out[i] = await tasks[i]()
            }
        })
    )
    return out
}

export interface LoadResult {
    ds: Dataset
    warnings: string[]
    /** facility/sub-county UID -> district UID (for MPDSR line mapping and facility drill-down) */
    facilityDistrict: Map<string, string>
}

/**
 * Load the dashboard dataset for the user's scope: org-unit tree (levels 1-3 inside the user's roots), HMIS 105/108
 * aggregates, EPI doses, reporting completeness, MPDSR counts and timeliness, monthly over `months`.
 */
export async function loadDataset(eng: DataEngineLike, scope: UserScope, months: string[], onProgress: Progress = () => {}, signal?: AbortSignal): Promise<LoadResult> {
    const warnings: string[] = []
    // ---- org units (levels <= 3 inside each root), plus a synthetic root when the user has several
    const unitRows: any[] = []
    // only roots at district level or above can be analysed (facility-only accounts are stopped before loading)
    const roots = scope.roots.filter((r) => r.level <= 3)
    if (roots.length < scope.roots.length) warnings.push(`${scope.roots.length - roots.length} of your organisation units are below district level and are shown through their district only if it is also assigned to you.`)
    for (const r of roots) {
        const res = await get(eng, 'organisationUnits', {
            filter: [`path:like:${r.id}`, 'level:le:3'],
            fields: 'id,displayName,level,parent[id]',
            paging: false,
        }, signal)
        unitRows.push(...(res.organisationUnits || []).map((o: any) => ({ id: o.id, name: o.displayName, level: o.level, parent: o.parent })))
    }
    let root = roots.length === 1 ? roots[0].id : '__mine__'
    const units: Record<string, OrgUnit> = buildUnits(unitRows, root)
    if (root === '__mine__') {
        units[root] = { id: root, name: 'My organisation units', level: 1, parent: null, children: roots.map((r) => r.id).filter((id) => units[id]) }
        roots.forEach((r) => units[r.id] && (units[r.id].parent = root))
    }
    if (roots.length === 1 && roots[0].id === NATIONAL) root = NATIONAL
    const ds: Dataset = { months, units, root, agg: {}, epi: {}, mpdsr: {}, rep: {} }
    const rootsOu = roots
    const ouDim = rootsOu.map((r) => `${r.id};LEVEL-3`)
    const monthChunks = chunk(months, 12)

    // ---- task list
    type Task = { label: string; run: () => Promise<void>; mp?: string; src?: 'agg' | 'epi' | 'rep'; months?: string[] }
    const tasks: Task[] = []
    for (const ou of ouDim)
        for (const ch of monthChunks) {
            const pe = `pe:${ch.join(';')}`
            tasks.push({
                src: 'agg',
                months: ch,
                label: 'MNCAH data (HMIS 105/108)',
                run: async () => addAggRows(ds, await get(eng, 'analytics', { dimension: [`dx:${Object.values(DX).join(';')}`, `ou:${ou}`, pe] }, signal)),
            })
            tasks.push({
                src: 'epi',
                months: ch,
                label: 'Immunisation doses',
                run: async () => addEpiRows(ds, await get(eng, 'analytics', { dimension: [`dx:${Object.values(ANTIGENS).join(';')}`, 'co', `ou:${ou}`, pe] }, signal)),
            })
            tasks.push({
                src: 'rep',
                months: ch,
                label: 'Reporting completeness',
                run: async () => {
                    const dx = Object.values(DATASETS).flatMap((d) => Object.values(REPORT_METRICS).map((m) => `${d}.${m}`)).join(';')
                    addRepRows(ds, await get(eng, 'analytics', { dimension: [`dx:${dx}`, `ou:${ou}`, pe] }, signal))
                },
            })
            for (const [key, p] of Object.entries(MPDSR_PROGRAMS)) {
                const allowed = scope.mpdsr.programs ? scope.mpdsr.programs[key as 'pdn' | 'pdr' | 'mdn' | 'mdr'] : key.endsWith('n') ? scope.mpdsr.notifications : scope.mpdsr.reviews
                if (!allowed) {
                    // no access: the programme is "not available", never shown as 0
                    if (!(ds.mpdsrUnavailable || []).includes(key)) ds.mpdsrUnavailable = [...(ds.mpdsrUnavailable || []), key]
                    continue
                }
                for (const status of ['COMPLETED', 'ACTIVE'] as const)
                    tasks.push({
                        mp: key,
                        label: 'MPDSR notifications and reviews',
                        run: async () =>
                            addEventCountRows(ds, await get(eng, `analytics/events/aggregate/${p.program}`, {
                                dimension: [`ou:${ou}`, pe], stage: p.stage, outputType: 'EVENT', eventStatus: status,
                            }, signal), key, status),
                    })
            }
        }
    let done = 0
    const total = tasks.length + (scope.mpdsr.notifications || scope.mpdsr.reviews ? 6 : 0)
    const failed = new Set<string>()
    await pool(
        tasks.map((t) => async () => {
            try {
                try {
                    await t.run()
                } catch (e: any) {
                    if (signal?.aborted) throw e
                    await t.run() // one retry: most failures are transient
                }
            } catch (e: any) {
                if (signal?.aborted) throw e
                failed.add(t.label)
                // a failed HMIS batch: the affected months are recorded so dependent figures are withheld (never 0)
                if (t.src && t.months) ds.loadGaps = [...(ds.loadGaps || []), { source: t.src, months: t.months }]
                // a failed MPDSR count load makes that programme "not available" (never zero)
                if (t.mp && !(ds.mpdsrUnavailable || []).includes(t.mp)) ds.mpdsrUnavailable = [...(ds.mpdsrUnavailable || []), t.mp]
            }
            onProgress(++done, total, t.label)
        }),
        3
    )
    failed.forEach((l) => warnings.push(`${l}: some data could not be loaded from eHMIS, even after a retry. The affected figures are withheld (shown as —), not counted as zero.`))

    // ---- MPDSR timeliness (minimised lines, single-page audited pulls; F9 rule)
    const facilityDistrict = new Map<string, string>()
    const facilityOf = new Map<string, string>() // org unit at level 6 or below -> its level-6 facility
    if ((scope.mpdsr.notifications || scope.mpdsr.reviews) && rootsOu.length) {
        try {
            for (const r of rootsOu) {
                const res = await get(eng, 'organisationUnits', { filter: [`path:like:${r.id}`, 'level:ge:3'], fields: 'id,path', paging: false }, signal)
                for (const o of res.organisationUnits || []) {
                    const parts = String(o.path).split('/')
                    const d = parts.find((id: string) => units[id]?.level === 3)
                    if (d) facilityDistrict.set(o.id, d)
                    if (parts.length > 6 && parts[6]) facilityOf.set(o.id, parts[6]) // path '/L1/L2/L3/L4/L5/L6/…'
                }
            }
            onProgress(++done, total, 'Facility hierarchy')
            const start = `${months[0].slice(0, 4)}-${months[0].slice(4)}-01`
            const lastM = months[months.length - 1]
            const endD = new Date(Date.UTC(+lastM.slice(0, 4), +lastM.slice(4), 0))
            const end = endD.toISOString().slice(0, 10)
            let mccd: Map<string, Date> | undefined
            if (scope.mpdsr.reviews && scope.mpdsr.certificates) {
                mccd = new Map()
                const after = `${+months[0].slice(0, 4) - 1}-${months[0].slice(4)}-01`
                let page = 1
                let pages = 1
                let certOk = true
                let certTotal: number | null = null
                const certIds = new Set<string>()
                while (page <= pages) {
                    const PS = 10000
                    const ev = await get(eng, 'tracker/events', {
                        program: MCCD_PROGRAM, occurredAfter: after, occurredBefore: new Date().toISOString().slice(0, 10),
                        fields: 'event,occurredAt', pageSize: PS, page, totalPages: true,
                    }, signal)
                    const got = ev.events ?? ev.instances
                    // every advertised page must carry a list; otherwise the certificate set is incomplete
                    if (!Array.isArray(got)) {
                        certOk = false
                        break
                    }
                    const list = got
                    for (const e of list) if (e && typeof e.event === 'string') certIds.add(e.event)
                    for (const e of list) {
                        const m = String(e.occurredAt || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
                        if (m) mccd.set(e.event, new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])))
                    }
                    const pc = ev.pager?.pageCount ?? ev.pageCount
                    // without page-count metadata, a full page cannot prove it was the last one: timeliness is withheld
                    if (typeof pc !== 'number' && list.length >= PS) {
                        certOk = false
                        break
                    }
                    pages = typeof pc === 'number' ? pc : 1
                    if (typeof ev.pager?.total === 'number') certTotal = ev.pager.total
                    page += 1
                }
                // the distinct certificates read must equal the advertised total, when one is given
                if (certOk && certTotal != null && certIds.size !== certTotal) certOk = false
                if (!certOk) {
                    mccd = undefined
                    warnings.push('Death-certificate dates could not be read completely; review timeliness is marked "not available".')
                }
            }
            onProgress(++done, total, 'Death certificates (MCCD) dates')
            const leafOf = (ou: string) => units[ou]?.level === 3 ? ou : facilityDistrict.get(ou) || null
            for (const t of TIMELINESS) {
                const p = MPDSR_PROGRAMS[t.key]
                const prog = scope.mpdsr.programs ? scope.mpdsr.programs[t.key as 'pdn' | 'pdr' | 'mdn' | 'mdr'] : t.via === 'date' ? scope.mpdsr.notifications : scope.mpdsr.reviews
                const allowed = t.via === 'date' ? prog : prog && !!mccd
                if (!allowed) {
                    ds.mpdsrUnavailable = [...(ds.mpdsrUnavailable || []), t.metric]
                    onProgress(++done, total, 'MPDSR timeliness')
                    continue
                }
                for (const r of rootsOu) {
                    const base = {
                        dimension: [`ou:${r.id}`, `${p.stage}.${t.column}`], stage: p.stage, startDate: start, endDate: end,
                        ouMode: 'DESCENDANTS', outputType: 'EVENT', eventStatus: 'COMPLETED',
                    }
                    // F9: count first, then ONE page large enough for all rows, ordered; the audit (distinct events = total,
                    // rows = total) runs BEFORE anything is aggregated; one retry, otherwise the metric is withheld.
                    let body: AnalyticsResponse | null = null
                    let totalRows = 0
                    let none = false // a valid pager saying there are no events
                    for (let attempt = 0; attempt < 2 && !body && !none; attempt++) {
                        const head = await get(eng, `analytics/events/query/${p.program}`, { ...base, pageSize: 1, page: 1, totalPages: true }, signal)
                        const tot = head?.metaData?.pager?.total ?? head?.pager?.total
                        if (!Number.isSafeInteger(tot) || tot < 0) continue
                        totalRows = tot
                        if (!totalRows) {
                            if (head.rows != null && (!Array.isArray(head.rows) || head.rows.length)) continue
                            none = true
                            break
                        }
                        const b: AnalyticsResponse = await get(eng, `analytics/events/query/${p.program}`, { ...base, pageSize: Math.max(totalRows, 1), page: 1, asc: 'eventdate' }, signal)
                        if (completeTimelinessPage(b, totalRows, `${p.stage}.${t.column}`, leafOf)) body = b
                    }
                    if (none) continue
                    if (!body) {
                        ds.mpdsrUnavailable = [...(ds.mpdsrUnavailable || []), t.metric]
                        warnings.push(`MPDSR timeliness (${p.label}) withheld: eHMIS returned an inconsistent set of events twice.`)
                        continue
                    }
                    addTimelinessRows(ds, body, {
                        stage: p.stage, column: t.column, metric: t.metric, limitDays: t.limitDays, via: t.via, mccd,
                        leafOf, facOf: (ou) => facilityOf.get(ou) || null,
                    })
                }
                onProgress(++done, total, 'MPDSR timeliness')
            }
        } catch (e: any) {
            if (signal?.aborted) throw e
            ds.mpdsrUnavailable = [...new Set([...(ds.mpdsrUnavailable || []), ...TIMELINESS.map((t) => t.metric)])]
            warnings.push('MPDSR timeliness could not be computed (permissions or server). Counts are still shown; timeliness is marked "not available".')
        }
    }
    onProgress(total, total, 'Done')
    return { ds, warnings, facilityDistrict }
}

/** Facility (level 6) monthly data for one district, loaded on demand (E30 pattern). */
export async function loadFacilities(eng: DataEngineLike, ds: Dataset, district: string, signal?: AbortSignal): Promise<string[]> {
    const res = await get(eng, 'organisationUnits', { filter: [`path:like:${district}`, 'level:eq:6'], fields: 'id,displayName', paging: false }, signal)
    const fac = (res.organisationUnits || []).map((o: any) => ({ id: o.id, name: String(o.displayName).trim() }))
    fac.forEach((f: { id: string; name: string }) => (ds.units[f.id] = { id: f.id, name: f.name, level: 6, parent: district, children: [] }))
    const sub: Dataset = { ...ds, agg: {}, epi: {}, rep: {}, mpdsr: {} }
    const pe = (ch: string[]) => `pe:${ch.join(';')}`
    for (const ch of chunk(ds.months, 14)) {
        const ou = `ou:${district};LEVEL-6`
        addAggRows(sub, await get(eng, 'analytics', { dimension: [`dx:${Object.values(DX).join(';')}`, ou, pe(ch)] }, signal))
        addEpiRows(sub, await get(eng, 'analytics', { dimension: [`dx:${Object.values(ANTIGENS).join(';')}`, 'co', ou, pe(ch)] }, signal))
        const dx = Object.values(DATASETS).flatMap((d) => Object.values(REPORT_METRICS).map((m) => `${d}.${m}`)).join(';')
        addRepRows(sub, await get(eng, 'analytics', { dimension: [`dx:${dx}`, ou, pe(ch)] }, signal))
    }
    const mp = await facilityMpdsrCounts(eng, ds, district, signal)
    const keys = Object.keys(ds.agg[district] || {})
    const ids: string[] = []
    for (const f of fac) {
        const a = sub.agg[f.id] || {}
        const e = sub.epi[f.id] || {}
        const hasMp = !!mp && (Object.keys(mp[f.id] || {}).length > 0 || Object.keys(ds.mpdsrFac?.[f.id] || {}).length > 0)
        if (!Object.keys(a).length && !Object.keys(e).length && !sub.rep[f.id] && !hasMp) continue // no data of any kind
        ds.agg[f.id] = Object.fromEntries(keys.map((k) => [k, a[k] || new Array(ds.months.length).fill(0)]))
        ds.epi[f.id] = e
        if (sub.rep[f.id]) ds.rep[f.id] = sub.rep[f.id]
        ids.push(f.id)
    }
    applyFacilityMpdsr(ds, district, ids, mp)
    return ids.sort((a, b) => ds.units[a].name.localeCompare(ds.units[b].name))
}

/** Facility-level MPDSR notification/review counts (completed and active) for one district; null if any request fails. */
async function facilityMpdsrCounts(eng: DataEngineLike, ds: Dataset, district: string, signal?: AbortSignal): Promise<Dataset['mpdsr'] | null> {
    const sub: Dataset = { ...ds, mpdsr: {} }
    const unav = ds.mpdsrUnavailable || []
    try {
        for (const [key, p] of Object.entries(MPDSR_PROGRAMS)) {
            if (unav.includes(key)) continue
            for (const status of ['COMPLETED', 'ACTIVE'] as const)
                for (const ch of chunk(ds.months, 14))
                    addEventCountRows(sub, await get(eng, `analytics/events/aggregate/${p.program}`, { dimension: [`ou:${district};LEVEL-6`, `pe:${ch.join(';')}`], stage: p.stage, outputType: 'EVENT', eventStatus: status }, signal), key, status)
        }
        return sub.mpdsr
    } catch (e) {
        if (signal?.aborted) throw e
        return null
    }
}

/** Facility MPDSR series + reconciliation against the district total. Facility figures are used only when, for every
 *  metric, district = facilities + records above facility level (+ an explained remainder >= 0 for event counts). */
export function applyFacilityMpdsr(ds: Dataset, district: string, ids: string[], mp: Dataset['mpdsr'] | null): boolean {
    const set = (ok: boolean) => {
        ds.mpdsrFacOk = { ...(ds.mpdsrFacOk || {}), [district]: ok }
        return ok
    }
    if (!mp) {
        for (const f of ids) ds.mpdsr[f] = {}
        return set(false)
    }
    for (const f of ids) ds.mpdsr[f] = { ...(mp[f] || {}), ...(ds.mpdsrFac?.[f] || {}) }
    const D = ds.mpdsr[district] || {}
    const above = ds.mpdsrAbove?.[district] || {}
    const sum = (a?: number[]) => (a || []).reduce((x, y) => x + y, 0)
    const rows: NonNullable<Dataset['mpdsrRecon']>[string] = []
    let ok = true
    for (const metric of Object.keys(D)) {
        const district_ = sum(D[metric])
        const facilities = ids.reduce((x, f) => x + sum(ds.mpdsr[f]?.[metric]), 0)
        const timing = /_(in|late|neg|unk)$/.test(metric)
        const aboveFacility = timing ? sum(above[metric]) : Math.max(0, district_ - facilities) // event counts: the remainder was entered above facility level
        const unexplained = district_ - facilities - aboveFacility
        if (unexplained !== 0 || facilities > district_) ok = false
        rows.push({ metric, district: district_, facilities, aboveFacility, unexplained })
    }
    ds.mpdsrRecon = { ...(ds.mpdsrRecon || {}), [district]: rows }
    if (!ok) for (const f of ids) ds.mpdsr[f] = {}
    return set(ok)
}

/** Retry only the facility MPDSR counts for a district whose earlier attempt failed (facility HMIS data already loaded). */
export async function retryFacilityMpdsr(eng: DataEngineLike, ds: Dataset, district: string, ids: string[], signal?: AbortSignal): Promise<boolean> {
    return applyFacilityMpdsr(ds, district, ids, await facilityMpdsrCounts(eng, ds, district, signal))
}
