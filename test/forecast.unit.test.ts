import { describe, expect, it } from 'vitest'
import { linearProjection, nextQuarterLabel } from '../src/ui/forecast'

describe('projection', () => {
    it('extends a straight line exactly', () => {
        const p = linearProjection([10, 12, 14, 16, 18])!
        expect(p.next).toBe(20)
        expect(p.lo).toBe(20)
        expect(p.slope).toBe(2)
    })
    it('needs at least 4 points and skips nulls', () => {
        expect(linearProjection([1, null, 2])).toBeNull()
        expect(linearProjection([null, 5, 5, 5, 5])!.next).toBe(5)
    })
    it('labels the next quarter', () => {
        expect(nextQuarterLabel('Q2 25/26')).toBe('Q3 25/26')
        expect(nextQuarterLabel('Q4 25/26')).toBe('Q1 26/27')
    })
})
