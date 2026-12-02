import { type ReactNode } from 'react'
import { Panel } from '../Layout'

/**
 * Advanced analytics (predictive / early warning).
 *
 * The page is laid out in full but every analytic panel is INACTIVE: models are being validated offline and no
 * forecast, risk score or expected value is computed or shown in the browser yet. The visuals are outline previews
 * with no axes values or numbers, so nothing here can be read as a real figure. Each panel states what it will show
 * and the condition that switches it on. Process facts (what was tested, on how much history) are true statements.
 */

// ---------- outline previews (no numbers, no data) ----------
const G = { line: '#b8c4d1', soft: '#e3e9f0', band: '#dbe4ee', ink: '#8a98a8', accent: '#9fb3c8' }

function GhostForecast() {
    // history (solid), today divider, forecast (dashed) with uncertainty band, target (dotted)
    const hist = 'M20,120 C45,104 60,128 85,112 S125,92 150,104 S190,118 215,96 S255,84 280,98'
    const fc = 'M280,98 C300,90 320,104 345,96 S385,88 410,92'
    const band = 'M280,98 C300,80 320,86 345,72 S385,58 410,60 L410,126 C385,124 360,122 345,120 S300,112 280,98 Z'
    return (
        <svg viewBox="0 0 430 170" className="aa-svg" role="img" aria-label="Preview layout: history, forecast range and target line (no data shown)">
            {[40, 70, 100, 130].map((y) => (
                <line key={y} x1="20" x2="410" y1={y} y2={y} stroke={G.soft} strokeWidth="1" />
            ))}
            <path d={band} fill={G.band} />
            <line x1="20" x2="410" y1="66" y2="66" stroke={G.accent} strokeWidth="1.6" strokeDasharray="2 4" />
            <path d={hist} fill="none" stroke={G.line} strokeWidth="2.4" strokeLinecap="round" />
            <path d={fc} fill="none" stroke={G.ink} strokeWidth="2.2" strokeDasharray="6 5" strokeLinecap="round" />
            <line x1="280" x2="280" y1="28" y2="146" stroke={G.ink} strokeWidth="1" strokeDasharray="3 3" />
            <text x="150" y="160" className="aa-t">History</text>
            <text x="286" y="40" className="aa-t">Today</text>
            <text x="330" y="160" className="aa-t">Forecast range</text>
            <text x="24" y="60" className="aa-t">Target</text>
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
        <svg viewBox="0 0 400 170" className="aa-svg" role="img" aria-label="Preview layout: observed against expected deaths with control limits (no data shown)">
            <path d="M40,20 C120,62 250,76 390,80" fill="none" stroke={G.accent} strokeWidth="1.6" strokeDasharray="4 4" />
            <path d="M40,160 C120,118 250,104 390,100" fill="none" stroke={G.accent} strokeWidth="1.6" strokeDasharray="4 4" />
            <line x1="40" x2="390" y1="90" y2="90" stroke={G.line} strokeWidth="1.6" />
            {pts.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r="5" fill={i >= 13 ? G.ink : G.line} stroke="#fff" strokeWidth="2" />
            ))}
            <text x="44" y="14" className="aa-t">Higher than expected</text>
            <text x="270" y="164" className="aa-t">Lower than expected</text>
        </svg>
    )
}

function GhostGap() {
    // expected (dashed) vs reported (solid) with a shaded shortfall after a marked start
    return (
        <svg viewBox="0 0 400 160" className="aa-svg" role="img" aria-label="Preview layout: expected against reported counts, shortfall shaded (no data shown)">
            {[40, 70, 100, 130].map((y) => (
                <line key={y} x1="20" x2="390" y1={y} y2={y} stroke={G.soft} strokeWidth="1" />
            ))}
            <path d="M250,62 C290,58 330,66 390,60 L390,112 C340,116 300,104 250,70 Z" fill={G.band} />
            <path d="M20,72 C70,60 120,78 170,66 S230,60 250,62 C290,58 330,66 390,60" fill="none" stroke={G.ink} strokeWidth="2" strokeDasharray="6 5" />
            <path d="M20,74 C70,62 120,80 170,68 S230,62 250,70 C290,98 330,108 390,112" fill="none" stroke={G.line} strokeWidth="2.4" />
            <line x1="250" x2="250" y1="26" y2="140" stroke={G.ink} strokeWidth="1" strokeDasharray="3 3" />
            <text x="256" y="36" className="aa-t">E-registers start</text>
            <text x="300" y="150" className="aa-t">Shortfall</text>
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

// ---------- building blocks ----------
const Lock = () => (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
)

function Inactive({ title, name, when, shows, children, wide, stack }: { title: string; name: string; when: string; shows: ReactNode[]; children: ReactNode; wide?: boolean; stack?: boolean }) {
    return (
        <Panel name={name} title={title} className={`aa-panel ${wide ? 'aa-wide' : ''} ${stack ? 'aa-stack' : ''}`} extra={<span className="aa-chip">Inactive</span>}>
            <div className="aa-when">
                <Lock />
                <span>
                    <b>Not yet active.</b> {when}
                </span>
            </div>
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
        </Panel>
    )
}

const PIPE: { t: string; d: string; s: 'done' | 'now' | 'next' }[] = [
    { t: 'Data history', d: 'Monthly eHMIS records from January 2021, every district and city', s: 'done' },
    { t: 'Data cleaning', d: 'Formal rules for gaps, duplicates, impossible values and reporting breaks', s: 'done' },
    { t: 'Model tournament', d: '13 models compared on 11 indicators, tested on years they had not seen', s: 'done' },
    { t: 'Validation & sign-off', d: 'Accuracy, explanations and safeguards reviewed before release', s: 'now' },
    { t: 'Live in the dashboard', d: 'Forecasts and early warnings for your own districts and facilities', s: 'next' },
]

const MODELS: [string, string[]][] = [
    ['Statistical', ['Seasonal naive (baseline)', '12-month average', 'Holt-Winters (exponential smoothing)', 'SARIMA', 'Theta']],
    ['Machine learning', ['Ridge regression', 'Random forest', 'Extra trees', 'Gradient boosting', 'XGBoost', 'Neural network']],
    ['Ensembles', ['Holt-Winters + XGBoost', 'Holt-Winters + SARIMA + XGBoost']],
]
const INDICATORS = ['ANC1', 'ANC4', 'IPTp3', 'Deliveries', 'Live births', 'Caesarean sections', 'BCG', 'DPT1', 'DPT3', 'PCV3', 'MR1']

export function AdvancedPage() {
    return (
        <div className="page aa">
            <div className="aa-hero">
                <div className="aa-hero-t">
                    <span className="aa-kicker">Advanced analytics · being set up</span>
                    <h2>From reacting to preventing</h2>
                    <p>
                        Forecasts and early warnings built on five years of eHMIS records, so districts can act <b>before</b> coverage falls, deaths rise or reporting breaks down, rather than explaining it afterwards.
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
                            <span className="aa-stat">{p.s === 'done' ? 'Complete' : p.s === 'now' ? 'In progress' : 'Next'}</span>
                            <p>{p.d}</p>
                        </div>
                    </div>
                ))}
            </div>

            <div className="aa-controls" aria-disabled="true">
                <label>
                    Indicator
                    <select disabled>
                        <option>All indicators</option>
                    </select>
                </label>
                <label>
                    Forecast horizon
                    <select disabled>
                        <option>Next 3 months</option>
                    </select>
                </label>
                <label>
                    Warning level
                    <select disabled>
                        <option>All warnings</option>
                    </select>
                </label>
                <span className="aa-ctl-note">
                    <Lock /> Filters switch on with the models. They follow the unit selected at the top.
                </span>
            </div>

            <h3 className="aa-sec">1 · Early warning</h3>
            <div className="aa-grid">
                <Inactive
                    wide
                    name="Early warning board"
                    title="Early warning board — who needs help next quarter"
                    when="Switches on after the forecasting models are signed off."
                    shows={[
                        'Districts and facilities forecast to fall below target in the coming months, ranked by how far and how soon',
                        'The indicator at risk (for example ANC4, deliveries, DPT3 or MR1) and how sure the forecast is',
                        'The main reasons behind each warning, in plain words',
                        'A suggested early action and who should take it',
                    ]}
                >
                    <GhostTable cols={['District / facility', 'Indicator at risk', 'Expected', 'Target', 'How sure', 'Main reason']} rows={6} />
                </Inactive>
            </div>

            <h3 className="aa-sec">2 · Forecasts</h3>
            <div className="aa-grid">
                <Inactive
                    name="Forecast next months"
                    title="Expected performance — next three to six months"
                    when="Switches on when each indicator's best model has passed validation."
                    shows={[
                        'History, forecast and the likely range for the selected unit and indicator',
                        'Whether the target is likely to be reached, and when',
                        'The best-performing model for that indicator, chosen by testing, not by assumption',
                    ]}
                >
                    <GhostForecast />
                </Inactive>
                <Inactive
                    name="Planning ahead"
                    title="Planning ahead — expected workload"
                    when="Switches on with the delivery and immunisation forecasts."
                    shows={[
                        'Expected deliveries, caesarean sections and vaccinations by district for the coming quarter',
                        'Early sight of where supplies (oxytocin, vaccines, delivery kits) and staff will be under pressure',
                        'Districts where expected demand is rising fastest',
                    ]}
                >
                    <GhostRank rows={7} />
                </Inactive>
                <Inactive
                    name="Immunisation drop-out risk"
                    title="Immunisation — children at risk of missing doses"
                    when="Switches on with the DPT1, DPT3 and MR1 forecasts."
                    shows={[
                        'Districts where the gap between first and later doses is forecast to widen',
                        'Expected number of children who may miss DPT3 or MR1 if nothing changes',
                        'Where outreach and defaulter tracing will make the most difference',
                    ]}
                >
                    <GhostRank rows={6} />
                </Inactive>
                <Inactive
                    name="Antenatal continuation risk"
                    title="Antenatal care — mothers at risk of not continuing"
                    when="Switches on with the ANC1, ANC4 and IPTp3 forecasts."
                    shows={[
                        'Where the drop from first to fourth antenatal visit is expected to grow',
                        'Districts where IPTp3 is forecast to fall, ahead of the malaria season',
                        'Facilities that would benefit most from follow-up of pregnant women',
                    ]}
                >
                    <GhostRank rows={6} />
                </Inactive>
            </div>

            <h3 className="aa-sec">3 · Deaths: risk and expected levels</h3>
            <div className="aa-grid">
                <Inactive
                    name="Observed vs expected deaths"
                    title="Maternal and perinatal deaths — observed against expected"
                    when="Switches on after the case-mix models are validated. Units with fewer than 5 reviews are pooled."
                    shows={[
                        'Each region and district placed against what its mix of cases would predict',
                        'Units with more deaths than expected, beyond normal variation, flagged for support',
                        'Units doing better than expected, as examples to learn from',
                    ]}
                >
                    <GhostFunnel />
                </Inactive>
                <Inactive
                    name="What drives deaths"
                    title="What is most linked to death after admission"
                    when="Switches on after the review models are validated."
                    shows={[
                        'The factors from death reviews most strongly linked to deaths, with the direction of each',
                        'Delays (seeking, reaching and receiving care) that matter most in each region',
                        'Every factor explained in words; links are associations, not proof of cause',
                    ]}
                >
                    <GhostDrivers />
                </Inactive>
            </div>

            <h3 className="aa-sec">4 · Data you can trust</h3>
            <div className="aa-grid">
                <Inactive
                    name="Reporting shortfall"
                    title="Reporting shortfall since e-registers (July 2026)"
                    when="Switches on with the forecasting models, which give the expected counts."
                    shows={[
                        'Expected against reported counts for each indicator since e-registers began',
                        'Facilities whose reporting dropped most, so the gap can be fixed at source',
                        'Months affected are kept out of model training until reporting is stable again',
                    ]}
                >
                    <GhostGap />
                </Inactive>
                <Inactive
                    stack
                    name="Unusual reports"
                    title="Unusual reports — caught as they are entered"
                    when="Switches on after the anomaly checks are validated."
                    shows={[
                        'Monthly reports that are far from what that facility usually reports',
                        'Likely causes: a typing error, a missing month or a real change in service',
                        'A short list for district biostatisticians to check before figures are used',
                    ]}
                >
                    <GhostTable cols={['Facility', 'Indicator', 'Month', 'Usual', 'Reported']} rows={5} />
                </Inactive>
            </div>

            <h3 className="aa-sec">5 · How the models are chosen and kept up to date</h3>
            <div className="aa-grid">
                <Panel name="Models compared" title="Models compared" className="aa-panel" extra={<span className="aa-chip done">Tournament complete</span>}>
                    <p className="aa-p">
                        Every indicator was tested against the same <b>13 models</b> on records from <b>all 146 districts and cities</b> since January 2021. Each model forecast years it had not seen, and the most accurate one for each indicator is used. Results per indicator are shown here once validated.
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
                </Panel>
                <Panel name="Continuous learning" title="Learning as new data comes in" className="aa-panel" extra={<span className="aa-chip">Inactive</span>}>
                    <div className="aa-cycle">
                        {[
                            ['New month reported', 'Facilities enter their monthly reports in eHMIS'],
                            ['Retrain', 'Every model is updated with the new month'],
                            ['Re-compare', 'All models are tested again on recent months'],
                            ['Promote', 'A model replaces the current one only if it is clearly more accurate'],
                            ['Monitor', 'Forecasts are checked against what was actually reported'],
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
                    <p className="aa-p">Months with known reporting problems, such as the e-register transition, are flagged and kept out of training until reporting is stable.</p>
                </Panel>
            </div>

            <div className="aa-foot">
                Nothing on this page is a forecast yet. The panels show the layout that will be used once each model has passed validation. Forecasts will follow each user's eHMIS access: you will see only the units you can see elsewhere in the dashboard.
            </div>
        </div>
    )
}
