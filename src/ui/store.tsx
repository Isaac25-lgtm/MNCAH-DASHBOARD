// Application state: selection (unit, period, comparison, outliers), page routing, facility drill-down and catchments.
import { useDataEngine } from '@dhis2/app-runtime'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import population from '../assets/population.json'
import registry from '../assets/registry.json'
import { loadFacilities, retryFacilityMpdsr, type LoadResult, type UserScope } from '../data/loader'
import { Engine } from '../engine/engine'
import { applyCatchmentEdits, pendingCatchments, readCatchments, type CatchmentEdits } from './catchmentStorage'
import { buildPeriods, comparePeriod, customPeriod, type CompareMode, type PeriodSets } from '../engine/periods'
import type { Dataset, Period, Registry } from '../engine/types'

export const PAGES = ['overview', 'anc', 'deliv', 'outcomes', 'mpdsr', 'cdsr', 'epi', 'map', 'dq', 'predict', 'report'] as const
export type Page = (typeof PAGES)[number]
export type Mod = 'anc' | 'deliv' | 'outcomes' | 'epi'
export const MODS: Record<Mod, { keys: string[] }> = {
    anc: { keys: ['anc1', 'anc_tri1', 'anc4', 'anc8', 'ipt3', 'hb', 'ifa', 'us', 'teen'] },
    deliv: { keys: ['inst_del', 'cs', 'kmc', 'resus', 'pmr', 'fsbr', 'mmr'] }, // outcomes merged into Delivery & newborn
    outcomes: { keys: ['pmr', 'fsbr', 'mmr'] },
    epi: { keys: ['BCG', 'OPV0', 'HepB-BD', 'OPV1', 'OPV3', 'DPT1', 'DPT3', 'PCV3', 'Rota2', 'IPV1', 'Malaria1', 'Malaria3', 'MR1', 'YF', 'HPV1', 'Td1'].map((a) => 'epi:' + a) },
}

export interface UiState {
    unit: string
    ptype: 'fy' | 'q' | 'm' | 'cy' | 'custom'
    pid: string
    from: string
    to: string
    cmp: CompareMode
    outl: 'show' | 'replace'
    focus: Record<Mod, string>
    gran: Record<Mod, 'm' | 'q'>
    facMode: boolean
    ovMapInd: string
    mapInd: string
    mapNames: boolean
    mapValues: boolean
    dqOtype: 'all' | 'extreme' | 'moderate' | 'zero'
    dqOscope: 'period' | 'all'
    dqAll: boolean
}

interface Store {
    ds: Dataset
    eng: Engine
    P: PeriodSets
    M: string[]
    CUR: Period
    CMP: Period | null
    scope: UserScope
    warnings: string[]
    st: UiState
    set: (p: Partial<UiState>) => void
    page: Page
    go: (p: Page) => void
    /** which full report the report page shows: 'overall' or a section (from #/report/<scope>) */
    repScope: string
    openReport: (scope: string) => void
    select: (uid: string) => void
    FAC: Record<string, string[]>
    facLoading: string | null
    ensureFacilities: (district: string) => Promise<string[] | undefined>
    /** every facility in the user's scope (id, name, district) for search; loaded on first use */
    facIndex: { id: string; name: string; district: string }[] | null
    loadFacIndex: () => void
    catchments: Record<string, number>
    /** where the last catchment save went: the user's eHMIS account, or only this browser */
    catchSaved: 'ehmis' | 'browser' | null
    /** selection counter: lets an async pick detect that the user has selected something else meanwhile */
    selectSeq: () => number
    /** claim a new selection generation at click time (the latest pick wins, even if an older one finishes later) */
    claimSelect: () => number
    saveCatchments: (c: Record<string, number>) => Promise<void>
    subUnits: (u: string) => string[]
    rowsFor: (u: string) => string[]
    distOf: (u: string) => string | null
    version: number
    loadedAt: Date
}
const Ctx = createContext<Store | null>(null)
export const useStore = (): Store => {
    const s = useContext(Ctx)
    if (!s) throw new Error('store missing')
    return s
}

const DS_NS = 'mncah-epi-dashboard'
const pageFromHash = (): Page => {
    if (/^#\/outcomes/.test(window.location.hash)) return 'deliv' // outcomes now live in Delivery & newborn
    const h = window.location.hash.replace('#/', '').split('/')[0] as Page
    return (PAGES as readonly string[]).includes(h) ? h : 'overview'
}
const repScopeFromHash = (): string => {
    const m = window.location.hash.match(/^#\/report\/([a-z]+)/)
    return m ? m[1] : 'overall'
}

export function StoreProvider({ data, scope, children }: { data: LoadResult; scope: UserScope; children: ReactNode }) {
    const dataEngine = useDataEngine()
    const ds = data.ds
    const M = ds.months
    const P = useMemo(() => buildPeriods(M), [M])
    const eng = useMemo(() => new Engine(ds, registry as Registry, (population as { pop: Record<string, Record<string, number>> }).pop), [ds])
    const latestFull = P.fy.find((p) => !p.partial) || P.fy[0]
    const [st, setSt] = useState<UiState>(() => ({
        unit: ds.root,
        ptype: 'fy',
        pid: latestFull?.id || '',
        from: `${latestFull.months[0].slice(0, 4)}-${latestFull.months[0].slice(4)}`,
        to: `${latestFull.months[latestFull.months.length - 1].slice(0, 4)}-${latestFull.months[latestFull.months.length - 1].slice(4)}`,
        cmp: 'yoy',
        outl: 'show',
        focus: { anc: 'anc1', deliv: 'inst_del', outcomes: 'pmr', epi: 'epi:DPT3' },
        gran: { anc: 'm', deliv: 'm', outcomes: 'q', epi: 'q' },
        facMode: false,
        ovMapInd: 'anc1',
        mapInd: 'anc1',
        mapNames: true,
        mapValues: false,
        dqOtype: 'all',
        dqOscope: 'period',
        dqAll: false,
    }))
    const [page, setPage] = useState<Page>(pageFromHash)
    const [repScope, setRepScope] = useState<string>(repScopeFromHash)
    const [version, setVersion] = useState(0)
    const [FAC, setFAC] = useState<Record<string, string[]>>({})
    const [facLoading, setFacLoading] = useState<string | null>(null)
    const [catchments, setCatchments] = useState<Record<string, number>>({})
    const pending = useRef(new Map<string, Promise<string[] | undefined>>())
    const lsKey = `${DS_NS}:catchments:${location.host}:${scope.username}`
    const [catchSaved, setCatchSaved] = useState<'ehmis' | 'browser' | null>(null)
    const selSeq = useRef(0)
    const catchRef = useRef<Record<string, number>>({})
    const catchSession = useMemo(() => ({ edits: pendingCatchments(lsKey), queue: Promise.resolve(), loaded: false, active: false }), [dataEngine, lsKey])
    const showCatchments = useCallback((values: Record<string, number>) => {
        catchRef.current = values
        setCatchments(values)
        try {
            localStorage.setItem(lsKey, JSON.stringify(values))
        } catch {
            // The current tab still has the latest values when browser storage is blocked.
        }
    }, [lsKey])

    const syncCatchments = useCallback(() => {
        const resource = 'userDataStore/' + DS_NS + '/catchments'
        catchSession.queue = catchSession.queue.then(async () => {
            if (!catchSession.active) return
            try {
                let remote: Record<string, number> = {}
                let exists = true
                try {
                    const response = await dataEngine.query({ c: { resource } })
                    remote = (response?.c || {}) as Record<string, number>
                    exists = response?.c != null
                } catch (e: any) {
                    const status = e?.details?.httpStatusCode ?? e?.details?.status ?? e?.status
                    if (Number(status) !== 404) throw e
                    exists = false
                }
                if (!catchSession.active) return
                const sent = { ...catchSession.edits }
                const values = applyCatchmentEdits(remote, sent)
                showCatchments(values)
                catchSession.loaded = true
                if (!Object.keys(sent).length) return
                await dataEngine.mutate({ resource, type: exists ? 'update' : 'create', data: values } as any)
                for (const [id, value] of Object.entries(sent)) {
                    if (catchSession.edits[id] === value) delete catchSession.edits[id]
                }
                try {
                    localStorage.setItem(lsKey + ':ops', JSON.stringify(catchSession.edits))
                    localStorage.removeItem(lsKey + ':pending')
                } catch {
                    // The account already confirmed these edits.
                }
                if (catchSession.active) setCatchSaved(Object.keys(catchSession.edits).length ? 'browser' : 'ehmis')
            } catch {
                if (!catchSession.active) return
                if (!catchSession.loaded) showCatchments(applyCatchmentEdits(readCatchments(lsKey), catchSession.edits))
                if (Object.keys(catchSession.edits).length) setCatchSaved('browser')
            }
        })
        return catchSession.queue
    }, [catchSession, dataEngine, lsKey, showCatchments])
    const [facIndex, setFacIndex] = useState<{ id: string; name: string; district: string }[] | null>(null)
    const facIndexLoading = useRef(false)

    useEffect(() => {
        const on = () => {
            setPage(pageFromHash())
            setRepScope(repScopeFromHash())
        }
        window.addEventListener('hashchange', on)
        return () => window.removeEventListener('hashchange', on)
    }, [])
    useEffect(() => {
        catchSession.active = true
        showCatchments(applyCatchmentEdits(readCatchments(lsKey), catchSession.edits))
        setCatchSaved(Object.keys(catchSession.edits).length ? 'browser' : null)
        void syncCatchments()
        return () => { catchSession.active = false }
    }, [catchSession, lsKey, showCatchments, syncCatchments])
    useEffect(() => {
        eng.setCatchments(catchments)
        setVersion((v) => v + 1)
    }, [eng, catchments])
    useEffect(() => {
        eng.setOutlierMode(st.outl)
        setVersion((v) => v + 1)
    }, [eng, st.outl])

    const set = useCallback((p: Partial<UiState>) => setSt((s) => ({ ...s, ...p })), [])
    const go = useCallback((p: Page) => {
        window.location.hash = '#/' + p
        window.scrollTo({ top: 0 })
    }, [])
    const openReport = useCallback((sc: string) => {
        window.location.hash = '#/report/' + sc
        window.scrollTo({ top: 0 })
    }, [])
    const distOf = useCallback((u: string) => (ds.units[u]?.level === 6 ? ds.units[u].parent : ds.units[u]?.level === 3 ? u : null), [ds])
    const mpRetry = useRef(new Set<string>())
    const ensureFacilities = useCallback(
        async (district: string): Promise<string[] | undefined> => {
            if (FAC[district]) {
                // facility HMIS data are cached; facility MPDSR counts that failed earlier are retried (once per selection)
                if (ds.mpdsrFacOk?.[district] === false && !mpRetry.current.has(district)) {
                    mpRetry.current.add(district)
                    retryFacilityMpdsr(dataEngine as any, ds, district, FAC[district])
                        .then((ok) => {
                            if (ok) {
                                eng.invalidate()
                                setFAC((f) => ({ ...f }))
                            }
                        })
                        .catch(() => undefined)
                        .finally(() => setTimeout(() => mpRetry.current.delete(district), 30000))
                }
                return FAC[district]
            }
            if (!pending.current.has(district)) {
                setFacLoading(district)
                const p = loadFacilities(dataEngine as any, ds, district)
                    .then((ids) => {
                        eng.invalidate()
                        setFAC((f) => ({ ...f, [district]: ids }))
                        return ids
                    })
                    .catch(() => {
                        /* failed load: not cached, so selecting the district again retries */
                        return undefined
                    })
                    .finally(() => {
                        pending.current.delete(district)
                        setFacLoading(null)
                    })
                pending.current.set(district, p)
            }
            return await pending.current.get(district)
        },
        [FAC, dataEngine, ds, eng]
    )
    const select = useCallback(
        (uid: string) => {
            const u = ds.units[uid]
            if (!u) return
            selSeq.current++ // any newer selection invalidates pending search picks
            setSt((s) => ({ ...s, unit: uid, facMode: u.level === 3 || u.level === 6 ? s.facMode : false }))
            const d = u.level === 6 ? u.parent : u.level === 3 ? uid : null
            if (d) void ensureFacilities(d)
        },
        [ds, ensureFacilities]
    )
    const saveCatchments = useCallback(async (values: Record<string, number>) => {
        const previous = catchRef.current
        const changes: CatchmentEdits = {}
        for (const id of Object.keys(previous)) if (!(id in values)) changes[id] = null
        for (const [id, value] of Object.entries(values)) if (previous[id] !== value) changes[id] = value
        catchSession.edits = { ...catchSession.edits, ...changes }
        if (!Object.keys(catchSession.edits).length) return
        showCatchments(values)
        try {
            localStorage.setItem(lsKey + ':ops', JSON.stringify(catchSession.edits))
        } catch {
            // The current session can still attempt the account save.
        }
        setCatchSaved('browser')
        await syncCatchments()
    }, [catchSession, lsKey, showCatchments, syncCatchments])
    const subUnits = useCallback(
        (u: string) => (ds.units[u]?.children.length ? ds.units[u].children : ds.units[u]?.level === 3 && st.facMode && FAC[u] ? FAC[u] : []),
        [ds, st.facMode, FAC]
    )
    const rowsFor = useCallback(
        (u: string) => {
            const sub = subUnits(u)
            if (sub.length) return [u, ...sub]
            const chain: string[] = [u]
            let p = ds.units[u]?.parent
            while (p && chain.length < 4) {
                chain.push(p)
                p = ds.units[p]?.parent
            }
            return chain
        },
        [ds, subUnits]
    )
    const CUR = useMemo<Period>(() => {
        if (st.ptype === 'custom') return customPeriod(M, st.from, st.to)
        const list = P[st.ptype]
        return list.find((p) => p.id === st.pid) || list[0]
    }, [st.ptype, st.pid, st.from, st.to, P, M])
    const CMP = useMemo(() => comparePeriod(M, CUR, st.cmp), [M, CUR, st.cmp])
    const loadedAt = useMemo(() => new Date(), [ds])

    const loadFacIndex = useCallback(() => {
        if (facIndex || facIndexLoading.current) return
        facIndexLoading.current = true
        const roots = Object.values(ds.units).filter((u) => u.level <= 3 && (!u.parent || !ds.units[u.parent])).map((u) => u.id)
        Promise.all(
            roots.map((r) =>
                dataEngine.query({ q: { resource: 'organisationUnits', params: { filter: [`path:like:${r}`, 'level:eq:6'], fields: 'id,displayName,path', paging: false } } } as any).then((x: any) => x.q.organisationUnits || [])
            )
        )
            .then((lists) => {
                const out: { id: string; name: string; district: string }[] = []
                for (const o of lists.flat()) {
                    const d = String(o.path).split('/').find((id: string) => ds.units[id]?.level === 3)
                    if (d) out.push({ id: o.id, name: String(o.displayName).trim(), district: d })
                }
                setFacIndex(out.sort((a, b) => a.name.localeCompare(b.name)))
            })
            .catch(() => {
                facIndexLoading.current = false // allow a retry on the next search
            })
    }, [facIndex, ds, dataEngine])

    const value: Store = {
        ds, eng, P, M, CUR, CMP, scope, warnings: data.warnings, st, set, page, go, repScope, openReport, select, FAC, facLoading, ensureFacilities, facIndex, loadFacIndex,
        catchments, catchSaved, selectSeq: () => selSeq.current, claimSelect: () => ++selSeq.current, saveCatchments, subUnits, rowsFor, distOf, version, loadedAt,
    }
    return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
