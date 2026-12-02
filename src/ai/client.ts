// AI client for the hosted build. The DeepSeek key lives only in the gateway (Cloudflare secret); these calls go to the
// same origin and carry the user's eHMIS session. If the gateway has no AI configured (or the app runs inside eHMIS),
// every call reports "not available" and the dashboard keeps its rule-based behaviour.

let status: Promise<boolean> | null = null
export function aiAvailable(): Promise<boolean> {
    if (!status)
        status = fetch('/ai/status', { credentials: 'same-origin' })
            .then((r) => (r.ok ? r.json() : { enabled: false }))
            .then((j) => !!j.enabled)
            .catch(() => false)
    return status
}

async function post<T>(path: string, body: unknown): Promise<T> {
    const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || (j as { error?: string }).error) throw new Error((j as { error?: string }).error || `AI request failed (${r.status})`)
    return j as T
}

export interface AskIntent {
    intent: 'value' | 'rank' | 'trend' | 'compare' | 'outliers' | 'mpdsr' | 'open' | 'summary' | 'definition' | 'clinical' | 'other'
    indicator: string | null
    units: string[]
    period: string | null
    page: string | null
    order: 'highest' | 'lowest' | null
    reply: string | null
}
export const askAI = (question: string, context: { indicators: string[]; units: string[]; selected: string; period: string }) =>
    post<AskIntent>('/ai/ask', { question, context })

export interface ReportSection {
    id: string
    paragraphs: string[]
    points: string[]
}
export interface ReportAction {
    action: string
    level: string
    responsible: string
    timeline: string
    indicator: string
}
export interface FullSection extends ReportSection {
    figures?: Record<string, string>
    actions?: ReportAction[]
}
export interface FullReportRequest {
    part: 'A' | 'B'
    title: string
    unit: string
    period: string
    comparison: string | null
    evidence: { title: string; facts: string[] }[]
    write: { id: string; title: string; facts: string[]; figures: { id: string; title: string; fact: string }[] }[]
}
/** One half of a full report (A: summary to data quality; B: discussion to way forward). The instructions are fixed in
 *  the gateway; only verified figures and the list of sections are sent. */
export const fullReportAI = (req: FullReportRequest) => post<{ sections: FullSection[] }>('/ai/fullreport', req)

export const insightsAI = (facts: string[], unit: string, period: string) => post<{ bullets: string[] }>('/ai/insights', { facts, unit, period })

/**
 * Every number in AI text must come from the verified facts, attached to the right thing:
 *  - a number written as a percentage ("9%", "9 percent") must appear as a percentage in a fact; a change written in
 *    points ("8 pts", "8 percentage points", "8 pp") must appear as such in a fact;
 *  - binding: when the sentence names something that the facts also name (an indicator such as ANC1, a place, "deaths"),
 *    the number must come from a fact that shares at least one of those words - so "ANC1 was 44%" fails when 44% is the
 *    ANC4 fact; a named indicator with a digit (ANC1, DPT3, MR1) must itself be in that fact;
 *  - numbers that occur only in labels (`context`: place, period such as "FY 2025/26") are allowed only as dates
 *    (after "in", "since", "FY", a month name, or followed by "/"), never as counts or statistics;
 *  - small whole numbers up to 10 are allowed for wording ("three priorities"), but not as percentages or points.
 */
const STOP = new Set('the and for with was were are this that from than then into over under per of to in on at by an a is be been being has have had its it as or not but all any each more most less least very also while which who whom whose what when where why how there their they them these those our your his her one two three four five six seven eight nine ten first second third latest last previous same year years quarter quarters month months period periods target targets around about between among against after before during since until compared versus vs'.split(' '))
const MONTH = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?$/i
const words = (t: string) => (t.toLowerCase().match(/[a-z][a-z0-9-]{2,}|[a-z]+\d+[a-z0-9]*/g) || []).filter((w) => !STOP.has(w))
export function numbersVerified(text: string, facts: string[], context: string[] = []): { ok: boolean; unknown: string[] } {
    const NUM = /(?<![A-Za-z\d.])(\d[\d,]*(?:\.\d+)?)(?![A-Za-z\d])(\s*(?:%|per\s?cent\b|percent\b))?(\s*(?:pp\b|pts?\b|points?\b|percentage points?\b))?/gi
    const norm = (x: string) => x.replace(/,/g, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
    // each number in a fact is attributed to the indicator named nearest before it in its own segment (a combined chart
    // fact "ANC1 coverage — … 71%; ANC4 coverage — … 44%" gives 71% to ANC1 and 44% to ANC4, not to both)
    type F = { n: string; pct: boolean; pts: boolean; w: Set<string>; ind: string | null }
    const fx: F[] = []
    const vocab = new Set<string>()
    const lastInd = (t: string) => words(t).filter((x) => /\d/.test(x)).pop() || null
    for (const f of facts) {
        const w = new Set(words(f))
        w.forEach((x) => vocab.add(x))
        for (const m of f.matchAll(NUM)) {
            const before = f.slice(0, m.index)
            const seg = before.split(/;/).pop() || ''
            fx.push({ n: norm(m[1]), pct: !!m[2], pts: !!m[3], w, ind: lastInd(seg) || lastInd(before) || words(f).find((x) => /\d/.test(x)) || null })
        }
    }
    const ctx = new Set<string>()
    for (const c of context) for (const m of c.matchAll(NUM)) ctx.add(norm(m[1]))
    const unknown: string[] = []
    // quantities written in words cannot be checked against the figures: "eighty-seven percent" is rejected
    const WORDNUM = /\b(eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)\b|\b(one|two|three|four|five|six|seven|eight|nine|ten)\s*(percent|per\s?cent|%)/i
    const wn = text.match(WORDNUM)
    if (wn) unknown.push(wn[0])
    for (const sentence of text.split(/(?<=[.;!?])\s+/)) {
        const sw = words(sentence).filter((w) => vocab.has(w))
        for (const m of sentence.matchAll(NUM)) {
            const n = norm(m[1])
            const isPct = !!m[2]
            const isPts = !!m[3]
            const cands = fx.filter((f) => f.n === n && (isPct ? f.pct : true) && (isPts ? f.pts || f.pct : true))
            // indicator names with a digit (ANC1, ANC4, DPT3, MR1, IPT3...) bind first, per clause: the number must come
            // from a fact naming the indicator closest before it in the same clause, so "ANC1 was 44% and ANC4 was 71%"
            // fails when 44% is ANC4's figure and 71% ANC1's. Without such a name in the clause, any named one in the
            // sentence must match; otherwise the sentence's other words must.
            const before = sentence.slice(0, m.index)
            const clause = before.split(/[,;:]|\s(?:and|while|whereas|but|compared with|versus|vs\.?|against)\s/i).pop() || ''
            const near = words(clause).filter((w) => vocab.has(w) && /\d/.test(w)).pop()
            const spec = sw.filter((w) => /\d/.test(w))
            const bound = near
                ? cands.some((f) => (f.ind ? f.ind === near : f.w.has(near)))
                : !sw.length || (spec.length ? cands.some((f) => spec.some((w) => f.w.has(w))) : cands.some((f) => sw.some((w) => f.w.has(w))))
            let ok = cands.length > 0 && bound
            if (!ok && !isPct && !isPts && ctx.has(n)) {
                const before = sentence.slice(0, m.index).trimEnd()
                const after = sentence.slice((m.index || 0) + m[0].length)
                ok = /(?:\bin|\bsince|\bfrom|\bto|\buntil|\bfy|–|-|\/)$/i.test(before) || MONTH.test(before) || /^\//.test(after)
            }
            // small whole numbers are exempt only as list numbering, labels ("Delay 3", "dose 2") or time spans
            // ("within 6 months") - never as counts ("3 maternal deaths" must be in the figures)
            if (!ok && !isPct && !isPts && /^\d+$/.test(n) && +n <= 10) {
                const b4 = sentence.slice(0, m.index).toLowerCase()
                const af = sentence.slice((m.index || 0) + m[0].length).toLowerCase()
                ok = (/^\s*$/.test(b4) && /^\s*[.)]/.test(af)) || /\b(delay|delays|level|type|phase|dose|doses|step|priority|grade|stage|table|figure|section|annex|category|para|parity|gravida)\s*$/.test(b4) || /^\s*(minutes?|hours?|days?|weeks?|months?|years?|quarters?)\b/.test(af)
            }
            if (!ok) unknown.push(m[1])
        }
    }
    return { ok: unknown.length === 0, unknown }
}
