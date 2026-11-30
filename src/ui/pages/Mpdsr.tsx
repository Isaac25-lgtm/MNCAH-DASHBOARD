// MPDSR - structured like the owner's deck: (1) notification & review table, (2) perinatal process, (3) perinatal causes &
// documentation, (4) maternal deep dive; plus further structured answers from the review forms.
// Definitions (validated against the deck, E33/E34): % notified / % reviewed = completed events / reported deaths (HMIS 105);
// % on time = events on time / reported deaths (notification <=1 calendar day after death; review <=7 days after the
// death-certificate date of death). Unknown and impossible dates are shown separately and never counted as on time.
import { useDataEngine } from '@dhis2/app-runtime'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { mband, r1 } from '../../engine/engine'
import { mlab, trendPeriods } from '../../engine/periods'
import { lastReviewFindings, loadReviewFindings, type ReviewFindings } from '../../data/reviews'
import { CountBars, GroupedBars, LineChart } from '../charts'
import { AiList } from '../../ai/AiList'
import { DeckTable, Empty, UnitCell } from '../common'
import { clsName, fint, fmt, shortName } from '../format'
import { PngButton } from '../Layout'
import { useStore } from '../store'
import { useTip } from '../Tip'

export const SMALL = 5 // fewer completed reviews than this: charts are suppressed (OD-36 proposal)
const pc = (a: number, b: number) => (b ? r1((100 * a) / b) : null)

export interface ProcessRow {
    reported: number
    notified: number
    notifOnTime: number
    notifUsable: number
    notifUnk: number
    notifNeg: number
    reviewed: number
    reviewOnTime: number
    reviewUsable: number
    reviewUnk: number
    reviewNeg: number
    notifActive: number
    reviewActive: number
}
export function processRow(s: Record<string, number>, mp: Record<string, number>, kind: 'per' | 'mat'): ProcessRow {
    const [n, r] = kind === 'per' ? ['pdn', 'pdr'] : ['mdn', 'mdr']
    const g = (k: string) => mp[k] || 0
    return {
        reported: kind === 'per' ? (s.fsb || 0) + (s.msb || 0) + (s.nd || 0) : s.md || 0,
        notified: g(n + '_com'),
        notifOnTime: g(kind + '_notif_in'),
        notifUsable: g(kind + '_notif_in') + g(kind + '_notif_late'),
        notifUnk: g(kind + '_notif_unk'),
        notifNeg: g(kind + '_notif_neg'),
        reviewed: g(r + '_com'),
        reviewOnTime: g(kind + '_review_in'),
        reviewUsable: g(kind + '_review_in') + g(kind + '_review_late'),
        reviewUnk: g(kind + '_review_unk'),
        reviewNeg: g(kind + '_review_neg'),
        notifActive: g(n + '_act'),
        reviewActive: g(r + '_act'),
    }
}
export const pcts = (p: ProcessRow) => ({
    notified: pc(p.notified, p.reported),
    notifOnTime: pc(p.notifOnTime, p.reported),
    reviewed: pc(p.reviewed, p.reported),
    reviewOnTime: pc(p.reviewOnTime, p.reported),
})

function Section({ id, title, sub, children }: { id: string; title: string; sub?: string; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)
    return (
        <div className="cmp-card mp-sec" id={id} ref={ref}>
            <h3 className="cmp-h">
                <span>
                    {title}
                    {sub && <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}> · {sub}</span>}
                </span>
                <PngButton target={ref} name={title} />
            </h3>
            {children}
        </div>
    )
}
function Findings({ items }: { items: string[] }) {
    const { ds, st, CUR } = useStore()
    return (
        <div className="cmp-find">
            <div className="cmp-fh">Key findings</div>
            <AiList items={items} unit={ds.units[st.unit]?.name || ''} period={CUR.label} />
        </div>
    )
}
const Box = ({ tone, title, children }: { tone: 'amber' | 'grey' | 'red'; title: string; children: ReactNode }) => (
    <div className={`mp-box mp-${tone}`}>
        <div className="mp-box-h">{title}</div>
        {children}
    </div>
)
const Small = ({ n, what }: { n: number; what: string }) => (
    <p className="muted mp-small">
        {n === 0 ? `No completed ${what} in this unit and period.` : `Fewer than ${SMALL} completed ${what} (${n}) — not shown, to protect confidentiality. Select a larger area or a longer period.`}
    </p>
)
/** One fact; hidden when the form field was never filled in for the selection (b = 0). */
const Fact = ({ label, a, b, note, of = 'recorded' }: { label: string; a: number; b: number; note?: string; of?: string }) =>
    b ? (
        <div className="mp-fact">
            <span>{label}</span>
            <b>{fmt(pc(a, b))}%</b>
            <span className="muted">
                {fint(a)} of {fint(b)} {of}
                {note ? ` · ${note}` : ''}
            </span>
        </div>
    ) : null

export function MpdsrPage() {
    const S = useStore()
    const { eng, ds, st, CUR, M, P, scope, rowsFor } = S
    const dataEngine = useDataEngine()
    const tip = useTip()
    const self = ds.units[st.unit].level === 6 ? ds.units[st.unit].parent! : st.unit
    const ous = self === '__mine__' ? ds.units[self].children : [self]
    const firstM = CUR.months[0] || M[0]
    const lastM = CUR.months[CUR.months.length - 1] || M[M.length - 1]
    const start = `${firstM.slice(0, 4)}-${firstM.slice(4)}-01`
    const end = new Date(Date.UTC(+lastM.slice(0, 4), +lastM.slice(4), 0)).toISOString().slice(0, 10)
    const key = `${ous.join(',')}|${start}|${end}`
    const [rf, setRf] = useState<{ key: string; data?: ReviewFindings; step?: string; error?: string }>({ key: '' })
    const hasAny = scope.mpdsr.notifications || scope.mpdsr.reviews
    useEffect(() => {
        if (!hasAny) return
        const ac = new AbortController()
        setRf({ key, step: 'Starting' })
        loadReviewFindings(dataEngine as any, ous, start, end, scope.mpdsr.reviews, (s) => setRf((x) => (x.key === key ? { ...x, step: s } : x)), ac.signal)
            .then((data) => {
                setRf({ key, data })
                lastReviewFindings.current = { unit: self, period: CUR.label, data }
            })
            .catch((e) => !ac.signal.aborted && setRf({ key, error: e?.message || 'Could not load the review forms.' }))
        return () => ac.abort()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key])
    if (!hasAny)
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
    const name = ds.units[self].name
    const plabel = CUR.label.split(' (')[0]
    const rows = ds.units[self].children.length ? [...ds.units[self].children, self] : rowsFor(self).filter((r) => ds.units[r].level <= 3)
    const findings = rf.key === key ? rf.data : undefined
    const prow = (u: string, kind: 'per' | 'mat', months = CUR.months) => {
        const a = eng.agg(u, { label: '', months })
        return processRow(a.s, a.mp, kind)
    }
    const per = prow(self, 'per')
    const mat = prow(self, 'mat')

    // ---------- (1) notification & review table ----------
    const table = (kind: 'per' | 'mat') => {
        const target = kind === 'per' ? '≥90%' : '100%'
        return (
            <div className="hscroll">
                <table className="cmp-tbl mp-tbl">
                    <thead>
                        <tr>
                            <th className="cu">{ds.units[self].level === 1 ? 'Region' : 'District / city'}</th>
                            <th>Reported</th>
                            <th>Notified</th>
                            <th>% notified</th>
                            <th>% notified on time</th>
                            <th>Reviewed</th>
                            <th>% reviewed</th>
                            <th>% reviewed on time</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr className="bench">
                            <td>Target</td>
                            <td />
                            <td />
                            <td>{target}</td>
                            <td>{target}</td>
                            <td />
                            <td>{target}</td>
                            <td>{target}</td>
                        </tr>
                        {rows.map((u) => {
                            const p = prow(u, kind)
                            const q = pcts(p)
                            const nm = ds.units[u].name
                            const cell = (v: number | null, what: string, extra?: ReactNode) => {
                                const c = mband(v, kind)
                                return (
                                    <td className={`sc c-${c}`} {...tip(<><b>{nm}</b><br />{what}<br />Band: {c === 'N' ? 'not computable' : clsName[c]} (target {target}){extra}</>)}>
                                        {v == null ? '—' : fmt(v) + '%'}
                                    </td>
                                )
                            }
                            return (
                                <tr key={u} className={u === self ? 'cmp-self' : ''}>
                                    <UnitCell id={u} self={u === self} />
                                    <td>{fint(p.reported)}</td>
                                    <td>
                                        {fint(p.notified)}
                                        {p.notifActive ? <span className="prev">+{p.notifActive} active</span> : null}
                                    </td>
                                    {cell(q.notified, 'Completed notifications ÷ reported deaths')}
                                    {cell(q.notifOnTime, 'Notified within 1 day of death ÷ reported deaths', <><br />{fint(p.notifOnTime)} on time · {fint(p.notifUsable)} with usable dates · {fint(p.notifUnk)} no death date · {fint(p.notifNeg)} dated before death</>)}
                                    <td>
                                        {fint(p.reviewed)}
                                        {p.reviewActive ? <span className="prev">+{p.reviewActive} active</span> : null}
                                    </td>
                                    {cell(q.reviewed, 'Completed reviews ÷ reported deaths')}
                                    {cell(q.reviewOnTime, 'Reviewed within 7 days of the death-certificate date of death ÷ reported deaths', <><br />{fint(p.reviewOnTime)} on time · {fint(p.reviewUsable)} with usable dates · {fint(p.reviewUnk)} no death date · {fint(p.reviewNeg)} dated before death</>)}
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>
        )
    }
    const tableFindings = (kind: 'per' | 'mat'): string[] => {
        const p = kind === 'per' ? per : mat
        const q = pcts(p)
        const tgt = kind === 'per' ? 90 : 100
        const out = [`**${kind === 'per' ? 'Perinatal' : 'Maternal'} MPDSR in ${name}:** ${fmt(q.notified)}% notified and ${fmt(q.reviewed)}% reviewed; ${fmt(q.notifOnTime)}% notified on time and ${fmt(q.reviewOnTime)}% reviewed on time (target ${kind === 'per' ? '≥90%' : '100%'}).${(q.notifOnTime ?? 0) < tgt || (q.reviewOnTime ?? 0) < tgt ? ' Timeliness is the main gap.' : ''}`]
        const kids = ds.units[self].children
        const over = kids.filter((c) => { const x = prow(c, kind); return x.reported > 0 && (x.notified > x.reported || x.reviewed > x.reported) })
        if (over.length) out.push(`**Records exceed reported deaths in ${over.map((c) => shortName(ds.units[c].name)).join(', ')}.** Check the line lists against routine reporting for duplicate records and confirm every death is reported in HMIS 105.`)
        const ranked = kids.map((c) => ({ c, p: prow(c, kind) })).map((x) => ({ ...x, v: pcts(x.p).reviewOnTime })).filter((x) => x.v != null && x.p.reported >= (kind === 'mat' ? 1 : SMALL))
        if (ranked.length > 2) {
            ranked.sort((a, b) => a.v! - b.v!)
            out.push(`Lowest timely review: ${ranked.slice(0, 2).map((x) => `${shortName(ds.units[x.c].name)} ${fmt(x.v)}%`).join(', ')}; highest: ${shortName(ds.units[ranked[ranked.length - 1].c].name)} ${fmt(ranked[ranked.length - 1].v)}%.`)
        }
        if (p.notifUnk || p.notifNeg || p.reviewNeg) out.push(`**Some dates cannot be used:** ${fint(p.notifUnk)} notification${p.notifUnk === 1 ? '' : 's'} had no usable date of death; ${fint(p.notifNeg)} notification${p.notifNeg === 1 ? ' was' : 's were'} and ${fint(p.reviewNeg)} review${p.reviewNeg === 1 ? ' was' : 's were'} dated before the death. They are not counted as on time.`)
        return out
    }

    // ---------- (2) perinatal process by quarter ----------
    const qAll = trendPeriods(M, P, 'q')
    let quarters = qAll.filter((p) => p.months.some((m) => CUR.months.includes(m)))
    if (quarters.length < 2) {
        const fy = qAll.find((p) => p.months.includes(lastM))?.label.match(/FY (\d{4})/)?.[1]
        if (fy) quarters = qAll.filter((p) => p.label.includes(`FY ${fy}/`))
    }
    const qProc = quarters.map((p) => pcts(prow(self, 'per', p.months)))
    const peak = CUR.months.map((m) => ({ m, p: prow(self, 'per', [m]) })).sort((a, b) => b.p.reported - a.p.reported)[0]
    const leafSet = new Set(eng.leaves(self))
    const facNeg = (metric: string) => {
        const idx = new Set(CUR.months.map((m) => M.indexOf(m)))
        const out: { name: string; n: number }[] = []
        for (const [f, rec] of Object.entries(ds.mpdsrFac || {})) {
            const d = ds.facDistrict?.[f]
            if (!d || !leafSet.has(d)) continue // only facilities inside the selected unit
            const arr = rec[metric]
            if (!arr) continue
            const n = arr.reduce((a, v, i) => a + (idx.has(i) ? v : 0), 0)
            if (n) out.push({ name: ds.facNames?.[f] || f, n })
        }
        return out.sort((a, b) => b.n - a.n)
    }
    const subGap = ds.units[self].children.map((c) => ({ c, ng: Math.max(0, prow(c, 'per').reported - prow(c, 'per').notified) })).sort((a, b) => b.ng - a.ng)
    const ng = Math.max(0, per.reported - per.notified)
    const rg = Math.max(0, per.reported - per.reviewed)
    const processFindings = (): string[] => {
        const out: string[] = []
        const okQ = qProc.map((q, i) => ({ q, l: quarters[i].short })).filter((x) => x.q.notified != null)
        if (okQ.length > 1) {
            const lo = okQ.slice().sort((a, b) => a.q.notified! - b.q.notified!)[0]
            const hi = okQ.slice().sort((a, b) => b.q.notified! - a.q.notified!)[0]
            const reached = okQ.filter((x) => (x.q.notified ?? 0) >= 90)
            out.push(`**Notification ranged from ${fmt(lo.q.notified)}% (${lo.l}) to ${fmt(hi.q.notified)}% (${hi.l}).** ${reached.length ? `It reached the 90% target in ${reached.map((x) => x.l).join(', ')}.` : 'No quarter reached the 90% target.'} Timely review stayed ${okQ.every((x) => (x.q.reviewOnTime ?? 0) < 90) ? 'below 90% in every quarter' : 'at or above 90% in some quarters'}.`)
        }
        const top = findings?.activeByFacility.pdr.slice(0, 2) || []
        if (per.reviewActive) out.push(`**Uncompleted records:** ${fint(per.reviewActive)} perinatal review events and ${fint(per.notifActive)} notifications are still active.${top.length ? ` ${top.map((b) => `${b.label} holds ${b.n}`).join('; ')}.` : ''}`)
        if (per.notifNeg || per.reviewNeg) out.push(`**Dates need cleaning:** ${fint(per.notifNeg)} notification records and ${fint(per.reviewNeg)} review records are dated before the death.`)
        return out
    }

    const PF = findings?.perinatal
    const MF = findings?.maternal
    const loading = !findings && !rf.error
    const typeColor: Record<string, string> = { 'Neonatal Death': '#2e5fa8', 'Fresh Still Birth': '#8fb0e0', 'Macerated still Birth': '#1f7a4a' }
    const typeLabel: Record<string, string> = { 'Neonatal Death': 'Neonatal death reviews', 'Fresh Still Birth': 'Fresh stillbirth reviews', 'Macerated still Birth': 'Macerated stillbirth reviews' }
    const facMin = ds.units[self].level <= 2 ? 30 : 10
    return (
        <div className="page">
            <section>
                <h2>MPDSR — deep dive</h2>
                <p className="lede">
                    {name} · {CUR.label}. Reported = HMIS 105 deaths. Notified / reviewed = completed MCH 004/019 and 020/017 events. On time = notified within 1 calendar day of death; reviewed within 7 days of the death-certificate date of death. Percentages use reported deaths as the denominator; unknown and impossible dates are shown separately and never counted as on time.
                    {ds.units[st.unit].level === 6 && " Shown for the facility's district (small numbers)."}
                </p>
                <nav className="mp-nav no-export" aria-label="MPDSR sections">
                    <a href="#mp-outcomes">Mortality rates</a>
                    <a href="#mp-table">Notification &amp; review</a>
                    <a href="#mp-process">Perinatal process</a>
                    <a href="#mp-pcause">Perinatal causes</a>
                    <a href="#mp-maternal">Maternal deep dive</a>
                    <a href="#mp-more">More from the review forms</a>
                </nav>

                <div id="mp-outcomes" className="mp-sec">
                    <DeckTable t="Maternal & perinatal outcomes" ks={['pmr', 'fsbr', 'mmr']} />
                </div>

                <Section id="mp-table" title={`MPDSR notification & review performance — ${name}, ${plabel}`}>
                    <h4 className="mp-h4">Perinatal deaths</h4>
                    {table('per')}
                    <Findings items={tableFindings('per')} />
                    <h4 className="mp-h4" style={{ marginTop: 18 }}>Maternal deaths</h4>
                    {table('mat')}
                    <Findings items={tableFindings('mat')} />
                </Section>

                <Section id="mp-process" title={`Perinatal MPDSR process performance — ${name}`} sub="quarterly, % of reported perinatal deaths">
                    <div className="mp-grid">
                        <div>
                            <GroupedBars
                                cats={quarters.map((q) => q.short)}
                                series={[
                                    { name: 'Notified', values: qProc.map((q) => q.notified), color: '#2e5fa8' },
                                    { name: 'Notified on time', values: qProc.map((q) => q.notifOnTime), color: '#8fb0e0' },
                                    { name: 'Reviewed', values: qProc.map((q) => q.reviewed), color: '#1f7a4a' },
                                    { name: 'Reviewed on time', values: qProc.map((q) => q.reviewOnTime), color: '#c8621a' },
                                ]}
                                target={90}
                                targetLabel="90% target"
                                aria="Perinatal MPDSR process by quarter"
                            />
                            <div className="legend">
                                {[['Notified', '#2e5fa8'], ['Notified on time', '#8fb0e0'], ['Reviewed', '#1f7a4a'], ['Reviewed on time', '#c8621a']].map(([l, c]) => (
                                    <span key={l}>
                                        <i style={{ background: c }} />
                                        {l}
                                    </span>
                                ))}
                                <span style={{ color: '#c0392b' }}>- - 90% target</span>
                            </div>
                        </div>
                        <div className="mp-boxes">
                            {peak && peak.p.reported > 0 && (
                                <Box tone="amber" title={`${mlab(peak.m).toUpperCase()}: HIGHEST BURDEN`}>
                                    {fint(peak.p.reported)} reported · {fint(peak.p.notified)} notified ({fmt(pc(peak.p.notified, peak.p.reported))}%) · {fint(peak.p.notifOnTime)} on time ({fmt(pc(peak.p.notifOnTime, peak.p.reported))}%) · {fint(peak.p.reviewed)} reviewed ({fmt(pc(peak.p.reviewed, peak.p.reported))}%) · {fint(peak.p.reviewOnTime)} reviewed within 7 days ({fmt(pc(peak.p.reviewOnTime, peak.p.reported))}%). <i>Worth checking whether workload affected MPDSR completion.</i>
                                </Box>
                            )}
                            <Box tone="grey" title="ACTIVE EVENTS (NOT COMPLETED)">
                                {fint(per.notifActive)} notifications and {fint(per.reviewActive)} reviews are still not completed.
                                {findings && findings.activeByFacility.pdr.length > 0 && <div><b>Reviews:</b> {findings.activeByFacility.pdr.slice(0, 4).map((b) => `${b.label} ${b.n}`).join(' · ')}</div>}
                                {findings && findings.activeByFacility.pdn.length > 0 && <div><b>Notifications:</b> {findings.activeByFacility.pdn.slice(0, 4).map((b) => `${b.label} ${b.n}`).join(' · ')}</div>}
                            </Box>
                            <Box tone="red" title="WRONG DATES (DATA QUALITY)">
                                {fint(per.notifNeg)} notifications and {fint(per.reviewNeg)} reviews are dated before the death itself. These need correcting and are not counted as on time.
                                {facNeg('per_notif_neg').length > 0 && <div><b>Notifications:</b> {facNeg('per_notif_neg').slice(0, 4).map((b) => `${b.name} ${b.n}`).join(' · ')}</div>}
                                {facNeg('per_review_neg').length > 0 && <div><b>Reviews:</b> {facNeg('per_review_neg').slice(0, 4).map((b) => `${b.name} ${b.n}`).join(' · ')}</div>}
                            </Box>
                        </div>
                    </div>
                    <p className="note">
                        <b>Where the gaps sit:</b> {fint(ng)} reported perinatal deaths have no completed notification and {fint(rg)} have no completed review.
                        {subGap.length > 1 && ng > 0 ? ` ${subGap.slice(0, 2).map((x) => shortName(ds.units[x.c].name)).join(' and ')} account for ${fint(subGap[0].ng + subGap[1].ng)} of the ${fint(ng)} notification gap (${fmt(pc(subGap[0].ng + subGap[1].ng, ng))}%).` : ''} These are aggregate gaps, not individually identified missing cases.
                    </p>
                    <Findings items={processFindings()} />
                </Section>

                {!scope.mpdsr.reviews ? (
                    <Section id="mp-pcause" title="Review findings">
                        <p className="muted">Your eHMIS account does not have access to the death review programmes (MCH 017, MCH 020).</p>
                    </Section>
                ) : loading ? (
                    <Section id="mp-pcause" title="Review findings">
                        <p className="muted">Loading review forms for {name}: {rf.step || 'starting'}…</p>
                    </Section>
                ) : rf.error ? (
                    <Section id="mp-pcause" title="Review findings">
                        <p className="muted">{rf.error}</p>
                    </Section>
                ) : (
                    <>
                        <Section id="mp-pcause" title={`Perinatal death causes & documentation — ${name}, ${plabel}`} sub="patterns from completed perinatal death reviews">
                            {!PF || PF.n < SMALL ? (
                                <Small n={PF?.n ?? 0} what="perinatal death reviews" />
                            ) : (
                                <>
                                    <div className="mp-grid3">
                                        {PF.types.map((t) => (
                                            <div key={t.type}>
                                                <h4 className="mp-h4 c">
                                                    {typeLabel[t.type] || t.type} (n = {fint(t.n)})
                                                </h4>
                                                {t.n < SMALL ? <Small n={t.n} what="reviews of this type" /> : <CountBars items={t.causes.slice(0, 8)} N={t.n} color={typeColor[t.type] || '#2e5fa8'} aria={t.type} />}
                                            </div>
                                        ))}
                                    </div>
                                    {PF.typeNotRecorded > 0 && <p className="note">{fint(PF.typeNotRecorded)} completed reviews have no type of death recorded and are not in the three charts.</p>}
                                    <div className="mp-grid3">
                                        <div>
                                            <h4 className="mp-h4 c">What is written under "Other" ({fint(PF.otherEntries)} entries)</h4>
                                            <div className="mp-box mp-grey">
                                                {fint(PF.otherEntries)} reviews record a cause as free text under "Other". Grouping that text into themes (for example hypoxia, placental problems, cord complications) needs the MPDSR committee's approved coding rules (OD-31). The dashboard does not read the text.
                                            </div>
                                        </div>
                                        <div>
                                            <h4 className="mp-h4 c">Reviews with no probable cause recorded</h4>
                                            <LineChart pers={PF.quarters.map((q) => ({ label: q.label, short: q.label, months: [] }))} series={[{ name: 'No probable cause (%)', vals: PF.quarters.map((q) => pc(q.noCause, q.n)) }]} selected={[]} unit="%" aria="No probable cause by quarter" w={420} h={230} />
                                        </div>
                                        <div>
                                            <h4 className="mp-h4 c">Cause documentation by facility (≥{facMin} completed reviews)</h4>
                                            <table className="mini-tbl mp-fac">
                                                <thead>
                                                    <tr>
                                                        <th>Facility</th>
                                                        <th>Reviews</th>
                                                        <th>'Other'</th>
                                                        <th>No cause</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {PF.facilities.filter((f) => f.n >= facMin).slice(0, 12).map((f) => (
                                                        <tr key={f.name}>
                                                            <td>{f.name}</td>
                                                            <td>{fint(f.n)}</td>
                                                            <td className={(pc(f.other, f.n) ?? 0) >= 40 ? 'hl' : ''}>{fmt(pc(f.other, f.n))}%</td>
                                                            <td className={(pc(f.noCause, f.n) ?? 0) >= 40 ? 'hl' : ''}>{fmt(pc(f.noCause, f.n))}%</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                            <p className="note">Highlighted: 40% or more.</p>
                                        </div>
                                    </div>
                                    <Findings items={perinatalCauseFindings(PF, name, facMin)} />
                                </>
                            )}
                        </Section>

                        <Section id="mp-maternal" title={`Maternal death MPDSR deep dive — ${name}, ${plabel}`}>
                            <div className="mp-grid">
                                <div>
                                    <h4 className="mp-h4 c">Maternal MPDSR process performance</h4>
                                    <CountBars
                                        items={[
                                            { label: 'Notification coverage', n: mat.notified },
                                            { label: 'Notified on time', n: mat.notifOnTime },
                                            { label: 'Completed review', n: mat.reviewed },
                                            { label: 'Reviewed within 7 days', n: mat.reviewOnTime },
                                        ]}
                                        N={mat.reported}
                                        max={100}
                                        labelW={190}
                                        aria="Maternal process"
                                    />
                                    <p className="note">
                                        {fint(mat.reported)} reported maternal deaths | {fint(mat.notified)} notification records | {fint(mat.reviewed)} completed reviews | {fint(mat.reviewActive)} active reviews (not completed)
                                        {findings?.activeByFacility.mdr.length ? `: ${findings.activeByFacility.mdr.slice(0, 3).map((b) => `${b.label} ${b.n}`).join(', ')}` : ''}.
                                        {mat.notifUnk > 0 && ` ${fint(mat.notifUnk)} notification records had incomplete or badly formatted death dates, so their timing could not be judged.`}
                                        {mat.reviewUnk > 0 && ` ${fint(mat.reviewUnk)} reviews could not be linked to a death-certificate date.`}
                                    </p>
                                </div>
                                <div>
                                    <h4 className="mp-h4 c">Structured cause mentions{MF ? ` — completed maternal death reviews (n = ${fint(MF.n)})` : ''}</h4>
                                    {!MF || MF.n < SMALL ? <Small n={MF?.n ?? 0} what="maternal death reviews" /> : <CountBars items={MF.groups} N={MF.n} color="#2e5fa8" labelW={250} aria="Maternal cause groups" />}
                                    {MF && MF.n >= SMALL && <p className="note">% of the {fint(MF.n)} completed reviews — cause mentions, which may overlap.</p>}
                                </div>
                            </div>
                            {MF && MF.n >= SMALL && (
                                <>
                                    <div className="mp-grid3">
                                        <div>
                                            <h4 className="mp-h4 c">Documented delay factors</h4>
                                            <CountBars items={MF.delays.filter((d) => d.label === 'Delay before seeking care' || d.label === 'Delay reaching a health facility')} N={MF.n} color="#c8621a" labelW={210} aria="Delays" />
                                        </div>
                                        <div>
                                            <h4 className="mp-h4 c">Facility stay before death (n = {fint(MF.n - MF.stay.unknown)})</h4>
                                            <CountBars items={[{ label: 'Under 24 hours', n: MF.stay.lt24 }, { label: '24 to <48 hours', n: MF.stay.h24_48 }, { label: '48 hours or more', n: MF.stay.ge48 }]} N={MF.n - MF.stay.unknown} color="#8fb0e0" labelW={150} aria="Facility stay" />
                                        </div>
                                        <div className="mp-box mp-grey mp-doc">
                                            <div className="mp-box-h">CAUSE DOCUMENTATION QUALITY</div>
                                            <span className="mp-big">
                                                {fint(MF.documented)} of {fint(MF.n)} completed reviews ({fmt(pc(MF.documented, MF.n))}%) had at least one structured cause category; {fint(MF.n - MF.documented)} ({fmt(pc(MF.n - MF.documented, MF.n))}%) had none.
                                            </span>
                                            {MF.facilities.filter((f) => f.none > 0).length > 0 && <>By facility: {MF.facilities.filter((f) => f.none > 0).slice(0, 4).map((f) => `${f.name} ${f.none} of ${f.n}`).join(', ')}.</>}
                                        </div>
                                    </div>
                                    <div className="mp-grid">
                                        <div>
                                            <h4 className="mp-h4 c">All avoidable factors recorded</h4>
                                            <CountBars items={MF.delays} N={MF.n} color="#a0522d" labelW={300} aria="All avoidable factors" />
                                            <p className="note">
                                                Delay 1 (deciding to seek care) {fint(MF.delayAny[0])} · Delay 2 (reaching care) {fint(MF.delayAny[1])} · Delay 3 (receiving adequate care — inferred from the facility factors) {fint(MF.delayAny[2])} reviews. By level: community {fint(MF.levels.community)}, health system {fint(MF.levels.system)}, health worker {fint(MF.levels.worker)}.
                                            </p>
                                        </div>
                                        <div>
                                            <h4 className="mp-h4 c">Causes as ticked on the form</h4>
                                            <CountBars items={MF.causes.slice(0, 12)} N={MF.n} color="#5b7fbf" labelW={300} aria="Detailed causes" />
                                        </div>
                                    </div>
                                    <Findings items={maternalFindings(MF, mat, name)} />
                                </>
                            )}
                        </Section>

                        <Section id="mp-more" title="More from the review forms" sub="structured answers; share of completed reviews where the field is recorded">
                            {!PF || PF.n < SMALL ? (
                                <Small n={PF?.n ?? 0} what="reviews" />
                            ) : (
                                <div className="mp-grid3">
                                    <div>
                                        <h4 className="mp-h4 c">Birth weight (perinatal reviews)</h4>
                                        <CountBars items={PF.weight} N={PF.n} color="#2e5fa8" labelW={140} aria="Birth weight" />
                                    </div>
                                    <div>
                                        <h4 className="mp-h4 c">Gestational age (weeks of amenorrhoea)</h4>
                                        <CountBars items={PF.gestation} N={PF.n} color="#2e5fa8" labelW={140} aria="Gestation" />
                                    </div>
                                    <div className="mp-facts">
                                        <h4 className="mp-h4 c">Care around birth</h4>
                                        <Fact label="Fresh stillbirths with fetal heart present on admission" a={PF.freshSB.fhPresent} b={PF.freshSB.fhPresent + PF.freshSB.fhAbsent} note={`${fint(PF.freshSB.fhUnknown)} not recorded; a heartbeat on arrival means the baby died during labour in the facility`} />
                                        <Fact label="Neonatal deaths: resuscitation done" a={PF.neonatal.resus} b={PF.neonatal.resusRecorded} />
                                        <Fact label="Neonatal deaths: Apgar below 7 at 5 minutes" a={PF.neonatal.apgarLow} b={PF.neonatal.apgarRecorded} />
                                        <Fact label="Mother attended ANC" a={PF.anc.attended} b={PF.anc.recorded} />
                                        <Fact label="Four or more ANC visits" a={PF.anc.visits4} b={PF.anc.visitsRecorded} />
                                    </div>
                                    <div>
                                        <h4 className="mp-h4 c">Partograph used (perinatal reviews)</h4>
                                        <CountBars items={PF.partograph} N={PF.n} color="#1f7a4a" labelW={140} aria="Partograph" />
                                    </div>
                                    <div>
                                        <h4 className="mp-h4 c">Known conditions in this pregnancy</h4>
                                        {PF.knownConditions.length ? <CountBars items={PF.knownConditions} N={PF.n} color="#1f7a4a" labelW={210} aria="Known conditions" /> : <p className="muted">None ticked.</p>}
                                    </div>
                                    {MF && MF.n >= SMALL && (
                                        <div className="mp-facts">
                                            <h4 className="mp-h4 c">Maternal deaths: pathway and the woman</h4>
                                            <Fact label="Referred from another facility" a={MF.referred} b={MF.n} of="reviews" />
                                            <Fact label="Dead on arrival" a={MF.deadOnArrival} b={MF.n} of="reviews" />
                                            <Fact label="Unconscious on admission" a={MF.unconscious} b={MF.n} of="reviews" />
                                            <Fact label="Four or more ANC visits" a={MF.ancVisits4} b={MF.ancVisitsRecorded} />
                                            <p className="note">Age: {MF.age.map((x) => `${x.label} ${fint(x.n)}`).join(' · ')}</p>
                                        </div>
                                    )}
                                </div>
                            )}
                            {PF && (() => {
                                const missing = [!PF.neonatal.apgarRecorded && 'Apgar score at 5 minutes', !PF.neonatal.resusRecorded && 'resuscitation', !PF.anc.visitsRecorded && 'number of ANC visits (perinatal)', MF && !MF.ancVisitsRecorded && 'number of ANC visits (maternal)'].filter(Boolean)
                                return missing.length ? <p className="note"><b>Not captured in this selection</b> (field present on the form but never filled in): {missing.join(', ')}.</p> : null
                            })()}
                            <p className="note">Completed reviews only; draft and active reviews are excluded. Free text (names, "specify" and comment boxes) is never read. Charts are suppressed below {SMALL} reviews (threshold to be confirmed by the MPDSR committee, OD-36).</p>
                        </Section>
                    </>
                )}
            </section>
        </div>
    )
}

export function perinatalCauseFindings(PF: NonNullable<ReviewFindings['perinatal']>, name: string, facMin: number): string[] {
    const out: string[] = []
    const q = PF.quarters.filter((x) => x.n >= SMALL)
    if (q.length > 1) {
        const a = pc(q[0].noCause, q[0].n)!
        const b = pc(q[q.length - 1].noCause, q[q.length - 1].n)!
        out.push(`**Cause documentation is getting ${b > a ? 'worse' : b < a ? 'better' : 'no better'}.** Reviews with no probable cause recorded ${b > a ? 'rose' : b < a ? 'fell' : 'stayed'} from ${fmt(a)}% in ${q[0].label} to ${fmt(b)}% in ${q[q.length - 1].label}.`)
    }
    const sb = PF.types.filter((t) => /still/i.test(t.type) && t.n >= SMALL)
    if (sb.length) {
        const parts = sb.map((t) => {
            const o = t.causes.find((c) => c.label.startsWith('Other'))
            const u = t.causes.find((c) => c.label === 'Unknown')
            return `${/fresh/i.test(t.type) ? 'fresh' : 'macerated'} stillbirths: "Other" ${fmt(pc(o?.n || 0, t.n))}%, "Unknown" ${fmt(pc(u?.n || 0, t.n))}%`
        })
        out.push(`**"Other" and "Unknown" are used often** — ${parts.join('; ')}. Reviews should select a structured cause wherever possible.`)
    }
    const neo = PF.types.find((t) => /neonatal/i.test(t.type))
    if (neo && neo.n >= SMALL && neo.causes[0]) out.push(`**Leading recorded cause of neonatal death in ${name}: ${neo.causes[0].label.toLowerCase()}** (${fint(neo.causes[0].n)} of ${fint(neo.n)}, ${fmt(pc(neo.causes[0].n, neo.n))}%)${neo.causes[1] ? `, then ${neo.causes[1].label.toLowerCase()} (${fmt(pc(neo.causes[1].n, neo.n))}%)` : ''}.`)
    const big = PF.facilities.filter((f) => f.n >= facMin)
    const worst = big.slice().sort((a, b) => b.noCause / b.n - a.noCause / a.n)[0]
    const other = big.slice().sort((a, b) => b.other / b.n - a.other / a.n)[0]
    if (worst && (pc(worst.noCause, worst.n) ?? 0) >= 40)
        out.push(`**Facilities needing follow-up:** ${worst.name} recorded no probable cause in ${fint(worst.noCause)} of ${fint(worst.n)} completed reviews${other && other.name !== worst.name && (pc(other.other, other.n) ?? 0) >= 40 ? `; ${other.name} used "Other" in ${fint(other.other)} of ${fint(other.n)}` : ''}. They should review how cause is coded.`)
    return out
}

export function maternalFindings(MF: NonNullable<ReviewFindings['maternal']>, mat: ProcessRow, name: string): string[] {
    const out: string[] = []
    const top = MF.groups.filter((g) => g.label !== 'Unknown').slice(0, 3)
    if (top.length) out.push(`**The clinical pattern in ${name}:** ${top.map((g) => `${g.label.toLowerCase()} (${fint(g.n)} reviews, ${fmt(pc(g.n, MF.n))}%)`).join(', ')} were the most frequently recorded structured cause groups.`)
    out.push(`**Delays were commonly recorded:** at least one of the two delay factors was documented in ${fint(MF.anyDelay12)} of ${fint(MF.n)} completed reviews (${fmt(pc(MF.anyDelay12, MF.n))}%). Of women with a recorded stay, ${fmt(pc(MF.stay.lt24, MF.n - MF.stay.unknown))}% died within 24 hours of arrival.`)
    const parts: string[] = []
    if (MF.n - MF.documented) parts.push(`${fint(MF.n - MF.documented)} of ${fint(MF.n)} completed reviews had no structured cause selected`)
    if (mat.reviewActive) parts.push(`${fint(mat.reviewActive)} maternal death review${mat.reviewActive === 1 ? ' is' : 's are'} still active and not completed`)
    if (parts.length) out.push(`**Data quality still limits learning:** ${parts.join(', and ')}.`)
    return out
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
