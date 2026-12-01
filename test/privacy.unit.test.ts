import { describe, expect, it } from 'vitest'
import { makeVocab, safeQuestion } from '../src/ai/privacy'

describe('chat privacy filter (audit 2)', () => {
    const v = makeVocab(['Gulu District', 'Acholi region', 'anc4: ANC4 coverage'])
    it('keeps a normal dashboard question intact', () => {
        const r = safeQuestion('Which districts in Acholi have the lowest ANC4 coverage in FY2025/26?', v)
        expect(r.text).toBe('Which districts in Acholi have the lowest ANC4 coverage in FY2025/26?')
        expect(r.kept).toBe(1)
    })
    it('removes names and case narrative before anything is sent', () => {
        const r = safeQuestion('Nakato Sarah bled after delivery at Gulu on 3 May and was given oxytocin late', v)
        expect(r.text).not.toMatch(/Nakato|Sarah|bled|oxytocin/)
        expect(r.text).toMatch(/Gulu/)
    })
    it('drops case dates and singular case words (audit 3)', () => {
        const r = safeQuestion('A mother died in Gulu on 12 March 2026', v)
        expect(r.text).not.toMatch(/mother|died|12/)
        expect(safeQuestion('Which district had the most maternal deaths in March 2026?', v).text).toBe('Which district had the most maternal deaths in March 2026?')
        expect(safeQuestion('deaths reported on 03/12/2026', v).text).not.toMatch(/03\/12/)
    })
})
