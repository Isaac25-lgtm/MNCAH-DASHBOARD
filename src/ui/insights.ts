// Rule-based insights (the draft the AI will replace once connected). Pure functions; text uses **bold** markers so the
// screen and the Word / PowerPoint / Excel exports share exactly the same wording.
import { mband, r1, type Engine } from '../engine/engine'
import type { Dataset, Period } from '../engine/types'
import { fint, fmt, shortName } from './format'
import { mpdsrUnit } from './mpdsrAnalysis'

export interface Ctx {
    eng: Engine
    ds: Dataset
    CUR: Period
    CMP: Period | null
    cmpMode: 'yoy' | 'prev' | 'none'
}
const vt = (eng: Engine, k: string, v: number | null) => (v == null ? '—' : eng.kUnit(k) === '%' ? fmt(v) + '%' : `${fmt(v)} ${eng.kUnit(k)}`)
export const unitWords = (u: string) => (u === '%' ? '%' : u === '/1,000' ? ' per 1,000' : u === '/100,000' ? ' per 100,000' : ' ' + u)
const colour = (b: string) => ({ G: 'green', Y: 'yellow', R: 'red', B: 'blue', N: 'no data' } as Record<string, string>)[b]

export function benchTxt(eng: Engine, k: string): string {
    if (eng.isEpi(k)) return '≥90% (prov.)'
    const b = eng.IND[k].bands
    const o = eng.IND[k].orientation
    const u = eng.kUnit(k) === '%' ? '%' : eng.kUnit(k)
    return o === 'higher' ? `≥${b.green}${u}` : o === 'lower' ? `${b.green_strict ? '<' : '≤'}${b.green_max}${u}` : `${b.green_lo}–${b.green_hi}${u}`
}

/** Insights under a choropleth map, for the units drawn and the indicator shown. */
export function mapInsights(c: Ctx, k: string, ids: string[], noun: string): string[] {
    const { eng, ds, CUR, CMP } = c
    const pct = eng.kUnit(k) === '%'
    const lower = eng.lowerBetter(k)
    const range = !eng.isEpi(k) && eng.IND[k].orientation === 'range'
    const pts = pct ? ' pts' : ''
    const rows = ids
        .map((id) => ({ id, v: eng.valueOf(id, k, CUR) }))
        .filter((r): r is { id: string; v: number } => r.v != null)
        .map((r) => ({ ...r, b: eng.bandOf(k, r.v), over: eng.bandOf(k, r.v) === 'B' })) // only bounded service ratios; population-based coverage may exceed 100%
    if (!rows.length) return []
    const cnt = (b: string) => rows.filter((r) => r.b === b).length
    const nm = (id: string) => shortName(ds.units[id].name)
    const li = [`**${cnt('G')} of ${rows.length}** ${noun} are green for ${eng.kLabel(k)}, ${cnt('Y')} yellow and ${cnt('R')} red.`]
    const ok = rows.filter((r) => !r.over)
    const mid = range ? (eng.IND[k].bands.green_lo! + eng.IND[k].bands.green_hi!) / 2 : 0
    const score = (r: { v: number }) => (range ? -Math.abs(r.v - mid) : lower ? -r.v : r.v)
    if (ok.length > 1) {
        ok.sort((a, b) => score(b) - score(a))
        li.push(`Strongest: ${nm(ok[0].id)} (${vt(eng, k, ok[0].v)}); weakest: ${nm(ok[ok.length - 1].id)} (${vt(eng, k, ok[ok.length - 1].v)}).`)
    }
    if (CMP && !CMP.missing && !range) {
        const ch = rows
            .filter((r) => !r.over)
            .map((r) => {
                const pv = eng.valueOf(r.id, k, CMP)
                return pv == null || eng.bandOf(k, pv) === 'B' ? null : { ...r, d: r1(r.v - pv) }
            })
            .filter((x): x is NonNullable<typeof x> => !!x)
        if (ch.length > 1) {
            ch.sort((a, b) => (lower ? a.d - b.d : b.d - a.d))
            const up = ch[0]
            const dn = ch[ch.length - 1]
            const sg = (d: number) => (d > 0 ? '+' : '') + fmt(d)
            const parts: string[] = []
            if (lower ? up.d < 0 : up.d > 0) parts.push(`most improved ${nm(up.id)} (${sg(up.d)}${pts})`)
            if (lower ? dn.d > 0 : dn.d < 0) parts.push(`largest decline ${nm(dn.id)} (${sg(dn.d)}${pts})`)
            if (parts.length) li.push(`Versus ${c.cmpMode === 'yoy' ? 'the same period last year' : 'the previous period'}: ${parts.join('; ')}.`)
        }
    }
    const blue = rows.filter((r) => r.over).sort((a, b) => b.v - a.v)
    if (blue.length)
        li.push(`**${blue.length}** ${blue.length === 1 ? noun.replace(/ies$/, 'y').replace(/s$/, '') + ' is' : noun + ' are'} above 100% (${blue.slice(0, 4).map((r) => `${nm(r.id)} ${vt(eng, k, r.v)}`).join(', ')}${blue.length > 4 ? '…' : ''}) — a service count above its own denominator; verify the registers.`)
    return li
}

/** "Key findings" under the deck-format tables. */
export function deckFindings(c: Ctx, keys: string[], kids: string[], u: string): string[] {
    const { eng, ds, CUR } = c
    const out: string[] = []
    const noun = ds.units[u].level === 1 ? 'regions' : ds.units[u].level === 3 ? 'facilities' : 'districts/cities'
    keys.forEach((k) => {
        const v = eng.valueOf(u, k, CUR)
        if (v == null) return
        const b = eng.bandOf(k, v)
        let sent = `**${eng.kLabel(k)}: ${ds.units[u].name} ${fmt(v)}${unitWords(eng.kUnit(k))}** (${colour(b)}; benchmark ${benchTxt(eng, k)}).`
        if (['pmr', 'fsbr', 'mmr'].includes(k)) {
            const sc = eng.scorecard(u, CUR)![k]
            sent += ` ${fint(sc[2])} ${k === 'mmr' ? 'maternal deaths' : k === 'fsbr' ? 'fresh stillbirths' : 'perinatal deaths'} among ${fint(sc[3])} ${k === 'mmr' ? 'live births' : 'deliveries'}.`
        }
        if (k === 'ifa') sent += ' Counted with the new element AN10b from 1 July 2025; values far above 100% suggest the element counts more than first-visit clients.'
        const rs = kids
            .map((r) => ({ r, v: eng.valueOf(r, k, CUR) }))
            .filter((x): x is { r: string; v: number } => x.v != null)
            .map((x) => ({ ...x, b: eng.bandOf(k, x.v), over: eng.bandOf(k, x.v) === 'B' }))
        if (rs.length > 1) {
            const n = (bb: string) => rs.filter((x) => x.b === bb).length
            sent += ` ${n('G')} of ${rs.length} ${noun} meet the benchmark, ${n('Y')} yellow, ${n('R')} red.`
            const ok = rs.filter((x) => !x.over)
            const bad = (x: { v: number }) => (k === 'cs' ? Math.abs(x.v - 10) : eng.lowerBetter(k) ? x.v : -x.v)
            ok.sort((p, q) => bad(q) - bad(p))
            const nm = (x: { r: string; v: number }) => `${shortName(ds.units[x.r].name)} ${fmt(x.v)}`
            const worst = ok.filter((x) => x.b === 'R' || x.b === 'Y').slice(0, 3)
            if (worst.length) sent += ` ${k === 'cs' ? 'Furthest from 5–15%' : eng.lowerBetter(k) ? 'Highest' : 'Lowest'}: ${worst.map(nm).join(', ')}.`
            const best = ok.slice().reverse().filter((x) => x.b === 'G').slice(0, 2)
            if (best.length && worst.length) sent += ` Best: ${best.map(nm).join(', ')}.`
            const over = rs.filter((x) => x.over)
            if (over.length) sent += ` ${over.length} above 100% (service count above its own denominator — data-quality check: ${over.slice(0, 3).map(nm).join(', ')}${over.length > 3 ? '…' : ''}).`
        }
        out.push(sent)
    })
    if (keys.includes('mmr')) out.push('District maternal mortality ratios rest on small counts; read them with the death counts.')
    if (keys.some(eng.isEpi)) out.push('EPI bands are provisional (OD-34) until UNEPI confirms targets.')
    return out
}

export interface OverviewExtras {
    gains: { label: string; delta: string; up: boolean }[] | null
    alerts: { color: string; text: string; n: number; of: number | null }[]
    insights: { kind: 'ok' | 'warn' | 'act'; text: string }[]
    matReviewed: { pct: number | null; inTime: number; usable: number }
}
const deltaTxt = (eng: Engine, k: string, d: number) => `${d >= 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}${eng.kUnit(k) === '%' ? ' pp' : ' ' + eng.kUnit(k)}`

export function overviewExtras(c: Ctx, u: string, outlierCount: number): OverviewExtras {
    const { eng, ds, CUR, CMP } = c
    const s = eng.scorecard(u, CUR)!
    const a = eng.agg(u, CUR)
    const sp = CMP && !CMP.missing ? eng.scorecard(u, CMP) : null
    const IND = eng.IND
    const mpU = mpdsrUnit(ds, u)
    const am = mpU === u ? a : eng.agg(mpU, CUR)
    const m = am.mp
    const aggGap = eng.gapIn('agg', CUR)
    const rv = aggGap ? NaN : am.s.md || 0 // denominator: reported maternal deaths of the MPDSR unit (owner's deck method, E33)
    const unavailable = c.ds.mpdsrUnavailable || []
    const mr = rv && !unavailable.includes('mat_review') && !unavailable.includes('mdr') ? r1((100 * (m.mat_review_in || 0)) / rv) : null
    let gains: OverviewExtras['gains'] = null
    if (sp) {
        const ch = Object.keys(IND)
            .filter((k) => k !== 'ifa' && IND[k].orientation !== 'range' && s[k][0] != null && sp[k][0] != null && s[k][1] !== 'B' && sp[k][1] !== 'B')
            .map((k) => ({ k, d: s[k][0]! - sp[k][0]!, good: IND[k].orientation === 'higher' ? s[k][0]! - sp[k][0]! : sp[k][0]! - s[k][0]! }))
        const rel = (x: { k: string; good: number }) => x.good / (Math.abs(sp[x.k][0]!) || 1)
        const ups = ch.filter((x) => x.good > 0).sort((p, q) => rel(q) - rel(p)).slice(0, 4)
        const dns = ch.filter((x) => x.good < 0).sort((p, q) => rel(p) - rel(q)).slice(0, 3)
        gains = [...ups.map((x) => ({ label: IND[x.k].label, delta: deltaTxt(eng, x.k, x.d), up: true })), ...dns.map((x) => ({ label: IND[x.k].label, delta: deltaTxt(eng, x.k, x.d), up: false }))]
    }
    const L = eng.leaves(u)
    const nL = L.length
    const cnt = (f: (l: string) => boolean) =>
        L.filter((l) => {
            try {
                return f(l)
            } catch {
                return false
            }
        }).length
    const sc = (l: string) => eng.scorecard(l, CUR)!
    const alerts = [
        { color: 'var(--crit)', text: 'Teenage pregnancy ≥13% of ANC1', n: cnt((l) => (sc(l).teen[0] ?? -1) >= 13), of: nL },
        { color: 'var(--crit)', text: 'ANC4 coverage below 50%', n: cnt((l) => sc(l).anc4[0] != null && sc(l).anc4[0]! < 50), of: nL },
        { color: 'var(--crit)', text: 'MMR above 300 per 100,000 live births', n: cnt((l) => (sc(l).mmr[0] ?? -1) > 300), of: nL },
        { color: 'var(--warn)', text: 'DPT3 coverage below 80% (provisional band)', n: cnt((l) => { const v = eng.valueOf(l, 'epi:DPT3', CUR); return v != null && v < 80 }), of: nL },
        { color: 'var(--warn)', text: 'Perinatal deaths reviewed ≤7 days below 75%', n: cnt((l) => { if (aggGap || unavailable.includes('per_review') || unavailable.includes('pdr')) return false; const ag = eng.agg(l, CUR); const i = ag.mp.per_review_in || 0; const v = (ag.s.fsb || 0) + (ag.s.msb || 0) + (ag.s.nd || 0); return v >= 5 && (100 * i) / v < 75 }), of: nL },
        { color: 'var(--dq)', text: 'Resuscitation above 100% (data quality)', n: cnt((l) => sc(l).resus[1] === 'B'), of: nL },
        { color: 'var(--warn)', text: 'HMIS 105 reporting completeness below 80%', n: cnt((l) => { const q = eng.repFor(l, CUR); return !!q.r105.exp && (100 * q.r105.act) / q.r105.exp < 80 }), of: nL },
        { color: 'var(--dq)', text: 'Extreme outlier values in period', n: outlierCount, of: null },
    ]
    const insights: OverviewExtras['insights'] = []
    if (sp) {
        const ch = Object.keys(IND).filter((k) => k !== 'ifa' && IND[k].orientation !== 'range' && s[k][0] != null && sp[k][0] != null)
        const better = ch.filter((k) => (IND[k].orientation === 'higher' ? s[k][0]! > sp[k][0]! : s[k][0]! < sp[k][0]!))
        insights.push({ kind: 'ok', text: `**${better.length} of ${ch.length}** tracked indicators improved compared with ${CMP!.label}.` })
    }
    const kids = ds.units[u].children
    if (kids.length) {
        const worst = (k: string, hi: boolean) => kids.map((x) => [x, eng.valueOf(x, k, CUR)] as const).filter((x) => x[1] != null).sort((p, q) => (hi ? q[1]! - p[1]! : p[1]! - q[1]!))[0]
        const w4 = worst('anc4', false)
        const wt = worst('teen', true)
        const wd = worst('epi:DPT3', false)
        const parts: string[] = []
        if (w4) parts.push(`Lowest ANC4: **${ds.units[w4[0]].name}** (${fmt(w4[1])}%).`)
        if (wt) parts.push(`Highest teenage pregnancy: **${ds.units[wt[0]].name}** (${fmt(wt[1])}%).`)
        if (wd) parts.push(`Lowest DPT3: **${ds.units[wd[0]].name}** (${fmt(wd[1])}%).`)
        if (parts.length) insights.push({ kind: 'warn', text: parts.join(' ') })
    } else {
        const reds = Object.keys(IND).filter((k) => s[k][1] === 'R').map((k) => IND[k].label)
        insights.push({ kind: 'warn', text: reds.length ? `Red for **${ds.units[u].name}**: ${reds.join(', ')}.` : `No red indicators for ${ds.units[u].name}.` })
    }
    const acts: string[] = []
    if (s.teen[1] === 'R') acts.push('adolescent-friendly ANC and community outreach to reduce teenage pregnancy')
    if (s.anc4[1] && s.anc4[1] !== 'G') acts.push('follow-up of ANC1 clients to improve ANC4 continuity')
    if (mr != null && mr < 100) acts.push('hold maternal death reviews within 7 days of death')
    if (s.resus[1] === 'B') acts.push('verify resuscitation and asphyxia registers (values above 100%)')
    if (outlierCount) acts.push('correct suspected outlier entries at source')
    insights.push({ kind: 'act', text: acts.length ? 'Suggested focus: ' + acts.slice(0, 4).join('; ') + '.' : 'No rule-based actions triggered.' })
    return { gains, alerts, insights, matReviewed: { pct: mr, inTime: m.mat_review_in || 0, usable: rv } }
}

export { mband }


/** Key findings for the year-on-year deck table (e.g. "FY2024/25 vs FY2025/26"). */
export function compareFindings(c: Ctx, keys: string[], kids: string[], u: string): string[] {
    const { eng, ds, CUR, CMP } = c
    if (!CMP || CMP.missing) return []
    const out: string[] = []
    const better = (k: string, a: number, b: number) => (eng.lowerBetter(k) ? b < a : k === 'cs' ? Math.abs(b - 10) < Math.abs(a - 10) : b > a)
    const col = (b: string) => ({ G: 'green', Y: 'yellow', R: 'red', B: 'blue', N: 'no data' } as Record<string, string>)[b]
    keys.forEach((k) => {
        if (k === 'ifa') {
            out.push(`**${eng.kLabel(k)}:** not compared — the reporting element changed on 1 July 2025 (series break).`)
            return
        }
        const a = eng.valueOf(u, k, CMP)
        const b = eng.valueOf(u, k, CUR)
        if (a == null || b == null) return
        const ba = eng.bandOf(k, a)
        const bb = eng.bandOf(k, b)
        const dq = ba === 'B' || bb === 'B'
        const dir = a === b ? 'unchanged' : better(k, a, b) ? 'improved' : 'worsened'
        const move = dq ? ' (above 100% — data-quality flag, not performance)' : ba !== bb ? ` (${col(ba)} → ${col(bb)})` : ` (stayed ${col(bb)})`
        let sent = `**${eng.kLabel(k)} ${dq ? 'changed' : dir}:** ${ds.units[u].name} ${fmt(a)} → ${fmt(b)}${unitWords(eng.kUnit(k))}${move}.`
        if (['mmr', 'pmr', 'fsbr'].includes(k)) {
            const sa = eng.scorecard(u, CMP)![k]
            const sb = eng.scorecard(u, CUR)![k]
            sent += ` ${k === 'mmr' ? 'Maternal deaths' : k === 'fsbr' ? 'Fresh stillbirths' : 'Perinatal deaths'} ${fint(sa[2])} → ${fint(sb[2])}.`
        }
        const ch = kids
            .map((r) => {
                const x = eng.valueOf(r, k, CMP)
                const y = eng.valueOf(r, k, CUR)
                if (x == null || y == null || eng.bandOf(k, x) === 'B' || eng.bandOf(k, y) === 'B') return null
                return { r, x, y, bx: eng.bandOf(k, x), by: eng.bandOf(k, y), gain: (better(k, x, y) ? 1 : -1) * Math.abs(y - x) }
            })
            .filter((x): x is NonNullable<typeof x> => !!x)
        if (ch.length > 1) {
            const nm = (q: { r: string; x: number; y: number }) => `${shortName(ds.units[q.r].name)} ${fmt(q.x)} → ${fmt(q.y)}`
            const worst = ch.filter((q) => q.gain < 0).sort((p, q) => p.gain - q.gain).slice(0, 2)
            const best = ch.filter((q) => q.gain > 0).sort((p, q) => q.gain - p.gain).slice(0, 2)
            if (worst.length) sent += ` Largest deterioration: ${worst.map(nm).join('; ')}.`
            if (best.length) sent += ` Largest improvement: ${best.map(nm).join('; ')}.`
            const toRed = ch.filter((q) => q.by === 'R' && q.bx !== 'R').length
            const outRed = ch.filter((q) => q.bx === 'R' && q.by !== 'R').length
            if (toRed) sent += ` Newly red: ${toRed}.`
            if (outRed) sent += ` Out of red: ${outRed}.`
        }
        out.push(sent)
    })
    if (keys.includes('mmr')) out.push('District maternal mortality ratios rest on small counts; read them alongside the death counts rather than as stable trends.')
    return out
}

/** Deck wording for rate denominators (owner's slides). */
export const unitLong = (eng: { kUnit: (k: string) => string }, k: string): string =>
    ({ pmr: '/1,000 deliveries', fsbr: '/1,000 deliveries', mmr: '/100,000 live births' } as Record<string, string>)[k] || eng.kUnit(k)
