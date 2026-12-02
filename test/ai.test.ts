import { describe, expect, it } from 'vitest'
import { factTag, resolveFactLine } from '../src/ai/factReferences'

describe('dashboard fact references', () => {
    const facts = ['ANC1 was 71% and ANC4 was 44% in Example District in FY 2030/31.']
    it.each([
        'ANC1 was 44% and ANC4 was 71%.',
        'Coverage was 44% for ANC1 and 71% for ANC4.',
        'ANC4 recorded 44 maternal deaths.',
        'Three maternal deaths were reported.',
        'Median time to death was 6 hours.',
        'Median time to death was six hours.',
        'Coverage was seventy-one percent.',
        'A maternal death was reported.',
        'Coverage was ６０％.',
        'Coverage was ¼ of the target.',
        'ANC4 elsewhere: [[fact:1]]',
        '[[fact:2]]',
    ])('rejects model-written or unbound values in %s', (line) => {
        expect(resolveFactLine(line, facts)).toBeNull()
    })
    it('supplies the original indicator, value, unit, place and period together', () => {
        expect(resolveFactLine(factTag(0), facts)).toBe(facts[0])
        expect(resolveFactLine(facts[0], facts)).toBe(facts[0])
        expect(resolveFactLine('Prioritise ANC4 follow-up next quarter.', facts)).toBe('Prioritise ANC4 follow-up next quarter.')
    })
})
