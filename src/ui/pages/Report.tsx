// Full report page (overall and section reports) in the Ministry of Health report format - see ../fullReport.ts.
// Tables and figures are computed by the dashboard; the AI writes the narrative and the figure insights from the same
// verified figures. The renderer supplies quantitative statements from complete dashboard facts.
import { useDataEngine } from '@dhis2/app-runtime'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { aiAvailable, fullReportAI, type FullSection, type ReportAction } from '../../ai/client'
import { factTag } from '../../ai/factReferences'
import { completeReportSection, verifyReport as verify } from '../reportVerify'
import { lastReviewFindings, loadReviewFindings, type ReviewFindings } from '../../data/reviews'
import { downloadReportWord } from '../../export/reportWord'
import { BAND_HEX, BAND_TEXT, fmtCell } from '../../export/model'
import { CountBars, GroupedBars, HBars, LineChart, LoadRing, SER_COL, VBars } from '../charts'
import { Rich } from '../common'
import { buildPlan, REP_SCOPES, SCOPES, type RepScope, type RFig, type RSection, type RTable } from '../fullReport'
import { lastFull, previousRecs, saveRecs, type FullReport } from '../reportStore'
import { useStore } from '../store'

const cache = new Map<string, Record<string, FullSection>>()
export const ACK =
    'The Ministry of Health acknowledges the health workers, records and biostatistics staff, district health teams and MPDSR committees whose routine reporting in eHMIS made this report possible, and the development partners, including UNICEF, who support maternal, newborn, child and adolescent health and immunisation services in Uganda.'
export const DATA_NOTE =
    'Blank values: in eHMIS aggregate data a blank (nothing entered) counts as zero, as in DHIS2. Where eHMIS could not deliver a batch of data at all (a failed request), the figures that depend on it are withheld and marked as not loaded, rather than shown as zero.'
export const DISCLAIMER =
    'This report combines dashboard figures with AI-assisted interpretation. The dashboard supplies the cited figures directly. Review the interpretation, projections and recommendations with programme staff, facility records and MPDSR committees before making decisions.'

export function ReportPage() {
    const { eng, ds, st, CUR, CMP, M, P, scope, version, repScope, openReport } = useStore()
    const dataEngine = useDataEngine()
    const rs: RepScope = (REP_SCOPES as string[]).includes(repScope) ? (repScope as RepScope) : 'overall'
    const self = ds.units[st.unit].level === 6 ? ds.units[st.unit].parent! : st.unit
    const ous = self === '__mine__' ? ds.units[self].children : [self]
    const firstM = CUR.months[0] || M[0]
    const lastM = CUR.months[CUR.months.length - 1] || M[M.length - 1]
    const start = `${firstM.slice(0, 4)}-${firstM.slice(4)}-01`
    const end = new Date(Date.UTC(+lastM.slice(0, 4), +lastM.slice(4), 0)).toISOString().slice(0, 10)
    // review findings: their state travels into the report (failed and denied are never reported as "fewer than 5")
    const access = { per: scope.mpdsr.programs?.pdr ?? scope.mpdsr.reviews, mat: scope.mpdsr.programs?.mdr ?? scope.mpdsr.reviews }
    const wantRf = SCOPES[rs].reviews
    const needRf = wantRf && (access.per || access.mat)
    const rkey = `${wantRf ? 1 : 0}${access.per ? 1 : 0}${access.mat ? 1 : 0}|${ous.join(',')}|${start}|${end}`
    type RfState = { key: string; data: ReviewFindings | null; done: boolean; status: 'ok' | 'failed' | 'denied' | 'na'; step?: string; pct?: number }
    const [rf, setRf] = useState<RfState>({ key: '', data: null, done: false, status: 'na' })
    useEffect(() => {
        if (!needRf) return setRf({ key: rkey, data: null, done: true, status: wantRf ? 'denied' : 'na' })
        const lr = lastReviewFindings.current
        if (lr && lr.unit === self && lr.period === CUR.label) return setRf({ key: rkey, data: lr.data, done: true, status: 'ok' })
        const ac = new AbortController()
        setRf({ key: rkey, data: null, done: false, status: 'na', step: 'Loading MPDSR review findings', pct: 0 })
        loadReviewFindings(dataEngine as any, ous, start, end, access, (s, pct) => setRf((x) => (x.key === rkey ? { ...x, step: s, pct: pct ?? x.pct } : x)), ac.signal)
            .then((data) => {
                if (ac.signal.aborted) return
                lastReviewFindings.current = { unit: self, period: CUR.label, data }
                setRf({ key: rkey, data, done: true, status: 'ok' })
            })
            .catch(() => !ac.signal.aborted && setRf({ key: rkey, data: null, done: true, status: 'failed' }))
        return () => ac.abort()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rkey])
    const ready = rf.key === rkey && rf.done
    const plan = useMemo(
        () => (ready ? buildPlan({ eng, ds, M, P, CUR, CMP, u: st.unit, rf: rf.data, rfUnit: self, scope: rs, rfStatus: rf.status }) : null),
        [ready, eng, ds, M, P, CUR, CMP, st.unit, rf.data, rf.status, self, rs, version]
    )
    // identity of this report: scope, unit, both periods and a digest of every figure, title and table. It keys the
    // narrative cache, the AI parts and the exports, so changed figures never reuse an old narrative or download.
    const pkey = useMemo(() => {
        if (!plan) return ''
        const ev = JSON.stringify([
            rs, st.unit, CUR.months, CMP && !CMP.missing ? CMP.months : null, plan.allFacts,
            plan.sections.map((x) => [x.id, x.title, (x.sub || []).map((y) => [y.id, y.title, y.tables.map((t) => [t.head, t.rows]), y.figs.map((f) => [f.fact, f.spec])]), x.tables.map((t) => [t.head, t.rows]), x.figs.map((f) => [f.fact, f.spec])]),
            plan.annexes.map((t) => [t.title, t.head, t.rows]),
        ])
        let h = 0x811c9dc5
        for (let i = 0; i < ev.length; i++) h = Math.imul(h ^ ev.charCodeAt(i), 0x01000193) >>> 0
        return `${rs}|${st.unit}|${CUR.months[0]}-${CUR.months[CUR.months.length - 1]}|${ev.length}|${h.toString(16)}`
    }, [plan, rs, st.unit, CUR, CMP])
    const [prev] = useState(() => new Map<string, ReturnType<typeof previousRecs>>())
    if (plan && !prev.has(pkey)) prev.set(pkey, previousRecs(scope.username, rs, plan.unitId, CUR.months[0]))
    const previous = plan ? prev.get(pkey) || null : null

    // The narrative is written in small parts (one per programme area, plus small groups of the other sections), in
    // parallel, each retried automatically - so no single answer is long enough to be cut off, and one slow or failed
    // part never blocks the rest. A part that is still incomplete after its retries is marked failed (its section offers
    // "Write this section"); only sections assigned to that part, with verified content, are kept.
    type AiState = { key: string; on?: boolean; text: Record<string, FullSection>; total: number; done: number; failed: string[]; running: string[] }
    const [ai, setAi] = useState<AiState>({ key: '', text: {}, total: 0, done: 0, failed: [], running: [] })
    const runPart = useRef<(k: string) => void>(() => {})
    useEffect(() => {
        if (!plan) return
        let live = true
        const flat = plan.sections.flatMap((s) => (s.sub ? s.sub : [s]))
        const figureFacts = new Map(flat.map((s) => [s.id, new Map(s.figs.map((f) => [f.id, f.fact]))]))
        const tags = new Map(plan.allFacts.map((fact, i) => [fact, factTag(i)]))
        const cite = (fact: string) => `${tags.get(fact)} ${fact}`
        const byId = (ids: string[]) => flat.filter((s) => ids.includes(s.id))
        const parts: { key: string; secs: RSection[]; light?: boolean }[] = [
            ...flat.filter((s) => s.id.startsWith('area:')).map((s) => ({ key: s.id, secs: [s], light: true })),
            { key: 'intro', secs: byId(['summary', 'background']) },
            { key: 'perf', secs: byId(['scorecard', 'dq']) },
            { key: 'disc', secs: byId(['discussion', 'challenges']) },
            { key: 'recs', secs: byId(['conclusions', 'recommendations', 'wayforward']) },
        ].filter((p) => p.secs.length)
        const asWrite = (s: RSection) => ({ id: s.id, title: s.title, facts: s.facts.map(cite), figures: s.figs.map((f) => ({ id: f.id, title: f.title, fact: cite(f.fact) })) })
        const evidence = (secs: RSection[]) => secs.map((s) => ({ title: s.title, facts: [...s.facts, ...s.figs.map((f) => f.fact)].map(cite) })).filter((g) => g.facts.length)
        const head = { title: `${plan.title} — ${plan.unit}`, unit: plan.unit, period: plan.period, comparison: plan.comparison }
        const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
        const hasContent = (t?: FullSection) => !!t && (t.paragraphs.length > 0 || t.points.length > 0 || (t.actions?.length || 0) > 0)
        const run = async (p: (typeof parts)[number]) => {
            const others = flat.filter((s) => !p.secs.includes(s))
            // an area part needs the headline and data-quality context; the other parts see the whole report
            const ev = evidence(p.light ? others.filter((s) => ['summary', 'dq', 'background'].includes(s.id)) : others)
            const mine = new Set(p.secs.map((s) => s.id))
            for (let attempt = 0; attempt < 3; attempt++) {
                if (!live) return
                let got: Record<string, FullSection> = {}
                try {
                    const r = await fullReportAI({ part: p.secs.some((s) => s.ai === 'B') ? 'B' : 'A', ...head, evidence: ev, write: p.secs.map(asWrite) })
                    // only the sections this part was asked for, and only with verified content
                    const v = verify((r.sections || []).filter((x) => x && mine.has(x.id)), plan.allFacts, figureFacts).text
                    got = Object.fromEntries(Object.entries(v).filter(([, t]) => hasContent(t)))
                } catch {
                    got = {}
                }
                if (!live) return
                const complete = p.secs.every((s) => completeReportSection(s, got[s.id]))
                if (Object.keys(got).length)
                    setAi((x) => (x.key !== pkey ? x : { ...x, text: { ...x.text, ...got } }))
                if (complete) {
                    const acts = got.recommendations?.actions || []
                    if (acts.length) saveRecs(scope.username, rs, plan.unitId, { period: plan.period, start: CUR.months[0], end: CUR.months[CUR.months.length - 1], at: new Date().toISOString(), actions: acts.map((a) => ({ action: a.action, responsible: a.responsible, timeline: a.timeline })) })
                    setAi((x) => {
                        if (x.key !== pkey) return x
                        const done = Math.min(x.total, x.done + 1)
                        const running = x.running.filter((k) => k !== p.key)
                        if (done === x.total && !x.failed.length && !running.length) cache.set(pkey, x.text)
                        return { ...x, done, running }
                    })
                    return
                }
                await sleep(2500 * (attempt + 1))
            }
            if (live) setAi((x) => (x.key !== pkey ? x : { ...x, failed: [...new Set([...x.failed, p.key])], running: x.running.filter((k) => k !== p.key) }))
        }
        runPart.current = (k: string) => {
            const p = parts.find((x) => x.key === k)
            if (!p) return
            setAi((x) => (x.key !== pkey ? x : { ...x, failed: x.failed.filter((f) => f !== k), running: [...new Set([...x.running, k])] }))
            void run(p)
        }
        aiAvailable().then(async (on) => {
            if (!live) return
            if (!on) return setAi({ key: pkey, on: false, text: {}, total: 0, done: 0, failed: [], running: [] })
            const hit = cache.get(pkey)
            // a cached narrative is checked again against the figures of the report now on screen
            if (hit) {
                const checked = verify(Object.values(hit), plan.allFacts, figureFacts).text
                if (parts.every((p) => p.secs.every((s) => completeReportSection(s, checked[s.id])))) {
                    return setAi({ key: pkey, on: true, text: checked, total: parts.length, done: parts.length, failed: [], running: [] })
                }
                cache.delete(pkey)
            }
            setAi({ key: pkey, on: true, text: {}, total: parts.length, done: 0, failed: [], running: parts.map((p) => p.key) })
            // four at a time
            const queue = [...parts]
            await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
                while (queue.length && live) await run(queue.shift()!)
            }))
        })
        return () => {
            live = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pkey])
    const cur = ai.key === pkey ? ai : { key: pkey, on: undefined, text: {} as Record<string, FullSection>, total: 0, done: 0, failed: [] as string[], running: [] as string[] }
    const busy = cur.on !== false && (cur.on === undefined || cur.running.length > 0)
    const text = cur.text
    const hasAi = Object.values(text).some((t) => t.paragraphs.length > 0 || t.points.length > 0 || (t.actions?.length || 0) > 0 || Object.keys(t.figures || {}).length > 0)
    const partOf = (id: string) => (id.startsWith('area:') ? id : ['summary', 'background'].includes(id) ? 'intro' : ['scorecard', 'dq'].includes(id) ? 'perf' : ['discussion', 'challenges'].includes(id) ? 'disc' : 'recs')

    // numbering: sections, figures and tables in reading order
    const num = useMemo(() => {
        const figNo: Record<string, number> = {}
        const tabNo: Record<string, number> = {}
        const secNo: Record<string, string> = {}
        if (!plan) return { figNo, tabNo, secNo }
        let f = 0
        let t = 0
        plan.sections.forEach((s, i) => {
            secNo[s.id] = String(i + 1)
            const walk = (x: RSection) => {
                x.tables.forEach((tb) => (tabNo[tb.id] = ++t))
                x.figs.forEach((fg) => (figNo[fg.id] = ++f))
            }
            walk(s)
            ;(s.sub || []).forEach((x, j) => {
                secNo[x.id] = `${i + 1}.${j + 1}`
                walk(x)
            })
        })
        plan.annexes.forEach((tb) => (tabNo[tb.id] = ++t))
        return { figNo, tabNo, secNo }
    }, [plan])
    const generatedAt = useMemo(() => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), [pkey])
    // the export source is always the report on screen: cleared while a new selection is being prepared
    lastFull.current = plan ? ({ id: pkey, plan, text, hasAi, previous, generatedAt, by: scope.displayName, figNo: num.figNo, tabNo: num.tabNo } satisfies FullReport) : null

    const jump = (id: string) => (e: React.MouseEvent) => (e.preventDefault(), document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    const aiBody = (s: RSection) => {
        const t = text[s.id]
        const failedPart = cur.on !== false && !!s.ai && cur.failed.includes(partOf(s.id))
        if (t && (t.paragraphs.length || t.points.length))
            return (
                <>
                    {failedPart && (
                        <div className="rp-retry no-export">
                            <span>Part of this section could not be completed.</span>
                            <button type="button" onClick={() => runPart.current(partOf(s.id))}>
                                Write this section again
                            </button>
                        </div>
                    )}
                    {t.paragraphs.map((p, j) => (
                        <p key={j}>
                            <Rich text={p} />
                        </p>
                    ))}
                    {t.points.length > 0 && (
                        <div className="rep-points">
                            <div className="rep-ph">Key findings</div>
                            <ul>{t.points.map((p, j) => <li key={j}><Rich text={p} /></li>)}</ul>
                        </div>
                    )}
                </>
            )
        if (cur.on !== false && s.ai) {
            const part = partOf(s.id)
            if (cur.failed.includes(part))
                return (
                    <div className="rp-retry no-export">
                        <span>This section is being prepared.</span>
                        <button type="button" onClick={() => runPart.current(part)}>
                            Write this section
                        </button>
                    </div>
                )
            if (busy) return <div className="rp-writing no-export">Writing this section…</div>
        }
        return s.facts.length ? <ul className="rep-facts">{s.facts.map((x, j) => <li key={j}>{x}</li>)}</ul> : null
    }
    const figs = (s: RSection) =>
        s.figs.map((f) => (
            <figure key={f.id} className="rp-fig">
                <figcaption>
                    <b>Figure {num.figNo[f.id]}.</b> {f.title}
                </figcaption>
                <div className="rp-fig-chart" id={`fig-${f.id}`}>
                    <FigView f={f} />
                </div>
                {text[s.id]?.figures?.[f.id] && (
                    <p className="rp-ins">
                        <Rich text={text[s.id]!.figures![f.id]} />
                    </p>
                )}
            </figure>
        ))
    const tables = (s: RSection) => s.tables.map((t) => <TableView key={t.id} t={t} no={num.tabNo[t.id]} />)
    const block = (s: RSection, h: ReactNode, Tag: 'h3' | 'h4' = 'h3') => (
        <div key={s.id} id={`rep-${s.id}`} className={Tag === 'h3' ? 'rep-sec' : 'rep-sub'}>
            <Tag>{h}</Tag>
            {s.id === 'summary' ? (
                <>
                    {aiBody(s)}
                    {tables(s)}
                </>
            ) : (
                <>
                    {aiBody(s)}
                    {tables(s)}
                    {figs(s)}
                </>
            )}
            {s.id === 'previous' && <PrevView prev={previous} unit={plan!.unit} />}
            {s.id === 'recommendations' && <ActionsView actions={text.recommendations?.actions || []} busy={busy && !cur.failed.includes('recs')} />}
            {s.sub?.map((x) => block(x, <>{num.secNo[x.id]} {x.title}</>, 'h4'))}
        </div>
    )

    return (
        <div className="page rep-page">
            <div className="rep">
                <aside className="rep-side no-export">
                    <div className="rep-side-h">Reports</div>
                    <label className="rep-pick">
                        <span>Report</span>
                        <select value={rs} onChange={(e) => openReport(e.target.value)}>
                            {REP_SCOPES.map((k) => (
                                <option key={k} value={k}>
                                    {SCOPES[k].short}
                                </option>
                            ))}
                        </select>
                    </label>
                    <div className="rep-meta">
                        {ds.units[st.unit].name}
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
                        <a href="#rep-front" onClick={jump('rep-front')}>
                            <span className="rep-n">·</span>Title, contents &amp; abbreviations
                        </a>
                        {plan?.sections.map((s) => (
                            <a key={s.id} href={`#rep-${s.id}`} onClick={jump(`rep-${s.id}`)}>
                                <span className="rep-n">{num.secNo[s.id]}</span>
                                {s.title}
                            </a>
                        ))}
                        <a href="#rep-refs" onClick={jump('rep-refs')}>
                            <span className="rep-n">·</span>References &amp; annexes
                        </a>
                    </nav>
                    <WordButton id={plan ? pkey : ''} ready={!busy} />
                    <button type="button" className="more-btn" onClick={() => window.print()}>
                        Print / save as PDF
                    </button>
                </aside>
                <div className="rep-main">
                    {!ready && <LoadRing pct={(rf.pct ?? 0) * 0.9} label={`Preparing the figures: ${(rf.step || 'starting').toLowerCase()}…`} />}
                    {ready && busy && <LoadRing pct={cur.total ? 8 + (90 * cur.done) / cur.total : 5} label={cur.total ? `Writing the report from the verified figures — ${cur.done} of ${cur.total} parts written…` : 'Preparing to write the report…'} />}
                    {ready && cur.on === false && <div className="rep-status">The report-writing service is available on the hosted dashboard. Tables, figures and verified findings are shown below.</div>}
                    {plan && (
                        <>
                            <div className="rp-dl no-export">
                                <WordButton id={pkey} ready={!busy} big />
                            </div>
                            <div id="rep-front" className="rp-cover">
                                <div className="flagbar" aria-hidden="true" />
                                <img className="rp-logo" src="./moh-logo.png" alt="The Republic of Uganda — Ministry of Health" />
                                <h1>{plan.title}</h1>
                                <div className="rp-unit">{plan.unit}</div>
                                <div className="rp-per">
                                    {plan.period}
                                    {plan.comparison ? ` · compared with ${plan.comparison}` : ''}
                                </div>
                                <div className="rp-gen">
                                    Data source: eHMIS (DHIS2) · Generated {generatedAt} by {scope.displayName}
                                </div>
                            </div>
                            <div className="rep-sec rp-front">
                                <h3>Contents</h3>
                                <ol className="rp-toc">
                                    <li className="nn">Abbreviations and acronyms</li>
                                    <li className="nn">Acknowledgements</li>
                                    {plan.sections.map((s) => (
                                        <li key={s.id}>
                                            <span>{num.secNo[s.id]}</span> {s.title}
                                            {s.sub && (
                                                <ol>
                                                    {s.sub.map((x) => (
                                                        <li key={x.id}>
                                                            <span>{num.secNo[x.id]}</span> {x.title}
                                                        </li>
                                                    ))}
                                                </ol>
                                            )}
                                        </li>
                                    ))}
                                    <li className="nn">References</li>
                                    {plan.annexes.length > 0 && <li className="nn">Annexes</li>}
                                </ol>
                                <h3>Abbreviations and acronyms</h3>
                                <table className="rp-abbr">
                                    <tbody>
                                        {plan.abbreviations.map(([a, d]) => (
                                            <tr key={a}>
                                                <th>{a}</th>
                                                <td>{d}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                <h3>Acknowledgements</h3>
                                <p>{ACK}</p>
                            </div>
                            {plan.sections.map((s) => block(s, <><span className="rep-n">{num.secNo[s.id]}</span>{s.title}</>))}
                            <div id="rep-refs" className="rep-sec">
                                <h3>References</h3>
                                <ol className="rp-refs">{plan.references.map((r) => <li key={r}>{r}</li>)}</ol>
                            </div>
                            {plan.annexes.length > 0 && (
                                <div className="rep-sec">
                                    <h3>Annexes</h3>
                                    {plan.annexes.map((t, i) => (
                                        <div key={t.id}>
                                            <h4>Annex {String.fromCharCode(65 + i)}</h4>
                                            <TableView t={t} no={num.tabNo[t.id]} />
                                        </div>
                                    ))}
                                </div>
                            )}
                            <div className="rep-disclaimer">
                                <b>Data note.</b> {DATA_NOTE}
                            </div>
                            {hasAi && (
                                <div className="rep-disclaimer">
                                    <b>Disclaimer.</b> {DISCLAIMER}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}

function TableView({ t, no }: { t: RTable; no: number }) {
    return (
        <div className="rp-tab">
            <div className="rp-cap">
                <b>Table {no}.</b> {t.title}
            </div>
            <div className="rp-scroll">
                <table>
                    <thead>
                        <tr>{t.head.map((h) => <th key={h}>{h}</th>)}</tr>
                    </thead>
                    <tbody>
                        {t.rows.map((r, i) => (
                            <tr key={i}>
                                {r.map((c, j) => (
                                    <td key={j} className={j ? 'n' : ''} style={c.band && c.band !== 'N' ? { background: '#' + BAND_HEX[c.band], color: '#' + BAND_TEXT(c.band), fontWeight: 700 } : c.bold ? { fontWeight: 700 } : undefined}>
                                        {fmtCell(c.v, c.band)}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

function FigView({ f }: { f: RFig }) {
    const s = f.spec
    const legend = (items: { name: string; color: string }[]) =>
        items.length > 1 ? (
            <div className="rp-leg">
                {items.map((x) => (
                    <span key={x.name}>
                        <i style={{ background: x.color }} />
                        {x.name}
                    </span>
                ))}
            </div>
        ) : null
    if (s.kind === 'line')
        return (
            <>
                {legend(s.series.map((x, i) => ({ name: x.name, color: SER_COL[i % SER_COL.length] })))}
                <LineChart pers={s.pers} series={s.series} selected={[]} line={s.line} band={s.band} label={s.label} unit={s.unit} aria={f.title} w={760} h={300} />
            </>
        )
    if (s.kind === 'hbars') return <HBars items={s.items} target={s.target} targetLabel={s.label} band={s.band} status pct={s.pct} aria={f.title} />
    if (s.kind === 'vbars') return <VBars items={s.items} line={s.line} />
    if (s.kind === 'grouped')
        return (
            <>
                {legend(s.series.map((x) => ({ name: x.name, color: x.color })))}
                <GroupedBars cats={s.cats} series={s.series} target={s.target} targetLabel={s.targetLabel} aria={f.title} />
            </>
        )
    return <CountBars items={s.items} N={s.N} aria={f.title} head={s.head} />
}

function PrevView({ prev, unit }: { prev: FullReport['previous']; unit: string }) {
    if (!prev || !prev.actions.length) return <p>No earlier report for {unit} has been generated with this dashboard on this computer. The recommendations below will be listed here in the next report, for follow-up.</p>
    return (
        <div className="rp-tab">
            <div className="rp-cap">
                <b>Recommendations from the report for {prev.period}</b> (status to be completed by the responsible teams)
            </div>
            <div className="rp-scroll">
                <table>
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>Recommendation</th>
                            <th>Responsible</th>
                            <th>Timeline</th>
                            <th>Status</th>
                            <th>Comment</th>
                        </tr>
                    </thead>
                    <tbody>
                        {prev.actions.map((a, i) => (
                            <tr key={i}>
                                <td>{i + 1}</td>
                                <td>{a.action}</td>
                                <td>{a.responsible}</td>
                                <td>{a.timeline}</td>
                                <td />
                                <td />
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

function ActionsView({ actions, busy }: { actions: ReportAction[]; busy: boolean }) {
    if (!actions.length) return busy ? null : <p className="muted">The action plan is written with the narrative; it is not available just now.</p>
    return (
        <div className="rp-tab">
            <div className="rp-cap">
                <b>Action plan</b>
            </div>
            <div className="rp-scroll">
                <table className="rp-acts">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>Action</th>
                            <th>Level</th>
                            <th>Responsible</th>
                            <th>Timeline</th>
                            <th>Indicator to track</th>
                        </tr>
                    </thead>
                    <tbody>
                        {actions.map((a, i) => (
                            <tr key={i}>
                                <td>{i + 1}</td>
                                <td>
                                    <Rich text={a.action} />
                                </td>
                                <td>{a.level}</td>
                                <td>{a.responsible}</td>
                                <td>{a.timeline}</td>
                                <td>{a.indicator}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

/** Download the report as an organised Word document (same order, tables, figures and insights as on screen). */
function WordButton({ id, ready, big }: { id: string; ready: boolean; big?: boolean }) {
    const [state, setState] = useState<'idle' | 'busy' | 'err'>('idle')
    return (
        <button
            type="button"
            className={`rp-word ${big ? 'big' : ''}`}
            disabled={state === 'busy' || !id}
            title={ready ? 'Download this report as a Word document' : 'The narrative is still being written — the download will include what is ready'}
            onClick={async () => {
                setState('busy')
                try {
                    await downloadReportWord(id)
                    setState('idle')
                } catch {
                    setState('err')
                }
            }}
        >
            <span className="w-ic">W</span>
            {state === 'busy' ? 'Preparing the Word report…' : state === 'err' ? 'Download failed — try again' : 'Download Word report'}
        </button>
    )
}
