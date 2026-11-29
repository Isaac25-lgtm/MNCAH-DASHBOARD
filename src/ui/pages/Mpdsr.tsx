import { mband, r1 } from '../../engine/engine'
import { trendPeriods } from '../../engine/periods'
import { Legend, LineChart } from '../charts'
import { Empty, UnitCell } from '../common'
import { clsName, fint, fmt } from '../format'
import { Card } from '../Layout'
import { useStore } from '../store'
import { useTip } from '../Tip'

export function MpdsrPage() {
    const { eng, ds, st, CUR, M, P, scope, rowsFor } = useStore()
    const tip = useTip()
    if (!scope.mpdsr.notifications && !scope.mpdsr.reviews)
        return (
            <div className="page">
                <section>
                    <h2>MPDSR</h2>
                    <Empty>
                        <b>Not available for your account.</b>
                        <br />
                        Your eHMIS account does not have access to the MPDSR programmes (MCH 004, 017, 019, 020). Ask your eHMIS administrator if you need it.
                    </Empty>
                </section>
            </div>
        )
    // facilities: MPDSR is shown for the facility's district (small numbers, sensitivity)
    const self = ds.units[st.unit].level === 6 ? ds.units[st.unit].parent! : st.unit
    const rows = ds.units[self].children.length ? [self, ...ds.units[self].children] : rowsFor(self).filter((r) => ds.units[r].level <= 3)
    const pers = trendPeriods(M, P, 'q')
    const calc = (p: (typeof pers)[number], kind: 'per' | 'mat') => {
        const { s: r, mp: m } = eng.agg(self, p)
        const rep = kind === 'per' ? (r.fsb || 0) + (r.msb || 0) + (r.nd || 0) : r.md || 0
        const pre = kind === 'per' ? ['pdn', 'pdr', 'per'] : ['mdn', 'mdr', 'mat']
        const ot = (k: string) => {
            const i = m[k + '_in'] || 0
            const v = i + (m[k + '_late'] || 0)
            return v ? r1((100 * i) / v) : null
        }
        return [rep ? r1((100 * (m[pre[0] + '_com'] || 0)) / rep) : null, ot(pre[2] + '_notif'), rep ? r1((100 * (m[pre[1] + '_com'] || 0)) / rep) : null, ot(pre[2] + '_review')]
    }
    const names = ['% notified', '% notified on time', '% reviewed', '% reviewed on time']
    const mcell = (v: number | null, kind: 'per' | 'mat', sub: string, what: string, nm: string) => {
        const c = mband(v, kind)
        return (
            <td className={`sc c-${c}`} {...tip(<><b>{nm}</b><br />{what}<br />Band: {c === 'N' ? 'not computable' : clsName[c]} (target {kind === 'per' ? '≥90%' : '100%'})</>)}>
                {v == null ? '—' : fmt(v) + '%'}
                {sub && <span className="prev">{sub}</span>}
            </td>
        )
    }
    const table = (kind: 'per' | 'mat') => (
        <div className="scroll">
            <table>
                <thead>
                    <tr>
                        <th>Unit</th>
                        <th>Deaths reported (HMIS 105)</th>
                        <th>Notified</th>
                        <th>% notified</th>
                        <th>Notified on time (≤24 h)</th>
                        <th>Reviewed</th>
                        <th>% reviewed</th>
                        <th>Reviewed on time (≤7 days)</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((u) => {
                        const { s, mp: m } = eng.agg(u, CUR)
                        const nm = ds.units[u].name
                        const rep = kind === 'per' ? (s.fsb || 0) + (s.msb || 0) + (s.nd || 0) : s.md || 0
                        const [n, r] = kind === 'per' ? ['pdn', 'pdr'] : ['mdn', 'mdr']
                        const ot = (k: string): [number | null, string] => {
                            const inn = m[k + '_in'] || 0
                            const v = inn + (m[k + '_late'] || 0)
                            const un = m[k + '_unk'] || 0
                            const ng = m[k + '_neg'] || 0
                            return [v ? (100 * inn) / v : null, `${fint(inn)} of ${fint(v)}${un ? ` · ${fint(un)} no death date` : ''}${ng ? ` · ${fint(ng)} date error${ng > 1 ? 's' : ''}` : ''}`]
                        }
                        const pc = (a: number, b: number) => (b ? (100 * a) / b : null)
                        const act = (x?: number) => (x ? <span className="prev">+{x} active</span> : null)
                        const [on, ons] = ot(kind + '_notif')
                        const [orv, ors] = ot(kind + '_review')
                        return (
                            <tr key={u} className={u === self ? 'self' : ''}>
                                <UnitCell id={u} self={u === self} />
                                <td>{fint(rep)}</td>
                                <td>
                                    {fint(m[n + '_com'] || 0)}
                                    {act(m[n + '_act'])}
                                </td>
                                {mcell(pc(m[n + '_com'] || 0, rep), kind, '', `% ${kind === 'per' ? 'perinatal' : 'maternal'} deaths notified`, nm)}
                                {mcell(on, kind, ons, 'Notified ≤1 day of death', nm)}
                                <td>
                                    {fint(m[r + '_com'] || 0)}
                                    {act(m[r + '_act'])}
                                </td>
                                {mcell(pc(m[r + '_com'] || 0, rep), kind, '', `% ${kind === 'per' ? 'perinatal' : 'maternal'} deaths reviewed`, nm)}
                                {mcell(orv, kind, ors, 'Reviewed ≤7 days of death (certificate)', nm)}
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )
    return (
        <div className="page">
            <section>
                <h2>MPDSR — deep dive</h2>
                <p className="lede">
                    Reported = HMIS 105 deaths. Notified / reviewed = completed MCH 004/019/020/017 events (active shown separately). On time = notified ≤1 calendar day after death ("within 24 hours"); reviewed ≤7 days after the death-certificate date of death ("within 7 days"), among records with usable dates. Definitions pending OD-30.
                    {ds.units[st.unit].level === 6 && ' Shown for the facility\'s district (small numbers).'}
                </p>
                <div className="grid g2">
                    {(['per', 'mat'] as const).map((kind) => {
                        const vals = pers.map((p) => calc(p, kind))
                        const line = kind === 'per' ? 90 : 100
                        return (
                            <Card key={kind} name={`MPDSR ${kind === 'per' ? 'perinatal' : 'maternal'} process ${ds.units[self].name}`} title={`${kind === 'per' ? 'Perinatal' : 'Maternal'} deaths — quarterly process (%)`}>
                                <Legend names={names} />
                                <LineChart pers={pers} series={names.map((n, j) => ({ name: n, vals: vals.map((v) => v[j]) }))} selected={CUR.months} line={line} label={`target ${line}%`} unit="%" aria="MPDSR trend" />
                            </Card>
                        )
                    })}
                </div>
                <h3 className="tbl-t">
                    Perinatal deaths — notification and review by unit <span className="muted" style={{ fontWeight: 400, fontSize: 12.5 }}>target ≥90%</span>
                </h3>
                {table('per')}
                <h3 className="tbl-t" style={{ marginTop: 22 }}>
                    Maternal deaths — notification and review by unit <span className="muted" style={{ fontWeight: 400, fontSize: 12.5 }}>target 100%</span>
                </h3>
                {table('mat')}
                <div className="note">
                    Period: {CUR.label}, by month of the notification/review event. Bands follow the owner's deck (perinatal G ≥90 / Y 75–89.9 / R &lt;75; maternal G 100 / Y 90–99.9 / R &lt;90; blue = more records than reported deaths) — pending OD-30.
                    <br />
                    <b>Small text under the "on time" percentages:</b> "12,994 of 16,861" = on time ÷ records with usable dates (the percentage shown); "no death date" = date of death missing, so timeliness cannot be measured; "date errors" = notification or review dated <i>before</i> the death (impossible — a data-entry error). Both are left out of the percentage and listed on the Data quality page.
                    {!scope.mpdsr.certificates && <><br /><b>Review timeliness needs access to the death certificate programme (HMIS 100 MCCD); your account does not have it.</b></>}
                </div>
                <div className="planned">
                    <h3 className="tbl-t" style={{ marginTop: 22 }}>
                        Review findings — critical obstetric analysis <span className="pill-planned">planned · next release</span>
                    </h3>
                    <p className="muted" style={{ margin: '4px 0 8px' }}>
                        From the structured answers on the MCH 020 maternal and MCH 017 perinatal death review forms, for the selected unit and period. Aggregates only; no names, record numbers or free text.
                    </p>
                    <div className="plan-grid">
                        <div>
                            <b>Maternal deaths</b>
                            <ul>
                                <li>Causes by WHO ICD-MM group</li>
                                <li>Three delays and avoidable factors (community · health worker · health system)</li>
                                <li>Pathway: referral, condition on admission, time from admission to death</li>
                                <li>Care given for the main killers (e.g. magnesium sulphate for eclampsia, transfusion for PPH)</li>
                                <li>ANC exposure; age and parity</li>
                            </ul>
                        </div>
                        <div>
                            <b>Perinatal deaths</b>
                            <ul>
                                <li>Fresh vs macerated stillbirths vs neonatal deaths</li>
                                <li>Probable cause (asphyxia, prematurity, sepsis, anomalies…), with % not recorded</li>
                                <li>Birth weight and gestational age</li>
                                <li>Intrapartum care: fetal heart on admission, partograph, decision-to-delivery time, resuscitation</li>
                                <li>Mother's ANC, tests and known conditions</li>
                            </ul>
                        </div>
                    </div>
                    <p className="note">Small numbers will be suppressed (threshold to be set by the MPDSR committee, OD-36).</p>
                </div>
            </section>
        </div>
    )
}

export function CdsrPage() {
    return (
        <div className="page">
            <section>
                <h2>Child death surveillance &amp; review (CDSR)</h2>
                <Empty>
                    <b>Reserved section — no data yet.</b>
                    <br />
                    The eHMIS Child Death Review Form programme exists but holds no events nationally. This page will show child death reviews, causes and timeliness once facilities begin reporting.
                </Empty>
            </section>
        </div>
    )
}
