import React, { useMemo } from 'react'
import { AiList, useAiRewrite as aiHook } from '../../ai/AiList'
import { mband, r1 } from '../../engine/engine'
import { mlab, trendPeriods } from '../../engine/periods'
import { LineChart, SER_COL, VBars } from '../charts'
import { Rich, useCtx } from '../common'
import { fint, fmt } from '../format'
import { ILLU } from '../icons'
import { mapInsights, overviewExtras } from '../insights'
import { Panel } from '../Layout'
import { LabelledMap } from '../maps'
import { useStore } from '../store'
import { useTip } from '../Tip'
import { EREG_START, flaggedLastQuarter, trendFact } from '../reportFacts'
import { linearProjection, nextQuarterLabel } from '../forecast'

const SH: Record<string, string> = { anc1: 'ANC1', anc_tri1: 'ANC 1st tri', anc4: 'ANC4', anc8: 'ANC8', ipt3: 'IPT3', hb: 'Hb test', ifa: 'IFA', us: 'Ultra-sound', teen: 'Teen preg.', inst_del: 'Deliv.', cs: 'C-sec', kmc: 'KMC', resus: 'Resus.', pmr: 'PMR', fsbr: 'FSBR', mmr: 'MMR' }
export const OV_SCORE_KEYS = ['anc1', 'anc_tri1', 'anc4', 'anc8', 'ipt3', 'hb', 'ifa', 'us', 'teen', 'inst_del', 'cs', 'kmc', 'resus', 'pmr', 'fsbr', 'mmr', 'epi:BCG', 'epi:DPT1', 'epi:DPT3', 'epi:PCV3', 'epi:Rota2', 'epi:MR1', 'epi:Malaria1', 'epi:YF']
const MAP_KEYS = ['anc1', 'anc4', 'inst_del', 'teen', 'cs', 'pmr', 'mmr', 'epi:DPT3', 'epi:MR1', 'epi:BCG']
export const KPIS: [string, string, string][] = [['anc1', 'anc1', 'anc'], ['anc4', 'anc4', 'anc'], ['inst_del', 'facility', 'deliv'], ['cs', 'theatre', 'deliv'], ['pmr', 'newborn', 'deliv'], ['mmr', 'motherbaby', 'deliv'], ['epi:DPT3', 'vaccine', 'epi']]
export const Illu = ({ n }: { n: string }) => <svg viewBox="0 0 48 48" width="38" height="38" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ILLU[n] }} />
const deltaTxt = (unit: string, d: number) => `${d >= 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}${unit === '%' ? ' pp' : ' ' + unit}`

export function Overview() {
    const c = useCtx()
    const { eng, ds, st, set, CUR, CMP, P, M, go, scope, rowsFor, version, select } = useStore()
    const tip = useTip()
    const u = st.unit
    const s = eng.scorecard(u, CUR)
    const extremes = useMemo(() => eng.outliersIn(u, CUR, false), [eng, u, CUR, version])
    if (!s) return <p className="muted">No data in the selected range.</p>
    const a = eng.agg(u, CUR)
    const ex = overviewExtras(c, u, extremes.length)
    const isFac = ds.units[u].level === 6
    const w: React.ReactNode[] = []
    if (CUR.partial) w.push(`Partial period: data loaded up to ${mlab(M[M.length - 1])}.`)
    if (CUR.months.some((m) => m >= EREG_START)) w.push('E-register transition: facilities began using e-registers in July 2026 and HMIS 105 counts from that month are lower than before in many facilities (incomplete capture during the transition). Compare periods across July 2026 with caution.')
    if (s._ifaBreak) w.push('IFA: the selected period crosses the 1 Jul 2025 reporting change (AN21_2019 → AN10b).')
    if (CUR.months.length < 12) w.push('Sub-annual period: population-based denominators are prorated by months/12 (OD-09 pending).')
    if (extremes.length)
        w.push(
            <>
                <b>
                    {extremes.length} suspected outlier value{extremes.length > 1 ? 's' : ''}
                </b>{' '}
                in this period ({st.outl === 'replace' ? 'replaced by district median for viewing' : 'shown as reported'}) — e.g.{' '}
                {extremes.slice(0, 2).map((o) => `${ds.units[o.l].name} ${o.label} ${mlab(M[o.i])}: ${fint(o.v)} (usual ≈${fint(o.md)})`).join('; ')}.{' '}
                <a href="#/dq" onClick={(e) => (e.preventDefault(), go('dq'))}>
                    Details
                </a>
            </>
        )
    const prov = M.slice(-2)
    if (CUR.months.some((m) => prov.includes(m))) w.push(`Provisional: ${prov.map(mlab).join(' and ')} — late reports still arriving.`)
    const pers = trendPeriods(M, P, 'q').filter((p) => p.months.length === 3)
    const TG = [
        { t: 'Antenatal care', ks: ['anc1', 'anc4'], page: 'anc' as const },
        { t: 'Institutional delivery', ks: ['inst_del'], page: 'deliv' as const, tgt: 'inst_del' },
        { t: 'Immunisation', ks: ['epi:DPT3', 'epi:MR1'], page: 'epi' as const, line: 90, label: '90% (provisional)' },
    ]
    const mp = a.mp
    const repP = (a.s.fsb || 0) + (a.s.msb || 0) + (a.s.nd || 0)
    const repM = a.s.md || 0
    const pc = (x: number, y: number) => (y ? r1((100 * x) / y) : null)
    // on time / reported deaths (owner's deck method, validated E33)
    const unav = ds.mpdsrUnavailable || []
    const ot = (k: string) => {
        const den = k.startsWith('per') ? repP : repM
        if (unav.includes(k) || unav.includes(k.startsWith('per') ? (k.endsWith('notif') ? 'pdn' : 'pdr') : k.endsWith('notif') ? 'mdn' : 'mdr')) return null // not available: never shown as 0%
        return den ? r1((100 * (mp[k + '_in'] || 0)) / den) : null
    }
    const sp = CMP && !CMP.missing ? eng.scorecard(u, CMP) : null
    const ochg = (k: string) => (sp && sp[k][0] != null && s[k][0] != null ? deltaTxt(eng.kUnit(k), s[k][0]! - sp[k][0]!) : '')
    const mapK = st.ovMapInd
    const lvl = isFac ? 3 : ds.units[u].level
    const mapIds = lvl === 1 ? ds.units[u].children : ds.units[lvl === 2 ? u : ds.units[isFac ? ds.units[u].parent! : u].parent || u]?.children || []
    const hasMp = scope.mpdsr.notifications || scope.mpdsr.reviews
    const aiFacts = (): string[] => {
        const f: string[] = []
        KPIS.forEach(([k]) => {
            const v = eng.valueOf(u, k, CUR)
            const pv = CMP && !CMP.missing ? eng.valueOf(u, k, CMP) : null
            if (v != null) f.push(`${eng.kLabel(k)}: ${fmt(v)}${eng.kUnit(k) === '%' ? '%' : ' ' + eng.kUnit(k)} (${eng.targetOf(k).label}${pv != null ? `; same period last year ${fmt(pv)}` : ''})`)
        })
        ex.insights.forEach((x) => f.push(x.text.replace(/\*\*/g, '')))
        ex.gains?.forEach((g) => f.push(`${g.label} ${g.up ? 'improved' : 'worsened'}: ${g.delta}`))
        ex.alerts.forEach((a) => a.n && f.push(`${a.text}: ${a.n}${a.of != null ? ` of ${a.of} units` : ''}`))
        mapInsights(c, mapK, mapIds, lvl === 1 ? 'regions' : 'districts').forEach((x) => f.push(x.replace(/\*\*/g, '')))
        return f
    }
    const aiAuto = aiHook(aiFacts(), ds.units[u].name, CUR.label)
    const vtx = (k: string, v: number | null) => (v == null ? '—' : eng.kUnit(k) === '%' ? `${fmt(v)}%` : `${fmt(v)} ${eng.kUnit(k)}`)
    const trendIns = (): string[] => {
        const out: string[] = []
        const flag = flaggedLastQuarter(eng, u, pers)
        const tp = flag ? pers.slice(0, -1) : pers
        if (flag) out.push(`**Latest quarter flagged.** ${flag.text}`)
        for (const k of ['anc1', 'anc4', 'inst_del', 'epi:DPT3', 'epi:MR1']) {
            const t = trendFact(eng, u, k, tp)
            if (!t) continue
            const up = t.last.v > t.prev.v
            const pr = linearProjection(tp.map((p) => eng.valueOf(u, k, p)))
            const lbl = eng.kLabel(k).replace(' coverage', '')
            out.push(`**${lbl}** ${vtx(k, t.last.v)} in ${t.last.l} (${t.last.v === t.prev.v ? 'unchanged' : `${up ? 'up' : 'down'} from ${vtx(k, t.prev.v)}`})${pr && eng.bandOf(k, t.last.v) !== 'B' ? `; if the trend holds, about ${vtx(k, pr.next)} in ${nextQuarterLabel(t.last.l)}` : ''}.`)
        }
        return out
    }
    const scoreIns = (): string[] => {
        const kids = rowsFor(u).filter((r) => r !== u)
        if (kids.length < 2) return []
        const keys = ['anc1', 'anc4', 'ipt3', 'teen', 'inst_del', 'cs', 'kmc', 'pmr', 'fsbr', 'epi:DPT3', 'epi:MR1']
        const red = keys.map((k) => ({ k, n: kids.filter((r) => eng.bandOf(k, eng.valueOf(r, k, CUR)) === 'R').length })).sort((a, b) => b.n - a.n)
        const per = kids.map((r) => ({ r, red: keys.filter((k) => eng.bandOf(k, eng.valueOf(r, k, CUR)) === 'R').length, green: keys.filter((k) => eng.bandOf(k, eng.valueOf(r, k, CUR)) === 'G').length, blue: keys.filter((k) => eng.bandOf(k, eng.valueOf(r, k, CUR)) === 'B').length }))
        const nm = (r: string) => ds.units[r].name.replace(' District', '').replace(' region', '').replace(' City', '')
        const out: string[] = []
        const noun = ds.units[u].level === 1 ? 'regions' : 'units'
        if (red[0]?.n) out.push(`**Most often red:** ${red.slice(0, 3).filter((x) => x.n).map((x) => `${eng.kLabel(x.k).replace(' coverage', '')} (${x.n} of ${kids.length} ${noun})`).join(', ')}.`)
        const worst = per.slice().sort((a, b) => b.red - a.red)[0]
        const best = per.slice().sort((a, b) => b.green - a.green)[0]
        if (worst?.red) out.push(`**${nm(worst.r)}** has the most red results (${worst.red} of ${keys.length} key indicators); **${nm(best.r)}** the most green (${best.green}).`)
        const blue = per.filter((x) => x.blue).length
        if (blue) out.push(`${blue} ${noun} show a service ratio above 100% (blue) — the count is above its own denominator; verify the registers.`)
        return out
    }
    return (
        <div className="page">
            <div className="pagehead">
                <div>
                    <h2>MNCAH &amp; EPI performance — overview</h2>
                    <p className="lede">
                        {ds.units[u].name} · {CUR.label} ({CUR.months.length} month{CUR.months.length > 1 ? 's' : ''}) ·{' '}
                        {isFac ? (s._pop ? `catchment population for the period ${fint(s._pop)} (entered by user, prorated)` : 'no catchment population entered: coverage indicators blank') : `population for the period ${fint(s._pop)} (UBOS, prorated)`}
                        {CMP ? (CMP.missing ? ` · comparison: ${CMP.label}` : ` · compared with ${CMP.label}`) : ''}
                    </p>
                </div>
            </div>
            {w.length > 0 && (
                <div className="warnbox">
                    {w.map((x, i) => (
                        <div key={i}>{x}</div>
                    ))}
                </div>
            )}
            <div className="kpis">
                {KPIS.map(([k, ic, pg]) => {
                    const v = eng.valueOf(u, k, CUR)
                    const pv = CMP && !CMP.missing ? eng.valueOf(u, k, CMP) : null
                    const tg = eng.targetOf(k)
                    const t = tip(<><b>{eng.kLabel(k)}</b><br />{v == null ? 'no value' : `${fmt(v)} ${eng.kUnit(k)}`}{pv != null && <><br />{CMP!.label}: {fmt(pv)}</>}<br />Click for the deep dive</>, () => go(pg as any))
                    return (
                        <a key={k} className={`kpi c-${eng.bandOf(k, v)}`} href={`#/${pg}`} onMouseMove={t.onMouseMove} onMouseLeave={t.onMouseLeave} onClick={(e) => (e.preventDefault(), t.onClick(e))}>
                            <div className="ic">
                                <Illu n={ic} />
                            </div>
                            <div>
                                <div className="k">{eng.kLabel(k).replace(' (lower is better)', '')}</div>
                                <div className="v">
                                    {v == null ? '—' : fmt(v)}
                                    <span style={{ fontSize: 12, fontWeight: 600 }}> {eng.kUnit(k)}</span>
                                </div>
                                <div className="d">
                                    {tg.label}
                                    {pv != null ? ` · was ${fmt(pv)}` : ''}
                                </div>
                                {pv != null && v != null && <span className="dl">{deltaTxt(eng.kUnit(k), v - pv)}</span>}
                            </div>
                        </a>
                    )
                })}
                {scope.mpdsr.reviews && (
                    <a className={`kpi c-${mband(ex.matReviewed.pct, 'mat')}`} href="#/mpdsr" onClick={(e) => (e.preventDefault(), go('mpdsr'))}>
                        <div className="ic">
                            <Illu n="clipboard" />
                        </div>
                        <div>
                            <div className="k">Maternal deaths reviewed ≤7 days</div>
                            <div className="v">
                                {ex.matReviewed.pct == null ? '—' : fmt(ex.matReviewed.pct)}
                                <span style={{ fontSize: 12, fontWeight: 600 }}> %</span>
                            </div>
                            <div className="d">target 100% · {ex.matReviewed.usable ? `${ex.matReviewed.inTime} of ${ex.matReviewed.usable} reported deaths` : 'no reported deaths'}</div>
                        </div>
                    </a>
                )}
            </div>
            <div className="grid3">
                <Panel
                    name={`Performance map ${eng.kLabel(mapK)} ${ds.units[u].name}`}
                    title="Performance map"
                    details="map"
                    extra={
                        <select className="insel no-export" value={mapK} onChange={(e) => set({ ovMapInd: e.target.value })} aria-label="Map indicator">
                            {MAP_KEYS.map((k) => (
                                <option key={k} value={k}>
                                    {eng.kLabel(k)}
                                </option>
                            ))}
                        </select>
                    }
                >
                    <LabelledMap k={mapK} />
                    <div className="legend">
                        <span><i style={{ background: 'var(--good)' }} />Green</span>
                        <span><i style={{ background: 'var(--warn)' }} />Yellow</span>
                        <span><i style={{ background: 'var(--crit)' }} />Red</span>
                        <span><i style={{ background: 'var(--dq)' }} />Blue (data quality)</span>
                    </div>
                    <div className="map-ins">
                        <div className="ins-h">Insights</div>
                        <AiList items={mapInsights(c, mapK, mapIds, lvl === 1 ? 'regions' : 'districts')} unit={ds.units[u].name} period={CUR.label} />
                    </div>
                </Panel>
                <Panel name={`Key trends ${ds.units[u].name}`} title="Key trends — quarterly" details="anc">
                    <div className="legend">
                        <span className="muted">Complete FY quarters · shaded = selected period · hover for values</span>
                    </div>
                    {TG.map((g, i) => {
                        const t = g.tgt ? eng.targetOf(g.tgt) : { line: g.line, label: g.label }
                        return (
                            <div className="mtr" key={i}>
                                <div className="mtr-h">
                                    <a href={`#/${g.page}`} onClick={(e) => (e.preventDefault(), go(g.page))}>
                                        {g.t}
                                    </a>
                                    <span className="mtr-l">
                                        {g.ks.length > 1 &&
                                            g.ks.map((k, j) => (
                                                <span key={k}>
                                                    <i style={{ background: SER_COL[j] }} />
                                                    {eng.kLabel(k).replace(' coverage', '')}
                                                </span>
                                            ))}
                                        {t.label && (
                                            <span>
                                                <b className="dash" />
                                                {t.label}
                                            </span>
                                        )}
                                    </span>
                                </div>
                                <LineChart pers={pers} series={g.ks.map((k) => ({ name: eng.kLabel(k), vals: pers.map((p) => eng.valueOf(u, k, p)) }))} selected={CUR.months} unit="%" aria={`${g.t} trend`} w={430} h={150} line={t.line} />
                            </div>
                        )
                    })}
                    <div className="map-ins">
                        <div className="ins-h">Trend insights</div>
                        <AiList items={trendIns()} unit={ds.units[u].name} period={CUR.label} />
                    </div>
                </Panel>
                <Panel name={`Scorecard ${ds.units[u].name}`} title="Scorecard" sub={`· ${CUR.label}`} details="anc">
                    <div className="hscroll">
                        <table className="mini-tbl">
                            <thead>
                                <tr>
                                    <th>{ds.units[u].children.length ? (ds.units[u].level === 1 ? 'Region' : 'District / city') : 'Unit'}</th>
                                    {OV_SCORE_KEYS.map((k) => (
                                        <th key={k} title={`${eng.kLabel(k)} (${eng.kUnit(k)})`}>
                                            {eng.isEpi(k) ? k.slice(4) : SH[k]}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {rowsFor(u).map((r) => (
                                    <tr key={r}>
                                        <td className={r !== u ? 'click' : ''} style={r === u ? { fontWeight: 700 } : undefined} onClick={() => r !== u && select(r)}>
                                            {ds.units[r].name.replace(' District', '').replace(' region', '')}
                                        </td>
                                        {OV_SCORE_KEYS.map((k) => {
                                            const v = eng.valueOf(r, k, CUR)
                                            return (
                                                <td key={k} className={`sc c-${eng.bandOf(k, v)}`} {...tip(<><b>{ds.units[r].name}</b><br />{eng.kLabel(k)}: {v == null ? '—' : `${fmt(v)} ${eng.kUnit(k)}`}</>)}>
                                                    {v == null ? '—' : fmt(v)}
                                                </td>
                                            )
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="hs-hint no-export">Scroll sideways for all {OV_SCORE_KEYS.length} indicators → (MNCAH, then EPI) · hover a header for its full name</div>
                    {scoreIns().length > 0 && (
                        <div className="map-ins">
                            <div className="ins-h">Scorecard insights</div>
                            <AiList items={scoreIns()} unit={ds.units[u].name} period={CUR.label} />
                        </div>
                    )}
                </Panel>
            </div>
            <div className="grid3">
                <Panel name={`EPI coverage ${ds.units[u].name}`} title="EPI coverage by antigen" details="epi">
                    <VBars items={['BCG', 'OPV3', 'DPT1', 'DPT3', 'PCV3', 'Rota2', 'MR1', 'Malaria1', 'YF'].map((an) => { const v = eng.valueOf(u, 'epi:' + an, CUR); return { label: an, value: v, cls: eng.bandOf('epi:' + an, v) } })} line={90} />
                </Panel>
                <Panel name={`Outcomes ${ds.units[u].name}`} title="Maternal & perinatal outcomes" details="deliv">
                    <div className="statgrid">
                        <Stat label="Maternal mortality ratio" v={fmt(s.mmr[0])} c={s.mmr[1] || 'N'} sub={`${fint(s.mmr[2])} deaths · per 100,000 LB`} d={ochg('mmr')} />
                        <Stat label="Perinatal mortality rate" v={fmt(s.pmr[0])} c={s.pmr[1] || 'N'} sub="per 1,000 births" d={ochg('pmr')} />
                        <Stat label="Fresh stillbirth rate" v={fmt(s.fsbr[0])} c={s.fsbr[1] || 'N'} sub={`${fint(s.fsbr[2])} FSB · per 1,000`} d={ochg('fsbr')} />
                        <Stat label="Reported deaths" v={fint(repP)} c="N" sub={`perinatal · ${fint(repM)} maternal`} />
                    </div>
                </Panel>
                {hasMp ? (
                    <Panel name={`MPDSR ${ds.units[u].name}`} title="MPDSR — notification & review" details="mpdsr">
                        <div className="statgrid">
                            <Stat label="Perinatal deaths notified" v={pcTxt(unav.includes('pdn') ? null : pc(mp.pdn_com || 0, repP))} c={mband(unav.includes('pdn') ? null : pc(mp.pdn_com || 0, repP), 'per')} sub={`${fint(mp.pdn_com || 0)} of ${fint(repP)} reported`} />
                            <Stat label="Perinatal reviewed ≤7 days" v={pcTxt(ot('per_review'))} c={mband(ot('per_review'), 'per')} sub="target ≥90%" />
                            <Stat label="Maternal deaths reviewed" v={pcTxt(unav.includes('mdr') ? null : pc(mp.mdr_com || 0, repM))} c={mband(unav.includes('mdr') ? null : pc(mp.mdr_com || 0, repM), 'mat')} sub={`${fint(mp.mdr_com || 0)} of ${fint(repM)} reported`} />
                            <Stat label="Maternal notified ≤1 day" v={pcTxt(ot('mat_notif'))} c={mband(ot('mat_notif'), 'mat')} sub="target 100%" />
                        </div>
                        {isFac && <p className="note">MPDSR is shown at district level and above.</p>}
                    </Panel>
                ) : (
                    <Panel name="MPDSR" title="MPDSR — notification & review">
                        <p className="muted">Your eHMIS account does not have access to the MPDSR programmes. Ask your eHMIS administrator if you need it.</p>
                    </Panel>
                )}
            </div>
            <div className="grid3">
                <Panel name={`Biggest changes ${ds.units[u].name}`} title="Biggest changes" sub={CMP && !CMP.missing ? `· vs ${CMP.label}` : ''} details="anc">
                    {!ex.gains ? (
                        <p className="muted">No comparison period available.</p>
                    ) : (
                        <>
                            <div className="muted" style={{ fontSize: 11.5, marginBottom: 3 }}>Improved</div>
                            {ex.gains.filter((g) => g.up).map((g) => (
                                <div className="gl" key={g.label}>
                                    <span>↑ {g.label}</span>
                                    <span className="up">{g.delta}</span>
                                </div>
                            ))}
                            {!ex.gains.some((g) => g.up) && <p className="muted">none</p>}
                            <div className="muted" style={{ fontSize: 11.5, margin: '8px 0 3px' }}>Worsened</div>
                            {ex.gains.filter((g) => !g.up).map((g) => (
                                <div className="gl" key={g.label}>
                                    <span>↓ {g.label}</span>
                                    <span className="dn">{g.delta}</span>
                                </div>
                            ))}
                            {!ex.gains.some((g) => !g.up) && <p className="muted">none</p>}
                        </>
                    )}
                </Panel>
                <Panel name={`Alerts ${ds.units[u].name}`} title="Alerts" details="dq">
                    {ex.alerts.map((al) => (
                        <div className="al" key={al.text}>
                            <i style={{ background: al.color }} />
                            <span>{al.text}</span>
                            <b>
                                {al.n}
                                {al.of != null ? ` of ${al.of} unit${al.of > 1 ? 's' : ''}` : ''}
                            </b>
                        </div>
                    ))}
                </Panel>
                <Panel
                    name={`Insights ${ds.units[u].name}`}
                    className="insights"
                    details="report"
                    title={
                        <>
                            <span className="orb xs" dangerouslySetInnerHTML={{ __html: ASK_LOGO }} />
                            AI insights &amp; suggested actions
                        </>
                    }
                >
                    {aiAuto.bullets
                        ? aiAuto.bullets.map((b, i) => (
                              <div key={i} className={`ins ${i === aiAuto.bullets!.length - 1 ? 'act' : i === 0 ? 'ok' : 'warn'}`}>
                                  <div className="ic2">{i === aiAuto.bullets!.length - 1 ? '→' : '•'}</div>
                                  <div>
                                      <Rich text={b} />
                                  </div>
                              </div>
                          ))
                        : ex.insights.map((x, i) => (
                              <div key={i} className={`ins ${x.kind}`}>
                                  <div className="ic2">{x.kind === 'ok' ? '✓' : x.kind === 'warn' ? '!' : '→'}</div>
                                  <div>
                                      <Rich text={x.text} />
                                  </div>
                              </div>
                          ))}
                </Panel>
            </div>
        </div>
    )
}
const pcTxt = (v: number | null) => (v == null ? '—' : fmt(v) + '%')
function Stat({ label, v, c, sub, d }: { label: string; v: string; c: string; sub: string; d?: string }) {
    return (
        <div className={`stat c-${c}`}>
            <div className="k">{label}</div>
            <div className="v">{v}</div>
            <div className="s">
                {sub}
                {d ? ' · ' + d : ''}
            </div>
        </div>
    )
}
export const ASK_LOGO = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="#fff" d="M3.6 6.2A2.6 2.6 0 0 1 6.2 3.6h10.6a2.6 2.6 0 0 1 2.6 2.6v7.6a2.6 2.6 0 0 1-2.6 2.6h-5.9l-4.1 3.4c-.45.37-.9.1-.9-.4v-3h0a2.6 2.6 0 0 1-2.3-2.6z"/><path fill="#0f7f7c" d="M11.5 14s-3.7-2.25-3.7-4.75a1.95 1.95 0 0 1 3.7-.95 1.95 1.95 0 0 1 3.7.95c0 2.5-3.7 4.75-3.7 4.75z"/><path fill="#ffd35c" stroke="#0f5e4f" stroke-width=".5" d="M20 .9l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z"/></svg>`
