import type { FullSection } from '../ai/client'
import { qualitativeText, resolveFactLine } from '../ai/factReferences'

const LEVELS = ['National', 'Regional', 'District', 'Facility']
const splitSentences = (p: string) => p.split(/(?<=[.!?])\s+(?=[A-Z*"(“])/)
export const MIN_REPORT_ACTIONS = 6
export const MAX_REPORT_ACTIONS = 10

export function completeReportSection(section: { id: string; figs: { id: string }[] }, text?: FullSection): boolean {
    if (!text || !(text.paragraphs.length || text.points.length || text.actions?.length)) return false
    if (section.id === 'recommendations' && (!text.paragraphs.length || (text.actions?.length || 0) < MIN_REPORT_ACTIONS)) return false
    return section.figs.every((figure) => !!text.figures?.[figure.id])
}

export function verifyReport(secs: FullSection[], facts: string[], figureFacts?: ReadonlyMap<string, ReadonlyMap<string, string>>): { text: Record<string, FullSection>; dropped: number } {
    let dropped = 0
    const resolve = (t: string, allowed?: ReadonlySet<string>) => {
        const line = resolveFactLine(t, facts, allowed)
        if (line == null) dropped++
        return line
    }
    const para = (p: string, allowed?: ReadonlySet<string>) => {
        const entire = resolveFactLine(p, facts, allowed)
        if (entire != null) return entire
        return splitSentences(p).filter((s) => {
            if (qualitativeText(s)) return true
            dropped++
            return false
        }).join(' ').trim()
    }
    const strings = (items: unknown) => Array.isArray(items) ? items.filter((v): v is string => typeof v === 'string' && !!v.trim()) : []
    const text: Record<string, FullSection> = {}
    for (const s of secs || []) {
        if (!s || typeof s.id !== 'string') continue
        const figures: Record<string, string> = {}
        for (const [k, v] of Object.entries(s.figures || {})) {
            const fact = figureFacts?.get(s.id)?.get(k)
            if (typeof v !== 'string' || !fact) continue
            const t = para(v, new Set([fact]))
            if (t) figures[k] = t
        }
        const actions = (Array.isArray(s.actions) ? s.actions : [])
            .flatMap((a) => {
                const { action, responsible, timeline, indicator, level } = a || {}
                const fields = [action, responsible, timeline, indicator]
                const canonicalLevel = LEVELS.find((l) => typeof level === 'string' && l.toLowerCase() === level.trim().toLowerCase())
                if (!canonicalLevel || !fields.every((f) => typeof f === 'string' && f.trim() && qualitativeText(f))) {
                    dropped++
                    return []
                }
                return [{ action: action.trim(), responsible: responsible.trim(), timeline: timeline.trim(), indicator: indicator.trim(), level: canonicalLevel }]
            })
        const distinct = [...new Map(actions.map((a) => [a.action.toLowerCase().replace(/\s+/g, ' '), a])).values()]
        text[s.id] = { id: s.id, paragraphs: strings(s.paragraphs).map((p) => para(p)).filter(Boolean), points: strings(s.points).map((p) => resolve(p)).filter((p): p is string => p != null), figures, actions: distinct.slice(0, MAX_REPORT_ACTIONS) }
    }
    return { text, dropped }
}
