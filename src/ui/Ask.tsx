// "Ask MNCAH AI": answers questions about the dashboard's figures and takes the user to the right page.
// Today: deterministic rules over the engine (no network, no model). Later (OD-35): an AI model maps the question to the
// same structured query and words the answer; numbers still come only from the engine.
import { useEffect, useRef, useState } from 'react'
import { r1, mband } from '../engine/engine'
import { mlab, MON, trendPeriods } from '../engine/periods'
import type { Period } from '../engine/types'
import { aiAvailable, askAI, numbersVerified, type AskIntent } from '../ai/client'
import { makeVocab, safeQuestion } from '../ai/privacy'
import { Rich } from './common'
import { fint, fmt } from './format'
import { useStore, type Page } from './store'

const SYN: [string, RegExp][] = [
    ['anc_tri1', /(first|1st) trimester|early anc/], ['anc1', /\banc ?1\b|first anc|first antenatal/], ['anc4', /\banc ?4\b|fourth anc/], ['anc8', /\banc ?8\b|eighth anc/],
    ['ipt3', /\biptp?\s?3?\b|intermittent preventive/], ['hb', /\bhb\b|ha?emoglobin/], ['ifa', /\bifa\b|\biron\b|folic/], ['us', /ultra ?sound|\bscans?\b/],
    ['teen', /teen|adolescent/], ['cs', /ca?es[ae]?rean|c-? ?sections?|\bcs\b/], ['kmc', /\bkmc\b|kangaroo/], ['resus', /resus/],
    ['fsbr', /still ?births?|\bfsbr?\b/], ['pmr', /perinatal|\bpmr\b/], ['mmr', /maternal mortality|maternal deaths?|\bmmr\b/], ['inst_del', /institutional|deliver/],
    ['epi:BCG', /\bbcg\b/], ['epi:OPV0', /\bopv ?0\b/], ['epi:HepB-BD', /hep ?b|hepatitis/], ['epi:OPV3', /\bopv ?3\b/], ['epi:OPV1', /\bopv ?1?\b/],
    ['epi:DPT1', /\b(dpt|dtp|penta)\s?1\b/], ['epi:DPT3', /\b(dpt|dtp|penta|pentavalent)\s?3?\b/], ['epi:PCV3', /\bpcv\s?3?\b|pneumococcal/], ['epi:Rota2', /\brota/],
    ['epi:IPV1', /\bipv/], ['epi:Malaria1', /malaria (vaccine )?(dose )?1\b/], ['epi:Malaria3', /malaria (vaccine|3)/], ['epi:MR1', /\bmr\s?1?\b|measles|rubella/],
    ['epi:YF', /yellow fever|\byf\b/], ['epi:HPV1', /\bhpv/], ['epi:Td1', /\btd\s?1?\b|tetanus/], ['rep', /complete|reporting|timel|on time/],
]
const SUGG = ['ANC4 coverage in Gulu in FY 2025/26', 'Which districts in Acholi have the lowest DPT3?', 'Institutional delivery trend in Karamoja', 'Compare perinatal mortality in Lango and Teso', 'Reporting completeness in West Nile', 'Any suspicious values in Busoga?', 'Take me to the map for Teso']
type Msg = { me: boolean; text: string; go?: { unit: string; page: Page }; ai?: boolean }

export default function Ask() {
    const S = useStore()
    const { eng, ds, P, M, CUR, st, set, select, go } = S
    const [open, setOpen] = useState(false)
    const [msgs, setMsgs] = useState<Msg[]>([])
    const [q, setQ] = useState('')
    const body = useRef<HTMLDivElement>(null)
    const inp = useRef<HTMLInputElement>(null)
    useEffect(() => {
        if (open && !msgs.length) setMsgs([{ me: false, text: `Hello. Ask me about any MNCAH or EPI indicator for the units your eHMIS account can see, in any period. If you don't name a place or period I use what is selected (**${ds.units[st.unit].name}**, ${CUR.label}).` }])
        if (open) inp.current?.focus()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])
    useEffect(() => {
        body.current?.scrollTo({ top: body.current.scrollHeight })
    }, [msgs])
    useEffect(() => {
        const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
        document.addEventListener('keydown', k)
        return () => document.removeEventListener('keydown', k)
    }, [])

    const names = Object.values(ds.units).filter((u) => u.id !== ds.root && u.level <= 3).map((u) => [u.id, u.name.toLowerCase().replace(/ (district|region)$/, '')] as const).sort((a, b) => b[1].length - a[1].length)
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const findUnits = (text: string) => {
        const hits: string[] = []
        let t = text
        for (const [id, n] of names) {
            const re = new RegExp('\\b' + esc(n) + '\\b')
            if (re.test(t)) {
                hits.push(id)
                t = t.replace(re, ' ')
            }
        }
        if (/\b(uganda|national|nationally|country)\b/.test(text) && ds.units[ds.root]) hits.unshift(ds.root)
        return hits
    }
    const findPeriod = (text: string): (Period & { ptype?: string; pid?: string }) | null => {
        const tag = (p: Period | undefined, t: string) => (p ? { ...p, ptype: t, pid: p.id } : null)
        const latestFY = +P.fy[0].id!.slice(2)
        let m: RegExpMatchArray | null
        let y: number | null = null
        if ((m = text.match(/\b(20\d\d)\s*\/\s*(\d\d)\b/))) y = +m[1]
        else if ((m = text.match(/\b(?:fy|financial year)\s*(20\d\d)\b/))) y = +m[1]
        else if (/\b(last|previous) (fy|financial year)\b/.test(text)) y = latestFY - 1
        else if (/\b(this|current) (fy|financial year)\b/.test(text)) y = latestFY
        if ((m = text.match(/\bq([1-4])\b|\bquarter ([1-4])\b/))) return tag(P.q.find((p) => p.id === `q${y ?? latestFY}${m![1] || m![2]}`), 'q')
        if (y != null) return tag(P.fy.find((p) => p.id === 'fy' + y), 'fy')
        if ((m = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(20\d\d)\b/))) return tag(P.m.find((p) => p.id === m![2] + String(MON.findIndex((x) => x.toLowerCase() === m![1]) + 1).padStart(2, '0')), 'm')
        if (/\blast month\b|\blatest month\b/.test(text)) return tag(P.m[0], 'm')
        if ((m = text.match(/\b(20\d\d)\b/))) return tag(P.cy.find((p) => p.id === 'cy' + m![1]), 'cy')
        return null
    }
    const lab = (k: string) => (k === 'rep' ? 'HMIS 105 reporting completeness' : eng.kLabel(k))
    const val = (u: string, k: string, p: Period) => { if (k === 'rep') { const r = eng.repFor(u, p); return r.r105.exp ? r1((100 * r.r105.act) / r.r105.exp) : null } return eng.valueOf(u, k, p) }
    const txt = (k: string, v: number | null) => (v == null ? '—' : (k === 'rep' || eng.kUnit(k) === '%') ? fmt(v) + '%' : `${fmt(v)} ${eng.kUnit(k)}`)
    const pageOf = (k: string): Page => (k === 'rep' ? 'dq' : eng.isEpi(k) ? 'epi' : ['anc1', 'anc_tri1', 'anc4', 'anc8', 'ipt3', 'hb', 'ifa', 'us', 'teen'].includes(k) ? 'anc' : ['inst_del', 'cs', 'kmc', 'resus'].includes(k) ? 'deliv' : 'deliv')
    const lower = (k: string) => k !== 'rep' && eng.lowerBetter(k)

    function answer(raw: string): Msg {
        const t = ' ' + raw.toLowerCase().replace(/[?!,;]/g, ' ').replace(/\s+/g, ' ') + ' '
        if (/^\s*(help|hi|hello|hey|what can you)/.test(t)) return { me: false, text: 'I answer questions about this dashboard\'s figures for any unit you can see and any period, and I can open the right page. Try a suggestion below.' }
        if (/\b(treat|treatment|dosage|prescri|diagnos|symptom|should i give|medicine for)\b/.test(t)) return { me: false, text: 'I can only answer questions about the dashboard\'s data. For clinical guidance, please use the Uganda Clinical Guidelines or ask a clinician.' }
        if (/\b(child deaths?|cdsr|under.?5 deaths?)\b/.test(t)) return { me: false, text: 'Child death surveillance has no data yet: the Child Death Review programme in eHMIS holds no events. The section is reserved.', go: { unit: st.unit, page: 'cdsr' } }
        const units = findUnits(t)
        const u = units[0] || st.unit
        const per = findPeriod(t) || CUR
        if (!per.months.length) return { me: false, text: `There is no data for that period. Data run from ${mlab(M[0])} to ${mlab(M[M.length - 1])}.` }
        if (/\b(mpdsr|mdsr|death reviews?|reviewed|notified|notifications?)\b/.test(t)) {
            if (!S.scope.mpdsr.notifications && !S.scope.mpdsr.reviews) return { me: false, text: 'Your eHMIS account does not have access to MPDSR.' }
            const { s, mp } = eng.agg(u, per)
            const repM = s.md || 0
            // the same availability rule as the MPDSR table: an unreadable programme is "not available", never 0%
            if ((ds.mpdsrUnavailable || []).includes('mdr')) return { me: false, text: `MPDSR, **${ds.units[u].name}**, ${per.label}: maternal death reviews are **not available** for your eHMIS account or could not be loaded. I give rates only, never case details.`, go: { unit: u, page: 'mpdsr' } }
            const pc = repM ? r1((100 * (mp.mdr_com || 0)) / repM) : null
            return { me: false, text: `MPDSR, **${ds.units[u].name}**, ${per.label}: maternal deaths reviewed **${pc == null ? '—' : fmt(pc) + '%'}**${pc == null ? '' : ` (${mband(pc, 'mat') === 'G' ? 'on target' : 'below the 100% target'})`}. I give rates only, never case details.`, go: { unit: u, page: 'mpdsr' } }
        }
        if (/outlier|suspicious|typo|strange|unusual|errors?\b/.test(t) && !/complete|reporting/.test(t)) {
            const ol = eng.outliersIn(u, per, false).sort((a, b) => b.v / b.md - a.v / a.md)
            if (!ol.length) return { me: false, text: `No extreme outlier values in ${ds.units[u].name} for ${per.label}.` }
            return { me: false, text: `${ol.length} extreme value${ol.length > 1 ? 's' : ''} (≥5× the usual month) in **${ds.units[u].name}**, ${per.label}. Largest: ${ol.slice(0, 3).map((o) => `${ds.units[o.l].name} — ${o.label}, ${mlab(M[o.i])}: **${fint(o.v)}** (usual ≈${fint(o.md)})`).join('; ')}.`, go: { unit: u, page: 'dq' } }
        }
        const k = (SYN.find(([, re]) => re.test(t)) || [null])[0]
        if (/\b(open|go to|take me|show me|navigate|bring up)\b/.test(t)) {
            const PG: [Page, RegExp][] = [['dq', /data quality|outlier|completeness|reporting/], ['map', /\bmaps?\b/], ['anc', /antenatal|\banc\b/], ['deliv', /deliver|newborn|kmc|resus|caes/], ['deliv', /outcome|mortality|stillbirth|perinatal/], ['epi', /immuni[sz]|vaccin|\bepi\b/], ['mpdsr', /mpdsr|death review/], ['overview', /overview|home|summary|dashboard/]]
            const pg = (PG.find(([, re]) => re.test(t)) || [k ? pageOf(k) : 'overview'])[0]
            return { me: false, text: `Opening **${pg === 'dq' ? 'Data quality' : pg === 'deliv' ? 'Delivery & newborn' : pg[0].toUpperCase() + pg.slice(1)}** for **${ds.units[u].name}**, ${per.label}.`, go: { unit: u, page: pg } }
        }
        if (!k) {
            if (!units.length) return { me: false, text: 'I didn\'t recognise an indicator or a place. Name an indicator (for example ANC4, institutional delivery, perinatal mortality, DPT3, measles, reporting completeness) and a region or district.' }
            const ks = ['anc1', 'anc4', 'inst_del', 'pmr', 'mmr', 'epi:DPT3', 'epi:MR1', 'rep']
            return { me: false, text: `Summary for **${ds.units[u].name}**, ${per.label}: ${ks.map((x) => `${lab(x)} **${txt(x, val(u, x, per))}**`).join(' · ')}.`, go: { unit: u, page: 'overview' } }
        }
        if (units.length > 1) return { me: false, text: `**${lab(k)}**, ${per.label}: ${units.map((x) => `${ds.units[x].name} **${txt(k, val(x, k, per))}**`).join(' · ')}.`, go: { unit: units[0], page: pageOf(k) } }
        if (/trend|over time|quarterly|monthly|progress|improv|declin|chang/.test(t)) {
            const ps = trendPeriods(M, P, 'q').filter((p) => !p.partial)
            const pts = ps.map((p, i) => [i, val(u, k, p)] as const).filter((x) => x[1] != null)
            if (pts.length < 2) return { me: false, text: `Not enough quarterly data for ${lab(k)} in ${ds.units[u].name}.` }
            const f = pts[0]
            const l = pts[pts.length - 1]
            const d = r1(l[1]! - f[1]!)
            const good = lower(k) ? d < 0 : d > 0
            return { me: false, text: `**${lab(k)}** in **${ds.units[u].name}** by quarter: from ${txt(k, f[1])} (${ps[f[0]].short}) to **${txt(k, l[1])}** (${ps[l[0]].short}) — ${d === 0 ? 'unchanged' : `${d > 0 ? 'up' : 'down'} ${fmt(Math.abs(d))}${k === 'rep' || eng.kUnit(k) === '%' ? ' points' : ''} (${good ? 'improving' : 'worsening'})`}.`, go: { unit: u, page: pageOf(k) } }
        }
        if (/lowest|highest|worst|best|poorest|top\b|bottom|rank|which (district|region|cit)|\bred\b|below target|green|on target/.test(t)) {
            const pool = ds.units[u].level === 3 ? ds.units[ds.units[u].parent || u]?.children || [u] : eng.leaves(u)
            let rows = pool.map((x) => ({ x, v: val(x, k, per) })).filter((r): r is { x: string; v: number } => r.v != null)
            const wantHigh = /highest|most|top\b/.test(t) ? true : /lowest|least|bottom/.test(t) ? false : /best/.test(t) ? !lower(k) : lower(k)
            rows.sort((a, b) => (wantHigh ? b.v - a.v : a.v - b.v))
            if (/\bred\b|below target/.test(t)) rows = rows.filter((r) => (k === 'rep' ? (r.v < 80) : eng.bandOf(k, r.v) === 'R'))
            if (!rows.length) return { me: false, text: `No matching districts for ${lab(k)} in ${per.label}.` }
            return { me: false, text: `${wantHigh ? 'Highest' : 'Lowest'} **${lab(k)}**, ${per.label}: ${rows.slice(0, 6).map((r, i) => `${i + 1}. ${ds.units[r.x].name} **${txt(k, r.v)}**`).join(' · ')}.`, go: { unit: u, page: pageOf(k) } }
        }
        const v = val(u, k, per)
        if (v == null) return { me: false, text: `No value for **${lab(k)}** in ${ds.units[u].name} for ${per.label}.` }
        const idx = per.months.map((m) => M.indexOf(m))
        const prev = idx[0] - 12 >= 0 ? { label: '', months: idx.map((i) => M[i - 12]), cy: per.cy ? per.cy - 1 : null } : null
        const pv = prev ? val(u, k, prev) : null
        const extra = pv != null ? ` Same period last year: ${txt(k, pv)}.` : ''
        const target = k === 'rep' ? 'target ≥90% (provisional)' : eng.targetOf(k).label
        return { me: false, text: `**${lab(k)}** in **${ds.units[u].name}**, ${per.label}: **${txt(k, v)}** — ${target}.${extra}`, go: { unit: u, page: pageOf(k) } }
    }
    const [ai, setAi] = useState(false)
    const [busy, setBusy] = useState(false)
    useEffect(() => {
        aiAvailable().then(setAi)
    }, [])
    // the AI's structured reading of the question, turned into wording the dashboard's own engine understands
    const PHRASE: Record<string, string> = { anc1: 'ANC1', anc_tri1: 'first trimester ANC', anc4: 'ANC4', anc8: 'ANC8', ipt3: 'IPT3', hb: 'Hb', ifa: 'IFA', us: 'ultrasound', teen: 'teenage pregnancy', inst_del: 'institutional delivery', cs: 'caesarean', kmc: 'KMC', resus: 'resuscitation', pmr: 'perinatal mortality', fsbr: 'fresh stillbirth', mmr: 'maternal mortality', rep: 'reporting completeness' }
    const PAGEWORD: Record<string, string> = { overview: 'overview', anc: 'antenatal', deliv: 'delivery, newborn care and outcomes', mpdsr: 'mpdsr', epi: 'immunisation', map: 'map', dq: 'data quality' }
    const canonical = (x: AskIntent): string => {
        const ind = x.indicator ? PHRASE[x.indicator] || x.indicator.replace(/^epi:/, '') : ''
        const where = x.units?.length ? ` in ${x.units.join(' and ')}` : ''
        const when = x.period ? ` ${x.period}` : ''
        switch (x.intent) {
            case 'rank':
                return `which districts have the ${x.order === 'highest' ? 'highest' : 'lowest'} ${ind}${where}${when}`
            case 'trend':
                return `${ind} trend${where}`
            case 'compare':
                return `compare ${ind}${where}${when}`
            case 'outliers':
                return `suspicious values${where}${when}`
            case 'mpdsr':
                return `maternal deaths reviewed${where}${when}`
            case 'open':
                return `take me to the ${PAGEWORD[x.page || ''] || ind || 'overview'}${where}${when}`
            case 'summary':
                return `summary for${where || ' ' + ds.units[st.unit].name}${when}`
            case 'clinical':
                return 'how do I treat this'
            default:
                return `${ind}${where}${when}`
        }
    }
    const reply = (text: string, a: Msg) => {
        setMsgs((m) => [...m, { me: true, text }, a])
        if (a.go && /\b(open|go to|take me|show me|navigate|bring up)\b/i.test(text)) openTarget(a.go)
    }
    const ruleAnswer = (text: string): Msg => {
        try {
            return answer(text)
        } catch {
            return { me: false, text: "Sorry, I couldn't work that out. Try rephrasing with an indicator and a place." }
        }
    }
    const send = async (text: string) => {
        if (!text.trim() || busy) return
        if (!ai) return reply(text, ruleAnswer(text))
        setBusy(true)
        try {
            const units = Object.values(ds.units).filter((u) => u.level <= 3).map((u) => u.name)
            const indicators = [...Object.values(eng.IND).map((i) => `${i.key}: ${i.label}`), ...eng.antigens.map((x) => `epi:${x}: ${x} coverage`), 'rep: HMIS 105 reporting completeness']
            // privacy: only approved dashboard vocabulary is sent; names and case details never leave the browser
            const vocab = makeVocab([...units, ...indicators])
            const safe = safeQuestion(text, vocab)
            if (safe.kept < 0.5) return reply(text, ruleAnswer(text))
            const x = await askAI(safe.text, { indicators, units, selected: ds.units[st.unit].name, period: CUR.label })
            // general explanations may not carry statistics: any percentage or number above 10 means the reply is not shown
            if ((x.intent === 'definition' || x.intent === 'other') && x.reply && numbersVerified(x.reply, []).ok) reply(text, { me: false, text: x.reply + ' (General explanation, not dashboard figures.)', ai: true })
            else if (x.intent === 'definition' || x.intent === 'other') reply(text, ruleAnswer(text))
            else reply(text, { ...ruleAnswer(canonical(x)), ai: true })
        } catch {
            reply(text, ruleAnswer(text))
        } finally {
            setBusy(false)
        }
    }
    const openTarget = (g: { unit: string; page: Page }) => {
        if (g.unit !== st.unit) select(g.unit)
        go(g.page)
        set({})
    }
    return (
        <>
            {open && (
                <div className="ask-panel" role="dialog" aria-label="Ask MNCAH AI">
                    <div className="ask-hd">
                        <span className="orb sm moh" aria-hidden="true"><img src="./moh-emblem.png" alt="" /></span>
                        <div>
                            <b>Ask MNCAH AI</b>
                            <span>Ask about MNCAH &amp; EPI data, then go straight to the page</span>
                        </div>
                        <button type="button" className="ask-x" aria-label="Close" onClick={() => setOpen(false)}>
                            ×
                        </button>
                    </div>
                    <div className="ask-body" ref={body} aria-live="polite">
                        {msgs.map((m, i) => (
                            <div key={i} className={`ask-m ${m.me ? 'me' : 'bot'}`}>
                                {m.me ? m.text : <Rich text={m.text} />}
                                {!m.me && m.ai && <div className="ask-how">Figures computed by the dashboard.</div>}
                                {!m.me && m.go && (
                                    <div className="ask-how">
                                        <a className="ask-open" onClick={() => openTarget(m.go!)}>
                                            Open in dashboard →
                                        </a>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                    <div className="ask-sugg">
                        {SUGG.map((s) => (
                            <button key={s} type="button" onClick={() => send(s)}>
                                {s}
                            </button>
                        ))}
                    </div>
                    <form
                        className="ask-in"
                        onSubmit={(e) => {
                            e.preventDefault()
                            send(q)
                            setQ('')
                        }}
                    >
                        <input ref={inp} type="text" placeholder="Ask about an indicator, place or period (no patient details)…" aria-label="Your question" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
                        <button type="submit" aria-label="Send">
                            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                                <path fill="currentColor" d="M3 20.5 21 12 3 3.5l2.5 7L15 12l-9.5 1.5z" />
                            </svg>
                        </button>
                    </form>
                    <div className="ask-note">{ai ? "Every figure comes from the dashboard's own calculations on the data your account can see." : "Answers come from the dashboard's own calculations on the data your account can see (rule-based; AI not connected)."}{busy ? ' Thinking…' : ''}</div>
                </div>
            )}
            <button type="button" className={`ask-fab ${open ? 'on' : ''}`} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
                <span className="orb moh" aria-hidden="true"><img src="./moh-emblem.png" alt="" /></span>
                <span>Ask MNCAH AI</span>
            </button>
        </>
    )
}
