import { describe, expect, it } from 'vitest'
import { numbersVerified } from '../src/ai/client'

describe('AI text number check', () => {
    const facts = ['ANC4 coverage: 58.3% (target 75)', 'Deaths 1,440 among 70,674 deliveries', 'FY 2025/26']
    it('accepts text that only uses verified numbers (formatting may differ)', () => {
        expect(numbersVerified('**ANC4 is 58.3%**, below 75; 1440 deaths in FY 2025/26.', facts, ['FY 2025/26']).ok).toBe(true)
    })
    it('rejects any figure that is not in the facts', () => {
        const r = numbersVerified('ANC4 rose to 61.2% from 58.3%.', facts)
        expect(r.ok).toBe(false)
        expect(r.unknown).toEqual(['61.2'])
    })
    it('allows small counts used in wording', () => {
        expect(numbersVerified('Three priorities: 1, 2 and 3.', facts).ok).toBe(true)
    })
    it('rejects invented percentages, even small ones', () => {
        expect(numbersVerified('Coverage fell to 9%.', ['Coverage 80%']).ok).toBe(false)
        expect(numbersVerified('Coverage is 80 percent.', ['Coverage 80%']).ok).toBe(true)
    })
    it('label numbers (years, period) cannot become statistics', () => {
        const ctx = ['FY 2025/26 (Jul 2025 – Jun 2026)']
        expect(numbersVerified('Maternal mortality is 2026%.', ['MMR 58.6 per 100,000'], ctx).ok).toBe(false)
        expect(numbersVerified('In 2026 the MMR was 58.6.', ['MMR 58.6 per 100,000'], ctx).ok).toBe(true)
    })
    it('a plain number that is a percentage in the facts is accepted', () => {
        expect(numbersVerified('ANC4 stood at 58.3 in the latest quarter.', ['ANC4 58.3%']).ok).toBe(true)
    })
})
