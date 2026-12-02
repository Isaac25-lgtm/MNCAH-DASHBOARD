// The full report currently on screen, so the Word / PowerPoint / Excel exports use exactly the same text and figures.
import { qualitativeText } from '../ai/factReferences'
import type { FullSection } from '../ai/client'
import type { ReportPlan } from './fullReport'

export interface PrevRecs {
    period: string
    /** first and last month of the reporting period (yyyymm): only a strictly earlier period counts as "previous" */
    start?: string
    end?: string
    at: string
    actions: { action: string; responsible: string; timeline: string }[]
}
export interface FullReport {
    /** identity: scope, unit, period, comparison and a digest of every figure - an export must match the report on screen */
    id: string
    plan: ReportPlan
    /** AI text by section id ("summary", "area:anc", ...), after every sentence was checked */
    text: Record<string, FullSection>
    /** true only when verified AI-written content is present (the AI disclaimer depends on it) */
    hasAi: boolean
    previous: PrevRecs | null
    generatedAt: string
    by: string
    figNo: Record<string, number>
    tabNo: Record<string, number>
}
export const lastFull: { current: FullReport | null } = { current: null }

// Recommendations are kept in this browser per account, report and place, so the next report can list them under
// "Progress on previous recommendations".
const recKey = (user: string, scope: string, unitId: string) => `mncah:recs:${user}:${scope}:${unitId}`
const valid = (r: any): r is PrevRecs =>
    r && typeof r.period === 'string' && typeof r.end === 'string' && /^\d{6}$/.test(r.end) && Array.isArray(r.actions) && r.actions.every((a: any) => a && typeof a.action === 'string')
export function previousRecs(user: string, scope: string, unitId: string, startMonth: string): PrevRecs | null {
    try {
        const all = JSON.parse(localStorage.getItem(recKey(user, scope, unitId)) || '[]')
        const earlier = (Array.isArray(all) ? all : []).filter(valid)
            .filter((r) => r.end! < startMonth)
            .sort((a, b) => (a.end! < b.end! ? 1 : -1))
        for (const record of earlier) {
            const actions = record.actions.filter((a) => [a.action, a.responsible, a.timeline].every((field) => typeof field === 'string' && field.trim() && qualitativeText(field)))
            if (actions.length) return { ...record, actions }
        }
        return null
    } catch {
        return null
    }
}
export function saveRecs(user: string, scope: string, unitId: string, rec: PrevRecs) {
    try {
        const prev = JSON.parse(localStorage.getItem(recKey(user, scope, unitId)) || '[]')
        const all = (Array.isArray(prev) ? prev : []).filter(valid).filter((r) => r.period !== rec.period)
        all.push(rec)
        localStorage.setItem(recKey(user, scope, unitId), JSON.stringify(all.slice(-6)))
    } catch {
        /* storage full or blocked: the report still works */
    }
}
