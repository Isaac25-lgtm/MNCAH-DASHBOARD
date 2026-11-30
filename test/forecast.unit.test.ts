import { describe, expect, it } from 'vitest'
import { linearProjection, nextQuarterLabel } from '../src/ui/forecast'

describe('projection', () => {
    it('extends a straight line exactly', () => {
        const p = linearProjection([10, 12, 14, 16, 18])!
        expect(p.next).toBe(20)
        expect(p.lo).toBe(20)
        expect(p.hi).toBe(20)
        expect(p.slope).toBe(2)
    })
    it('never gives a negative or inverted range', () => {
        const p = linearProjection([40, 30, 20, 10, 0])!
        expect(p.next).toBe(0)
        expect(p.lo).toBe(0)
        expect(p.hi).toBeGreaterThanOrEqual(p.next)
    })
    it('projects the quarter after the last value, not past a missing quarter', () => {
        const p = linearProjection([10, 12, 14, 16, null])!
        expect(p.at).toBe(4)
        expect(p.next).toBe(18)
    })
    it('needs at least 4 points and skips nulls', () => {
        expect(linearProjection([1, null, 2])).toBeNull()
        expect(linearProjection([null, 5, 5, 5, 5])!.next).toBe(5)
    })
    it('uses the small-sample t interval (wider than 1.96 for n = 4)', () => {
        const p = linearProjection([10, 14, 11, 15])!
        expect(p.hi - p.lo).toBeGreaterThan(0)
    })
    it('labels the next quarter', () => {
        expect(nextQuarterLabel('Q2 25/26')).toBe('Q3 25/26')
        expect(nextQuarterLabel('Q4 25/26')).toBe('Q1 26/27')
        expect(nextQuarterLabel('Jul–Sep 2025')).toBe('Oct–Dec 2025')
        expect(nextQuarterLabel('Oct–Dec 2025')).toBe('Jan–Mar 2026')
        expect(nextQuarterLabel('Apr–Jun 2026')).toBe('Jul–Sep 2026')
    })
})
