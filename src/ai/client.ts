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

/** Every number in the AI text must appear in the verified facts (small counts up to 10 are allowed for wording). */
export function numbersVerified(text: string, facts: string[]): { ok: boolean; unknown: string[] } {
    const norm = (s: string) => s.replace(/,/g, '').replace(/\.0+$/, '')
    const known = new Set<string>()
    facts.join(' ').replace(/\d[\d,]*(?:\.\d+)?/g, (m) => {
        known.add(norm(m))
        return m
    })
    const unknown: string[] = []
    text.replace(/\d[\d,]*(?:\.\d+)?/g, (m) => {
        const n = norm(m)
        if (!known.has(n) && !(Number.isInteger(+n) && +n <= 10)) unknown.push(m)
        return m
    })
    return { ok: unknown.length === 0, unknown }
}
