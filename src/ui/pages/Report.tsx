// AI deep-dive report: a structured narrative across trends, geography, outcomes, MPDSR review findings, data quality
// and projections, written from the dashboard's verified aggregate figures. Every sentence the AI writes is checked: any
// sentence quoting a number that is not in the verified figures is dropped before display.
import { useDataEngine } from '@dhis2/app-runtime'
import { useEffect, useMemo, useState } from 'react'
import { aiAvailable, numbersVerified, reportAI, type ReportSection } from '../../ai/client'
import { lastReviewFindings, loadReviewFindings, type ReviewFindings } from '../../data/reviews'
import { Rich } from '../common'
import { LoadRing } from '../charts'
import { buildReportFacts, REPORT_SECTIONS } from '../reportFacts'
import { useStore } from '../store'

const cache = new Map<string, ReportSection[]>()
/** The report on screen, so the Word / PowerPoint / Excel export uses the same text. */
export const lastReport: { current: { unit: string; period: string; sections: ReportSection[]; facts: Record<string, string[]> } | null } = { current: null }
const splitSentences = (p: string) => p.split(/(?<=[.!?])\s+(?=[A-Z*"(“])/)

function verify(sections: ReportSection[], facts: string[], context: string[]): { sections: ReportSection[]; dropped: number } {
    let dropped = 0
    const ok = (t: string) => {
        const good = numbersVerified(t, facts, context).ok
        if (!good) dropped++
        return good
    }
    const out = REPORT_SECTIONS.map(([id]) => {
        const s = sections.find((x) => x?.id === id) || { id, paragraphs: [], points: [] }
        return {
            id,
            paragraphs: (s.paragraphs || []).map((p) => splitSentences(String(p)).filter(ok).join(' ')).filter((p) => p.trim()),
            points: (s.points || []).map(String).filter(ok),
        }
    })
    return { sections: out, dropped }
}

export function ReportPage() {
    const { eng, ds, st, CUR, CMP, M, P, scope, version } = useStore()
    const dataEngine = useDataEngine()
    const self = ds.units[st.unit].level === 6 ? ds.units[st.unit].parent! : st.unit
    const ous = self === '__mine__' ? ds.units[self].children : [self]
    const firstM = CUR.months[0] || M[0]
    const lastM = CUR.months[CUR.months.length - 1] || M[M.length - 1]
    const start = `${firstM.slice(0, 4)}-${firstM.slice(4)}-01`
    const end = new Date(Date.UTC(+lastM.slice(0, 4), +lastM.slice(4), 0)).toISOString().slice(0, 10)
    const rkey = `${ous.join(',')}|${start}|${end}`
    const [rf, setRf] = useState<{ key: string; data: ReviewFindings | null; done: boolean; step?: string; pct?: number }>({ key: '', data: null, done: false })
    useEffect(() => {
        const lr = lastReviewFindings.current
        if (lr && lr.unit === self && lr.period === CUR.label) return setRf({ key: rkey, data: lr.data, done: true })
        if (!scope.mpdsr.reviews) return setRf({ key: rkey, data: null, done: true })
        const ac = new AbortController()
        setRf({ key: rkey, data: null, done: false, step: 'Loading MPDSR review findings', pct: 0 })
        loadReviewFindings(dataEngine as any, ous, start, end, true, (s, pct) => setRf((x) => (x.key === rkey ? { ...x, step: s, pct: pct ?? x.pct } : x)), ac.signal)
            .then((data) => {
                if (ac.signal.aborted) return // a newer selection has started: never overwrite its state
                lastReviewFindings.current = { unit: self, period: CUR.label, data }
                setRf({ key: rkey, data, done: true })
            })
            .catch(() => !ac.signal.aborted && setRf({ key: rkey, data: null, done: true }))
        return () => ac.abort()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rkey])
    const ready = rf.key === rkey && rf.done
    const facts = useMemo(() => (ready ? buildReportFacts({ eng, ds, M, P, CUR, CMP, u: st.unit, rf: rf.data, rfUnit: self }) : null), [ready, eng, ds, M, P, CUR, CMP, st.unit, rf.data, self, version])
    const name = ds.units[st.unit].name
    const fkey = facts ? `${name}|${CUR.label}|${JSON.stringify(facts)}` : ''
    const [ai, setAi] = useState<{ key: string; busy?: boolean; sections?: ReportSection[]; dropped?: number; error?: string; on?: boolean }>({ key: '' })
    useEffect(() => {
        if (!facts) return
        let live = true
        const all = Object.values(facts).flat()
        const ctx = [name, CUR.label]
        aiAvailable().then((on) => {
            if (!live) return
            if (!on) return setAi({ key: fkey, on: false })
            const hit = cache.get(fkey)
            if (hit) return setAi({ key: fkey, on: true, ...verify(hit, all, ctx) })
            setAi({ key: fkey, on: true, busy: true })
            reportAI(facts, name, CUR.label)
                .then((r) => {
                    cache.set(fkey, r.sections || [])
                    if (live) setAi({ key: fkey, on: true, ...verify(r.sections || [], all, ctx) })
                })
                .catch((e) => live && setAi({ key: fkey, on: true, error: e?.message || 'The report could not be written.' }))
        })
        return () => {
            live = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fkey])
    const cur = ai.key === fkey ? ai : { key: fkey, busy: true }
    if (facts) lastReport.current = { unit: name, period: CUR.label, sections: cur.sections || [], facts }
    const secs = cur.sections
    const status = !ready ? `${rf.step || 'Preparing the figures'}…` : cur.busy ? 'Writing the deep-dive report from the verified figures — this usually takes 30–90 seconds…' : null
    return (
        <div className="page rep-page">
            <div className="rep">
                <aside className="rep-side">
                    <div className="rep-side-h">AI deep-dive report</div>
                    <div className="rep-meta">
                        {name}
                        <br />
                        {CUR.label}
                        {CMP && !CMP.missing ? (
                            <>
                                <br />
                                compared with {CMP.label}
                            </>
                        ) : null}
                    </div>
                    <nav aria-label="Report sections">
                        {REPORT_SECTIONS.map(([id, t], i) => (
                            <a key={id} href={`#rep-${id}`} onClick={(e) => (e.preventDefault(), document.getElementById(`rep-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))}>
                                <span className="rep-n">{i + 1}</span>
                                {t}
                            </a>
                        ))}
                    </nav>
                    <button type="button" className="more-btn no-export" onClick={() => window.print()}>
                        Print / save as PDF
                    </button>
                </aside>
                <div className="rep-main">
                    <h2>Deep-dive report — {name}</h2>
                    <p className="lede">
                        A structured reading of the dashboard for {CUR.label}: trends, geographic variation, mortality outcomes, what the MPDSR death reviews explain, data quality, an indicative outlook and recommendations — with the links between them.
                    </p>
                    {!ready && <LoadRing pct={(rf.pct ?? 0) * 0.9} label={`Preparing the figures: ${(rf.step || 'starting').toLowerCase()}…`} />}
                    {ready && status && <WriteRing />}
                    {ready && cur.error && <div className="rep-status warn">The narrative could not be written just now ({cur.error}). The verified figures for each section are shown below; try again later.</div>}
                    {ready && cur.on === false && <div className="rep-status warn">The narrative service is not connected. The verified figures for each section are shown below.</div>}
                    {facts &&
                        REPORT_SECTIONS.map(([id, t], i) => {
                            const s = secs?.find((x) => x.id === id)
                            const f = facts[id] || []
                            return (
                                <div key={id} id={`rep-${id}`} className="rep-sec">
                                    <h3>
                                        <span className="rep-n">{i + 1}</span>
                                        {t}
                                    </h3>
                                    {s && s.paragraphs.map((p, j) => <p key={j}><Rich text={p} /></p>)}
                                    {s && s.points.length > 0 && (
                                        <div className={`rep-points ${id === 'recommendations' ? 'recs' : ''}`}>
                                            <div className="rep-ph">{id === 'recommendations' ? 'Priority actions' : 'Key points'}</div>
                                            {id === 'recommendations' ? (
                                                <ol>{s.points.map((p, j) => <li key={j}><Rich text={p.replace(/^\d+[.)]\s*/, '')} /></li>)}</ol>
                                            ) : (
                                                <ul>{s.points.map((p, j) => <li key={j}><Rich text={p} /></li>)}</ul>
                                            )}
                                        </div>
                                    )}
                                    {!s && !cur.busy && f.length > 0 && (
                                        <ul className="rep-facts">{f.map((x, j) => <li key={j}>{x}</li>)}</ul>
                                    )}
                                    {s && f.length > 0 && (
                                        <details className="rep-fig no-export">
                                            <summary>Figures used in this section ({f.length})</summary>
                                            <ul>{f.map((x, j) => <li key={j}>{x}</li>)}</ul>
                                        </details>
                                    )}
                                </div>
                            )
                        })}
                    <div className="rep-disclaimer">
                        <b>Disclaimer.</b> These are AI-generated insights written from the aggregated figures in this dashboard for {name}, {CUR.label}. Every figure quoted has been checked against the dashboard, and statements whose figures could not be checked are left out. The interpretation, links, projections and recommendations are not verified conclusions: they may be incomplete or wrong, and they require further investigation and validation with programme staff, facility records and MPDSR committees before any decision is taken.
                    </div>
                </div>
            </div>
        </div>
    )
}

/** While the narrative is written (no server progress available): an eased estimate over ~60 s, capped at 95%. */
function WriteRing() {
    const [t, setT] = useState(0)
    useEffect(() => {
        const id = setInterval(() => setT((x) => x + 1), 1000)
        return () => clearInterval(id)
    }, [])
    return <LoadRing pct={90 + Math.min(5, t / 12)} label="Writing the deep-dive report from the verified figures — this usually takes 30–90 seconds…" />
}
