import React, { useMemo } from 'react'
import { cband, pctv } from '../../engine/engine'
import { mlab, trendPeriods } from '../../engine/periods'
import { Legend, LineChart } from '../charts'
import { useCtx } from '../common'
import { fint, fmt } from '../format'
import { Panel } from '../Layout'
import { Illu } from './Overview'
import { useStore } from '../store'

export const CONS: [string, (s: Record<string, number>) => [number | undefined, number | undefined]][] = [
    ['ANC4 greater than ANC1', (s) => [s.anc4, s.anc1]],
    ['ANC8 greater than ANC4', (s) => [s.anc8, s.anc4]],
    ['ANC1 in 1st trimester greater than ANC1', (s) => [s.tri1, s.anc1]],
    ['Teenage ANC1 (<15 + 15–19) greater than ANC1', (s) => [(s.anc1_u15 || 0) + (s.anc1_1519 || 0), s.anc1]],
    ['Hb tests at ANC1 greater than ANC1', (s) => [s.hb, s.anc1]],
    ['Caesarean sections greater than deliveries', (s) => [s.cs, s.deliv]],
    ['Live births more than 10% above deliveries', (s) => [s.lb, (s.deliv || 0) * 1.1]],
    ['LBW live births greater than live births', (s) => [s.lbw, s.lb]],
    ['LBW babies on KMC greater than LBW live births', (s) => [s.kmc_n, s.lbw]],
    ['Successfully resuscitated greater than asphyxia cases', (s) => [s.resus, s.asph]],
]

export function useDq() {
    const { eng, ds, st, CUR, M, rowsFor, version } = useStore()
    return useMemo(() => {
        const u = st.unit
        const L = eng.leaves(u)
        const n = L.length
        const R = eng.repFor(u, CUR)
        const fails = CONS.map(([label, f]) => {
            const bad = L.map((l) => {
                const [a, b] = f(eng.agg(l, CUR).s)
                return a != null && a > 0 && b != null && a > b ? { l, a, b } : null
            })
                .filter((x): x is { l: string; a: number; b: number } => !!x)
                .sort((x, y) => y.a / Math.max(y.b, 1) - x.a / Math.max(x.b, 1))
            return { label, bad }
        })
        const dptBad = L.map((l) => {
            const e = eng.agg(l, CUR).e
            return e.DPT1 && e.DPT3 && e.DPT3.u1 > e.DPT1.u1 ? { l, a: e.DPT3.u1, b: e.DPT1.u1 } : null
        }).filter((x): x is { l: string; a: number; b: number } => !!x)
        fails.push({ label: 'DPT3 doses greater than DPT1 (negative drop-out)', bad: dptBad })
        const nfail = fails.reduce((x, f) => x + f.bad.length, 0)
        const scope = st.dqOscope === 'all' ? { label: 'all', months: M } : CUR
        const ol = eng.outliersIn(u, scope, true).filter((o) => st.dqOtype === 'all' || o.type === st.dqOtype)
        const ext = eng.outliersIn(u, CUR, true).filter((o) => o.type === 'extreme').length
        const mpRow = (l: string) => {
            const { s, mp: m } = eng.agg(l, CUR)
            const rep = (s.fsb || 0) + (s.msb || 0) + (s.nd || 0)
            return {
                over: (m.pdn_com || 0) > rep,
                rev_neg: (m.per_review_neg || 0) + (m.mat_review_neg || 0),
                not_neg: (m.per_notif_neg || 0) + (m.mat_notif_neg || 0),
                unk: (m.mat_notif_unk || 0) + (m.per_notif_unk || 0),
                act: (m.pdn_act || 0) + (m.pdr_act || 0) + (m.mdn_act || 0) + (m.mdr_act || 0),
            }
        }
        return { u, n, R, fails, nfail, ol, ext, mpRow, rows: rowsFor(u).filter((r) => ds.units[r].level <= 3 || r === u) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [eng, ds, st.unit, st.dqOscope, st.dqOtype, CUR, M, rowsFor, version])
}

export function DataQuality() {
    const { eng, ds, st, set, CUR, M, P, scope, select } = useStore()
    useCtx()
    const q = useDq()
    const { R } = q
    const c105 = pctv(R.r105.act, R.r105.exp)
    const t105 = pctv(R.r105.ont, R.r105.exp)
    const c108 = pctv(R.r108.act, R.r108.exp)
    const mpAll = q.mpRow(q.u)
    const card = (label: string, v: string, c: string, sub: string, ic: string) => (
        <div className={`kpi c-${c}`} key={label}>
            <div className="ic">
                <Illu n={ic} />
            </div>
            <div>
                <div className="k">{label}</div>
                <div className="v">{v}</div>
                <div className="d">{sub}</div>
            </div>
        </div>
    )
    const pers = trendPeriods(M, P, 'm')
    const names = ['HMIS 105 completeness', 'HMIS 105 on time', 'HMIS 108 completeness']
    const tv = pers.map((p) => {
        const r = eng.repFor(q.u, p)
        return [pctv(r.r105.act, r.r105.exp), pctv(r.r105.ont, r.r105.exp), pctv(r.r108.act, r.r108.exp)]
    })
    const tlab: Record<string, string> = { extreme: 'Extreme', moderate: 'Moderate', zero: 'Zero / not reported' }
    const tcls: Record<string, string> = { extreme: 'R', moderate: 'Y', zero: 'B' }
    const shown = q.ol.slice(0, st.dqAll ? 1000 : 25)
    const hasMp = scope.mpdsr.notifications || scope.mpdsr.reviews
    return (
        <div className="page">
            <div className="pagehead">
                <div>
                    <h2>Data quality &amp; definitions</h2>
                    <p className="lede">
                        {ds.units[q.u].name} · {CUR.label}. Aligned with the WHO data quality review (DQR): completeness &amp; timeliness, internal consistency (outliers and related-indicator checks) and MPDSR record quality. Each flag is a prompt to verify at source, not a conclusion.
                    </p>
                    <div className="dq-outl no-export">
                        <label>
                            Suspected outliers — how the whole dashboard shows them
                            <select value={st.outl} onChange={(e) => set({ outl: e.target.value as typeof st.outl })}>
                                <option value="show">Show as reported (flagged)</option>
                                <option value="replace">Replace extreme outliers with the district median (view only)</option>
                            </select>
                        </label>
                        <span className="muted">Applies to every page and export. eHMIS data are never changed.</span>
                    </div>
                </div>
            </div>
            <div className="kpis">
                {card('Reporting completeness — HMIS 105', c105 == null ? '—' : fmt(c105) + '%', cband(c105), `${fint(R.r105.act)} of ${fint(R.r105.exp)} reports`, 'clipboard')}
                {card('Reported on time — HMIS 105', t105 == null ? '—' : fmt(t105) + '%', cband(t105), `${fint(R.r105.ont)} on time`, 'clipboard')}
                {card('Reporting completeness — HMIS 108', c108 == null ? '—' : fmt(c108) + '%', cband(c108), `${fint(R.r108.act)} of ${fint(R.r108.exp)} reports`, 'facility')}
                {card('Extreme outliers in period', fint(q.ext), q.ext ? 'R' : 'G', "values ≥5× the district's usual month", 'clipboard')}
                {card('Consistency failures', fint(q.nfail), q.nfail ? 'Y' : 'G', `district checks failed (${CONS.length + 1} rules × ${q.n} district${q.n > 1 ? 's' : ''})`, 'clipboard')}
                {hasMp && card('MPDSR date errors', fint(mpAll.rev_neg + mpAll.not_neg), mpAll.rev_neg + mpAll.not_neg ? 'Y' : 'G', `${fint(mpAll.unk)} unknown death dates · ${fint(mpAll.act)} incomplete events`, 'clipboard')}
            </div>
            <div className="grid3" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <Panel name={`Reporting completeness ${ds.units[q.u].name}`} title="Reporting completeness & timeliness" sub={`· ${CUR.label}`}>
                    <table className="mini-tbl">
                        <thead>
                            <tr>
                                <th>Unit</th>
                                <th>HMIS 105 complete</th>
                                <th>105 on time</th>
                                <th>HMIS 108 complete</th>
                                <th>Reports (105)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {q.rows.map((r) => {
                                const x = eng.repFor(r, CUR)
                                const vals = [pctv(x.r105.act, x.r105.exp), pctv(x.r105.ont, x.r105.exp), pctv(x.r108.act, x.r108.exp)]
                                return (
                                    <tr key={r}>
                                        <td className={r !== q.u ? 'click' : ''} style={r === q.u ? { fontWeight: 700 } : undefined} onClick={() => r !== q.u && select(r)}>
                                            {ds.units[r].name}
                                        </td>
                                        {vals.map((v, i) => (
                                            <td key={i} className={`sc c-${cband(v)}`}>
                                                {v == null ? '—' : fmt(v) + '%'}
                                            </td>
                                        ))}
                                        <td>
                                            {fint(x.r105.act)}/{fint(x.r105.exp)}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                    <p className="note">Completeness = reports received ÷ reports expected; on time = received by the deadline ÷ expected. Bands provisional: ≥90% green, 80–89.9% yellow, &lt;80% red; above 100% blue (more reports than expected — duplicates or unassigned facilities).</p>
                </Panel>
                <Panel name={`Monthly reporting trend ${ds.units[q.u].name}`} title="Monthly reporting trend">
                    <Legend names={names} />
                    <LineChart pers={pers} series={names.map((nm, j) => ({ name: nm, vals: tv.map((v) => v[j]) }))} selected={CUR.months} line={90} label="90% (provisional)" unit="%" aria="reporting trend" w={560} h={300} />
                </Panel>
            </div>
            <div className="grid3" style={{ gridTemplateColumns: hasMp ? '1fr 1fr' : '1fr' }}>
                <Panel name={`Internal consistency ${ds.units[q.u].name}`} title="Internal consistency — related indicators" sub={`· ${q.n} district${q.n > 1 ? 's' : ''} · ${CUR.label}`}>
                    <table className="mini-tbl">
                        <thead>
                            <tr>
                                <th>Check (numerator should not exceed)</th>
                                <th>Districts failing</th>
                                <th style={{ textAlign: 'left' }}>Worst examples</th>
                            </tr>
                        </thead>
                        <tbody>
                            {q.fails.map((f) => (
                                <tr key={f.label}>
                                    <td>{f.label}</td>
                                    <td className={`sc c-${f.bad.length ? (f.bad.length / q.n > 0.1 ? 'R' : 'Y') : 'G'}`}>
                                        {f.bad.length} of {q.n}
                                    </td>
                                    <td style={{ textAlign: 'left', fontSize: 11.5, whiteSpace: 'normal', lineHeight: 1.35 }}>
                                        {f.bad.length
                                            ? f.bad.slice(0, 3).map((x, i) => (
                                                  <React.Fragment key={x.l}>
                                                      {i > 0 && '; '}
                                                      <a className="click" onClick={() => select(x.l)}>
                                                          {ds.units[x.l].name.replace(' District', '')}
                                                      </a>{' '}
                                                      {fint(x.a)} vs {fint(x.b)}
                                                  </React.Fragment>
                                              ))
                                            : '—'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Panel>
                {hasMp && (
                    <Panel name={`MPDSR record quality ${ds.units[q.u].name}`} title="MPDSR record quality" sub={`· ${CUR.label}`}>
                        <div id="dq-mp">
                            <table className="mini-tbl">
                                <thead>
                                    <tr>
                                        <th>Unit</th>
                                        <th title="More death notifications than stillbirths + neonatal deaths reported in HMIS 105">Notif. &gt; deaths</th>
                                        <th title="Review date earlier than the date of death">Review before death</th>
                                        <th title="Notification date earlier than the date of death">Notif. before death</th>
                                        <th title="Death notifications with no date of death">No death date</th>
                                        <th title="Events still active (not completed)">Incomplete</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {q.rows.filter((r) => ds.units[r].level <= 3).map((r) => {
                                        const x = q.mpRow(r)
                                        return (
                                            <tr key={r}>
                                                <td className={r !== q.u ? 'click' : ''} style={r === q.u ? { fontWeight: 700 } : undefined} onClick={() => r !== q.u && select(r)}>
                                                    {ds.units[r].name}
                                                </td>
                                                <td className={`sc c-${x.over ? 'B' : 'G'}`}>{x.over ? 'Yes' : 'No'}</td>
                                                <td className={`sc c-${x.rev_neg ? 'Y' : 'G'}`}>{x.rev_neg}</td>
                                                <td className={`sc c-${x.not_neg ? 'Y' : 'G'}`}>{x.not_neg}</td>
                                                <td className={`sc c-${x.unk ? 'Y' : 'G'}`}>{x.unk}</td>
                                                <td className={`sc c-${x.act ? 'Y' : 'G'}`}>{x.act}</td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </Panel>
                )}
            </div>
            <div style={{ marginBottom: 14 }}>
                <Panel
                    name={`Outliers ${ds.units[q.u].name}`}
                    title="Outliers and unexpected zeros"
                    sub={`· ${fint(q.ol.length)} found · ${(['extreme', 'moderate', 'zero'] as const).map((t) => fint(q.ol.filter((o) => o.type === t).length) + ' ' + t).join(' · ')}`}
                    extra={
                        <span className="no-export">
                            <select className="insel" value={st.dqOtype} onChange={(e) => set({ dqOtype: e.target.value as any, dqAll: false })} aria-label="Outlier type">
                                <option value="all">All types</option>
                                <option value="extreme">Extreme (≥5× usual)</option>
                                <option value="moderate">Moderate (3–5× usual)</option>
                                <option value="zero">Zero / not reported (usually ≥10)</option>
                            </select>{' '}
                            <select className="insel" value={st.dqOscope} onChange={(e) => set({ dqOscope: e.target.value as any, dqAll: false })} aria-label="Outlier period">
                                <option value="period">Selected period</option>
                                <option value="all">All loaded months</option>
                            </select>
                        </span>
                    }
                >
                    {q.ol.length ? (
                        <>
                            <div className="scroll">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>District</th>
                                            <th>Data element</th>
                                            <th>Month</th>
                                            <th>Type</th>
                                            <th>Reported</th>
                                            <th>Usual (median)</th>
                                            <th>× usual</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {shown.map((o, i) => (
                                            <tr key={i}>
                                                <td className="click" onClick={() => select(o.l)}>
                                                    {ds.units[o.l].name}
                                                </td>
                                                <td style={{ textAlign: 'left' }}>{o.label}</td>
                                                <td>{mlab(M[o.i])}</td>
                                                <td className={`sc c-${tcls[o.type]}`}>{tlab[o.type]}</td>
                                                <td>
                                                    <b>{fint(o.v)}</b>
                                                </td>
                                                <td>{fint(o.md)}</td>
                                                <td>{o.type === 'zero' ? '0' : fmt(o.v / o.md)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {q.ol.length > 25 && (
                                <p className="note no-export" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                                    <span>
                                        Showing {fint(shown.length)} of {fint(q.ol.length)}, largest first.
                                    </span>
                                    <button type="button" className="more-btn" onClick={() => set({ dqAll: !st.dqAll })}>
                                        {st.dqAll ? 'Show top 25' : 'Show all ' + fint(q.ol.length)}
                                    </button>
                                </p>
                            )}
                        </>
                    ) : (
                        <p className="muted">None for this selection.</p>
                    )}
                    <p className="note">"Usual" = the district's median month for that data element over the loaded months. Checked only where the median is ≥10. HPV and Td are excluded (campaign-delivered). Analytics cannot distinguish a reported zero from a missing value, so "zero / not reported" covers both. Only extreme outliers are affected by the "replace" option at the top of this page.</p>
                </Panel>
            </div>
            <Panel name="Definitions" title="Definitions & known breaks">
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.6 }}>
                    <li>
                        <b>Blank values:</b> in eHMIS aggregate data a blank (nothing entered) counts as zero, as in DHIS2. Where eHMIS could not deliver a batch of data at all (a failed request), the figures that depend on it are withheld and marked as not loaded, rather than shown as zero.
                    </li>
                    <li>
                        <b>IFA series break (1 Jul 2025):</b> reporting element changed from 105-AN21_2019 to 105-AN10b; AN10b counts about twice ANC1 nationally — trends across the break are not comparable.
                    </li>
                    <li>
                        <b>Population:</b> UBOS district/city projections (owner rule D-045). FY months use the FY base year, prorated by months/12; calendar years use that year. Facilities use the catchment population entered by the user.
                    </li>
                    <li>
                        <b>Data:</b> read live from eHMIS analytics; entries made after the last analytics run appear after the next run. {M.slice(-2).map(mlab).join(' and ')} may be provisional (late reports still arriving).
                    </li>
                    <li>
                        <b>Mortality rates:</b> perinatal mortality rate = (fresh + macerated stillbirths + early neonatal deaths) per 1,000 births, using deliveries reported in HMIS 105 as births (as in the MoH review deck); fresh stillbirth rate per 1,000 deliveries; maternal mortality ratio per 100,000 live births.
                    </li>
                    <li>
                        <b>Bounded percentages above 100%</b> (service ratios such as resuscitation or KMC) are shown blue as data-quality flags, never as good performance. <b>Population-based coverage</b> (ANC1/4/8, IPT3, institutional delivery) and EPI coverage use UBOS projections and can legitimately exceed 100%; they are not flagged.
                    </li>
                    <li>
                        <b>MPDSR:</b> notification/review counts use completed events; timeliness uses the death-certificate date of death; impossible (negative) intervals are reported, never clipped.
                    </li>
                </ul>
            </Panel>
        </div>
    )
}
