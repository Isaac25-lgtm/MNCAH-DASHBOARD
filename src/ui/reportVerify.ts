// Checks the AI-written report against the verified figures: any sentence, key finding, figure insight or action that
// quotes a number not found (attached to the right indicator) in those figures is dropped before display.
import { numbersVerified, type FullSection } from '../ai/client'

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
        const actions = (Array.isArray(s.actions) ? s.actions : [])
            .map((a) => ({ action: String(a?.action || ''), level: String(a?.level || ''), responsible: String(a?.responsible || ''), timeline: String(a?.timeline || ''), indicator: String(a?.indicator || '') }))
            .filter((a) => a.action && ok(`${a.action} ${a.responsible} ${a.timeline} ${a.indicator}`))
        text[s.id] = { id: s.id, paragraphs: (Array.isArray(s.paragraphs) ? s.paragraphs : []).map(para).filter(Boolean), points: (Array.isArray(s.points) ? s.points : []).map(String).filter(ok), figures, actions }
    }
    return { text, dropped }
}
