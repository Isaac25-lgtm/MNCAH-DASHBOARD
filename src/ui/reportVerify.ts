// Checks the AI-written report against the verified figures: any sentence, key finding, figure insight or action that
// quotes a number not found (attached to the right indicator) in those figures is dropped before display.
import { numbersVerified, type FullSection } from '../ai/client'

const LEVELS = ['National', 'Regional', 'District', 'Facility']
const splitSentences = (p: string) => p.split(/(?<=[.!?])\s+(?=[A-Z*"(“])/)

export function verifyReport(secs: FullSection[], facts: string[], ctx: string[]): { text: Record<string, FullSection>; dropped: number } {
    let dropped = 0
    const ok = (t: string) => {
        const good = numbersVerified(t, facts, ctx).ok
        if (!good) dropped++
        return good
    }
    const para = (p: string) => splitSentences(String(p)).filter(ok).join(' ').trim()
    const text: Record<string, FullSection> = {}
    for (const s of secs || []) {
        if (!s || typeof s.id !== 'string') continue
        const figures: Record<string, string> = {}
        for (const [k, v] of Object.entries(s.figures || {})) {
            const t = para(String(v))
            if (t) figures[k] = t
        }
        // every field that reaches the screen or an export is checked; the level must be one of the four defined levels
        const actions = (Array.isArray(s.actions) ? s.actions : [])
            .map((a) => ({ action: String(a?.action || '').trim(), level: LEVELS.find((l) => l.toLowerCase() === String(a?.level || '').trim().toLowerCase()) || '', responsible: String(a?.responsible || '').trim(), timeline: String(a?.timeline || '').trim(), indicator: String(a?.indicator || '').trim() }))
            .filter((a) => {
                if (!a.action || !a.level) return (dropped++, false)
                return [a.action, a.responsible, a.timeline, a.indicator].every((f) => !f || ok(f))
            })
        text[s.id] = { id: s.id, paragraphs: (Array.isArray(s.paragraphs) ? s.paragraphs : []).map(para).filter(Boolean), points: (Array.isArray(s.points) ? s.points : []).map(String).filter(ok), figures, actions }
    }
    return { text, dropped }
}
