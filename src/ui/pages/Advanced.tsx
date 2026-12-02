import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import './advanced.css'
import { Panel } from '../Layout'
import { extent, GEO, projector } from '../maps'

/**
 * Advanced analytics (predictive / early warning), organised by programme area: each area answers different questions
 * and is modelled differently.
 *
 * The page is laid out in full but every analytic panel is INACTIVE: model comparisons ran offline and no forecast,
 * risk score or expected value is computed or shown in the browser yet. Visuals are outline previews with no axis values
 * or numbers, so nothing here can be read as a real figure. Each panel states what it will show, the modelling approach
 * and the condition that switches it on. Process facts (what was tested, on how much history) are true statements.
 */

// ---------- outline previews (no numbers, no data) ----------
const G = { line: '#b8c4d1', soft: '#e3e9f0', band: '#dbe4ee', ink: '#8a98a8', accent: '#9fb3c8', dark: '#7d8fa3' }
const Cap = ({ x, y, t, a = 'start' }: { x: number; y: number; t: string; a?: 'start' | 'middle' | 'end' }) => (
    <text x={x} y={y} className="aa-t" textAnchor={a}>
        {t}
    </text>
)
const Grid = ({ w = 410, ys = [40, 70, 100, 130] }: { w?: number; ys?: number[] }) => (
    <>
        {ys.map((y) => (
            <line key={y} x1="20" x2={w} y1={y} y2={y} stroke={G.soft} strokeWidth="1" />
        ))}
    </>
)

function GhostForecast() {
    const hist = 'M20,120 C45,104 60,128 85,112 S125,92 150,104 S190,118 215,96 S255,84 280,98'
    const fc = 'M280,98 C300,90 320,104 345,96 S385,88 410,92'
    const band = 'M280,98 C300,80 320,86 345,72 S385,58 410,60 L410,126 C385,124 360,122 345,120 S300,112 280,98 Z'
    return (
        <svg viewBox="0 0 430 170" className="aa-svg" role="img" aria-label="Preview layout: history, forecast range and target line (no data shown)">
            <Grid />
            <path d={band} fill={G.band} />
            <line x1="20" x2="410" y1="66" y2="66" stroke={G.accent} strokeWidth="1.6" strokeDasharray="2 4" />
            <path d={hist} fill="none" stroke={G.line} strokeWidth="2.4" strokeLinecap="round" />
            <path d={fc} fill="none" stroke={G.ink} strokeWidth="2.2" strokeDasharray="6 5" strokeLinecap="round" />
            <line x1="280" x2="280" y1="28" y2="146" stroke={G.ink} strokeWidth="1" strokeDasharray="3 3" />
            <Cap x={150} y={160} t="History" />
            <Cap x={286} y={40} t="Today" />
            <Cap x={330} y={160} t="Forecast range" />
            <Cap x={24} y={60} t="Target" />
        </svg>
    )
}

function GhostRank({ rows = 6 }: { rows?: number }) {
    const w = [88, 76, 64, 55, 44, 36, 30, 24]
    return (
        <div className="aa-rank" aria-hidden="true">
            {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="aa-rank-r">
                    <span className="aa-sk" style={{ width: 110 - (i % 3) * 14 }} />
                    <span className="aa-bar" style={{ width: `${w[i] || 20}%` }} />
                </div>
            ))}
        </div>
    )
}

function GhostTable({ cols, rows = 5 }: { cols: string[]; rows?: number }) {
    return (
        <table className="aa-table">
            <thead>
                <tr>
                    {cols.map((c) => (
                        <th key={c}>{c}</th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {Array.from({ length: rows }, (_, r) => (
                    <tr key={r}>
                        {cols.map((c, i) => (
                            <td key={c}>
                                <span className="aa-sk" style={{ width: i === 0 ? `${90 - (r % 3) * 12}%` : '70%' }} />
                            </td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    )
}

function GhostFunnel() {
    const pts: [number, number][] = [[60, 92], [78, 70], [95, 104], [120, 86], [140, 96], [165, 80], [190, 92], [215, 88], [240, 94], [265, 84], [300, 90], [330, 87], [360, 91], [120, 46], [250, 132]]
    return (
        <svg viewBox="0 0 400 170" className="aa-svg" role="img" aria-label="Preview layout: observed against expected with control limits (no data shown)">
            <path d="M40,20 C120,62 250,76 390,80" fill="none" stroke={G.accent} strokeWidth="1.6" strokeDasharray="4 4" />
            <path d="M40,160 C120,118 250,104 390,100" fill="none" stroke={G.accent} strokeWidth="1.6" strokeDasharray="4 4" />
            <line x1="40" x2="390" y1="90" y2="90" stroke={G.line} strokeWidth="1.6" />
            {pts.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r="5" fill={i >= 13 ? G.ink : G.line} stroke="#fff" strokeWidth="2" />
            ))}
            <Cap x={44} y={14} t="Higher than expected" />
            <Cap x={270} y={164} t="Lower than expected" />
        </svg>
    )
}

function GhostGap() {
    return (
        <svg viewBox="0 0 400 160" className="aa-svg" role="img" aria-label="Preview layout: expected against reported, gap shaded (no data shown)">
            <Grid w={390} />
            <path d="M250,62 C290,58 330,66 390,60 L390,112 C340,116 300,104 250,70 Z" fill={G.band} />
            <path d="M20,72 C70,60 120,78 170,66 S230,60 250,62 C290,58 330,66 390,60" fill="none" stroke={G.ink} strokeWidth="2" strokeDasharray="6 5" />
            <path d="M20,74 C70,62 120,80 170,68 S230,62 250,70 C290,98 330,108 390,112" fill="none" stroke={G.line} strokeWidth="2.4" />
            <line x1="250" x2="250" y1="26" y2="140" stroke={G.ink} strokeWidth="1" strokeDasharray="3 3" />
            <Cap x={256} y={36} t="E-registers start" />
            <Cap x={300} y={150} t="Shortfall" />
        </svg>
    )
}

function GhostDrivers() {
    const w = [82, 64, 50, 40, 31, 24]
    return (
        <div className="aa-rank" aria-hidden="true">
            {w.map((x, i) => (
                <div key={i} className="aa-rank-r">
                    <span className="aa-sk" style={{ width: 120 - (i % 2) * 22 }} />
                    <span className={`aa-bar ${i % 3 === 1 ? 'neg' : ''}`} style={{ width: `${x}%` }} />
                </div>
            ))}
        </div>
    )
}

/** cascade: deaths in HMIS → notified → reviewed → actions written, with an estimated true total */
function GhostCascade() {
    const steps = ['Deaths in HMIS', 'Notified', 'Reviewed', 'Actions written']
    const w = [300, 255, 200, 150]
    return (
        <svg viewBox="0 0 430 170" className="aa-svg" role="img" aria-label="Preview layout: death capture cascade (no data shown)">
            <rect x="120" y="10" width="300" height="22" rx="4" fill="none" stroke={G.accent} strokeDasharray="4 4" />
            <Cap x={112} y={25} t="Estimated true deaths" a="end" />
            {steps.map((s, i) => (
                <g key={s}>
                    <rect x="120" y={44 + i * 31} width={w[i]} height="22" rx="4" fill={i === 0 ? G.dark : i === 3 ? G.line : G.accent} opacity={1 - i * 0.12} />
                    <Cap x={112} y={59 + i * 31} t={s} a="end" />
                </g>
            ))}
        </svg>
    )
}

/** Kaplan–Meier style step curves: time from arrival to death */
function GhostSurvival() {
    const a = 'M40,30 H70 V52 H100 V66 H140 V80 H190 V88 H250 V94 H330 V98 H400'
    const b = 'M40,30 H60 V70 H85 V96 H120 V112 H170 V122 H240 V128 H320 V131 H400'
    return (
        <svg viewBox="0 0 420 165" className="aa-svg" role="img" aria-label="Preview layout: time from arrival to death, by group (no data shown)">
            <Grid w={400} ys={[30, 60, 90, 120]} />
            <line x1="40" x2="40" y1="24" y2="140" stroke={G.line} />
            <line x1="40" x2="400" y1="140" y2="140" stroke={G.line} />
            <path d={a} fill="none" stroke={G.line} strokeWidth="2.4" />
            <path d={b} fill="none" stroke={G.dark} strokeWidth="2.4" strokeDasharray="6 4" />
            <Cap x={220} y={157} t="Hours and days after arrival" a="middle" />
            <Cap x={300} y={88} t="Group A" />
            <Cap x={300} y={124} t="Group B" />
        </svg>
    )
}

/** three-delays pathways: delay 1 → delay 2 → delay 3 → outcome, as flows */
function GhostSankey() {
    const cols = [40, 160, 280, 380]
    const lab = ['Delay 1', 'Delay 2', 'Delay 3', 'Outcome']
    const flows: [number, number, number, number, number][] = [
        [0, 30, 1, 40, 18],
        [0, 70, 1, 96, 14],
        [0, 120, 2, 120, 10],
        [1, 40, 2, 50, 16],
        [1, 96, 2, 90, 12],
        [2, 50, 3, 60, 20],
        [2, 90, 3, 104, 14],
        [2, 120, 3, 132, 8],
    ]
    return (
        <svg viewBox="0 0 420 165" className="aa-svg" role="img" aria-label="Preview layout: pathways through the three delays (no data shown)">
            {flows.map(([c1, y1, c2, y2, w], i) => {
                const x1 = cols[c1] + 10
                const x2 = cols[c2]
                const m = (x1 + x2) / 2
                return <path key={i} d={`M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`} fill="none" stroke={i % 2 ? G.band : G.accent} strokeWidth={w} strokeOpacity=".75" />
            })}
            {cols.map((x, i) => (
                <g key={x}>
                    <rect x={x} y="16" width="10" height="128" rx="3" fill={G.dark} />
                    <Cap x={x + 5} y={158} t={lab[i]} a="middle" />
                </g>
            ))}
        </svg>
    )
}

/** grey outline of Uganda's districts (boundaries only, no values) */
let MAP_PATHS: string[] | null = null
function GhostMap() {
    if (!MAP_PATHS) {
        const P = projector(extent(GEO.districts), 320, 300, 6)
        MAP_PATHS = GEO.districts.map((f) => P.path(f.coordinates))
    }
    return (
        <svg viewBox="0 0 320 300" className="aa-svg aa-map" role="img" aria-label="Preview layout: district map where hotspots will appear (no data shown)">
            {MAP_PATHS.map((d, i) => (
                <path key={i} d={d} fill={G.soft} stroke="#fff" strokeWidth=".8" />
            ))}
        </svg>
    )
}

/** heat grid: rows × columns (e.g. districts × months, or day of week) */
function GhostHeat({ cols, rows = 6, colLabels }: { cols: number; rows?: number; colLabels?: string[] }) {
    const shade = [G.soft, G.band, G.accent, G.soft, G.band, G.soft, G.line]
    const cw = 340 / cols
    return (
        <svg viewBox="0 0 420 170" className="aa-svg" role="img" aria-label="Preview layout: heat grid (no data shown)">
            {Array.from({ length: rows }, (_, r) => (
                <g key={r}>
                    <rect x="8" y={12 + r * 22} width="54" height="8" rx="4" fill={G.soft} />
                    {Array.from({ length: cols }, (_, c) => (
                        <rect key={c} x={70 + c * cw} y={6 + r * 22} width={cw - 3} height="19" rx="3" fill={shade[(r * 3 + c * 2) % shade.length]} />
                    ))}
                </g>
            ))}
            {colLabels?.map((l, c) => <Cap key={c} x={70 + c * cw + cw / 2} y={6 + rows * 22 + 14} t={l} a="middle" />)}
        </svg>
    )
}

/** interrupted time series: neutral — observed points scatter around the expected trend, direction not implied */
function GhostITS() {
    const before = [30, 55, 80, 105, 130, 155, 180]
    const after = [230, 255, 280, 305, 330, 355, 380]
    const y = (x: number) => 70 + (x - 30) * 0.05
    return (
        <svg viewBox="0 0 420 165" className="aa-svg" role="img" aria-label="Preview layout: rates before and after reviews began, against the expected trend; no direction implied (no data shown)">
            <Grid w={400} />
            <path d={`M205,${y(205) - 22} L400,${y(400) - 26} L400,${y(400) + 26} L205,${y(205) + 22} Z`} fill={G.band} />
            <path d={`M30,${y(30)} L400,${y(400)}`} fill="none" stroke={G.accent} strokeWidth="1.6" strokeDasharray="5 4" />
            {before.map((x, i) => (
                <circle key={x} cx={x} cy={y(x) + [-6, 5, -3, 7, -5, 3, -2][i]} r="4" fill={G.line} />
            ))}
            {after.map((x, i) => (
                <circle key={x} cx={x} cy={y(x) + [8, -9, 4, -6, 10, -7, 3][i]} r="4" fill={G.dark} />
            ))}
            <line x1="205" x2="205" y1="24" y2="146" stroke={G.ink} strokeDasharray="3 3" />
            <Cap x={210} y={36} t="Reviews begin" />
            <Cap x={300} y={140} t="Expected trend and range" />
            <Cap x={60} y={158} t="Before" />
            <Cap x={300} y={158} t="After" />
        </svg>
    )
}

/** leaderboard: every indicator × every model has a cell, plus the comparison with the seasonal baseline */
const MODEL_SHORT = ['Seasonal naive', '12-month avg', 'Holt-Winters', 'SARIMA', 'Theta', 'Ridge', 'Random forest', 'Extra trees', 'Gradient boost', 'XGBoost', 'Neural net', 'HW + XGB', 'HW + SARIMA + XGB']
function GhostMatrix() {
    return (
        <div className="aa-scroll">
            <table className="aa-table aa-matrix">
                <thead>
                    <tr>
                        <th>Indicator</th>
                        {MODEL_SHORT.map((m) => (
                            <th key={m}>{m}</th>
                        ))}
                        <th>Leader against baseline</th>
                    </tr>
                </thead>
                <tbody>
                    {INDICATORS.map((ind) => (
                        <tr key={ind}>
                            <td>{ind}</td>
                            {MODEL_SHORT.map((m) => (
                                <td key={m}>
                                    <span className="aa-sk" style={{ width: '70%' }} />
                                </td>
                            ))}
                            <td>
                                <span className="aa-sk" style={{ width: '60%' }} />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

/** recurring death profiles as clusters */
function GhostClusters() {
    const C: [number, number, number][] = [
        [95, 70, 42],
        [215, 88, 50],
        [330, 62, 34],
        [310, 122, 22],
        [140, 126, 20],
    ]
    return (
        <svg viewBox="0 0 420 165" className="aa-svg" role="img" aria-label="Preview layout: recurring death profiles (no data shown)">
            {C.map(([x, y, r], i) => (
                <g key={i}>
                    <circle cx={x} cy={y} r={r} fill={i % 2 ? G.band : G.soft} stroke={G.accent} strokeWidth="1.4" />
                    <rect x={x - r * 0.55} y={y - 4} width={r * 1.1} height="8" rx="4" fill={G.line} />
                </g>
            ))}
            <Cap x={210} y={160} t="Each circle: a recurring profile of cause, phase and care" a="middle" />
        </svg>
    )
}

/** stacked bars by facility: share of one category */
function GhostStack() {
    const v = [0.72, 0.6, 0.55, 0.46, 0.38, 0.3]
    return (
        <div className="aa-rank" aria-hidden="true">
            {v.map((x, i) => (
                <div key={i} className="aa-rank-r">
                    <span className="aa-sk" style={{ width: 110 - (i % 3) * 14 }} />
                    <span className="aa-stackbar">
                        <span style={{ width: `${x * 100}%` }} />
                    </span>
                </div>
            ))}
        </div>
    )
}

// ---------- building blocks ----------
const Lock = () => (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
)

interface Spec {
    key: string
    title: string
    when: string
    method?: string
    shows: ReactNode[]
    uses?: string[]
    labels?: string[]
    needs?: string[]
    vis: ReactNode
}
const OpenCtx = createContext<(s: Spec) => void>(() => {})
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function Inactive({ title, name, when, shows, method, uses, labels, needs, children, wide, stack }: { title: string; name: string; when: string; shows: ReactNode[]; method?: string; uses?: string[]; labels?: string[]; needs?: string[]; children: ReactNode; wide?: boolean; stack?: boolean }) {
    const open = useContext(OpenCtx)
    const key = slug(name)
    const go = () => open({ key, title, when, method, shows, uses, labels, needs, vis: children })
    return (
        <div className={`aa-cell ${wide ? 'aa-wide' : ''}`} data-aa={key}>
            <Panel name={name} title={title} className={`aa-panel aa-click ${stack ? 'aa-stack' : ''}`} extra={<span className="aa-chip">Inactive</span>}>
                <div className="aa-hit" role="button" tabIndex={0} aria-label={`Open full analysis: ${title}`} onClick={go} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go())}>
                    <div className="aa-when">
                        <Lock />
                        <span>
                            <b>Not yet active.</b> {when}
                        </span>
                    </div>
                    {method && (
                        <div className="aa-method">
                            <span>Approach</span> {method}
                        </div>
                    )}
                    <div className="aa-body">
                        <div className="aa-vis">
                            {children}
                            <div className="aa-cap">Preview layout · no data shown</div>
                        </div>
                        <div className="aa-shows">
                            <b>When active, this panel shows</b>
                            <ul>
                                {shows.map((s, i) => (
                                    <li key={i}>{s}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    <div className="aa-open no-export">Open full analysis →</div>
                </div>
            </Panel>
        </div>
    )
}

// ---------- full-page analysis (inactive layout) ----------
const DATA_BY_PROG: Record<string, string[]> = {
    all: ['Forecasts and risk scores from every programme area', 'Monthly HMIS 105 and 108 reports, January 2021 onward', 'MPDSR notifications and reviews'],
    mpdsr: ['Maternal and perinatal death notifications', 'Maternal and perinatal death review forms', 'Deaths reported in HMIS 105 and 108', 'Death certificates, where linked'],
    anc: ['HMIS 105 antenatal section, monthly, January 2021 onward', 'UBOS population projections for expected pregnancies'],
    deliv: ['HMIS 105 maternity and newborn sections, monthly, January 2021 onward', 'Facility level and delivery volume'],
    epi: ['HMIS 105 immunisation section, monthly, January 2021 onward', 'UBOS population projections for expected births and infants'],
    dq: ['Reporting completeness and timeliness for HMIS 105 and 108', 'Each facility’s own monthly history'],
}

function Tile({ label }: { label: string }) {
    return (
        <div className="aa-tile">
            <span>{label}</span>
            <i className="aa-sk" style={{ width: '55%', height: 22 }} />
            <i className="aa-sk" style={{ width: '80%' }} />
        </div>
    )
}
function SkLines({ n, w = [92, 80, 86, 70, 60] }: { n: number; w?: number[] }) {
    return (
        <div className="aa-lines" aria-hidden="true">
            {Array.from({ length: n }, (_, i) => (
                <span key={i} className="aa-sk" style={{ width: `${w[i % w.length]}%` }} />
            ))}
        </div>
    )
}

function FullAnalysis({ spec, prog, progLabel, onBack }: { spec: Spec; prog: Prog; progLabel: string; onBack: () => void }) {
    const uses = spec.uses?.length ? spec.uses : DATA_BY_PROG[prog] || DATA_BY_PROG.all
    const isMp = prog === 'mpdsr'
    const backRef = useRef<HTMLButtonElement>(null)
    useEffect(() => backRef.current?.focus({ preventScroll: true }), [spec.key])
    return (
        <div className="aa-full">
            <div className="aa-full-top">
                <button type="button" className="aa-back" onClick={onBack} ref={backRef}>
                    ← Back to {progLabel}
                </button>
                <span className="aa-crumb">
                    Advanced analytics › {progLabel} › <b>{spec.title}</b>
                </span>
            </div>
            <div className="aa-full-head">
                <div>
                    <span className="aa-kicker">Full analysis · inactive</span>
                    <h2>{spec.title}</h2>
                    <div className="aa-when on-dark">
                        <Lock />
                        <span>
                            <b>Not yet active.</b> {spec.when} This page shows the complete layout of the analysis.
                        </span>
                    </div>
                    {spec.method && (
                        <div className="aa-method on-dark">
                            <span>Approach</span> {spec.method}
                        </div>
                    )}
                </div>
                <div className="aa-full-dl">
                    {['Word report', 'Excel table', 'Picture'].map((d) => (
                        <button key={d} type="button" disabled>
                            {d}
                        </button>
                    ))}
                    <small>Downloads switch on with the analysis</small>
                </div>
            </div>

            <div className="aa-tiles">
                <Tile label="Headline result" />
                <Tile label="Change since last quarter" />
                <Tile label="Units flagged" />
                <Tile label="How sure the model is" />
            </div>

            <div className="aa-grid">
                <div className="aa-cell aa-wide">
                    <Panel name={`${spec.title} main view`} title="Main view" className="aa-panel" extra={<span className="aa-chip">Inactive</span>}>
                        <div className="aa-body">
                            <div className="aa-vis aa-big">
                                {spec.vis}
                                <div className="aa-cap">Preview layout · no data shown</div>
                            </div>
                            <div className="aa-shows">
                                <b>What this analysis shows</b>
                                <ul>
                                    {spec.shows.map((s, i) => (
                                        <li key={i}>{s}</li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </Panel>
                </div>
                <Panel name={`${spec.title} by unit`} title="By region, district and facility" className="aa-panel" extra={<span className="aa-chip">Inactive</span>}>
                    <GhostTable cols={['Region / district', 'Result', 'Expected', 'Difference', 'Trend']} rows={7} />
                    <div className="aa-cap">Follows the unit selected at the top; groups with fewer than 5 records are combined · no data shown</div>
                </Panel>
                <Panel name={`${spec.title} drivers`} title="What is driving it — explained" className="aa-panel" extra={<span className="aa-chip">Inactive</span>}>
                    <GhostDrivers />
                    <b className="aa-sub">In plain words</b>
                    <SkLines n={4} />
                </Panel>
                <Panel name={`${spec.title} actions`} title="Recommended early actions" className="aa-panel" extra={<span className="aa-chip">Inactive</span>}>
                    <ol className="aa-acts">
                        {[0, 1, 2, 3].map((i) => (
                            <li key={i}>
                                <span className="aa-sk" style={{ width: `${85 - i * 9}%` }} />
                                <em>Who acts</em>
                            </li>
                        ))}
                    </ol>
                    <div className="aa-cap">Each action linked to the finding that triggered it · no data shown</div>
                </Panel>
                <Panel name={`${spec.title} model card`} title="Model card" className="aa-panel" extra={<span className="aa-chip">Inactive</span>}>
                    <dl className="aa-card">
                        <dt>Approach</dt>
                        <dd>{spec.method || 'Selected by testing several models'}</dd>
                        <dt>Data used</dt>
                        <dd>
                            <ul>
                                {uses.map((u) => (
                                    <li key={u}>{u}</li>
                                ))}
                            </ul>
                        </dd>
                        {spec.labels?.length ? (
                            <>
                                <dt>Outcome learned from</dt>
                                <dd>
                                    <ul>
                                        {spec.labels.map((u) => (
                                            <li key={u}>{u}</li>
                                        ))}
                                    </ul>
                                </dd>
                            </>
                        ) : null}
                        {spec.needs?.length ? (
                            <>
                                <dt>Not available yet</dt>
                                <dd>
                                    <ul>
                                        {spec.needs.map((u) => (
                                            <li key={u}>{u}</li>
                                        ))}
                                    </ul>
                                </dd>
                            </>
                        ) : null}
                        <dt>How it will be tested</dt>
                        <dd>On periods the model has not seen, against simpler baselines. The result may be better, similar or worse, and is shown here once validated.</dd>
                        <dt>Kept up to date</dt>
                        <dd>Will be retrained as new data is entered, and replaced only by a clearly more accurate model.</dd>
                        <dt>Safeguards</dt>
                        <dd>
                            {isMp
                                ? 'Review records processed in memory only; every displayed group has at least 5 reviews, and totals that would reveal a smaller group are withheld; no names or free text are downloaded or shown; access follows eHMIS programme sharing.'
                                : 'Access follows eHMIS permissions. The offline study used data-cleaning rules. Future training runs will exclude months affected by known reporting problems until reporting stabilises.'}
                        </dd>
                    </dl>
                </Panel>
            </div>
        </div>
    )
}

const Sec = ({ n, t }: { n: string; t: string }) => (
    <h3 className="aa-sec">
        {n} · {t}
    </h3>
)

// ---------- programme areas ----------
type Prog = 'all' | 'mpdsr' | 'anc' | 'deliv' | 'epi' | 'dq'
interface ProgInfo {
    id: Exclude<Prog, 'all'>
    label: string
    question: string
    approach: string[]
    leaders?: [string, string][]
}
const PROGS: ProgInfo[] = [
    {
        id: 'mpdsr',
        label: 'MPDSR',
        question: 'Which deaths could have been prevented, where will the next ones happen, and is the review system changing anything?',
        approach: ['Classification on review records (avoidable factors, delays)', 'Observed against expected, using HMIS deliveries', 'Time from arrival to death among reviewed deaths', 'Small-area count models for hotspots', 'Pattern finding (recurring death profiles)', 'Before-and-after impact evaluation'],
        leaders: [['Review-record questions', 'Tree-based models (random forest, gradient boosting)']],
    },
    {
        id: 'anc',
        label: 'Antenatal care',
        question: 'How many women will start antenatal care, and who will not continue to the fourth and eighth visit?',
        approach: ['Machine-learning forecasts across all districts', 'Visit cascade modelling (ANC1 → ANC4 → ANC8)', 'Monthly patterns in reported IPTp3 attendance', 'Small-area smoothing for teenage pregnancy'],
        leaders: [
            ['ANC1', 'Holt-Winters + XGBoost'],
            ['ANC4', 'Random forest'],
            ['IPTp3', 'Extra trees (not yet clearly better than a seasonal forecast)'],
        ],
    },
    {
        id: 'deliv',
        label: 'Delivery & newborn',
        question: 'How much delivery and theatre work is coming, and where are newborn outcomes worse than they should be?',
        approach: ['Demand forecasts for deliveries, live births and caesarean sections', 'Expected-range models for caesarean rates', 'Risk-adjusted newborn outcomes (asphyxia, low birth weight)'],
        leaders: [
            ['Deliveries', 'Holt-Winters + XGBoost'],
            ['Live births', 'Holt-Winters + XGBoost'],
            ['Caesarean sections', 'Extra trees (not yet clearly better than a seasonal forecast)'],
        ],
    },
    {
        id: 'epi',
        label: 'Immunisation',
        question: 'Where do reported routine doses fall short of the expected number of infants?',
        approach: ['Dose-by-dose forecasts and drop-out risk', 'Zero-dose estimation (expected infants against first doses)', 'Routine measles vaccination gaps by district', 'Vaccine demand forecasts'],
        leaders: [
            ['BCG', 'Extra trees'],
            ['DPT1, DPT3, PCV3', 'Ridge regression'],
            ['MR1', 'Extra trees'],
        ],
    },
    {
        id: 'dq',
        label: 'Data quality',
        question: 'Which reports are wrong or missing, before the figures are used for decisions?',
        approach: ['Expected-against-reported models (shortfall since e-registers)', 'Anomaly detection on each facility’s own history', 'Prediction of late or missing reports'],
    },
]

function ProgCard({ p, onOpen }: { p: ProgInfo; onOpen: () => void }) {
    return (
        <button type="button" className={`aa-prog ${p.id === 'mpdsr' ? 'feature' : ''}`} onClick={onOpen}>
            <span className="aa-prog-h">
                <b>{p.label}</b>
                {p.id === 'mpdsr' && <span className="aa-deep">Deep dive</span>}
            </span>
            <span className="aa-prog-q">{p.question}</span>
            <span className="aa-prog-a">
                {p.approach.map((a) => (
                    <span key={a}>{a}</span>
                ))}
            </span>
            <span className="aa-prog-go">Open {p.label} →</span>
        </button>
    )
}

function Approach({ p }: { p: ProgInfo }) {
    return (
        <div className="aa-approach">
            <div>
                <span className="aa-kicker dark">Planned methods for {p.id === 'mpdsr' ? 'MPDSR' : p.label.toLowerCase()}</span>
                <p className="aa-q">{p.question}</p>
                <ul className="aa-ap">
                    {p.approach.map((a) => (
                        <li key={a}>{a}</li>
                    ))}
                </ul>
            </div>
            {p.leaders && (
                <div className="aa-leaders">
                    <b>Leading model in offline testing</b>
                    {p.leaders.map(([k, v]) => (
                        <div key={k}>
                            <span>{k}</span>
                            <em>{v}</em>
                        </div>
                    ))}
                    <small>Offline result for the outcome tested, from data the models had not seen. Not yet validated for use; models will be re-tested as new data arrives.</small>
                </div>
            )}
        </div>
    )
}

// ---------- programme views ----------
function MpdsrView() {
    return (
        <>
            <div className="aa-safe">
                <b>How MPDSR data is protected</b>
                <ul>
                    <li>Review records are processed in memory only; no individual death record is stored by these models.</li>
                    <li>Every displayed figure covers at least 5 reviews; smaller groups are combined, and totals that would reveal them are withheld.</li>
                    <li>No names or free text are downloaded or displayed; for recommendations, only whether one was recorded is read.</li>
                    <li>Access follows eHMIS programme sharing, as on the MPDSR page.</li>
                    <li>Review forms describe deaths only. Patterns found are associations to investigate, not proof of cause or of what would prevent deaths.</li>
                </ul>
            </div>

            <Sec n="A" t="Are all deaths counted and reviewed?" />
            <div className="aa-grid">
                <Inactive
                    name="Death capture cascade"
                    uses={['Deaths reported in HMIS 105 and 108', 'Death notifications', 'Death reviews and actions written', 'Death certificates, where linked']}
                    title="Death capture — from death to action"
                    when="Switches on after the capture models are validated."
                    method="Cascade analysis · expected-against-notified modelling · linkage with death certificates"
                    shows={['Deaths reported in HMIS, notified, reviewed and with actions written, for every unit', 'An estimate of deaths that were never notified, with a likely range', 'Districts where the gap between deaths and reviews is widest']}
                >
                    <GhostCascade />
                </Inactive>
                <Inactive stack name="Review workload" title="Review workload — notified deaths awaiting review" when="Switches on after the review-workload model is validated." method="Counts by district and waiting time · workload forecast using only information available at notification" uses={['Deaths notified, by district and month', 'Type of death (maternal or perinatal) and facility level, as known at notification', 'Each district’s past review timeliness']} labels={['Whether earlier notified deaths were reviewed within the deadline (used only to train the model, never as an input)']} shows={['Notified deaths awaiting review, by district and how long they have waited — counts only, never individual deaths', 'Expected review workload for district MPDSR committees next quarter', 'Every displayed group has at least 5 deaths; smaller groups are combined, and totals that would reveal a hidden group are withheld']}>
<GhostTable cols={['District', 'Awaiting review', 'Within deadline', 'Past deadline']} rows={4} />
</Inactive>
            </div>

            <Sec n="B" t="Where and when deaths cluster" />
            <div className="aa-grid">
                <Inactive
                    name="Death hotspots"
                    uses={['Deaths and reviews by district and month', 'Expected births (UBOS projections)', 'District boundaries']}
                    title="Hotspots — districts with more deaths than expected"
                    when="Switches on after the small-area models are validated."
                    method="Bayesian small-area smoothing · space–time cluster detection"
                    shows={['Districts where maternal or perinatal deaths are persistently above expected, after allowing for small numbers', 'Clusters of neighbouring districts that rise together', 'Whether a hotspot is new, growing or easing']}
                >
                    <GhostMap />
                </Inactive>
                <Inactive
                    name="Early warning deaths"
                    uses={['Monthly deaths by facility since January 2021', 'Partograph use, referrals and phase on admission from reviews']}
                    title="Early warning — where deaths may rise next quarter"
                    when="Switches on with the death count forecasts."
                    method="Count forecasting (negative binomial, hierarchical by region)"
                    shows={['Facilities and districts where perinatal or maternal deaths are forecast to rise', 'Recorded patterns that came before past rises, such as falling partograph use or more women referred late in labour, as associations to look into', 'Who should act first, before the deaths happen']}
                >
                    <GhostForecast />
                </Inactive>
                <Inactive wide name="When deaths happen" title="When deaths are recorded — month and day of the week" when="Switches on after the timing analysis is validated." method="Counts by month and day of the week · seasonal decomposition" uses={['Date of death', 'Region and facility', 'Public holiday calendar (to be added)']} needs={['Daily admissions and deliveries: monthly reports do not give them, so differences between days cannot be explained by workload']} shows={['Recorded deaths by month and by day of the week, by region', 'Days or months with more recorded deaths, raised as questions for facilities to look into (for example, weekend staffing or admissions); the dashboard does not attribute a cause', 'Changes in these patterns over time']}>
<GhostHeat cols={7} rows={5} colLabels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} />
</Inactive>
            </div>

            <Sec n="C" t="What happens inside the facility" />
            <div className="aa-grid">
                <Inactive
                    name="Intrapartum stillbirths"
                    title="Babies alive on arrival who were stillborn"
                    when="Switches on after the labour-ward measures are validated."
                    method="Reviewed fresh stillbirths with a documented heartbeat on admission per thousand reported deliveries at the same facility in the same period"
                    uses={['Type of perinatal death and fetal heart status on admission from completed reviews', 'Reported fresh stillbirths and deliveries by facility and period (HMIS 105)']}
                    shows={['Reviewed fresh stillbirths with a documented heartbeat on admission, as a count and per thousand reported deliveries', 'Review coverage: reviewed fresh stillbirths compared with reported fresh stillbirths', 'Heartbeat documentation: the share of reviewed fresh stillbirths with a recorded heart status on admission', 'Check both coverage measures before comparing facilities. Withhold the rate when the delivery denominator is missing or zero.']}
                >
                    <GhostStack />
                </Inactive>
                <Inactive name="Time to death" title="How long women were in the facility before death" when="Switches on after the review measures are validated." method="Cumulative distribution of recorded stay before death among reviewed maternal deaths" uses={['Recorded length of stay before death (days, hours and minutes as entered on the maternal review)', 'Referred in or not', 'Condition on admission (vital signs, consciousness)', 'Phase on admission']} needs={['Risk of dying by time since arrival: needs all admissions, including women who survived']} shows={['Among reviewed maternal deaths, the recorded time between arrival and death, by referral status, condition on admission and phase', 'Deaths within the first 24 hours, separated from later deaths in the ward', 'This describes reviewed deaths only; it is not a survival risk']}>
<GhostSurvival />
</Inactive>
                <Inactive name="Decision to delivery" title="Recorded decision-to-delivery time among reviewed deaths" when="Switches on after the review measures are validated." method="Distribution of the recorded waiting-time category among reviewed perinatal deaths" uses={['Decision-to-delivery interval on the perinatal review: less than 30 minutes, 30 minutes to 1 hour, more than 1 hour', 'Mode of delivery (caesarean or instrumental)']} needs={['Risk of death by waiting time: needs every operation, including those where mother and baby survived, with exact times and comparable case mix']} shows={['Among reviewed deaths after caesarean or instrumental delivery, how many had each recorded waiting time', 'Facilities where waits of more than 1 hour are often recorded among reviewed deaths (groups of at least 5)', 'This describes reviewed deaths only; it does not estimate the risk of waiting']}>
                    <ul aria-label="Recorded waiting-time categories">
                        <li>Less than 30 minutes</li>
                        <li>30 minutes to 1 hour</li>
                        <li>More than 1 hour</li>
                        <li>Not recorded</li>
                    </ul>
</Inactive>
                <Inactive name="Care received" title="Care recorded against complications recorded" when="Switches on after the review measures are validated." method="Share of reviewed maternal deaths with each key intervention recorded, by phase and complication" uses={['Complications recorded', 'Interventions received, by phase', 'Partograph use and newborn resuscitation']} shows={['For each complication (haemorrhage, hypertensive disorders, sepsis, obstructed labour), the share of reviewed maternal deaths with the key interventions recorded', 'Differences by facility level, with partograph use and newborn resuscitation for perinatal deaths', 'Gaps raised as questions for facility reviews (supplies, skills or timing); the form does not record the reason']}>
<GhostHeat cols={6} rows={5} colLabels={['Fluids', 'Blood', 'Uterotonic', 'MgSO₄', 'Antibiotics', 'Surgery']} />
</Inactive>
            </div>

            <Sec n="D" t="Why deaths happen" />
            <div className="aa-grid">
                <Inactive name="Three delays pathways" title="Recorded delays — alone and in combination" when="Switches on after the review measures are validated." method="Counts of recorded delays 1, 2 and 3 and how often they occur together" uses={['Delay 1 — deciding to seek care', 'Delay 2 — reaching care', 'Delay 3 — receiving adequate care', 'Avoidable factors grouped by delay']} shows={['How often each delay is recorded: deciding to seek care, reaching care, receiving care', 'The most common combinations of recorded delays, by region', 'Delays most often recorded among deaths judged avoidable, as a guide for where to investigate; this does not estimate how many deaths could be prevented']}>
<GhostSankey />
</Inactive>
                <Inactive
                    name="Death profiles"
                    uses={['Probable cause', 'Phase on admission and complications', 'Interventions received', 'Birth weight, gestation and age at death (perinatal)']}
                    title="Recurring death profiles"
                    when="Switches on after the profile models are validated."
                    method="Latent class analysis · clustering of cause, phase, complications and care"
                    shows={['Groups of deaths that share the same story (for example, referred late in labour with no partograph)', 'How common each profile is, and where', 'A targeted response package for each profile']}
                >
                    <GhostClusters />
                </Inactive>
                <Inactive
                    name="Avoidable factor drivers"
                    uses={['Avoidable factors and delays', 'Condition on admission, referral and phase', 'Care received and documentation']}
                    title="What is most linked to avoidable death"
                    when="Switches on after the review models are validated."
                    method="Gradient-boosted trees with SHAP explanations · logistic regression for odds ratios"
                    shows={['The factors from death reviews most strongly linked to avoidable deaths, with the direction of each', 'Each factor explained in plain words, with its strength', 'Separate results for maternal and perinatal deaths']}
                >
                    <GhostDrivers />
                </Inactive>
                <Inactive name="Observed vs expected deaths" title="Observed against expected — a fair comparison" when="Switches on after the comparison model is validated. Groups with fewer than 5 deaths are combined." method="Expected deaths from each facility’s deliveries and level (HMIS 105) · funnel plots" uses={['Deaths by facility (HMIS 105 and 108, and notifications)', 'Deliveries by facility (HMIS 105)', 'Facility level']} needs={['Adjustment for individual case mix (for example, referral or condition on admission): these are recorded only for deaths, not for survivors']} shows={['Each facility and district placed against what its deliveries and facility level would predict', 'Units with more deaths than expected, beyond normal variation, flagged for support', 'Units with fewer deaths than expected, as examples to learn from']}>
<GhostFunnel />
</Inactive>
            </div>

            <Sec n="E" t="Is the review system changing outcomes?" />
            <div className="aa-grid">
                <Inactive name="Impact of reviews" title="Death rates before and after regular reviews began" when="Switches on only after an evaluation design is agreed and reporting completeness is checked." method="Interrupted time series · difference-in-differences against comparable facilities, with deliveries as the denominator" uses={['Monthly deaths and deliveries by facility since January 2021', 'Date each facility began regular reviews (from review dates)', 'Reporting completeness by month']} needs={['An agreed evaluation design and choice of comparison facilities before any change is attributed to reviews']} shows={['Death rates per delivery before and after a facility began regular reviews', 'The same comparison for similar facilities without regular reviews', 'The result may be a fall, no change or a rise, shown with its uncertainty']}>
<GhostITS />
</Inactive>
                <Inactive name="Recommendations recorded" title="Reviews that record recommendations and agreed actions" when="Switches on after the review-quality measures are validated." method="Presence of recommendations and agreed actions on review forms (recorded or not; no text is downloaded)" uses={['Whether recommendations were recorded on each review (presence only; the text is never requested)', 'Whether agreed actions were recorded (presence only)', 'Region and quarter of the review']} needs={['Recommendation themes: a separately approved coded category', 'Whether actions were completed: a structured action-status record']} shows={['Share of reviews with recommendations and agreed actions recorded, by region and quarter', 'Groups of reviews closed with neither recorded, for the review committee (groups of at least 5)', 'Recommendation themes and whether actions were completed are not shown: the forms do not record them in a structured way']}>
<GhostStack />
</Inactive>
            </div>
        </>
    )
}

function AncView() {
    return (
        <div className="aa-grid">
            <Inactive name="ANC forecast" title="Expected antenatal attendance — next three to six months" when="Switches on when each indicator's leading model has passed validation." method="Machine-learning forecasts trained across all districts" shows={['History, forecast and likely range for ANC1, ANC4 and ANC8', 'Whether each target is likely to be reached, and when', 'The leading model for each indicator']}>
                <GhostForecast />
            </Inactive>
            <Inactive name="ANC continuation risk" title="Mothers at risk of not continuing" when="Switches on with the ANC1 and ANC4 forecasts." method="Visit cascade modelling (ANC1 → ANC4 → ANC8)" shows={['Where the drop from first to fourth and eighth visit is expected to grow', 'Facilities that would benefit most from follow-up of pregnant women', 'Districts where first visits come late in pregnancy']}>
                <GhostRank rows={6} />
            </Inactive>
            <Inactive
                name="IPTp season"
                title="Malaria prevention in pregnancy — monthly IPTp3 attendance"
                when="Switches on after the IPTp3 forecast is validated."
                method="Compare monthly IPTp3 counts across years within each district"
                uses={['Monthly IPTp3 counts in HMIS 105 antenatal reports, by district']}
                needs={['Comparison with the local malaria season requires a separate district malaria surveillance series.']}
                shows={['Months when more or fewer women received IPTp3 in previous years', 'Expected IPTp3 attendance by district for service planning']}
            >
                <GhostHeat cols={12} rows={5} colLabels={['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']} />
            </Inactive>
            <Inactive name="Teenage pregnancy" title="Teenage pregnancy hotspots" when="Switches on after the small-area model is validated." method="Small-area smoothing of teenage antenatal attendance" shows={['Districts where pregnancy among girls under 20 is persistently high', 'Whether each hotspot is growing or easing', 'Where adolescent services and school programmes should focus']}>
                <GhostMap />
            </Inactive>
        </div>
    )
}

function DelivView() {
    return (
        <div className="aa-grid">
            <Inactive name="Planning ahead" title="Planning ahead — expected deliveries and theatre work" when="Switches on with the delivery forecasts." method="Machine-learning demand forecasts (deliveries, live births, caesarean sections)" shows={['Expected deliveries and caesarean sections by district for the coming quarter', 'Early sight of where oxytocin, delivery kits, blood and staff will be under pressure', 'Districts where demand is rising fastest']}>
                <GhostRank rows={7} />
            </Inactive>
            <Inactive name="Caesarean range" title="Caesarean rates — inside the expected range?" when="Switches on after the expected-range model is validated." method="Expected-range models by facility level and case load" shows={['Facilities where caesarean rates are below what their case load suggests (possible unmet need)', 'Facilities above the expected range, for clinical audit', 'Changes over time against the expected range']}>
                <GhostFunnel />
            </Inactive>
            <Inactive wide name="Newborn outcomes" title="Newborn outcomes — worse than they should be?" when="Switches on after the risk-adjusted newborn models are validated." method="Risk adjustment for birth weight and delivery volume" shows={['Facilities where asphyxia and newborn deaths are above what their mix of births would predict', 'Low-birth-weight babies not reaching kangaroo mother care, by facility', 'Where newborn resuscitation training would help most']}>
                <GhostTable cols={['Facility', 'Births', 'Expected', 'Observed', 'Gap']} rows={5} />
            </Inactive>
        </div>
    )
}

function EpiView() {
    return (
        <div className="aa-grid">
            <Inactive name="Drop-out risk" title="Children at risk of missing doses" when="Switches on with the DPT1, DPT3 and MR1 forecasts." method="Dose-by-dose forecasts and drop-out modelling" shows={['Districts where the gap between first and later doses is forecast to widen', 'Expected number of children who may miss DPT3 or MR1 if nothing changes', 'Where outreach and defaulter tracing will make the most difference']}>
                <GhostRank rows={6} />
            </Inactive>
            <Inactive name="Zero-dose children" title="Estimated children missing DPT1 (zero-dose estimate)" when="Switches on with the birth and DPT1 forecasts." method="Expected infants (UBOS projections) against DPT1 doses reported, by district" uses={['DPT1 doses, HMIS 105, monthly', 'UBOS population projections for expected infants']} shows={['Estimated children who did not receive DPT1, by district and period', 'A district estimate: it cannot say which children were missed, and some may have received other vaccines such as BCG', 'Districts where the estimate is growing, for catch-up planning']}>
<GhostMap />
</Inactive>
            <Inactive
                name="Measles risk"
                title="Measles vaccination — gap in reported routine MR1 doses"
                when="Switches on after the routine MR1 estimates are validated."
                method="Compare routine first measles doses reported for infants with the expected infant population in each district and period"
                uses={['Routine MR1 doses reported for infants in HMIS 105, by district and month', 'UBOS projections for the expected infant population']}
                needs={['Campaign dates and coverage are needed to account for doses given in campaigns. Individual immunity cannot be determined from these totals.']}
                shows={['The difference between expected infants and reported routine doses', 'Districts where the routine dose gap persists across periods, for outreach planning']}
            >
                <GhostTable cols={['District', 'Period', 'Expected infants', 'Routine MR1 doses', 'Difference']} />
            </Inactive>
            <Inactive name="Vaccine demand" title="Vaccine doses expected — next quarter" when="Switches on with the dose forecasts." method="Machine-learning forecasts of doses given, by antigen" uses={['HMIS 105 immunisation doses by antigen, monthly, January 2021 onward', 'UBOS population projections for expected births and infants']} needs={['Stock-out warnings: stock on hand, deliveries and supply lead times are not in this data']} shows={['Expected doses to be given, by district and antigen', 'Districts where expected doses are rising fastest, as an input to supply planning', 'Stock-out warnings are not shown until stock data is available']}>
<GhostForecast />
</Inactive>
        </div>
    )
}

function DqView() {
    return (
        <div className="aa-grid">
            <Inactive name="Reporting shortfall" title="Reporting shortfall since e-registers (July 2026)" when="Switches on with the forecasting models, which give the expected counts." method="Expected-against-reported models" shows={['Expected against reported counts for each indicator since e-registers began', 'Facilities whose reporting dropped most, so the gap can be fixed at source', 'Months that future training runs will exclude until reporting stabilises']}>
                <GhostGap />
            </Inactive>
            <Inactive stack name="Unusual reports" title="Unusual reports — caught as they are entered" when="Switches on after the anomaly checks are validated." method="Anomaly detection on each facility's own history" shows={['Monthly reports that are far from what that facility usually reports', 'Likely causes: a typing error, a missing month or a real change in service', 'A short list for district biostatisticians to check before figures are used']}>
                <GhostTable cols={['Facility', 'Indicator', 'Month', 'Usual', 'Reported']} rows={5} />
            </Inactive>
            <Inactive wide name="Late reports" title="Reports likely to be late or missing" when="Switches on after the reporting-behaviour model is validated." method="Classification on each facility's reporting history" shows={['Facilities most likely to miss or delay next month’s reports', 'A reminder list for district biostatisticians before the deadline', 'Whether completeness is expected to recover after the e-register transition']}>
                <GhostTable cols={['Facility', 'District', 'Recent missed reports', 'Risk next month']} rows={4} />
            </Inactive>
        </div>
    )
}

const PIPE: { t: string; d: string; s: 'done' | 'now' | 'next' | 'later' }[] = [
    { t: 'Data history', d: 'Monthly eHMIS records from January 2021, every district and city', s: 'done' },
    { t: 'Data cleaning', d: 'Formal rules for gaps, duplicates, impossible values and reporting breaks', s: 'done' },
    { t: 'Model tournament', d: 'Offline: 13 forecasting models on 11 indicators; MPDSR review models compared', s: 'done' },
    { t: 'Validation & sign-off', d: 'Accuracy, explanations and safeguards reviewed before release', s: 'next' },
    { t: 'Live in the dashboard', d: 'Forecasts and early warnings for your own districts and facilities', s: 'later' },
]

const MODELS: [string, string[]][] = [
    ['Statistical', ['Seasonal naive (baseline)', '12-month average', 'Holt-Winters (exponential smoothing)', 'SARIMA', 'Theta']],
    ['Machine learning', ['Ridge regression', 'Random forest', 'Extra trees', 'Gradient boosting', 'XGBoost', 'Neural network']],
    ['Ensembles', ['Holt-Winters + XGBoost', 'Holt-Winters + SARIMA + XGBoost']],
]
const INDICATORS = ['ANC1', 'ANC4', 'IPTp3', 'Deliveries', 'Live births', 'Caesarean sections', 'BCG', 'DPT1', 'DPT3', 'PCV3', 'MR1']

const TABS: [Prog, string][] = [['all', 'All programmes'], ...PROGS.map((p) => [p.id, p.label] as [Prog, string])]
const tabFromHash = (): Prog => {
    const t = window.location.hash.replace('#/', '').split('/')[1] as Prog
    return TABS.some(([k]) => k === t) ? t : 'all'
}
const motion = (): ScrollBehavior => (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

export function AdvancedPage() {
    const [tab, setTabState] = useState<Prog>(tabFromHash)
    const [full, setFull] = useState<Spec | null>(null)
    const [back, setBack] = useState<string | null>(null)
    const hash = (t: Prog, k?: string) => {
        try {
            window.history.replaceState(null, '', `#/predict${t === 'all' && !k ? '' : '/' + t}${k ? '/' + k : ''}`)
        } catch {
            /* ignore */
        }
    }
    // External navigation restores the programme list, just like a fresh deep link.
    // Internal detail navigation uses replaceState and does not fire hashchange.
    useEffect(() => {
        const onHash = () => {
            if (!window.location.hash.startsWith('#/predict')) return
            setTabState(tabFromHash())
            setFull(null)
        }
        window.addEventListener('hashchange', onHash)
        return () => window.removeEventListener('hashchange', onHash)
    }, [])
    const setTab = (t: Prog, scroll = true) => {
        setTabState(t)
        setFull(null)
        hash(t)
        if (scroll) requestAnimationFrame(() => document.querySelector('.aa-tabs')?.scrollIntoView({ block: 'start', behavior: motion() }))
    }
    const onTabKey = (e: { key: string; preventDefault: () => void }, k: Prog) => {
        const i = TABS.findIndex(([x]) => x === k)
        const n = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i - 1 + TABS.length) % TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1
        if (n < 0) return
        e.preventDefault()
        const t = TABS[n][0]
        setTab(t, false)
        requestAnimationFrame(() => document.getElementById(`aa-tab-${t}`)?.focus())
    }
    const open = (sp: Spec) => {
        setFull(sp)
        setBack(sp.key)
        hash(tab, sp.key)
        requestAnimationFrame(() => document.querySelector('.aa')?.scrollIntoView({ block: 'start' }))
    }
    const close = () => {
        setFull(null)
        hash(tab)
        requestAnimationFrame(() => {
            const el = back ? document.querySelector<HTMLElement>(`[data-aa="${back}"]`) : null
            const opener = el ? (el.matches('button') ? el : el.querySelector<HTMLElement>('.aa-hit')) : null
            ;(el || document.querySelector('.aa-tabs'))?.scrollIntoView({ block: 'center' })
            ;(opener || document.getElementById(`aa-tab-${tab}`))?.focus({ preventScroll: true })
        })
    }
    const info = PROGS.find((p) => p.id === tab)
    if (full)
        return (
            <div className="page aa">
                <FullAnalysis spec={full} prog={tab} progLabel={info ? info.label : 'All programmes'} onBack={close} />
            </div>
        )
    return (
        <OpenCtx.Provider value={open}>
        <div className="page aa">
            <div className="aa-hero">
                <div className="aa-hero-t">
                    <span className="aa-kicker">Advanced analytics · being set up</span>
                    <h2>From reacting to preventing</h2>
                    <p>
                        Forecasts and early warnings to be built on five years of eHMIS records and MPDSR death reviews, so districts can act <b>before</b> coverage falls, deaths rise or reporting breaks down, rather than explaining it afterwards.
                    </p>
                </div>
                <div className="aa-pillars">
                    {[
                        ['Predict', 'Expected numbers for the next three to six months, with a likely range'],
                        ['Warn', 'Districts and facilities heading off track, flagged before it shows in the report'],
                        ['Prevent', 'Early action: supplies, outreach, supervision and mentorship where they are needed next'],
                    ].map(([h, t], i) => (
                        <div key={h} className="aa-pillar">
                            <span className="aa-num">{i + 1}</span>
                            <b>{h}</b>
                            <span>{t}</span>
                        </div>
                    ))}
                </div>
            </div>

            <div className="aa-pipe" aria-label="Set-up progress">
                {PIPE.map((p, i) => (
                    <div key={p.t} className={`aa-step ${p.s}`}>
                        <span className="aa-dot">{p.s === 'done' ? '✓' : i + 1}</span>
                        <div>
                            <b>{p.t}</b>
                            <span className="aa-stat">{p.s === 'done' ? 'Complete' : p.s === 'now' ? 'In progress' : p.s === 'next' ? 'Next' : 'Later'}</span>
                            <p>{p.d}</p>
                        </div>
                    </div>
                ))}
            </div>

            <div className="aa-tabs" role="tablist" aria-label="Programme area">
                {TABS.map(([k, l]) => (
                    <button
                        key={k}
                        id={`aa-tab-${k}`}
                        type="button"
                        role="tab"
                        aria-selected={tab === k}
                        aria-controls="aa-tabpanel"
                        tabIndex={tab === k ? 0 : -1}
                        className={tab === k ? 'on' : ''}
                        onClick={() => setTab(k)}
                        onKeyDown={(e) => onTabKey(e, k)}
                    >
                        {l}
                        {k === 'mpdsr' && <em>Deep dive</em>}
                    </button>
                ))}
            </div>

            <div role="tabpanel" id="aa-tabpanel" aria-labelledby={`aa-tab-${tab}`}>
            {tab === 'all' && (
                <>
                    <p className="aa-lede">Each programme area asks different questions, so each is modelled differently. Select an area to see what it will show.</p>
                    <div className="aa-progs">
                        {PROGS.map((p) => (
                            <ProgCard key={p.id} p={p} onOpen={() => setTab(p.id)} />
                        ))}
                    </div>

                    <Sec n="1" t="Early warning across all programmes" />
                    <div className="aa-grid">
                        <Inactive
                            wide
                            name="Early warning board"
                            title="Early warning board — who needs help next quarter"
                            when="Switches on after the programme models are signed off."
                            method="Combines the forecasts and risk models of every programme area"
                            shows={['Districts and facilities forecast to fall below target or to see more deaths, ranked by how far and how soon', 'The programme and indicator at risk, and how sure the forecast is', 'The main reasons behind each warning, in plain words', 'A suggested early action and who should take it']}
                        >
                            <GhostTable cols={['District / facility', 'Programme', 'Indicator at risk', 'Expected', 'How sure', 'Main reason']} rows={6} />
                        </Inactive>
                    </div>

                    <Sec n="2" t="How the models are chosen and kept up to date" />
                    <div className="aa-grid">
                        <Panel name="Models compared" title="Models compared" className="aa-panel" extra={<span className="aa-chip done">Tournament complete</span>}>
                            <p className="aa-p">
                                In offline testing, every indicator was compared across the same <b>13 models</b> on records from <b>all 146 districts and cities</b> since January 2021, each forecasting years it had not seen. The most accurate model for an indicator will be used only if it does better than a simple seasonal forecast; for IPTp3 and caesarean sections the leader is not yet clearly better. MPDSR review questions were tested separately with classification models.
                            </p>
                            <div className="aa-models">
                                {MODELS.map(([g, ms]) => (
                                    <div key={g}>
                                        <b>{g}</b>
                                        <ul>
                                            {ms.map((m) => (
                                                <li key={m}>{m}</li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}
                            </div>
                            <div className="aa-inds">
                                <b>Indicators tested</b>
                                <span>
                                    {INDICATORS.map((i) => (
                                        <span key={i} className="aa-tag">
                                            {i}
                                        </span>
                                    ))}
                                </span>
                            </div>
                            <button
                                type="button"
                                className="aa-open-btn no-export"
                                data-aa="leaderboard"
                                onClick={() =>
                                    open({
                                        key: 'leaderboard',
                                        title: 'Model leaderboard — every model, every indicator',
                                        when: 'Accuracy results are published here after validation.',
                                        method: 'Rolling-origin backtests over three years · accuracy against a seasonal baseline · significance testing between the top two models',
                                        shows: ['Every model tested for every indicator, ranked by accuracy on years it had not seen', 'For each indicator, whether the leading model is better than, similar to or worse than a simple seasonal forecast, and whether the lead over the runner-up is clear or close', 'Backtest charts: each model’s forecasts against what was actually reported', 'A model card for every leading model'],
                                        uses: ['Monthly HMIS 105 reports from all 146 districts and cities, January 2021 onward', 'Cleaned with formal rules for gaps, duplicates, impossible values and reporting breaks'],
                                        vis: <GhostMatrix />,
                                    })
                                }
                            >
                                Open full leaderboard →
                            </button>
                        </Panel>
                        <Panel name="Continuous learning" title="Learning as new data comes in" className="aa-panel" extra={<span className="aa-chip">Planned</span>}>
                            <div className="aa-cycle">
                                {[
                                    ['New month reported', 'Facilities enter monthly reports and death reviews in eHMIS'],
                                    ['Retrain', 'Every model will be updated with the new month'],
                                    ['Re-compare', 'All models will be tested again on recent months'],
                                    ['Promote', 'A model will replace the current one only if it is clearly more accurate'],
                                    ['Monitor', 'Forecasts will be checked against what was actually reported'],
                                ].map(([h, t], i) => (
                                    <div key={h} className="aa-cyc">
                                        <span className="aa-num">{i + 1}</span>
                                        <div>
                                            <b>{h}</b>
                                            <span>{t}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <p className="aa-p">Months with known reporting problems, such as the e-register transition, will be flagged and kept out of training until reporting is stable.</p>
                            <button
                                type="button"
                                className="aa-open-btn no-export"
                                data-aa="learning"
                                onClick={() =>
                                    open({
                                        key: 'learning',
                                        title: 'Learning as new data comes in — model health',
                                        when: 'Switches on with the first live models.',
                                        method: 'Scheduled retraining · live forecast error monitoring · champion–challenger promotion',
                                        shows: ['Each live model’s forecast error month by month, against what was actually reported', 'When a challenger model overtook the current one, and why it was promoted', 'Months excluded from training because of reporting problems, such as the e-register transition', 'Alerts when a model starts to drift'],
                                        uses: ['Every new month of HMIS reports and death reviews as it is entered', 'The history of forecasts made and what actually happened'],
                                        vis: <GhostTable cols={['Model', 'Forecast period', 'Forecast error', 'Model version']} />,
                                    })
                                }
                            >
                                Open model health →
                            </button>
                        </Panel>
                    </div>
                </>
            )}

            {info && (
                <>
                    <Approach p={info} />
                    {tab === 'mpdsr' && <MpdsrView />}
                    {tab === 'anc' && <AncView />}
                    {tab === 'deliv' && <DelivView />}
                    {tab === 'epi' && <EpiView />}
                    {tab === 'dq' && <DqView />}
                </>
            )}
            </div>

            <div className="aa-foot">
                Nothing on this page is a forecast yet. The panels show the layout that will be used once each model has passed validation. Select any panel to open its full analysis. Results will follow each user's eHMIS access: you will see only the units you can see elsewhere in the dashboard.
            </div>
        </div>
        </OpenCtx.Provider>
    )
}

export default AdvancedPage
