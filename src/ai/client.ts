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
export const reportAI = (sections: Record<string, string[]>, unit: string, period: string) => post<{ sections: ReportSection[] }>('/ai/report', { sections, unit, period })

export const insightsAI = (facts: string[], unit: string, period: string) => post<{ bullets: string[] }>('/ai/insights', { facts, unit, period })

/**
 * Every number in AI text must come from the verified facts:
 *  - a number written as a percentage ("9%", "9 percent") must appear as a percentage in the facts;
 *  - any other number must appear in the facts (as a percentage or plain);
 *  - numbers that occur only in labels (`context`: place name, period such as "FY 2025/26") may be repeated as plain
 *    numbers, never as statistics (percentages);
 *  - small whole numbers up to 10 are allowed for wording ("three priorities"), but not as percentages.
 */
export function numbersVerified(text: string, facts: string[], context: string[] = []): { ok: boolean; unknown: string[] } {
    const NUM = /(\d[\d,]*(?:\.\d+)?)(\s*(?:%|per\s?cent\b|percent\b))?/gi
    const norm = (s: string) => s.replace(/,/g, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
    const pct = new Set<string>()
    const any = new Set<string>()
    for (const f of facts)
        for (const m of f.matchAll(NUM)) {
            const n = norm(m[1])
            any.add(n)
            if (m[2]) pct.add(n)
        }
    const ctx = new Set<string>()
    for (const c of context) for (const m of c.matchAll(NUM)) ctx.add(norm(m[1]))
    const unknown: string[] = []
    for (const m of text.matchAll(NUM)) {
        const n = norm(m[1])
        const isPct = !!m[2]
        const small = /^\d+$/.test(n) && +n <= 10
        const ok = isPct ? pct.has(n) : any.has(n) || ctx.has(n) || small
        if (!ok) unknown.push(m[1])
    }
    return { ok: unknown.length === 0, unknown }
}
