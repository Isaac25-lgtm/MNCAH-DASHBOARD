// The full report currently on screen, so the Word / PowerPoint / Excel exports use exactly the same text and figures.
import type { FullSection } from '../ai/client'
import type { ReportPlan } from './fullReport'

export interface PrevRecs {
    period: string
    at: string
    actions: { action: string; responsible: string; timeline: string }[]
}
export interface FullReport {
    plan: ReportPlan
    /** AI text by section id ("summary", "area:anc", ...), after every sentence was checked */
    text: Record<string, FullSection>
    previous: PrevRecs | null
    generatedAt: string
    by: string
    figNo: Record<string, number>
    tabNo: Record<string, number>
}
export const lastFull: { current: FullReport | null } = { current: null }

// Recommendations are kept in this browser per report and place, so the next report can list them under
// "Progress on previous recommendations".
const recKey = (scope: string, unitId: string) => `mncah:recs:${scope}:${unitId}`
export function previousRecs(scope: string, unitId: string, period: string): PrevRecs | null {
    try {
        const all = JSON.parse(localStorage.getItem(recKey(scope, unitId)) || '[]') as PrevRecs[]
        return all.filter((r) => r.period !== period).sort((a, b) => (a.at < b.at ? 1 : -1))[0] || null
    } catch {
        return null
    }
}
export function saveRecs(scope: string, unitId: string, rec: PrevRecs) {
    try {
        const all = (JSON.parse(localStorage.getItem(recKey(scope, unitId)) || '[]') as PrevRecs[]).filter((r) => r.period !== rec.period)
        all.push(rec)
        localStorage.setItem(recKey(scope, unitId), JSON.stringify(all.slice(-6)))
    } catch {
        /* storage full or blocked: the report still works */
    }
}
