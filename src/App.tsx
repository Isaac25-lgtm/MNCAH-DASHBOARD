import { useDataEngine } from '@dhis2/app-runtime'
import { lazy, Suspense, useEffect, useState } from 'react'
import { defaultWindow, loadDataset, loadUserScope, type LoadResult, type UserScope } from './data/loader'
import { ExportMenu } from './export/ExportMenu'
import { Footer, FacilityBar, Sidebar, Topbar, FacilityGate } from './ui/Layout'
import { CdsrPage, MpdsrPage } from './ui/pages/Mpdsr'
import { ReportPage } from './ui/pages/Report'
import { InstallPrompt } from './ui/Install'
import { WelcomePopup } from './ui/Welcome'
import { ReportBar } from './ui/ReportBar'
import { PhotoBackdrop } from './ui/Backdrop'
import { LoadRing } from './ui/charts'
import { DataQuality } from './ui/pages/DataQuality'
import { MapPage } from './ui/pages/MapPage'
import { ModulePage } from './ui/pages/Module'
import { Overview } from './ui/pages/Overview'
import { StoreProvider, useStore } from './ui/store'
import { TipProvider } from './ui/Tip'
import './ui/dashboard.css'
import './ui/app.css'

const Ask = lazy(() => import('./ui/Ask'))
const AdvancedPage = lazy(() => import('./ui/pages/Advanced'))

// The signed-off design is light. Phones/PCs in dark mode must not switch text to light colours on white panels.
if (typeof document !== 'undefined') document.documentElement.setAttribute('data-theme', 'light')
// natural photo frame (menu + top bar): resolved against the page, so it works on the hosted site and inside eHMIS
if (typeof document !== 'undefined') document.documentElement.style.setProperty('--frame-img', `url("${new URL('./frame.jpg', document.baseURI).href}")`)

type Stage = { kind: 'scope' } | { kind: 'data'; done: number; total: number; label: string; name: string } | { kind: 'ready'; scope: UserScope; data: LoadResult } | { kind: 'error'; message: string }

const App = () => {
    const engine = useDataEngine()
    const [stage, setStage] = useState<Stage>({ kind: 'scope' })
    useEffect(() => {
        const ac = new AbortController()
        ;(async () => {
            try {
                const scope = await loadUserScope(engine as any, ac.signal)
                if (!scope.roots.length) {
                    setStage({ kind: 'error', message: 'Your eHMIS account is not assigned to any organisation unit for data analysis. Ask your eHMIS administrator to assign one.' })
                    return
                }
                if (!scope.roots.some((r) => r.level <= 3)) {
                    // facility / sub-county accounts: eHMIS analytics will not return district data to them, and the
                    // dashboard is built on district-level series - stop with a clear message instead of an empty tree
                    setStage({ kind: 'error', message: 'Your eHMIS account is assigned only below district level (sub-county or facility). This dashboard needs access to at least one district, city, region or the national level. Ask your eHMIS administrator to add your district to your data-view organisation units.' })
                    return
                }
                const name = scope.displayName || scope.username
                setStage({ kind: 'data', done: 0, total: 1, label: 'Starting', name })
                const data = await loadDataset(engine as any, scope, defaultWindow(), (done, total, label) => setStage({ kind: 'data', done, total, label, name }), ac.signal)
                setStage({ kind: 'ready', scope, data })
            } catch (e: any) {
                if (!ac.signal.aborted) setStage({ kind: 'error', message: e?.message || 'eHMIS could not be reached.' })
            }
        })()
        return () => ac.abort()
    }, [engine])
    if (stage.kind === 'error')
        return (
            <div className="viz-root app-msg" role="alert">
                <h2>The dashboard could not load</h2>
                <p>{stage.message}</p>
                <button type="button" className="more-btn" onClick={() => window.location.reload()}>
                    Try again
                </button>
            </div>
        )
    if (stage.kind !== 'ready') {
        const pct = stage.kind === 'data' ? Math.round((100 * stage.done) / Math.max(1, stage.total)) : 0
        return (
            <div className="viz-root app-msg app-load" aria-busy="true">
                <PhotoBackdrop />
                <div className="load-card">
                    <div className="flagbar" aria-hidden="true" />
                    {stage.kind === 'data' && stage.name ? (
                        <p className="load-hi">
                            Welcome, <b>{stage.name}</b>
                        </p>
                    ) : null}
                    <h2>MNCAH &amp; EPI Performance</h2>
                    <LoadRing pct={pct} size={118} />
                    <p className="load-step">{stage.kind === 'scope' ? 'Checking your eHMIS access…' : `Loading ${stage.label.toLowerCase()}…`}</p>
                    <div className="progress" aria-hidden="true">
                        <div style={{ width: `${pct}%` }} />
                    </div>
                    <p className="muted">Only the organisation units and programmes your eHMIS account can access are loaded.</p>
                </div>
            </div>
        )
    }
    return (
        <TipProvider>
            <StoreProvider data={stage.data} scope={stage.scope}>
                <Shell />
            </StoreProvider>
        </TipProvider>
    )
}

function Shell() {
    const { page, warnings, scope } = useStore()
    const [navOpen, setNavOpen] = useState(false)
    // phones: mark scroll containers whose table is wider than the screen, so a "swipe for more columns" hint shows
    useEffect(() => {
        const main = document.querySelector('.viz-root main')
        if (!main) return
        let t = 0
        const mark = () => {
            window.clearTimeout(t)
            t = window.setTimeout(() => {
                const phone = window.innerWidth <= 600
                main.querySelectorAll('table').forEach((tb) => {
                    let a = tb.parentElement
                    while (a && a !== main && !/(auto|scroll)/.test(getComputedStyle(a).overflowX)) a = a.parentElement
                    if (!a || a === main) return
                    const wide = phone && tb.scrollWidth > a.clientWidth + 1
                    if (wide) a.setAttribute('data-swipe', '')
                    else a.removeAttribute('data-swipe')
                })
            }, 250)
        }
        mark()
        const mo = new MutationObserver(mark)
        mo.observe(main, { childList: true, subtree: true })
        window.addEventListener('resize', mark)
        return () => {
            mo.disconnect()
            window.removeEventListener('resize', mark)
            window.clearTimeout(t)
        }
    }, [])
    useEffect(() => {
        const k = (e: KeyboardEvent) => e.key === 'Escape' && setNavOpen(false)
        document.addEventListener('keydown', k)
        return () => document.removeEventListener('keydown', k)
    }, [])
    return (
        <div className="viz-root">
            <InstallPrompt />
            <WelcomePopup name={scope.displayName || scope.username} user={scope.username} area={scope.roots.map((r) => r.name).join(', ')} />
            {warnings.length > 0 && (
                <div className="banner" role="status">
                    {warnings.map((w, i) => (
                        <div key={i}>{w}</div>
                    ))}
                </div>
            )}
            <div className="flagbar" aria-hidden="true" />
            <div className="shell">
                <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
                <div className="mainc">
                    <Topbar onMenu={() => setNavOpen(true)} exportMenu={page === 'predict' ? null : <ExportMenu />} />
                    <div className="nav-scrim" data-open={navOpen || undefined} onClick={() => setNavOpen(false)} />
                    <main>
                        <FacilityBar />
                        <FacilityGate>
                        <ReportBar />
                        {page === 'overview' && <Overview />}
                        {page === 'anc' && <ModulePage mod="anc" />}
                        {page === 'deliv' && <ModulePage mod="deliv" />}
                        {page === 'epi' && <ModulePage mod="epi" />}
                        {page === 'mpdsr' && <MpdsrPage />}
                        {page === 'cdsr' && <CdsrPage />}
                        {page === 'map' && <MapPage />}
                        {page === 'dq' && <DataQuality />}
                        {page === 'predict' && (
                            <Suspense fallback={<div className="page"><p className="lede">Loading Advanced analytics…</p></div>}>
                                <AdvancedPage />
                            </Suspense>
                        )}
                        {page === 'report' && <ReportPage />}
                        </FacilityGate>
                    </main>
                    <Footer />
                </div>
            </div>
            <Suspense fallback={null}>
                <Ask />
            </Suspense>
        </div>
    )
}

export default App
