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
