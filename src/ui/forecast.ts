// Indicative projections: ordinary least-squares line through the last (up to 8) quarterly values. Used only to describe
// where a trend is heading if nothing changes - never as a target or a substitute for planning figures.
import { r1 } from '../engine/engine'

export interface Projection {
    next: number
    lo: number
    hi: number
    n: number
    slope: number
}
export function linearProjection(vals: (number | null)[], maxN = 8): Projection | null {
    const pts = vals.map((v, i) => ({ x: i, y: v })).filter((p): p is { x: number; y: number } => p.y != null).slice(-maxN)
    if (pts.length < 4) return null
    const n = pts.length
    const mx = pts.reduce((a, p) => a + p.x, 0) / n
    const my = pts.reduce((a, p) => a + p.y, 0) / n
    const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0)
    const slope = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx
    const icpt = my - slope * mx
    const nx = vals.length
    const next = icpt + slope * nx
    const sd = Math.sqrt(pts.reduce((a, p) => a + (p.y - (icpt + slope * p.x)) ** 2, 0) / Math.max(1, n - 2))
    const se = sd * Math.sqrt(1 + 1 / n + (nx - mx) ** 2 / sxx)
    return { next: r1(Math.max(0, next)), lo: r1(Math.max(0, next - 1.96 * se)), hi: r1(next + 1.96 * se), n, slope: r1(slope) }
}
/** "Q1 24/25" -> "Q2 24/25"; "Q4 24/25" -> "Q1 25/26" */
export function nextQuarterLabel(short: string): string {
    const m = short.match(/Q(\d)\s*(\d{2})\/(\d{2})/)
    if (!m) return 'the next quarter'
    const q = +m[1]
    const a = +m[2]
    return q < 4 ? `Q${q + 1} ${m[2]}/${m[3]}` : `Q1 ${String(a + 1).padStart(2, '0')}/${String(a + 2).padStart(2, '0')}`
}
