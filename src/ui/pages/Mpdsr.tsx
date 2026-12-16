// MPDSR deep dive. Order: outcomes (rates) -> notification & review -> perinatal process -> perinatal review findings
// (causes; baby & birth; care in labour & at birth; avoidable factors; the mother) -> maternal review findings (causes;
// timing & pathway; care received; avoidable factors; the woman) -> review quality & data completeness.
// Which form fields are analysed was decided from a national field-by-field completeness audit of both forms (E35).
// Definitions (validated against the deck, E33/E34): % notified / % reviewed = completed events / reported deaths (HMIS 105);
// % on time = events on time / reported deaths (notification <=1 calendar day after death; review <=7 days after the
// death-certificate date of death). Unknown and impossible dates are shown separately and never counted as on time.
import { useDataEngine } from '@dhis2/app-runtime'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { mband, r1 } from '../../engine/engine'
import { mlab } from '../../engine/periods'
import type { Period } from '../../engine/types'
import { lastReviewFindings, loadReviewFindings, NR, type ReviewFindings } from '../../data/reviews'
import { CountBars, DataTable, Donut, GroupedBars, LineChart, LoadRing, TYPE_LABEL, XTable } from '../charts'
import { AiList } from '../../ai/AiList'
import { DeckTable, Empty, UnitCell } from '../common'
import { clsName, fint, fmt, shortName } from '../format'
import { PngButton } from '../Layout'
import { useStore } from '../store'
import { Illu } from './Overview'
import { useTip } from '../Tip'
import { mpdsrUnit,
    avoidFindings, avoidRows, causeXTab, maternalCareFindings, maternalCauseFindings, maternalCauseRows, maternalTimingFindings, ofTxt, perinatalBabyFindings,
    mpdsrQuarters, okN, perinatalCareFindings, perinatalCauseFindings, perinatalMotherFindings, poolFacilities, qualityFindings, reviewShareCells, reviewStatistic, SMALL_N, suppressSmall, totals } from '../mpdsrAnalysis'

export { perinatalCauseFindings, maternalFindings } from '../mpdsrAnalysis'
export const SMALL = SMALL_N // fewer completed reviews than this: figures are withheld (OD-36 proposal)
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
    /** false when the timeliness metric could not be computed (shown as "not available", never 0%) */
    notifTimed: boolean
    reviewTimed: boolean
    /** false when the programme could not be read (no access or failed load): shown as "not available", never 0 */
    notifLoaded: boolean
    reviewLoaded: boolean
}
/** Availability for MPDSR process rows in a period: programme flags plus 'agg' when the HMIS 105 batch failed to load. */
export const unavFor = (eng: { gapIn: (s: 'agg' | 'epi' | 'rep', p: Period) => boolean }, ds: { mpdsrUnavailable?: string[] }, per: Period) => [...(ds.mpdsrUnavailable || []), ...(eng.gapIn('agg', per) ? ['agg'] : [])]
export function processRow(s: Record<string, number>, mp: Record<string, number>, kind: 'per' | 'mat', unavailable: string[] = []): ProcessRow {
    const [n, r] = kind === 'per' ? ['pdn', 'pdr'] : ['mdn', 'mdr']
    const g = (k: string) => mp[k] || 0
    // a failed HMIS 105 batch: reported deaths are unknown (NaN shows as "—"), so no rate can be formed
    const gap = unavailable.includes('agg')
    if (gap) unavailable = [...unavailable, n, r]
    return {
        reported: gap ? NaN : kind === 'per' ? (s.fsb || 0) + (s.msb || 0) + (s.nd || 0) : s.md || 0,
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
        notifLoaded: !unavailable.includes(n),
        reviewLoaded: !unavailable.includes(r),
        notifTimed: !unavailable.includes(n) && !unavailable.includes(kind + '_notif'),
        reviewTimed: !unavailable.includes(r) && !unavailable.includes(kind + '_review'),
    }
}
export const pcts = (p: ProcessRow) => ({
    notified: p.notifLoaded ? pc(p.notified, p.reported) : null,
    notifOnTime: p.notifTimed ? pc(p.notifOnTime, p.reported) : null,
    reviewed: p.reviewLoaded ? pc(p.reviewed, p.reported) : null,
    reviewOnTime: p.reviewTimed ? pc(p.reviewOnTime, p.reported) : null,
})

function Section({ id, title, sub, children }: { id: string; title: string; sub?: string; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)
    return (
        <div className="cmp-card mp-sec" id={id} ref={ref}>
            <h3 className="cmp-h">
                <span>
                    {title}
                    {sub && <span className="muted" style={{ fontWeight: 400, fontSize: 13.5 }}> · {sub}</span>}
                </span>
                <PngButton target={ref} name={title} />
            </h3>
            {children}
        </div>
    )
}
/** A numbered sub-section with a plain statement of what it shows and its denominator. */
function Sub({ title, shows, denom, children }: { title: string; shows: ReactNode; denom?: ReactNode; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)
    return (
        <div className="mp-sub" ref={ref}>
            <h4 className="cmp-h" style={{ fontSize: 16, marginBottom: 4 }}>
                <span>{title}</span>
                <PngButton target={ref} name={title} />
            </h4>
            {children}
        </div>
    )
}
function Findings({ items: all }: { items: string[] }) {
    const { ds, st, CUR } = useStore()
    const items = suppressSmall(all) // no statement on fewer than 5 deaths
    if (!items.length) return null
    const mu = mpdsrUnit(ds, st.unit) // the unit these findings describe (a facility's district when its counts are unavailable)
    return (
        <div className="cmp-find" style={{ fontSize: 14 }}>
            <div className="cmp-fh">Key findings</div>
            <AiList items={items} unit={ds.units[mu]?.name || ''} period={CUR.label} local={ds.units[mu]?.level === 6} />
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
        {n === 0 ? `No completed ${what} in this unit and period.` : `Fewer than ${SMALL} completed ${what} — not shown, to protect confidentiality. Select a larger area or a longer period.`}
    </p>
)
function Stat({ v, l, s, tone }: { v: string; l: string; s?: string; tone?: 'good' | 'warn' | 'bad' }) {
    const small = v === SMALLTXT // withheld: the counts behind it are not shown either
    return (
        <div className={`mp-stat ${small ? '' : tone || ''}`}>
            <div className="v">{small ? '—' : v}</div>
            <div className="l">{l}</div>
            {small ? <div className="s">fewer than 5 records — withheld</div> : s && <div className="s">{s}</div>}
        </div>
    )
}
const shareColumns = (count: number, recorded: number) => {
    const [n, d, value] = reviewShareCells(count, recorded)
    return [n, d, value == null ? null : fmt(value) + '%']
}
const SMALLTXT = 'fewer than ' + SMALL_N
const pctS = (a: number, b: number) => (b > 0 && b < SMALL_N ? SMALLTXT : b ? `${fmt(pc(a, b))}%` : '—')
const tone = (p: number | null, good: number, bad: number, lowerBetter = false): 'good' | 'warn' | 'bad' | undefined => (p == null ? undefined : lowerBetter ? (p <= good ? 'good' : p >= bad ? 'bad' : 'warn') : p >= good ? 'good' : p <= bad ? 'bad' : 'warn')

export function MpdsrPage() {
    const S = useStore()
    const { eng, ds, st, CUR, M, P, scope, rowsFor } = S
    const dataEngine = useDataEngine()
    const tip = useTip()
    const self = mpdsrUnit(ds, st.unit)
    const isFacility = ds.units[self].level === 6
    const ous = self === '__mine__' ? ds.units[self].children : [self]
    const firstM = CUR.months[0] || M[0]
    const lastM = CUR.months[CUR.months.length - 1] || M[M.length - 1]
    const start = `${firstM.slice(0, 4)}-${firstM.slice(4)}-01`
    const end = new Date(Date.UTC(+lastM.slice(0, 4), +lastM.slice(4), 0)).toISOString().slice(0, 10)
    const key = `${ous.join(',')}|${start}|${end}`
    const [rf, setRf] = useState<{ key: string; data?: ReviewFindings; step?: string; pct?: number; error?: string }>({ key: '' })
    const [facSort, setFacSort] = useState<'n' | 'noCause' | 'other' | 'actions'>('n')
    const hasAny = scope.mpdsr.notifications || scope.mpdsr.reviews
    useEffect(() => {
        if (!hasAny) return
        const ac = new AbortController()
        setRf({ key, step: 'Starting', pct: 0 })
        loadReviewFindings(dataEngine as any, ous, start, end, { per: scope.mpdsr.programs?.pdr ?? scope.mpdsr.reviews, mat: scope.mpdsr.programs?.mdr ?? scope.mpdsr.reviews }, (s, pct) => setRf((x) => (x.key === key ? { ...x, step: s, pct: pct ?? x.pct } : x)), ac.signal)
            .then((data) => {
                if (ac.signal.aborted) return // a newer selection has started: never overwrite its state or the export cache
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
    const reconDistrict = ds.units[st.unit].level === 6 ? ds.units[st.unit].parent! : null
    const recon = reconDistrict ? ds.mpdsrRecon?.[reconDistrict] : undefined
    const aboveTot = (recon || []).filter((r) => /_com$/.test(r.metric)).reduce((a, r) => a + r.aboveFacility, 0)
    const plabel = CUR.label.split(' (')[0]
    const rows = ds.units[self].children.length ? [...ds.units[self].children, self] : rowsFor(self).filter((r) => r === self || ds.units[r].level <= 3)
    const findings = rf.key === key ? rf.data : undefined
    const prow = (u: string, kind: 'per' | 'mat', months = CUR.months) => {
        const pp = { label: '', months }
        const a = eng.agg(u, pp)
        return processRow(a.s, a.mp, kind, unavFor(eng, ds, pp))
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
                            <th className="cu">{ds.units[self].level === 1 ? 'Region' : isFacility ? 'Unit' : 'District / city'}</th>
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
                            const fac = isFacility && u === self // facility row: counts 1-4 and rates on fewer than 5 deaths withheld
                            const q0 = pcts(p)
                            const q = fac && p.reported > 0 && p.reported < SMALL ? { notified: null, notifOnTime: null, reviewed: null, reviewOnTime: null } : q0
                            const n = (x: number) => (fac ? cnt(x) : fint(x))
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
                                    <td>{n(p.reported)}</td>
                                    <td>
                                        {p.notifLoaded ? n(p.notified) : '—'}
                                        {p.notifActive ? <span className="prev">+{n(p.notifActive)} active</span> : null}
                                    </td>
                                    {cell(q.notified, 'Completed notifications ÷ reported deaths')}
                                    {cell(q.notifOnTime, 'Notified on the day of death or the next day ÷ reported deaths', <><br />{n(p.notifOnTime)} on time · {n(p.notifUsable)} with usable dates · {n(p.notifUnk)} no death date · {n(p.notifNeg)} dated before death</>)}
                                    <td>
                                        {p.reviewLoaded ? n(p.reviewed) : '—'}
                                        {p.reviewActive ? <span className="prev">+{n(p.reviewActive)} active</span> : null}
                                    </td>
                                    {cell(q.reviewed, 'Completed reviews ÷ reported deaths')}
                                    {cell(q.reviewOnTime, 'Reviewed within 7 days of the death-certificate date of death ÷ reported deaths', <><br />{n(p.reviewOnTime)} on time · {n(p.reviewUsable)} with usable dates · {n(p.reviewUnk)} no death date · {n(p.reviewNeg)} dated before death</>)}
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
        const part = (v: number | null, what: string) => (v == null ? `${what}: not available` : `${fmt(v)}% ${what}`)
        const timed = [q.notifOnTime, q.reviewOnTime].filter((x): x is number => x != null)
        const out = [`**${kind === 'per' ? 'Perinatal' : 'Maternal'} MPDSR in ${name}:** ${part(q.notified, 'notified')}, ${part(q.reviewed, 'reviewed')}; ${part(q.notifOnTime, 'notified on time')}, ${part(q.reviewOnTime, 'reviewed on time')} (target ${kind === 'per' ? '≥90%' : '100%'}).${timed.length && timed.some((x) => x < tgt) ? ' Timeliness is the main gap.' : ''}`]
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
    const quarters = mpdsrQuarters(M, P, CUR)
    const qRows = quarters.map((p) => prow(self, 'per', p.months))
    const qProc = qRows.map(pcts)
    const peak = CUR.months.map((m) => ({ m, p: prow(self, 'per', [m]) })).sort((a, b) => b.p.reported - a.p.reported)[0]
    const leafSet = new Set(eng.leaves(self))
    const facNeg = (metric: string) => {
        const idx = new Set(CUR.months.map((m) => M.indexOf(m)))
        const out: { name: string; n: number }[] = []
        for (const [f, rec] of Object.entries(ds.mpdsrFac || {})) {
            const d = ds.facDistrict?.[f]
            if (isFacility ? f !== self : !d || !leafSet.has(d)) continue // only facilities inside the selected unit (or the facility itself)
            const arr = rec[metric]
            if (!arr) continue
            const n = arr.reduce((a, v, i) => a + (idx.has(i) ? v : 0), 0)
            if (n) out.push({ name: ds.facNames?.[f] || f, n })
        }
        return out.sort((a, b) => b.n - a.n)
    }
    const subGap = ds.units[self].children.map((c) => ({ c, ng: Math.max(0, prow(c, 'per').reported - prow(c, 'per').notified) })).sort((a, b) => b.ng - a.ng)
    // gaps only for measures that could be read (an unreadable programme is "not available", never a gap)
    const ng = per.notifLoaded ? Math.max(0, per.reported - per.notified) : null
    const rg = per.reviewLoaded ? Math.max(0, per.reported - per.reviewed) : null
    const processFindings = (): string[] => {
        const out: string[] = []
        const okQ = qProc.map((q, i) => ({ q, l: quarters[i].short })).filter((x) => x.q.notified != null)
        if (okQ.length > 1) {
            const lo = okQ.slice().sort((a, b) => a.q.notified! - b.q.notified!)[0]
            const hi = okQ.slice().sort((a, b) => b.q.notified! - a.q.notified!)[0]
            const reached = okQ.filter((x) => (x.q.notified ?? 0) >= 90)
            const rt = okQ.filter((x) => x.q.reviewOnTime != null)
            const timely = !rt.length ? ' Timely review: not available.' : ` Timely review stayed ${rt.every((x) => x.q.reviewOnTime! < 90) ? 'below 90% in every quarter' : 'at or above 90% in some quarters'}${rt.length < okQ.length ? ' with data' : ''}.`
            out.push(`**Notification ranged from ${fmt(lo.q.notified)}% (${lo.l}) to ${fmt(hi.q.notified)}% (${hi.l}).** ${reached.length ? `It reached the 90% target in ${reached.map((x) => x.l).join(', ')}.` : 'No quarter reached the 90% target.'}${timely}`)
        }
        const top = findings?.activeByFacility.pdr.slice(0, 2) || []
        if (per.reviewActive) out.push(`**Uncompleted records:** ${fint(per.reviewActive)} perinatal review events and ${fint(per.notifActive)} notifications are still active.${top.length ? ` ${top.map((b) => `${b.label} holds ${b.n}`).join('; ')}.` : ''}`)
        if (per.notifNeg || per.reviewNeg) out.push(`**Dates need cleaning:** ${fint(per.notifNeg)} notification records and ${fint(per.reviewNeg)} review records are dated before the death.`)
        return out
    }

    const PF = findings?.perinatal
    const MF = findings?.maternal
    const loading = !findings && !rf.error
    const typeColor: Record<string, string> = { 'Neonatal Death': '#2e5fa8', 'Fresh Still Birth': '#d9822b', 'Macerated still Birth': '#2f8f5b', 'Type not recorded': '#9aa8b6' }
    const facMin = ds.units[self].level <= 2 ? 30 : 10
    const okP = !!PF && PF.n >= SMALL
    const okM = !!MF && MF.n >= SMALL
    // review forms are separate programmes: each section says when the account cannot read its own form
    const accP = scope.mpdsr.programs?.pdr ?? scope.mpdsr.reviews
    const accM = scope.mpdsr.programs?.mdr ?? scope.mpdsr.reviews
    const reviewsGate = (id: string, title: string, acc: boolean, form: string) =>
        !acc ? (
            <Section id={id} title={title}>
                <p className="muted">Your eHMIS account does not have access to the {form}. Its findings are not shown (this is not a count of zero).</p>
            </Section>
        ) : !scope.mpdsr.reviews ? (
            <Section id={id} title={title}>
                <p className="muted">Your eHMIS account does not have access to the death review programmes (MCH 017, MCH 020).</p>
            </Section>
        ) : loading ? (
            <Section id={id} title={title}>
                <LoadRing pct={rf.pct ?? 0} label={`Loading the death review forms for ${name}: ${(rf.step || 'starting').toLowerCase()}…`} />
            </Section>
        ) : rf.error ? (
            <Section id={id} title={title}>
                <p className="muted">{rf.error}</p>
            </Section>
        ) : null
    const gateP = reviewsGate('mp-pcause', 'Perinatal death review findings', accP, 'perinatal death review form (MCH 017)')
    const gateM = reviewsGate('mp-maternal', 'Maternal death review findings', accM, 'maternal death review form (MCH 020)')
    const unavM = ds.mpdsrUnavailable || []
    // ---------- headline KPI cards (replace the section buttons; each card jumps to its section) ----------
    const sc = eng.scorecard(self, CUR)
    const qPer = pcts(per)
    const qMat = pcts(mat)
    const band = (t: 'good' | 'warn' | 'bad' | undefined) => (t === 'good' ? 'G' : t === 'warn' ? 'Y' : t === 'bad' ? 'R' : 'N')
    const jump = (id: string) => (e: React.MouseEvent) => {
        e.preventDefault()
        document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    }
    type Card = { id: string; ic: string; k: string; v: string; unit?: string; d: string; c: string }
    // confidentiality: at facility level any count from 1 to 4 is withheld everywhere on this page (cards, list, tables)
    const cnt = (n: number) => (isFacility && n > 0 && n < SMALL ? `fewer than ${SMALL}` : fint(n))
    const smallDen = (n: number) => n > 0 && n < SMALL
    const timingCard = (q: number | null, p: ProcessRow, num: number, kind: 'per' | 'mat', acc: boolean, what: string): Pick<Card, 'v' | 'd' | 'c'> =>
        !acc || q == null
            ? { v: '—', d: `${what} timing not available for this account or period`, c: 'N' }
            : smallDen(p.reported)
              ? { v: '—', d: `fewer than ${SMALL} reported deaths — withheld`, c: 'N' }
              : isFacility && smallDen(num)
                ? { v: '—', d: `fewer than ${SMALL} deaths ${what === 'review' ? 'reviewed' : 'notified'} on time — withheld (a rate would reveal the count)`, c: 'N' }
              : ({ v: fmt(q), unit: '%', d: `target ${kind === 'per' ? '≥90%' : '100%'} · ${cnt(num)} of ${cnt(p.reported)} reported deaths`, c: mband(q, kind) } as any)
    const fromForms = (acc: boolean, num: number, den: number, what: string, t?: 'good' | 'warn' | 'bad'): Pick<Card, 'v' | 'd' | 'c'> =>
        !acc ? { v: '—', d: 'review form not available for this account', c: 'N' }
        : rf.key === key && rf.error ? { v: '—', d: 'the review forms could not be loaded — not a small-number withholding', c: 'N' }
        : loading ? { v: '…', d: 'loading the review forms', c: 'N' }
        : !okN(den) ? { v: '—', d: `fewer than ${SMALL} ${what} — withheld`, c: 'N' }
        : isFacility && smallDen(num) ? { v: '—', d: `fewer than ${SMALL} cases among ${fint(den)} ${what} — withheld (a rate would reveal the count)`, c: 'N' }
        : ({ v: fmt(pc(num, den)), unit: '%', d: `${cnt(num)} of ${cnt(den)} ${what}`, c: band(t) } as any)
    const neoN = (label: string) => PF?.neoAge.find((b) => b.label.startsWith(label))?.n || 0
    const neo24 = neoN('Within 24 hours')
    const neoDen = neo24 + neoN('1–6 days') + neoN('7–27 days')
    const fhDen = PF ? PF.freshSB.fhPresent + PF.freshSB.fhAbsent : 0
    const noCause = PF ? PF.types.reduce((a, t) => a + t.noCause, 0) : 0
    const stayDen = MF ? MF.n - MF.stay.unknown : 0
    const accPN = scope.mpdsr.programs?.pdn ?? scope.mpdsr.notifications
    const accMN = scope.mpdsr.programs?.mdn ?? scope.mpdsr.notifications
    const cards: Card[] = [
        { id: 'mp-outcomes', ic: 'newborn', k: 'Perinatal mortality rate', v: sc?.pmr[0] == null ? '—' : fmt(sc.pmr[0]), unit: '/1,000', d: `${eng.targetOf('pmr').label || 'per 1,000 deliveries'} · ${cnt(per.reported)} perinatal deaths, per 1,000 deliveries`, c: sc?.pmr[1] || 'N' },
        { id: 'mp-outcomes', ic: 'motherbaby', k: 'Maternal mortality ratio', v: sc?.mmr[0] == null ? '—' : fmt(sc.mmr[0]), unit: '/100,000', d: `${eng.targetOf('mmr').label || 'per 100,000 live births'} · ${cnt(mat.reported)} maternal deaths reported`, c: sc?.mmr[1] || 'N' },
        { id: 'mp-table', ic: 'clipboard', k: 'Perinatal deaths reviewed ≤7 days', ...timingCard(qPer.reviewOnTime, per, per.reviewOnTime, 'per', accP, 'review') },
        { id: 'mp-table', ic: 'clipboard', k: 'Maternal deaths reviewed ≤7 days', ...timingCard(qMat.reviewOnTime, mat, mat.reviewOnTime, 'mat', accM, 'review') },
        { id: 'mp-pcare', ic: 'newborn', k: 'Fresh stillbirths alive on admission', ...fromForms(accP, PF?.freshSB.fhPresent || 0, fhDen, 'with the heartbeat recorded') },
        { id: 'mp-pcause', ic: 'clipboard', k: 'Perinatal reviews with no cause recorded', ...fromForms(accP, noCause, PF?.n || 0, 'completed reviews') },
        { id: 'mp-mtiming', ic: 'facility', k: 'Maternal deaths within 24 h of arrival', ...fromForms(accM, MF?.stay.lt24 || 0, stayDen, 'with the stay recorded') },
        { id: 'mp-mcare', ic: 'theatre', k: 'Haemorrhage deaths transfused', ...fromForms(accM, MF?.targeted.haemTransfused || 0, MF?.targeted.haem || 0, 'haemorrhage deaths', MF && okN(MF.targeted.haem) ? tone(pc(MF.targeted.haemTransfused, MF.targeted.haem), 80, 50) : undefined) },
        // the forms record dates, not times: "by the next day" = notified on the day of death or the following calendar day
        { id: 'mp-table', ic: 'clipboard', k: 'Perinatal deaths notified by the next day', ...timingCard(qPer.notifOnTime, per, per.notifOnTime, 'per', accPN, 'notification') },
        { id: 'mp-table', ic: 'clipboard', k: 'Maternal deaths notified by the next day', ...timingCard(qMat.notifOnTime, mat, mat.notifOnTime, 'mat', accMN, 'notification') },
        { id: 'mp-pbaby', ic: 'newborn', k: 'Neonatal deaths in the first 24 h of life', ...fromForms(accP, neo24, neoDen, 'with a valid age at death (under 28 days, not recorded as 0)') },
        { id: 'mp-mavoid', ic: 'facility', k: 'Maternal deaths with a facility delay (delay 3)', ...fromForms(accM, MF?.delayAny[2] || 0, MF?.n || 0, 'completed reviews') },
    ]
    // issues that need attention: aggregate differences, worded as such (HMIS deaths and MPDSR records are separate systems);
    // any statement built on fewer than 5 deaths or records is withheld, and at facility level so is any count below 5
    const attention: { id: string; text: string }[] = []
    const shown = (num: number) => !(isFacility && smallDen(num)) // at facility level a rate built on 1-4 cases would reveal the count
    const gap = (reported: number, done: number) => (reported >= SMALL && reported - done > 0 && !(isFacility && reported - done < SMALL) ? reported - done : 0)
    const gPN = per.notifLoaded ? gap(per.reported, per.notified) : 0
    const gMN = mat.notifLoaded ? gap(mat.reported, mat.notified) : 0
    const gMR = mat.reviewLoaded ? gap(mat.reported, mat.reviewed) : 0
    if (gPN) attention.push({ id: 'mp-table', text: `${fint(gPN)} fewer completed perinatal death notifications than perinatal deaths reported in HMIS for this period. Reconcile the registers to find the deaths not yet notified.` })
    if (gMN) attention.push({ id: 'mp-table', text: `${fint(gMN)} fewer completed maternal death notifications than maternal deaths reported in HMIS for this period. Reconcile the registers to find the deaths not yet notified.` })
    if (gMR) attention.push({ id: 'mp-table', text: `${fint(gMR)} fewer completed maternal death reviews than maternal deaths reported in HMIS for this period. Reconcile the registers to establish the outstanding reviews.` })
    const act = per.reviewActive + mat.reviewActive
    if (act >= SMALL || (!isFacility && act > 0)) attention.push({ id: 'mp-process', text: `${fint(act)} review records are started but not completed in eHMIS.` })
    if (PF && okN(fhDen) && shown(PF.freshSB.fhPresent) && PF.freshSB.fhPresent * 3 >= fhDen) attention.push({ id: 'mp-pcare', text: `${fmt(pc(PF.freshSB.fhPresent, fhDen))}% of fresh stillbirths had a heartbeat on admission (at least one in three): babies who died during labour in the facility.` })
    if (PF && okN(PF.n) && shown(noCause) && noCause * 3 >= PF.n) attention.push({ id: 'mp-pcause', text: `No probable cause recorded in ${fmt(pc(noCause, PF.n))}% of perinatal reviews (at least one in three).` })
    if (MF && okN(MF.targeted.haem) && shown(MF.targeted.haemTransfused) && MF.targeted.haemTransfused < MF.targeted.haem * 0.8) attention.push({ id: 'mp-mcare', text: `Transfusion recorded for ${fmt(pc(MF.targeted.haemTransfused, MF.targeted.haem))}% of women who died of haemorrhage (${cnt(MF.targeted.haemTransfused)} of ${cnt(MF.targeted.haem)}).` })
    if (MF && okN(MF.targeted.hdp) && shown(MF.targeted.hdpAnticonv) && MF.targeted.hdpAnticonv < MF.targeted.hdp * 0.9) attention.push({ id: 'mp-mcare', text: `Anticonvulsant recorded for ${fmt(pc(MF.targeted.hdpAnticonv, MF.targeted.hdp))}% of women who died of pre-eclampsia or eclampsia (${cnt(MF.targeted.hdpAnticonv)} of ${cnt(MF.targeted.hdp)}).` })
    const neg = per.notifNeg + per.reviewNeg + mat.notifNeg + mat.reviewNeg
    if (neg >= SMALL || (!isFacility && neg > 0)) attention.push({ id: 'mp-quality', text: `${fint(neg)} notification or review records are dated before the death — dates need correcting.` })
    const neoCols = PF ? PF.types.filter((t) => t.type !== 'Type not recorded') : []
    const facs = PF ? PF.facilities.filter((f) => f.n >= facMin).sort((a, b) => (facSort === 'n' ? b.n - a.n : (b as any)[facSort] / b.n - (a as any)[facSort] / a.n)) : []
    return (
        <div className="page">
            <section>
                <h2>MPDSR — deep dive</h2>
                <p className="lede">
                    {name} · {CUR.label}.{ds.units[st.unit].level === 6 && !isFacility && (recon?.some((r) => r.unexplained !== 0 || r.facilities > r.district) ? ` Facility MPDSR counts did not add up to the ${name} total, so figures are shown for ${name} until this is resolved.` : ` Facility-level MPDSR counts could not be loaded, so figures are shown for ${name}.`)}
                    {isFacility && ` Facility figures: counts below 5 are withheld. Checked against the ${ds.units[ds.units[self].parent!].name} total: ${recon && recon.every((r) => r.unexplained === 0) ? `every MPDSR count reconciles (facilities + ${fint(aboveTot)} record${aboveTot === 1 ? '' : 's'} entered above facility level = district total)` : 'reconciliation not available'}.`}
                </p>
                <div className="kpis mp-kpis" aria-label="MPDSR headline statistics">
                    {cards.map((c, i) => (
                        <a key={i} className={`kpi c-${c.c}`} href={`#${c.id}`} onClick={jump(c.id)} title={`${c.k} — open the section`}>
                            <div className="ic">
                                <Illu n={c.ic} />
                            </div>
                            <div>
                                <div className="k">{c.k}</div>
                                <div className="v">
                                    {c.v}
                                    {c.unit && c.v !== '—' && c.v !== '…' && <span style={{ fontSize: 12, fontWeight: 600 }}> {c.unit}</span>}
                                </div>
                                <div className="d">{c.d}</div>
                            </div>
                        </a>
                    ))}
                </div>
                {attention.length > 0 && (
                    <div className="mp-attn">
                        <div className="mp-attn-h">Needs attention · {name}</div>
                        <ul>
                            {attention.slice(0, 6).map((a, i) => (
                                <li key={i}>
                                    <a href={`#${a.id}`} onClick={jump(a.id)}>
                                        {a.text}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                <div id="mp-outcomes" className="mp-sec">
                    <DeckTable t="Maternal & perinatal outcomes" ks={['pmr', 'fsbr', 'mmr']} />
                </div>

                <Section id="mp-table" title={`MPDSR notification & review performance — ${name}, ${plabel}`}>
                    <h4 className="mp-h4">Perinatal deaths</h4>
                    {table('per')}
                    <p className="note mp-active-note">
                        <b>Active</b> = notifications or reviews started in eHMIS but not yet completed. They are shown as "+N active" and are not counted in the figures until they are completed.
                    </p>
                    <Findings items={tableFindings('per')} />
                    <h4 className="mp-h4" style={{ marginTop: 18 }}>Maternal deaths</h4>
                    {table('mat')}
                    <p className="note mp-active-note">
                        <b>Active</b> = notifications or reviews started in eHMIS but not yet completed. They are shown as "+N active" and are not counted in the figures until they are completed.
                    </p>
                    <Findings items={tableFindings('mat')} />
                </Section>

                <Section id="mp-process" title={`Perinatal MPDSR process performance — ${name}`} sub="last 4 quarters">
                    <GroupedBars
                        cats={quarters.map((q) => q.short)}
                        series={[
                            { name: 'Notified', values: qProc.map((q) => q.notified), color: '#2e5fa8' },
                            { name: 'Notified on time', values: qProc.map((q) => q.notifOnTime), color: '#8fb0e0' },
                            { name: 'Reviewed', values: qProc.map((q) => q.reviewed), color: '#1f7a4a' },
                            { name: 'Reviewed on time', values: qProc.map((q) => q.reviewOnTime), color: '#c8621a' },
                        ]}
                        target={90}
                        aria="Perinatal MPDSR process by quarter"
                    />
                    <div className="legend" style={{ fontSize: 13.5 }}>
                        {[['Notified', '#2e5fa8'], ['Notified on time', '#8fb0e0'], ['Reviewed', '#1f7a4a'], ['Reviewed on time', '#c8621a']].map(([l, c]) => (
                            <span key={l}>
                                <i style={{ background: c }} />
                                {l}
                            </span>
                        ))}
                        <span style={{ color: '#c0392b' }}>- - 90% target</span>
                    </div>
                    <DataTable
                        head={['Quarter', 'Deaths reported', 'Notified', 'Notified on time', 'Reviewed', 'Reviewed within 7 days']}
                        num={[1, 2, 3, 4, 5]}
                        rows={quarters.map((q, i) => {
                            const r = qRows[i]
                            const c = (a: number, ok: boolean) => (!ok ? '—' : r.reported ? `${fint(a)} (${fmt(pc(a, r.reported))}%)` : fint(a))
                            return [q.short, r.reported, c(r.notified, r.notifLoaded), c(r.notifOnTime, r.notifTimed), c(r.reviewed, r.reviewLoaded), c(r.reviewOnTime, r.reviewTimed)]
                        })}
                    />
                    <div className="mp-grid3" style={{ marginTop: 12 }}>
                        {peak && peak.p.reported > 0 && (
                            <Box tone="amber" title={`${mlab(peak.m).toUpperCase()}: HIGHEST BURDEN`}>
                                {[
                                    `${fint(peak.p.reported)} reported`,
                                    peak.p.notifLoaded && `${fint(peak.p.notified)} notified (${fmt(pc(peak.p.notified, peak.p.reported))}%)`,
                                    peak.p.notifTimed && `${fint(peak.p.notifOnTime)} on time (${fmt(pc(peak.p.notifOnTime, peak.p.reported))}%)`,
                                    peak.p.reviewLoaded && `${fint(peak.p.reviewed)} reviewed (${fmt(pc(peak.p.reviewed, peak.p.reported))}%)`,
                                    peak.p.reviewTimed && `${fint(peak.p.reviewOnTime)} reviewed within 7 days (${fmt(pc(peak.p.reviewOnTime, peak.p.reported))}%)`,
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                . <i>Worth checking whether workload affected MPDSR completion.</i>
                            </Box>
                        )}
                        <Box tone="grey" title="ACTIVE EVENTS (NOT COMPLETED)">
                            {unavM.includes('pdn') ? 'Notifications: not available' : `${fint(per.notifActive)} notifications`} and {unavM.includes('pdr') ? 'reviews: not available' : `${fint(per.reviewActive)} reviews are still not completed`}.
                            {findings && findings.activeByFacility.pdr.length > 0 && <div><b>Reviews:</b> {findings.activeByFacility.pdr.slice(0, 4).map((b) => `${b.label} ${b.n}`).join(' · ')}</div>}
                            {findings && findings.activeByFacility.pdn.length > 0 && <div><b>Notifications:</b> {findings.activeByFacility.pdn.slice(0, 4).map((b) => `${b.label} ${b.n}`).join(' · ')}</div>}
                        </Box>
                        <Box tone="red" title="WRONG DATES (DATA QUALITY)">
                            {fint(per.notifNeg)} notifications and {fint(per.reviewNeg)} reviews are dated before the death itself. These need correcting and are not counted as on time.
                            {facNeg('per_notif_neg').length > 0 && <div><b>Notifications:</b> {facNeg('per_notif_neg').slice(0, 4).map((b) => `${b.name} ${b.n}`).join(' · ')}</div>}
                            {facNeg('per_review_neg').length > 0 && <div><b>Reviews:</b> {facNeg('per_review_neg').slice(0, 4).map((b) => `${b.name} ${b.n}`).join(' · ')}</div>}
                        </Box>
                    </div>
                    <p className="note" style={{ fontSize: 13.5 }}>
                        <b>Where the gaps sit:</b> {ng == null ? 'perinatal notifications are not available' : `${fint(ng)} reported perinatal deaths have no completed notification`} and {rg == null ? 'perinatal reviews are not available' : `${fint(rg)} have no completed review`}.
                        {subGap.length > 1 && ng != null && ng > 0 ? ` ${subGap.slice(0, 2).map((x) => shortName(ds.units[x.c].name)).join(' and ')} account for ${fint(subGap[0].ng + subGap[1].ng)} of the ${fint(ng)} notification gap (${fmt(pc(subGap[0].ng + subGap[1].ng, ng))}%).` : ''} These are aggregate gaps, not individually identified missing cases.
                    </p>
                    <Findings items={processFindings()} />
                </Section>

                {gateP || (
                    <>
                        {/* ===================== PERINATAL: CAUSES ===================== */}
                        <Section id="mp-pcause" title={`Perinatal deaths — probable causes — ${name}, ${plabel}`} sub={PF ? (okN(PF.n) ? `${fint(PF.n)} completed perinatal death reviews` : `fewer than ${SMALL_N} completed perinatal death reviews`) : undefined}>
                            {!okP ? (
                                <Small n={PF?.n ?? 0} what="perinatal death reviews" />
                            ) : (
                                <>
                                    <Sub title="1. Which deaths were reviewed" shows="the completed reviews by type of perinatal death." denom={`${fint(PF!.n)} completed perinatal death reviews.`}>
                                        <Donut items={PF!.types.map((t) => ({ label: TYPE_LABEL[t.type] || t.type, n: t.n }))} colors={PF!.types.map((t) => typeColor[t.type] || '#7f8c8d')} aria="Reviews by type of death" center={{ big: fint(PF!.n), small: 'reviews' }} />
                                    </Sub>
                                    <Sub
                                        title="2. Probable cause of death, by type of death"
                                        shows={<>every probable cause recorded, for each type of death. "Prematurity complications" and "Other" are counted when their text box is filled in (the text itself is not read). "No probable cause recorded" = nothing ticked or written.</>}
                                        denom="completed reviews of that type of death (the n under each column)."
                                    >
                                        <XTable x={causeXTab(PF!)} head="Probable cause" overlap />
                                    </Sub>
                                    <Sub title="3. Causes for each type of death (chart)" shows="the same causes as bars, one chart per type, largest first." denom="completed reviews of that type.">
                                        <div className="mp-grid3">
                                            {neoCols.map((t) => (
                                                <div key={t.type}>
                                                    <h4 className="mp-h4 c" style={{ fontSize: 15 }}>
                                                        {TYPE_LABEL[t.type]} ({okN(t.n) ? "n = " + fint(t.n) : SMALLTXT})
                                                    </h4>
                                                    {t.n < SMALL ? <Small n={t.n} what="reviews of this type" /> : <CountBars items={[...t.causes, { label: 'No probable cause recorded', n: t.noCause, strong: true }]} N={t.n} color={typeColor[t.type]} aria={t.type} head="Probable cause" denom={`${fint(t.n)} ${(TYPE_LABEL[t.type] || '').toLowerCase()} reviewed`} />}
                                                </div>
                                            ))}
                                        </div>
                                    </Sub>
                                    <Sub title="4. Reviews with no probable cause, by quarter" shows="whether cause documentation is improving over time." denom="completed perinatal reviews dated in the quarter.">
                                        <div className="mp-two">
                                            <DataTable head={['Quarter', 'Completed reviews', 'No probable cause', '%']} num={[1, 2, 3]} rows={PF!.quarters.map((q) => [q.label, reviewStatistic(q.n, q.n), reviewStatistic(q.noCause, q.n), okN(q.n) ? pctS(q.noCause, q.n) : null])} />
                                            <LineChart pers={PF!.quarters.map((q) => ({ label: q.label, short: q.label, months: [] }))} series={[{ name: 'No probable cause (%)', vals: PF!.quarters.map((q) => reviewStatistic(pc(q.noCause, q.n), q.n)) }]} selected={[]} unit="%" aria="No probable cause by quarter" w={460} h={240} />
                                        </div>
                                    </Sub>
                                    <Sub
                                        title={`5. Cause documentation by facility (${fint(facs.length)} facilities with ≥${facMin} completed reviews)`}
                                        shows={<>for each facility, how often the cause was left as "Other" free text or not recorded at all, and how often agreed actions were written. Highlighted: 40% or more ("Other", no cause) or under 60% (actions). Click a column heading to sort.</>}
                                        denom="completed perinatal reviews at the facility."
                                    >
                                        <div className="mp-scroll">
                                            <table className="dt">
                                                <thead>
                                                    <tr>
                                                        <th>Facility</th>
                                                        {([['n', 'Completed reviews'], ['other', "'Other' cause"], ['noCause', 'No cause recorded'], ['actions', 'Agreed actions written']] as const).map(([k, l]) => (
                                                            <th key={k} className="r" style={{ cursor: 'pointer' }} onClick={() => setFacSort(k)}>
                                                                {l}
                                                                {facSort === k ? ' ▼' : ''}
                                                            </th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {facs.map((f) => (
                                                        <tr key={f.name}>
                                                            <td>{f.name}</td>
                                                            <td className="r">{fint(f.n)}</td>
                                                            <td className={`r ${(pc(f.other, f.n) ?? 0) >= 40 ? 'hl' : ''}`}>{fint(f.other)} ({fmt(pc(f.other, f.n))}%)</td>
                                                            <td className={`r ${(pc(f.noCause, f.n) ?? 0) >= 40 ? 'hl' : ''}`}>{fint(f.noCause)} ({fmt(pc(f.noCause, f.n))}%)</td>
                                                            <td className={`r ${(pc(f.actions, f.n) ?? 100) < 60 ? 'hl' : ''}`}>{fint(f.actions)} ({fmt(pc(f.actions, f.n))}%)</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                        {!facs.length && <p className="muted">No facility has {facMin} or more completed reviews in this selection.</p>}
                                    </Sub>
                                    <Findings items={perinatalCauseFindings(PF!, name, facMin)} />
                                </>
                            )}
                        </Section>

                        {/* ===================== PERINATAL: BABY & BIRTH ===================== */}
                        {okP && (
                            <Section id="mp-pbaby" title={`Perinatal deaths — the baby and the birth — ${name}`}>
                                <Sub title="1. Birth weight" shows="birth weight in WHO bands for each type of death. Low birth weight (< 2,500 g) is the strongest single risk factor for neonatal death." denom="completed reviews of that type; 'not recorded' and implausible weights shown separately.">
                                    <XTable x={PF!.byType.weight} head="Birth weight" />
                                </Sub>
                                <Sub title="2. Gestational age at delivery" shows="weeks of amenorrhoea at delivery in WHO preterm bands." denom="completed reviews of that type.">
                                    <XTable x={PF!.byType.gestation} head="Gestation" />
                                </Sub>
                                <div className="mp-two">
                                    <Sub title="3. Age at death — neonatal deaths" shows="how soon after birth the baby died (from the age fields: days, hours, minutes)." denom={`${fint(PF!.neonatal.n)} neonatal deaths reviewed.`}>
                                        <CountBars items={PF!.neoAge} N={PF!.neonatal.n} color="#2e5fa8" aria="Neonatal age at death" head="Age at death" denom={`${fint(PF!.neonatal.n)} neonatal deaths`} />
                                    </Sub>
                                    <Sub title="4. Sex and type of pregnancy" shows="sex of the baby and singleton / multiple pregnancy." denom="all completed perinatal reviews.">
                                        <Donut items={totals(PF!.byType.sex)} aria="Sex" size={170} />
                                        <Donut items={totals(PF!.byType.pregType)} aria="Type of pregnancy" size={170} colors={['#2f8f5b', '#8e5bb5', '#9aa8b6']} />
                                    </Sub>
                                </div>
                                <Sub title="5. Mode of delivery" shows="how the baby was born, for each type of death. 'Normal' and 'SVD' entries are combined as spontaneous vaginal." denom="completed reviews of that type.">
                                    <XTable x={PF!.byType.mode} head="Mode of delivery" />
                                </Sub>
                                <Sub title="6. Place of delivery" shows="where the baby was born." denom="completed reviews of that type.">
                                    <XTable x={PF!.byType.place} head="Place of delivery" />
                                </Sub>
                                <Findings items={perinatalBabyFindings(PF!)} />
                            </Section>
                        )}

                        {/* ===================== PERINATAL: CARE IN LABOUR & AT BIRTH ===================== */}
                        {okP && (
                            <Section id="mp-pcare" title={`Perinatal deaths — care in labour and at birth — ${name}`}>
                                <div className="mp-two">
                                    <Sub
                                        title="1. Fresh stillbirths: fetal heart on admission"
                                        shows={<>whether the baby's heart was heard when the mother was admitted. <b>Present</b> means the baby was alive on arrival and died during labour in the facility (an intrapartum stillbirth) — the deaths most likely to be prevented by monitoring and timely action.</>}
                                        denom={`${fint(PF!.freshSB.n)} fresh stillbirths reviewed.`}
                                    >
                                        {okN(PF!.freshSB.fhPresent + PF!.freshSB.fhAbsent) ? <Donut items={[{ label: 'Heartbeat present on admission', n: PF!.freshSB.fhPresent }, { label: 'Heartbeat absent on admission', n: PF!.freshSB.fhAbsent }, { label: NR, n: PF!.freshSB.fhUnknown }]} colors={['#c0392b', '#7f8c8d', '#cfd8e2']} aria="Fetal heart on admission" center={{ big: pctS(PF!.freshSB.fhPresent, PF!.freshSB.fhPresent + PF!.freshSB.fhAbsent), small: 'alive on arrival' }} /> : <Small n={PF!.freshSB.fhPresent + PF!.freshSB.fhAbsent} what="reviews with a fetal heart result" />}
                                    </Sub>
                                    <Sub title="2. Decision-to-delivery interval" shows="time from the decision to do a caesarean section or instrumental delivery until the baby was born. For an emergency caesarean section the standard is within 30 minutes." denom="reviews where the interval was recorded.">
                                        <CountBars items={PF!.decision} N={PF!.decision.reduce((a, b) => a + b.n, 0)} color="#c8621a" aria="Decision to delivery" head="Interval" denom={`${fint(PF!.decision.reduce((a, b) => a + b.n, 0))} reviews with the interval recorded`} />
                                        {PF!.vaginalDespiteCS.recorded > 0 && (
                                            <div className="mp-stats">
                                                <Stat v={pctS(PF!.vaginalDespiteCS.yes, PF!.vaginalDespiteCS.recorded)} l="Born vaginally although a caesarean section had been decided" s={`${fint(PF!.vaginalDespiteCS.yes)} of ${fint(PF!.vaginalDespiteCS.recorded)} with an answer`} tone="warn" />
                                            </div>
                                        )}
                                    </Sub>
                                </div>
                                <Sub title="3. Partograph use, by type of death" shows="whether labour was monitored with a partograph. Most relevant for fresh stillbirths and neonatal deaths (labour in the facility)." denom="completed reviews of that type.">
                                    <XTable x={PF!.byType.partograph} head="Partograph used" />
                                    {PF!.partographCorrect.recorded > 0 && (
                                        <div className="mp-stats">
                                            <Stat v={pctS(PF!.partographCorrect.yes, PF!.partographCorrect.recorded)} l="Partograph filled in correctly, where it was used" s={`${fint(PF!.partographCorrect.yes)} of ${fint(PF!.partographCorrect.recorded)} with an answer`} tone={tone(pc(PF!.partographCorrect.yes, PF!.partographCorrect.recorded), 90, 70)} />
                                        </div>
                                    )}
                                </Sub>
                                <Sub title="4. Newborn resuscitation" shows="whether resuscitation was attempted, what was done, and by whom." denom="'done' — neonatal deaths with an answer; actions and who — all reviews where resuscitation was done.">
                                    <div className="mp-stats">
                                        <Stat v={pctS(PF!.neonatal.resus, PF!.neonatal.resusRecorded)} l="Neonatal deaths: resuscitation done" s={`${fint(PF!.neonatal.resus)} of ${fint(PF!.neonatal.resusRecorded)} with an answer (${fint(PF!.neonatal.n - PF!.neonatal.resusRecorded)} not recorded)`} />
                                        <Stat v={okN(PF!.resusDone) ? fint(PF!.resusDone) : SMALLTXT} l="Reviews (all types) where resuscitation was done" />
                                    </div>
                                    <div className="mp-two">
                                        <div>
                                            <h4 className="mp-h4">What was done</h4>
                                            <CountBars items={PF!.resusActions} N={PF!.resusDone} color="#2e5fa8" aria="Resuscitation actions" head="Action" denom={`${fint(PF!.resusDone)} reviews with resuscitation done`} />
                                        </div>
                                        <div>
                                            <h4 className="mp-h4">Who resuscitated</h4>
                                            <CountBars items={PF!.resusBy} N={PF!.resusDone} color="#8e5bb5" aria="Resuscitated by" head="Cadre" denom={`${fint(PF!.resusDone)} reviews with resuscitation done`} />
                                        </div>
                                    </div>
                                </Sub>
                                <Sub title="5. Neonatal deaths: problems on admission" shows="the reason for admission / diagnosis on admission of babies who later died." denom={`${fint(PF!.neonatal.n)} neonatal deaths reviewed (several can be ticked; ${fint(PF!.admissionAny)} had at least one).`}>
                                    <CountBars items={PF!.admission} N={PF!.neonatal.n} color="#2e5fa8" aria="Admission problems" head="Problem on admission" denom={`${fint(PF!.neonatal.n)} neonatal deaths`} />
                                </Sub>
                                <Sub title="6. Facility breakdown" shows="the same care indicators for each facility, so follow-up can be targeted. Facilities with fewer than 5 completed reviews are pooled into one row." denom="each column's own denominator: neonatal deaths, fresh stillbirths with the fetal heart recorded, reviews with a partograph answer, births with the interval recorded.">
                                    <div className="mp-scroll">
                                        <DataTable
                                            head={['Facility', 'Reviews', 'Neonatal deaths', 'Asphyxia (of neonatal)', 'Fresh stillbirths', 'Heartbeat on admission', 'Partograph not used', 'Decision >1 h', 'Delay 3 recorded']}
                                            num={[1, 2, 3, 4, 5, 6, 7, 8]}
                                            rows={poolFacilities(PF!.facilities).map((f) => [
                                                f.name, f.n, f.neo, okN(f.neo) ? ofTxt(f.asph, f.neo) : "—", f.fsb, okN(f.fhRecorded) ? `${fint(f.fhPresent)} of ${fint(f.fhRecorded)}` : '—',
                                                okN(f.pgRecorded) ? `${fint(f.pgNo)} of ${fint(f.pgRecorded)}` : '—', okN(f.decRecorded) ? `${fint(f.decLate)} of ${fint(f.decRecorded)}` : '—', `${fint(f.d3)} (${fmt(pc(f.d3, f.n))}%)`,
                                            ])}
                                        />
                                    </div>
                                </Sub>
                                <Findings items={perinatalCareFindings(PF!)} />
                            </Section>
                        )}

                        {/* ===================== PERINATAL: AVOIDABLE FACTORS ===================== */}
                        {okP && (
                            <Section id="mp-pavoid" title={`Perinatal deaths — avoidable factors (three delays) — ${name}`}>
                                <Sub
                                    title="Avoidable factors, grouped by the three delays"
                                    shows={<>factors the review committee judged avoidable. <b>Delay 1</b> = deciding to seek care; <b>Delay 2</b> = reaching care; <b>Delay 3</b> = receiving adequate care at the facility. Bold rows = reviews with at least one factor of that delay.</>}
                                    denom={`${fint(PF!.n)} completed perinatal reviews.`}
                                >
                                    <div className="mp-stats">
                                        <Stat v={pctS(PF!.avoidAny, PF!.n)} l="Reviews with at least one avoidable factor" s={`${fint(PF!.avoidAny)} of ${fint(PF!.n)}`} />
                                        <Stat v={pctS(PF!.levels.community, PF!.n)} l="Woman / family / community factor" />
                                        <Stat v={pctS(PF!.levels.system, PF!.n)} l="Health-system factor" />
                                        <Stat v={pctS(PF!.levels.worker, PF!.n)} l="Health-worker factor" />
                                    </div>
                                    <CountBars items={avoidRows(PF!.avoidable, PF!.delayAny)} N={PF!.n} color="#a0522d" aria="Perinatal avoidable factors" head="Avoidable factor" denom={`${fint(PF!.n)} completed perinatal reviews`} />
                                </Sub>
                                <Findings items={avoidFindings(PF!.avoidable, PF!.delayAny, PF!.levels, PF!.n, PF!.avoidAny, 'perinatal death reviews', PF!.facilities)} />
                            </Section>
                        )}

                        {/* ===================== PERINATAL: THE MOTHER ===================== */}
                        {okP && (
                            <Section id="mp-pmother" title={`Perinatal deaths — the mother — ${name}`}>
                                <div className="mp-two">
                                    <Sub title="1. Mother's age" shows="age of the mother in risk bands." denom="all completed perinatal reviews.">
                                        <Donut items={totals(PF!.byType.motherAge)} aria="Mother's age" />
                                    </Sub>
                                    <Sub title="2. Parity" shows="number of previous births." denom="all completed perinatal reviews.">
                                        <Donut items={totals(PF!.byType.parity)} aria="Parity" />
                                    </Sub>
                                </div>
                                <Sub title="3. Antenatal care" shows="ANC attendance, number of visits and core ANC interventions ticked on the form. Interventions are tick boxes: a blank means 'not ticked' (not given or not recorded)." denom="attendance and visits — reviews with an answer; interventions — mothers who attended ANC.">
                                    <div className="mp-stats">
                                        <Stat v={pctS(PF!.anc.attended, PF!.anc.recorded)} l="Attended ANC" s={`${fint(PF!.anc.attended)} of ${fint(PF!.anc.recorded)} with an answer`} />
                                        <Stat v={pctS(PF!.anc.visits4, PF!.anc.visitsRecorded)} l="Four or more ANC visits" s={`${fint(PF!.anc.visits4)} of ${fint(PF!.anc.visitsRecorded)} with a number`} />
                                    </div>
                                    <CountBars items={PF!.ancInterventions} N={PF!.anc.attended} color="#2f8f5b" aria="ANC interventions" head="Core ANC intervention ticked" denom={`${fint(PF!.anc.attended)} mothers who attended ANC`} />
                                </Sub>
                                <Sub title="4. Tests and infections in pregnancy" shows="screening done in pregnancy and positive results." denom="reviews with an answer for each item (shown in the table).">
                                    <DataTable
                                        head={['Item', 'Yes / positive', 'Of (with an answer)', '%']}
                                        num={[1, 2, 3]}
                                        rows={[
                                            ['HIV test done', ...shareColumns(PF!.hiv.tested.yes, PF!.hiv.tested.recorded)],
                                            ['HIV positive', ...shareColumns(PF!.hiv.positive.yes, PF!.hiv.positive.recorded)],
                                            ['HIV positive: on ARVs', ...shareColumns(PF!.hiv.onArv.yes, PF!.hiv.onArv.recorded)],
                                            ['Syphilis test done', ...shareColumns(PF!.syphilis.tested.yes, PF!.syphilis.tested.recorded)],
                                            ['Syphilis positive', ...shareColumns(PF!.syphilis.positive.yes, PF!.syphilis.positive.recorded)],
                                            ['Haemoglobin done', ...shareColumns(PF!.hb.yes, PF!.hb.recorded)],
                                            ['Hepatitis B positive', ...shareColumns(PF!.hepB.yes, PF!.hepB.recorded)],
                                        ]}
                                    />
                                </Sub>
                                <div>
                                    <Sub title="5. Known conditions in this pregnancy" shows="maternal conditions ticked on the form." denom={`${fint(PF!.n)} completed perinatal reviews (several can be ticked).`}>
                                        {PF!.knownConditions.length ? <CountBars items={PF!.knownConditions} N={PF!.n} color="#8e5bb5" aria="Known conditions" head="Condition" denom={`${fint(PF!.n)} completed reviews`} /> : <p className="muted">None ticked.</p>}
                                    </Sub>
                                    <Sub title="6. Referral" shows="babies (or mothers in labour) referred in, and from where." denom="referred — reviews with an answer; source — referred cases.">
                                        <XTable x={PF!.byType.referred} head="Referral" />
                                        {PF!.referredFrom.length > 0 && <CountBars items={PF!.referredFrom} N={PF!.referredFrom.reduce((a, b) => a + b.n, 0)} color="#4fa3c7" aria="Referred from" head="Referred from" denom="referred cases" />}
                                    </Sub>
                                </div>
                                <Findings items={perinatalMotherFindings(PF!)} />
                            </Section>
                        )}
                    </>
                )}

                {gateM || (
                    <>
                        {/* ===================== MATERNAL: CAUSES ===================== */}
                        <Section id="mp-maternal" title={`Maternal deaths — process and causes — ${name}, ${plabel}`} sub={MF ? (okN(MF.n) ? `${fint(MF.n)} completed maternal death reviews` : `fewer than ${SMALL_N} completed maternal death reviews`) : undefined}>
                            <Sub title="1. Maternal MPDSR process" shows="notification and review coverage and timeliness for maternal deaths." denom={`${fint(mat.reported)} maternal deaths reported in HMIS 105.`}>
                                <CountBars
                                    items={[
                                        mat.notifLoaded && { label: 'Notified (completed notification)', n: mat.notified },
                                        mat.notifTimed && { label: 'Notified within 1 day of death', n: mat.notifOnTime },
                                        mat.reviewLoaded && { label: 'Reviewed (completed review)', n: mat.reviewed },
                                        mat.reviewTimed && { label: 'Reviewed within 7 days of death', n: mat.reviewOnTime },
                                    ].filter((x): x is { label: string; n: number } => !!x)}
                                    N={mat.reported}
                                    max={100}
                                    color="#2e5fa8"
                                    aria="Maternal process"
                                    head="Process step"
                                    denom={`${fint(mat.reported)} reported maternal deaths (target 100%)`}
                                />
                                <p className="note" style={{ fontSize: 13.5 }}>
                                    {unavM.includes('mdr') ? 'Active (not completed) reviews: not available' : `${fint(mat.reviewActive)} reviews still active (not completed)`}{!unavM.includes('mdr') && findings?.activeByFacility.mdr.length ? `: ${findings.activeByFacility.mdr.slice(0, 3).map((b) => `${b.label} ${b.n}`).join(', ')}` : ''}.
                                    {mat.notifUnk > 0 && ` ${fint(mat.notifUnk)} notifications had an incomplete or badly formatted death date, so their timing could not be judged.`}
                                    {mat.reviewUnk > 0 && ` ${fint(mat.reviewUnk)} reviews could not be linked to a death-certificate date.`}
                                </p>
                            </Sub>
                            {!okM ? (
                                <Small n={MF?.n ?? 0} what="maternal death reviews" />
                            ) : (
                                <>
                                    <Sub
                                        title="2. Causes of death: groups and every specific cause"
                                        shows={<>each cause group (bold) followed by every specific cause ticked under it. Induced abortion with sepsis is counted under both abortion and sepsis, as in the MoH deck.</>}
                                        denom={`${fint(MF!.n)} completed maternal death reviews (a review can tick several causes).`}
                                    >
                                        <CountBars items={maternalCauseRows(MF!)} N={MF!.n} color="#2e5fa8" aria="Maternal causes" head="Cause" denom={`${fint(MF!.n)} completed maternal death reviews`} />
                                    </Sub>
                                    <Sub title="3. Cause documentation" shows="whether the review recorded at least one structured cause (other than 'Unknown')." denom={`${fint(MF!.n)} completed reviews.`}>
                                        <div className="mp-stats">
                                            <Stat v={pctS(MF!.documented, MF!.n)} l="At least one structured cause" s={`${fint(MF!.documented)} of ${fint(MF!.n)}`} tone={tone(pc(MF!.documented, MF!.n), 90, 70)} />
                                            <Stat v={fint(MF!.n - MF!.documented)} l="No structured cause" s={MF!.facilities.filter((f) => f.none > 0 && okN(f.n)).slice(0, 3).map((f) => `${f.name} ${f.none} of ${f.n}`).join('; ')} tone={MF!.n - MF!.documented ? 'warn' : 'good'} />
                                        </div>
                                    </Sub>
                                    <Findings items={maternalCauseFindings(MF!, name)} />
                                </>
                            )}
                        </Section>

                        {okM && (
                            <Section id="mp-mtiming" title={`Maternal deaths — timing and pathway to care — ${name}`}>
                                <div className="mp-two">
                                    <Sub title="1. Outcome of the pregnancy" shows="where in the pregnancy the woman died — before delivery, after a live birth or stillbirth, after abortion or ectopic pregnancy." denom={`${fint(MF!.n)} completed reviews.`}>
                                        <Donut items={MF!.outcome} aria="Outcome of pregnancy" center={{ big: fint(MF!.n), small: 'reviews' }} />
                                    </Sub>
                                    <Sub title="2. Days from delivery / abortion to death" shows="how long after the end of the pregnancy the woman died." denom="reviews with a usable number of days (blank, 99 and 999 = unknown, excluded).">
                                        <CountBars items={MF!.daysAfter} N={MF!.daysAfter.reduce((a, b) => a + b.n, 0)} color="#8e5bb5" aria="Days after delivery" head="Interval" denom="reviews with a usable interval" />
                                    </Sub>
                                </div>
                                <Sub title="3. Time in the facility before death" shows="how long the woman was in the reviewing facility before she died." denom={`${fint(MF!.n - MF!.stay.unknown)} reviews with the stay recorded (${fint(MF!.stay.unknown)} not recorded).`}>
                                    <div className="mp-stats">
                                        <Stat v={pctS(MF!.stay.lt24, MF!.n - MF!.stay.unknown)} l="Died within 24 hours of arrival" tone="warn" />
                                        <Stat v={(!okN(MF!.n - MF!.stay.unknown) || MF!.stay.medianHours == null) ? '—' : `${fmt(MF!.stay.medianHours)} h`} l="Median time in facility before death" />
                                    </div>
                                    <CountBars
                                        items={[{ label: 'Under 1 hour', n: MF!.stay.lt1 }, { label: '1 to under 6 hours', n: MF!.stay.h1_6 }, { label: '6 to under 24 hours', n: MF!.stay.h6_24 }, { label: '24 to under 48 hours', n: MF!.stay.h24_48 }, { label: '48 hours or more', n: MF!.stay.ge48 }]}
                                        N={MF!.n - MF!.stay.unknown}
                                        color="#4fa3c7"
                                        aria="Stay before death"
                                        head="Time in facility"
                                        denom="reviews with the stay recorded"
                                    />
                                </Sub>
                                <div className="mp-two">
                                    <Sub title="4. Referral" shows="women referred from another facility, and the type of facility that referred them." denom="referred — reviews with an answer; source — referred women.">
                                        <div className="mp-stats">
                                            <Stat v={pctS(MF!.referred, MF!.referredRecorded)} l="Referred from another facility" s={`${fint(MF!.referred)} of ${fint(MF!.referredRecorded)} with an answer`} />
                                            <Stat v={fint(MF!.deadOnArrival)} l="Dead on arrival" />
                                            <Stat v={fint(MF!.unconscious)} l="Unconscious on admission" />
                                        </div>
                                        <CountBars items={MF!.referredFrom} N={MF!.referred} color="#4fa3c7" aria="Referred from" head="Referred from" denom={`${fint(MF!.referred)} referred women`} />
                                    </Sub>
                                    <Sub title="5. Condition on admission, by phase of pregnancy" shows="the phase in which the woman was admitted, and whether she had abnormal vital signs, was unconscious or dead on arrival." denom="reviews with any condition ticked for that phase.">
                                        <DataTable head={['Phase on admission', 'Reviews', 'Abnormal vital signs', 'Unconscious', 'Dead on arrival']} num={[1, 2, 3, 4]} rows={MF!.admission.filter((a) => okN(a.n)).map((a) => [a.phase, a.n, a.abnormal, a.unconscious, a.doa])} />
                                    </Sub>
                                </div>
                                <Findings items={maternalTimingFindings(MF!)} />
                            </Section>
                        )}

                        {okM && (
                            <Section id="mp-mcare" title={`Maternal deaths — care received — ${name}`}>
                                <Sub
                                    title="1. Life-saving treatment for the main causes"
                                    shows={<>whether the key treatment was recorded for women who died of the condition it treats: anticonvulsants (magnesium sulphate) for pre-eclampsia / eclampsia / HELLP; uterotonics for postpartum haemorrhage; blood transfusion for obstetric haemorrhage. A blank tick may mean 'not given' or 'not recorded'.</>}
                                    denom="women whose review records that cause."
                                >
                                    <div className="mp-stats">
                                        <Stat v={okN(MF!.targeted.hdp) ? pctS(MF!.targeted.hdpAnticonv, MF!.targeted.hdp) : "—"} l="Pre-eclampsia / eclampsia deaths given an anticonvulsant" s={okN(MF!.targeted.hdp) ? `${fint(MF!.targeted.hdpAnticonv)} of ${fint(MF!.targeted.hdp)}` : `fewer than ${SMALL_N} such deaths — withheld`} tone={okN(MF!.targeted.hdp) ? tone(pc(MF!.targeted.hdpAnticonv, MF!.targeted.hdp), 90, 60) : undefined} />
                                        <Stat v={okN(MF!.targeted.pph) ? pctS(MF!.targeted.pphUterotonic, MF!.targeted.pph) : "—"} l="Postpartum haemorrhage deaths given uterotonics" s={okN(MF!.targeted.pph) ? `${fint(MF!.targeted.pphUterotonic)} of ${fint(MF!.targeted.pph)}` : `fewer than ${SMALL_N} such deaths — withheld`} tone={okN(MF!.targeted.pph) ? tone(pc(MF!.targeted.pphUterotonic, MF!.targeted.pph), 90, 60) : undefined} />
                                        <Stat v={okN(MF!.targeted.haem) ? pctS(MF!.targeted.haemTransfused, MF!.targeted.haem) : "—"} l="Haemorrhage deaths transfused" s={okN(MF!.targeted.haem) ? `${fint(MF!.targeted.haemTransfused)} of ${fint(MF!.targeted.haem)}` : `fewer than ${SMALL_N} such deaths — withheld`} tone={okN(MF!.targeted.haem) ? tone(pc(MF!.targeted.haemTransfused, MF!.targeted.haem), 80, 50) : undefined} />
                                    </div>
                                </Sub>
                                <Sub title="2. Observations recorded on admission" shows="whether the basic vital signs were taken when the woman arrived." denom="reviews with an answer for each sign.">
                                    <DataTable head={['Vital sign', 'Recorded', 'Of (with an answer)', '%']} num={[1, 2, 3]} rows={MF!.vitals.map((v) => [v.label, ...shareColumns(v.n, v.recorded)])} />
                                </Sub>
                                <Sub title="3. Interventions received, by phase" shows="treatments and procedures ticked for each phase of care (early pregnancy, antenatal, intrapartum, postpartum)." denom={`${fint(MF!.n)} completed reviews ('any phase' = at least one tick).`}>
                                    <DataTable head={['Intervention', 'Early pregnancy', 'Antenatal', 'Intrapartum', 'Postpartum', 'Any phase', '% of reviews']} num={[1, 2, 3, 4, 5, 6]} rows={MF!.interventions.map((i) => [i.label, ...i.phases, i.any, pctS(i.any, MF!.n)])} />
                                </Sub>
                                <div className="mp-two">
                                    <Sub title="4. Labour and delivery" shows="whether labour occurred and the woman delivered, and how." denom="mode and assistant — women who delivered; labour — all reviews.">
                                        <Donut items={MF!.labour.map((b) => ({ label: b.label === 'Yes' ? 'Labour occurred' : b.label === 'No' ? 'No labour' : b.label, n: b.n }))} aria="Labour" size={170} />
                                        <div className="mp-stats">
                                            <Stat v={pctS(MF!.delivered.yes, MF!.delivered.recorded)} l="Delivered" s={`${fint(MF!.delivered.yes)} of ${fint(MF!.delivered.recorded)} with an answer`} />
                                            <Stat v={pctS(MF!.partogram.filled.yes, MF!.partogram.filled.recorded)} l="Partogram filled" s={`${fint(MF!.partogram.filled.yes)} of ${fint(MF!.partogram.filled.recorded)}; correct completion: ${okN(MF!.partogram.correct.recorded) ? ofTxt(MF!.partogram.correct.yes, MF!.partogram.correct.recorded) : SMALLTXT}`} tone={tone(pc(MF!.partogram.filled.yes, MF!.partogram.filled.recorded), 90, 60)} />
                                        </div>
                                        <h4 className="mp-h4">Mode of delivery</h4>
                                        <CountBars items={MF!.mode} N={MF!.delivered.yes || MF!.n} color="#2f8f5b" aria="Mode of delivery" head="Mode" denom={`${fint(MF!.delivered.yes)} women who delivered`} />
                                        <h4 className="mp-h4">Main assistant at delivery</h4>
                                        <CountBars items={MF!.assistant} N={MF!.delivered.yes || MF!.n} color="#8e5bb5" aria="Assistant" head="Assistant" denom={`${fint(MF!.delivered.yes)} women who delivered`} />
                                    </Sub>
                                    <Sub title="5. Obstetric complications and place of delivery" shows="complications ticked on the form, and the type of facility where the woman delivered." denom="complications — all reviews; place — reviews with a place recorded.">
                                        <CountBars items={MF!.complications} N={MF!.n} color="#c0392b" aria="Complications" head="Complication" denom={`${fint(MF!.n)} completed reviews`} />
                                        <h4 className="mp-h4">Place of delivery</h4>
                                        <CountBars items={MF!.place} N={MF!.place.reduce((a, b) => a + b.n, 0)} color="#4fa3c7" aria="Place of delivery" head="Place" denom="reviews with a place recorded" />
                                    </Sub>
                                </div>
                                <Findings items={maternalCareFindings(MF!)} />
                            </Section>
                        )}

                        {okM && (
                            <Section id="mp-mavoid" title={`Maternal deaths — avoidable factors (three delays) — ${name}`}>
                                <Sub
                                    title="Avoidable factors, grouped by the three delays"
                                    shows={<>factors the review committee judged avoidable. Delay 3 (receiving adequate care) is inferred from the facility-side factors on the form. Bold rows = reviews with at least one factor of that delay.</>}
                                    denom={`${fint(MF!.n)} completed maternal reviews.`}
                                >
                                    <div className="mp-stats">
                                        <Stat v={pctS(MF!.anyFactor, MF!.n)} l="Reviews with at least one avoidable factor" s={`${fint(MF!.anyFactor)} of ${fint(MF!.n)}`} />
                                        <Stat v={pctS(MF!.levels.community, MF!.n)} l="Woman / family / community factor" />
                                        <Stat v={pctS(MF!.levels.system, MF!.n)} l="Health-system factor" />
                                        <Stat v={pctS(MF!.levels.worker, MF!.n)} l="Health-worker factor" />
                                    </div>
                                    <CountBars items={avoidRows(MF!.delays, MF!.delayAny)} N={MF!.n} color="#a0522d" aria="Maternal avoidable factors" head="Avoidable factor" denom={`${fint(MF!.n)} completed maternal reviews`} />
                                </Sub>
                                <Findings items={avoidFindings(MF!.delays, MF!.delayAny, MF!.levels, MF!.n, MF!.anyFactor, 'maternal death reviews', MF!.facilities)} />
                            </Section>
                        )}

                        {okM && (
                            <Section id="mp-mwoman" title={`Maternal deaths — the woman — ${name}`}>
                                <div className="mp-two">
                                    <Sub title="1. Age" shows="age in risk bands." denom={`${fint(MF!.n)} completed reviews.`}>
                                        <Donut items={MF!.age} aria="Age" />
                                    </Sub>
                                    <Sub title="2. Parity" shows="previous births of a viable pregnancy (grand multipara = 5 or more)." denom={`${fint(MF!.n)} completed reviews.`}>
                                        <Donut items={MF!.para} aria="Parity" />
                                    </Sub>
                                    <Sub title="3. Marital status" shows="marital status recorded on the review." denom={`${fint(MF!.n)} completed reviews.`}>
                                        <Donut items={MF!.marital} aria="Marital status" />
                                    </Sub>
                                    <Sub title="4. Antenatal care" shows="whether the woman booked for / received antenatal care." denom={`${fint(MF!.n)} completed reviews.`}>
                                        <Donut items={MF!.ancBooked} aria="ANC booked" colors={['#2f8f5b', '#9aa8b6', '#c0392b', '#cfd8e2']} />
                                    </Sub>
                                </div>
                            </Section>
                        )}
                    </>
                )}

                {/* ===================== REVIEW QUALITY & DATA COMPLETENESS ===================== */}
                {(okP || okM) && (
                    <Section id="mp-quality" title={`Review quality and data completeness — ${name}`}>
                        <Sub title="1. Quality of the reviews" shows="whether reviews record a cause, comment on avoidable factors and write agreed actions — the 'response' step of MPDSR. Only whether text was written is checked, never its content." denom="completed reviews.">
                            <div className="mp-stats">
                                {okP && <Stat v={pctS(PF!.n - PF!.types.reduce((a, t) => a + t.noCause, 0), PF!.n)} l="Perinatal: probable cause recorded" tone={tone(pc(PF!.n - PF!.types.reduce((a, t) => a + t.noCause, 0), PF!.n), 90, 70)} />}
                                {okP && <Stat v={pctS(PF!.docs.comments, PF!.n)} l="Perinatal: avoidable factors commented" s={ofTxt(PF!.docs.comments, PF!.n)} />}
                                {okP && <Stat v={pctS(PF!.docs.actions, PF!.n)} l="Perinatal: agreed actions written" s={ofTxt(PF!.docs.actions, PF!.n)} tone={tone(pc(PF!.docs.actions, PF!.n), 90, 60)} />}
                                {okM && <Stat v={pctS(MF!.documented, MF!.n)} l="Maternal: structured cause recorded" tone={tone(pc(MF!.documented, MF!.n), 90, 70)} />}
                                {okM && MF!.autopsy.requested.recorded > 0 && <Stat v={pctS(MF!.autopsy.requested.yes, MF!.autopsy.requested.recorded)} l="Maternal: autopsy requested" s={okN(MF!.autopsy.performed.recorded) ? `performed in ${fint(MF!.autopsy.performed.yes)} of ${fint(MF!.autopsy.performed.recorded)} with an answer` : undefined} />}
                            </div>
                            {okM && (
                                <>
                                    <h4 className="mp-h4">Maternal reviews: written sections filled in</h4>
                                    <CountBars items={MF!.text} N={MF!.n} color="#5d6d7e" aria="Maternal text sections" head="Section" denom={`${fint(MF!.n)} completed maternal reviews`} />
                                    {MF!.legibility.length > 0 && (
                                        <>
                                            <h4 className="mp-h4">Legibility of the patient file (as judged by the reviewers)</h4>
                                            <CountBars items={MF!.legibility} N={MF!.legibility.reduce((a, b) => a + b.n, 0)} color="#5d6d7e" aria="Legibility" head="Legibility" denom="reviews with an answer" />
                                        </>
                                    )}
                                    <h4 className="mp-h4">Maternal reviews by facility (facilities with fewer than 5 completed reviews are pooled)</h4>
                                    <div className="mp-scroll">
                                        <DataTable
                                            head={['Facility', 'Completed reviews', 'Haemorrhage', 'Hypertensive', 'Sepsis', 'Died <24 h of arrival', 'Referred in', 'HDP without anticonvulsant', 'No structured cause', 'Recommendations written']}
                                            num={[1, 2, 3, 4, 5, 6, 7, 8, 9]}
                                            rows={poolFacilities(MF!.facilities).map((f) => [f.name, f.n, f.haem, f.hdp, f.sepsis, okN(f.stayRecorded) ? `${fint(f.lt24)} of ${fint(f.stayRecorded)}` : '—', f.referred, okN(f.hdpTargeted) ? `${fint(f.hdpNoAnticonv)} of ${fint(f.hdpTargeted)}` : '—', `${fint(f.none)} (${fmt(pc(f.none, f.n))}%)`, `${fint(f.recs)} (${fmt(pc(f.recs, f.n))}%)`])}
                                        />
                                    </div>
                                </>
                            )}
                        </Sub>
                        <Sub title="2. Completeness of the fields analysed" shows="how often each form field used on this page was filled in, for this selection. Low completeness means the related panel describes only part of the reviews." denom="completed reviews.">
                            <div className="mp-two">
                                {okP && <DataTable head={['Perinatal form field', 'Filled in', '% of reviews']} num={[1, 2]} rows={PF!.fields.map((f) => [f.label, f.recorded, pctS(f.recorded, PF!.n)])} />}
                                {okM && <DataTable head={['Maternal form field', 'Filled in', '% of reviews']} num={[1, 2]} rows={MF!.fields.map((f) => [f.label, f.recorded, pctS(f.recorded, MF!.n)])} />}
                            </div>
                        </Sub>
                        <Findings items={qualityFindings(okP ? PF! : null, okM ? MF! : null)} />
                    </Section>
                )}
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
