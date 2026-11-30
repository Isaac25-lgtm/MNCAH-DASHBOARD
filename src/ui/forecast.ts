// Indicative projections: ordinary least-squares line through the last (up to 8) quarterly values, projected one quarter
// beyond the LAST QUARTER THAT HAS A VALUE (trailing gaps are not skipped over silently). The plausible range is a 95%
// prediction interval using Student's t for the small sample, clipped at zero (no indicator here can be negative).
// Used only to describe where a trend is heading if nothing changes - never as a target.
import { r1 } from '../engine/engine'

export interface Projection {
    next: number
    lo: number
    hi: number
    n: number
    slope: number
    /** index (in the input series) of the quarter being projected */
    at: number
}
// two-sided 95% t critical values by degrees of freedom (df = n - 2; n = 4..8)
const T95: Record<number, number> = { 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447 }

export function linearProjection(vals: (number | null)[], maxN = 8): Projection | null {
    const pts = vals.map((v, i) => ({ x: i, y: v })).filter((p): p is { x: number; y: number } => p.y != null).slice(-maxN)
    if (pts.length < 4) return null
    const n = pts.length
    const mx = pts.reduce((a, p) => a + p.x, 0) / n
    const my = pts.reduce((a, p) => a + p.y, 0) / n
    const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0)
    const slope = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx
    const icpt = my - slope * mx
    const at = pts[pts.length - 1].x + 1 // the quarter after the last observed one
    const raw = icpt + slope * at
    const sd = Math.sqrt(pts.reduce((a, p) => a + (p.y - (icpt + slope * p.x)) ** 2, 0) / Math.max(1, n - 2))
    const se = sd * Math.sqrt(1 + 1 / n + (at - mx) ** 2 / sxx)
    const t = T95[n - 2] ?? 1.96
    const next = Math.max(0, raw)
    const lo = Math.max(0, raw - t * se)
    const hi = Math.max(next, raw + t * se)
    return { next: r1(next), lo: r1(Math.min(lo, next)), hi: r1(hi), n, slope: r1(slope), at }
}
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "Jul–Sep 2025" -> "Oct–Dec 2025"; "Oct–Dec 2025" -> "Jan–Mar 2026" (also accepts the older "Q1 24/25" form). */
export function nextQuarterLabel(short: string): string {
    const r = short.match(/^([A-Z][a-z]{2})[–-]([A-Z][a-z]{2}) (\d{4})$/)
    if (r) {
        const end = MONS.indexOf(r[2])
        const y = +r[3] + (end === 11 ? 1 : 0)
        const s = (end + 1) % 12
        return `${MONS[s]}–${MONS[(s + 2) % 12]} ${y}`
    }
    const m = short.match(/Q(\d)\s*(\d{2})\/(\d{2})/)
    if (!m) return 'the next quarter'
    const q = +m[1]
    const a = +m[2]
    return q < 4 ? `Q${q + 1} ${m[2]}/${m[3]}` : `Q1 ${String(a + 1).padStart(2, '0')}/${String(a + 2).padStart(2, '0')}`
}
