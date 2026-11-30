// Period handling: Uganda financial year (July-June), FY quarters, months, calendar years, custom ranges.
import type { Period } from './types'

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const mlab = (m: string): string => `${MON[+m.slice(4) - 1]} ${m.slice(0, 4)}`
/** Exact months of a quarter, e.g. "Jan–Mar 2025" (FY quarters never cross a calendar year). */
export const qRange = (months: string[]): string => (months.length ? `${MON[+months[0].slice(4) - 1]}–${MON[+months[months.length - 1].slice(4) - 1]} ${months[months.length - 1].slice(0, 4)}` : '')
/** FY base year: Jul-Dec belong to the FY starting that year; Jan-Jun to the FY that started the year before. */
export const fyBase = (m: string): number => (+m.slice(4) >= 7 ? +m.slice(0, 4) : +m.slice(0, 4) - 1)
export const fyName = (y: number): string => `FY ${y}/${String(y + 1).slice(2)}`

/** All months from `from` to `to` inclusive, YYYYMM. */
export function monthRange(from: string, to: string): string[] {
    const out: string[] = []
    let y = +from.slice(0, 4)
    let m = +from.slice(4)
    const ty = +to.slice(0, 4)
    const tm = +to.slice(4)
    while (y < ty || (y === ty && m <= tm)) {
        out.push(`${y}${String(m).padStart(2, '0')}`)
        m += 1
        if (m > 12) {
            m = 1
            y += 1
        }
    }
    return out
}

export interface PeriodSets {
    m: Period[]
    q: Period[]
    fy: Period[]
    cy: Period[]
}

/** Build the period pickers from the months that have data (newest first), exactly as the signed-off mock-up. */
export function buildPeriods(M: string[]): PeriodSets {
    const P: PeriodSets = { m: [], q: [], fy: [], cy: [] }
    M.slice()
        .reverse()
        .forEach((m) => P.m.push({ id: m, label: mlab(m), months: [m] }))
    const fys = Array.from(new Set(M.map(fyBase))).sort((a, b) => b - a)
    fys.forEach((y) => {
        const ms = M.filter((m) => fyBase(m) === y)
        if (!ms.length) return
        P.fy.push({
            id: 'fy' + y,
            label:
                fyName(y) +
                (ms.length < 12
                    ? ` (partial: ${mlab(ms[0])} – ${mlab(ms[ms.length - 1])})`
                    : ` (Jul ${y} – Jun ${y + 1})`),
            months: ms,
            partial: ms.length < 12,
        })
        for (let q = 4; q >= 1; q--) {
            const want = [0, 1, 2].map((i) => {
                const mo = 7 + (q - 1) * 3 + i
                const yy = mo > 12 ? y + 1 : y
                return `${yy}${String(((mo - 1) % 12) + 1).padStart(2, '0')}`
            })
            const got = want.filter((m) => M.includes(m))
            if (!got.length) continue
            P.q.push({
                id: `q${y}${q}`,
                label:
                    `Q${q} ${fyName(y)} (${mlab(want[0]).slice(0, 3)}–${mlab(want[2])})` +
                    (got.length < 3 ? ' — partial' : ''),
                months: got,
                partial: got.length < 3,
            })
        }
    })
    const cys = Array.from(new Set(M.map((m) => +m.slice(0, 4)))).sort((a, b) => b - a)
    cys.forEach((y) => {
        const ms = M.filter((m) => m.startsWith(String(y)))
        if (ms.length)
            P.cy.push({
                id: 'cy' + y,
                label:
                    `${y}` +
                    (ms.length < 12 ? ` (partial: ${mlab(ms[0])} – ${mlab(ms[ms.length - 1])})` : ' (Jan – Dec)'),
                months: ms,
                partial: ms.length < 12,
                cy: y,
            })
    })
    return P
}

export function customPeriod(M: string[], from: string, to: string): Period {
    let f = from.replace('-', '')
    let t = to.replace('-', '')
    if (f > t) [f, t] = [t, f]
    const ms = M.filter((m) => m >= f && m <= t)
    return {
        label: ms.length ? `${mlab(ms[0])} – ${mlab(ms[ms.length - 1])}` : 'no months',
        months: ms,
        custom: true,
    }
}

export type CompareMode = 'yoy' | 'prev' | 'none'

/** Same period last year, or the previous period of equal length. */
export function comparePeriod(M: string[], cur: Period, mode: CompareMode): Period | null {
    if (mode === 'none' || !cur.months.length) return null
    const idx = cur.months.map((m) => M.indexOf(m))
    const shift = mode === 'yoy' ? 12 : idx.length
    if (idx[0] - shift < 0)
        return {
            missing: true,
            months: [],
            label:
                mode === 'yoy'
                    ? `same period last year — not available (data loaded from ${mlab(M[0])})`
                    : `previous period — not available (data loaded from ${mlab(M[0])})`,
        }
    const ms = idx.map((i) => M[i - shift])
    return {
        months: ms,
        cy: cur.cy ? cur.cy - 1 : null,
        label: ms.length === 1 ? mlab(ms[0]) : `${mlab(ms[0])} – ${mlab(ms[ms.length - 1])}`,
    }
}

/** Short label used by the deck-format tables (FY2025/26, Q1 FY2025/26, 2025, ...). */
export function shortPeriod(p: Period): string {
    const m = (p.label || '').match(/^FY (\d{4})\/(\d{2})/)
    if (m) return `FY${m[1]}/${m[2]}`
    const ms = p.months || []
    if (ms.length === 12 && ms[0].endsWith('07')) {
        const y = +ms[0].slice(0, 4)
        return `FY${y}/${String(y + 1).slice(2)}`
    }
    if (ms.length === 12 && ms[0].endsWith('01')) return ms[0].slice(0, 4)
    if (ms.length === 3 && ['07', '10', '01', '04'].includes(ms[0].slice(4))) {
        const mo = +ms[0].slice(4)
        const fy = mo >= 7 ? +ms[0].slice(0, 4) : +ms[0].slice(0, 4) - 1
        const q = ({ 7: 1, 10: 2, 1: 3, 4: 4 } as Record<number, number>)[mo]
        return `Q${q} FY${fy}/${String(fy + 1).slice(2)}`
    }
    return (p.label || '').split(' (')[0]
}

/** Periods for trend charts: every month, or every FY quarter (oldest first). */
export function trendPeriods(M: string[], P: PeriodSets, gran: 'm' | 'q'): (Period & { short: string })[] {
    if (gran === 'm')
        return M.map((m) => ({
            months: [m],
            label: mlab(m),
            short: MON[+m.slice(4) - 1] + (m.slice(4) === '01' || m === M[0] ? ' ' + m.slice(2, 4) : ''),
        }))
    return P.q
        .slice()
        .reverse()
        .map((p) => ({
            ...p,
            short: qRange(p.months), // exact months, e.g. "Jul–Sep 2025" (owner request)
        }))
}
