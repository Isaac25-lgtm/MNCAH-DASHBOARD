// Audit 3 rules: small-denominator suppression, band-aware "better", account-scoped and strictly earlier previous
// recommendations. Synthetic values only.
import './stub-browser'
import { describe, expect, it } from 'vitest'
import { smallShare, suppressSmall } from '../src/ui/mpdsrAnalysis'
import { isBetter, rankKey } from '../src/ui/reportFacts'
import { previousRecs, saveRecs } from '../src/ui/reportStore'

describe('MPDSR statements on fewer than 5 deaths are withheld', () => {
    it('detects small denominators in both share formats', () => {
        expect(smallShare('Fresh stillbirths with a heartbeat on admission: 1 of 1 (100.0%).')).toBe(true)
        expect(smallShare('Partograph not used: 2/3, 66.7%.')).toBe(true)
        expect(smallShare('Partograph not used in 12 of 40 (30.0%) reviews.')).toBe(false)
        expect(suppressSmall(['a 1 of 2 (50.0%)', 'b 6 of 20 (30.0%)'])).toEqual(['b 6 of 20 (30.0%)'])
    })
})

describe('"better" follows the desired band where there is one', () => {
    const eng = { targetOf: (k: string) => (k === 'cs' ? { band: [5, 15] as [number, number], label: 'desired 5–15' } : { line: 75, label: 'target 75' }), lowerBetter: (k: string) => k === 'pmr' } as any
    it('caesarean section: moving out of 5–15% is worse, moving into it is better', () => {
        expect(isBetter(eng, 'cs', 14, 19)).toBe(false)
        expect(isBetter(eng, 'cs', 19, 14)).toBe(true)
        expect(isBetter(eng, 'cs', 3, 4)).toBe(true)
        expect(rankKey(eng, 'cs', 10)).toBeLessThan(rankKey(eng, 'cs', 18))
    })
    it('other indicators keep their direction', () => {
        expect(isBetter(eng, 'anc4', 40, 50)).toBe(true)
        expect(isBetter(eng, 'pmr', 14, 12)).toBe(true)
    })
})

describe('previous recommendations', () => {
    it('are per account and only from a strictly earlier period', () => {
        const rec = (period: string, start: string, end: string) => ({ period, start, end, at: '2026-12-02T00:00:00Z', actions: [{ action: `act ${period}`, responsible: 'DHT', timeline: 'Next quarter' }] })
        saveRecs('userA', 'anc', 'u1', rec('FY 2030/31', '203007', '203106'))
        saveRecs('userA', 'anc', 'u1', rec('FY 2029/30', '202907', '203006'))
        expect(previousRecs('userA', 'anc', 'u1', '203107')?.period).toBe('FY 2030/31')
        expect(previousRecs('userA', 'anc', 'u1', '203007')?.period).toBe('FY 2029/30')
        expect(previousRecs('userA', 'anc', 'u1', '202907')).toBeNull() // nothing earlier than FY 2029/30
        expect(previousRecs('userB', 'anc', 'u1', '203107')).toBeNull() // another account sees nothing
    })
})

// ---- audit 3 recheck
import { numbersVerified } from '../src/ai/client'
import { fint, fmt } from '../src/ui/format'
import { pcts, processRow } from '../src/ui/pages/Mpdsr'

describe('recheck: numbers bind to their own indicator inside combined chart facts', () => {
    const fig = ['ANC1, ANC4 and IPTp3 coverage by quarter: ANC1 coverage — Jul–Sep 2030 71.0%, Oct–Dec 2030 71.0%; ANC4 coverage — Jul–Sep 2030 44.0%, Oct–Dec 2030 44.0%.']
    it('rejects swapped figures and accepts the right ones', () => {
        expect(numbersVerified('ANC1 was 44.0% and ANC4 was 71.0%.', fig).ok).toBe(false)
        expect(numbersVerified('ANC1 was 71.0% and ANC4 was 44.0%.', fig).ok).toBe(true)
    })
    it('small whole numbers are checked as counts; allowed only as labels, list numbers or time spans', () => {
        expect(numbersVerified('There were 3 maternal deaths.', fig).ok).toBe(false)
        expect(numbersVerified('Delay 3 was the most common delay.', fig).ok).toBe(true)
        expect(numbersVerified('Review progress within 6 months.', fig).ok).toBe(true)
        expect(numbersVerified('1. Strengthen supervision of ANC services.', fig).ok).toBe(true)
    })
})

describe('recheck: a failed HMIS batch is never shown as zero', () => {
    it('formats unknown values as a dash', () => {
        expect(fint(NaN)).toBe('—')
        expect(fmt(NaN)).toBe('—')
    })
    it('an MPDSR process row on a failed batch has no reported count and no rates', () => {
        const p = processRow({ fsb: 0, msb: 0, nd: 0 }, { pdn_com: 3, pdr_com: 2 }, 'per', ['agg'])
        expect(Number.isNaN(p.reported)).toBe(true)
        expect(Object.values(pcts(p)).every((v) => v == null)).toBe(true)
    })
})
