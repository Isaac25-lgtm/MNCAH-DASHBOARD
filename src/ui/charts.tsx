// Charts ported from the signed-off mock-up (same geometry, colours and behaviour), as React SVG.
import { type ReactNode } from 'react'
import { MON, mlab } from '../engine/periods'
import type { Band, Period } from '../engine/types'
import { bandVar, fint, fmt } from './format'
import { useTip } from './Tip'

export const SER_COL = ['var(--s1)', 'var(--s2)', 'var(--s3)', '#f2a600']

export function nice(max: number, n = 4): { step: number; top: number } {
    const raw = max / n
    const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)))
    const f = raw / mag
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag
    return { step, top: Math.ceil(max / step) * step || step }
}
const ticks = (max: number, step: number) => {
    const out: number[] = []
    for (let v = 0; v <= max + 1e-9; v += step) out.push(+v.toFixed(6))
    return out
}

export function Legend({ names, note = 'shaded = selected period' }: { names: string[]; note?: string }) {
    return (
        <div className="legend">
            {names.map((n, k) => (
                <span key={n}>
                    <i style={{ background: SER_COL[k] }} />
                    {n}
                </span>
            ))}
            {note && <span className="muted">{note}</span>}
        </div>
    )
}

export interface LineSeries {
    name: string
    vals: (number | null)[]
}
export function LineChart(props: {
    pers: (Period & { short: string })[]
    series: LineSeries[]
    selected: string[]
    line?: number
    band?: [number, number]
    label?: string
    unit: string
    w?: number
    h?: number
    aria: string
}) {
    const tip = useTip()
    const { pers, series, selected } = props
    const Wc = props.w || 640
    const H = props.h || 260
    const pad = { l: 40, r: 14, t: 16, b: 30 }
    const n = pers.length
    const vals = series.flatMap((s) => s.vals).filter((v): v is number => v != null)
    const nk = nice(Math.max(props.line || 0, props.band ? props.band[1] : 0, ...vals, 1) * 1.05)
    const max = nk.top
    const x = (i: number) => pad.l + (n === 1 ? (Wc - pad.l - pad.r) / 2 : ((Wc - pad.l - pad.r) * i) / (n - 1))
    const y = (v: number) => H - pad.b - ((H - pad.t - pad.b) * v) / max
    const sel = new Set(selected)
    const colW = n > 1 ? (Wc - pad.l - pad.r) / (n - 1) : 40
    const step = Math.max(1, Math.ceil((n * 62) / (Wc - pad.l - pad.r)))
    const endY: number[] = []
    const unitS = props.unit === '%' ? '%' : ' ' + props.unit
    return (
        <svg viewBox={`0 0 ${Wc} ${H}`} width="100%" role="img" aria-label={props.aria}>
            {pers.map((p, i) =>
                p.months.some((m) => sel.has(m)) ? <rect key={'s' + i} x={x(i) - colW / 2} y={pad.t} width={colW} height={H - pad.t - pad.b} fill="var(--hover)" /> : null
            )}
            {ticks(max, nk.step).map((v) => (
                <g key={'g' + v}>
                    <line x1={pad.l} x2={Wc - pad.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
                    <text x={pad.l - 6} y={y(v) + 4} textAnchor="end">
                        {+v.toFixed(2)}
                    </text>
                </g>
            ))}
            {props.band && (
                <>
                    <rect x={pad.l} y={y(props.band[1])} width={Wc - pad.l - pad.r} height={y(props.band[0]) - y(props.band[1])} fill="var(--band)" />
                    <text x={Wc - pad.r - 4} y={y(props.band[1]) - 4} textAnchor="end" style={{ fill: 'var(--ink)' }}>
                        {props.label}
                    </text>
                </>
            )}
            {props.line != null && (
                <>
                    <line x1={pad.l} x2={Wc - pad.r} y1={y(props.line)} y2={y(props.line)} stroke="var(--ink)" strokeDasharray="5 4" />
                    {props.label && (
                        <text x={Wc - pad.r - 4} y={y(props.line) - 5} textAnchor="end" style={{ fill: 'var(--ink)' }}>
                            {props.label}
                        </text>
                    )}
                </>
            )}
            {pers.map((p, i) =>
                i % step === 0 || i === n - 1 ? (
                    <text key={'x' + i} x={x(i)} y={H - 10} textAnchor="middle">
                        {p.short}
                    </text>
                ) : null
            )}
            {series.map((sr, k) => {
                let d = ''
                let pen = false
                sr.vals.forEach((v, i) => {
                    if (v == null) {
                        pen = false
                        return
                    }
                    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
                    pen = true
                })
                const li = sr.vals.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).pop()
                let ly = 0
                if (li != null && li >= 0 && series.length <= 4) {
                    ly = y(sr.vals[li]!) - 6
                    while (endY.some((e) => Math.abs(e - ly) < 12)) ly += 13
                    endY.push(ly)
                }
                return (
                    <g key={'l' + k}>
                        <path d={d} fill="none" stroke={SER_COL[k]} strokeWidth={k === 0 ? 2.5 : 2} strokeLinejoin="round" strokeLinecap="round" />
                        {sr.vals.map((v, i) =>
                            v != null && (n <= 16 || i === n - 1) ? (
                                <circle key={i} cx={x(i)} cy={y(v)} r={k === 0 ? 3.5 : 2.5} fill={SER_COL[k]} stroke="var(--surface)" strokeWidth={1.5} />
                            ) : null
                        )}
                        {li != null && li >= 0 && series.length <= 4 && (
                            <text x={Math.min(x(li) + 6, Wc - 60)} y={ly} style={{ fill: 'var(--ink)', fontWeight: 600 }}>
                                {fmt(sr.vals[li])}
                            </text>
                        )}
                    </g>
                )
            })}
            {pers.map((p, i) => (
                <rect
                    key={'h' + i}
                    x={x(i) - colW / 2}
                    y={pad.t}
                    width={colW}
                    height={H - pad.t - pad.b}
                    fill="transparent"
                    {...tip(
                        <>
                            <b>{p.label}</b>
                            {series.map((sr, k) => (
                                <div key={k}>
                                    <span style={{ color: SER_COL[k] }}>●</span> {sr.name}: {sr.vals[i] == null ? '—' : fmt(sr.vals[i]) + unitS}
                                </div>
                            ))}
                        </>
                    )}
                />
            ))}
        </svg>
    )
}

export interface BarItem {
    label: string
    value: number | null
    cls?: Band | null
    tip?: ReactNode
    self?: boolean
    onClick?: () => void
}
export function HBars(props: { items: BarItem[]; target?: number; targetLabel?: string; band?: [number, number]; status?: boolean; pct?: boolean; aria: string }) {
    const tip = useTip()
    const W = 620
    const rowH = 20
    const pad = { l: 130, r: 52, t: 20, b: 24 }
    const H = pad.t + pad.b + props.items.length * rowH
    const nk = nice(Math.max(props.target || 0, ...props.items.map((d) => d.value || 0)) * 1.02 || 1)
    const max = nk.top
    const x = (v: number) => pad.l + ((W - pad.l - pad.r) * v) / max
    return (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={props.aria}>
            {ticks(max, nk.step).map((v) => (
                <g key={v}>
                    <line x1={x(v)} x2={x(v)} y1={pad.t} y2={H - pad.b} stroke="var(--grid)" />
                    <text x={x(v)} y={H - 8} textAnchor="middle">
                        {+v.toFixed(2)}
                    </text>
                </g>
            ))}
            {props.band && <rect x={x(props.band[0])} y={pad.t} width={x(props.band[1]) - x(props.band[0])} height={H - pad.t - pad.b} fill="var(--band)" />}
            {props.items.map((d, i) => {
                const yy = pad.t + i * rowH + 3
                const w = d.value == null ? 0 : Math.max(2, x(d.value) - pad.l)
                return (
                    <g key={i} style={{ cursor: d.onClick ? 'pointer' : 'default' }} {...tip(d.tip ?? <b>{d.label}</b>, d.onClick)}>
                        <rect x={0} y={yy - 3} width={W} height={rowH} fill="transparent" />
                        <text x={pad.l - 6} y={yy + 10} textAnchor="end" style={{ fill: 'var(--ink)' }}>
                            {d.label.length > 20 ? d.label.slice(0, 19) + '…' : d.label}
                        </text>
                        <rect x={pad.l} y={yy} width={w} height={rowH - 7} rx={3} fill={props.status ? bandVar(d.cls) : 'var(--s1)'} {...(d.self ? { stroke: 'var(--ink)', strokeWidth: 1.5 } : {})} />
                        <text x={pad.l + w + 4} y={yy + 10}>
                            {d.value == null ? '—' : fmt(d.value) + (props.pct === false ? '' : '%')}
                        </text>
                    </g>
                )
            })}
            {props.target != null && (
                <>
                    <line x1={x(props.target)} x2={x(props.target)} y1={pad.t - 4} y2={H - pad.b} stroke="var(--ink)" strokeDasharray="4 3" />
                    <text x={x(props.target) + 3} y={pad.t - 7} style={{ fill: 'var(--ink)' }}>
                        {props.targetLabel}
                    </text>
                </>
            )}
        </svg>
    )
}

export function VBars({ items, line }: { items: BarItem[]; line?: number }) {
    const tip = useTip()
    const Wc = 560
    const H = 230
    const pad = { l: 34, r: 8, t: 22, b: 26 }
    const n = items.length
    const nk = nice(Math.max(line || 0, ...items.map((i) => i.value || 0)) * 1.08)
    const max = nk.top
    const bw = (Wc - pad.l - pad.r) / n
    const y = (v: number) => H - pad.b - ((H - pad.t - pad.b) * v) / max
    return (
        <svg viewBox={`0 0 ${Wc} ${H}`} width="100%" role="img" aria-label="bars">
            {ticks(max, nk.step).map((v) => (
                <g key={v}>
                    <line x1={pad.l} x2={Wc - pad.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
                    <text x={pad.l - 4} y={y(v) + 4} textAnchor="end">
                        {+v.toFixed(1)}
                    </text>
                </g>
            ))}
            {items.map((it, i) => {
                const x0 = pad.l + i * bw + 6
                const w = bw - 12
                const v = it.value || 0
                return (
                    <g key={i}>
                        <g {...tip(<><b>{it.label}</b><br />{it.value == null ? 'no doses' : fmt(it.value) + '%'}</>)}>
                            <rect x={x0} y={y(v)} width={w} height={Math.max(0, y(0) - y(v))} rx={4} fill={bandVar(it.cls)} />
                            <text x={x0 + w / 2} y={y(v) - 5} textAnchor="middle" style={{ fill: 'var(--ink)', fontWeight: 700 }}>
                                {it.value == null ? '—' : fmt(it.value)}
                            </text>
                        </g>
                        <text x={x0 + w / 2} y={H - 9} textAnchor="middle">
                            {it.label}
                        </text>
                    </g>
                )
            })}
            {line != null && (
                <>
                    <line x1={pad.l} x2={Wc - pad.r} y1={y(line)} y2={y(line)} stroke="var(--ink)" strokeDasharray="5 4" />
                    <text x={Wc - pad.r} y={y(line) - 4} textAnchor="end" style={{ fill: 'var(--ink)' }}>
                        {line}% (provisional)
                    </text>
                </>
            )}
        </svg>
    )
}

/** Stacked monthly counts over the selected months (or the 12 months ending at the period end). */
export function StackedMonths({ months, selected, series, colors, names }: { months: string[]; selected: string[]; series: number[][]; colors: string[]; names: string[] }) {
    const tip = useTip()
    const W = 620
    const H = 230
    const pad = { l: 44, r: 10, t: 10, b: 26 }
    const sel = new Set(selected)
    const tot = months.map((_, i) => series.reduce((a, s) => a + s[i], 0))
    const nk = nice(Math.max(...tot, 1) * 1.02)
    const max = nk.top
    const bw = (W - pad.l - pad.r) / months.length
    const y = (v: number) => H - pad.b - ((H - pad.t - pad.b) * v) / max
    return (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Monthly counts">
            {ticks(max, nk.step).map((v) => (
                <g key={v}>
                    <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
                    <text x={pad.l - 5} y={y(v) + 4} textAnchor="end">
                        {+v.toFixed(2)}
                    </text>
                </g>
            ))}
            {months.map((m, i) => {
                let acc = 0
                const x0 = pad.l + i * bw + 3
                const w = Math.max(2, bw - 6)
                const on = sel.has(m)
                return (
                    <g key={m}>
                        <g
                            opacity={on ? 1 : 0.35}
                            {...tip(
                                <>
                                    <b>{mlab(m)}</b>
                                    {names.map((n, k) => (
                                        <div key={k}>
                                            {n}: {fint(series[k][i])}
                                        </div>
                                    ))}
                                    {names.length > 1 && <div>Total: {fint(tot[i])}</div>}
                                    {!on && <i>outside selected period</i>}
                                </>
                            )}
                        >
                            <rect x={x0 - 2} y={pad.t} width={w + 4} height={H - pad.t - pad.b} fill="transparent" />
                            {series.map((sr, k) => {
                                const v = sr[i]
                                if (!v) return null
                                const yt = y(acc + v)
                                const yb = y(acc)
                                acc += v
                                return <rect key={k} x={x0} y={yt} width={w} height={Math.max(0, yb - yt - (k < series.length - 1 ? 2 : 0))} fill={colors[k]} rx={k === series.length - 1 ? 3 : 0} />
                            })}
                        </g>
                        {(months.length <= 18 || i % 2 === 0) && (
                            <text x={x0 + w / 2} y={H - 8} textAnchor="middle">
                                {MON[+m.slice(4) - 1]}
                                {m.slice(4) === '01' || i === 0 ? ' ' + m.slice(2, 4) : ''}
                            </text>
                        )}
                    </g>
                )
            })}
        </svg>
    )
}

/** 100% stacked bars by FY quarter. */
export function Composition({ pers, parts, colors, names, selected }: { pers: (Period & { short: string })[]; parts: number[][]; colors: string[]; names: string[]; selected: string[] }) {
    const tip = useTip()
    const Wc = 640
    const H = 240
    const pad = { l: 40, r: 10, t: 10, b: 30 }
    const bw = (Wc - pad.l - pad.r) / pers.length
    const sel = new Set(selected)
    const yy = (v: number) => H - pad.b - ((H - pad.t - pad.b) * v) / 100
    return (
        <svg viewBox={`0 0 ${Wc} ${H}`} width="100%" role="img" aria-label="Composition">
            {[0, 25, 50, 75, 100].map((v) => (
                <g key={v}>
                    <line x1={pad.l} x2={Wc - pad.r} y1={yy(v)} y2={yy(v)} stroke="var(--grid)" />
                    <text x={pad.l - 5} y={yy(v) + 4} textAnchor="end">
                        {v}
                    </text>
                </g>
            ))}
            {pers.map((p, i) => {
                const pr = parts[i]
                const tot = pr.reduce((a, b) => a + b, 0) || 1
                let acc = 0
                const x0 = pad.l + i * bw + 5
                const w = bw - 10
                const on = p.months.some((m) => sel.has(m))
                return (
                    <g key={i}>
                        <g
                            opacity={on ? 1 : 0.55}
                            {...tip(
                                <>
                                    <b>{p.label}</b>
                                    {names.map((n, k) => (
                                        <div key={k}>
                                            {n}: {fint(pr[k])} ({fmt((100 * pr[k]) / tot)}%)
                                        </div>
                                    ))}
                                </>
                            )}
                        >
                            {pr.map((v, k) => {
                                const h = (100 * v) / tot
                                const yt = yy(acc + h)
                                const yb = yy(acc)
                                acc += h
                                return <rect key={k} x={x0} y={yt} width={w} height={Math.max(0, yb - yt - (k < pr.length - 1 ? 1.5 : 0))} fill={colors[k]} />
                            })}
                        </g>
                        <text x={x0 + w / 2} y={H - 10} textAnchor="middle">
                            {p.short}
                        </text>
                    </g>
                )
            })}
        </svg>
    )
}

export function Spark({ vals }: { vals: (number | null)[] }) {
    const w = 156
    const h = 30
    const v = vals.filter((x): x is number => x != null)
    if (v.length < 2) return null
    const mn = Math.min(...v)
    const mx = Math.max(...v)
    const sx = (i: number) => 2 + ((w - 4) * i) / (vals.length - 1)
    const sy = (x: number) => h - 3 - (h - 6) * (mx === mn ? 0.5 : (x - mn) / (mx - mn))
    let d = ''
    let pen = false
    vals.forEach((x, i) => {
        if (x == null) {
            pen = false
            return
        }
        d += `${pen ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(x).toFixed(1)}`
        pen = true
    })
    return (
        <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} aria-hidden="true">
            <path d={d} fill="none" stroke="#0b0b0b" strokeOpacity=".55" strokeWidth={1.6} />
        </svg>
    )
}

/** Deck-style horizontal bars: "Label (n)" with the percentage of N at the end of each bar. */
export function CountBars({ items, N, color = 'var(--s1)', labelW = 210, aria, max }: { items: { label: string; n: number }[]; N: number; color?: string; labelW?: number; aria: string; max?: number }) {
    const tip = useTip()
    const W = 620
    const rowH = 26
    const pad = { l: labelW, r: 58, t: 6, b: 24 }
    const H = pad.t + pad.b + items.length * rowH
    const pcts = items.map((d) => (N ? (100 * d.n) / N : 0))
    const nk = nice(max ?? Math.max(10, ...pcts) * 1.05)
    const top = nk.top
    const x = (v: number) => pad.l + ((W - pad.l - pad.r) * v) / top
    return (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={aria}>
            {ticks(top, nk.step).map((v) => (
                <g key={v}>
                    <line x1={x(v)} x2={x(v)} y1={pad.t} y2={H - pad.b} stroke="var(--grid)" />
                    <text x={x(v)} y={H - 8} textAnchor="middle">
                        {+v.toFixed(1)}
                    </text>
                </g>
            ))}
            {items.map((d, i) => {
                const y = pad.t + i * rowH + 4
                const w = Math.max(d.n ? 2 : 0, x(pcts[i]) - pad.l)
                return (
                    <g key={d.label} {...tip(<><b>{d.label}</b><br />{fint(d.n)} of {fint(N)} ({fmt(pcts[i])}%)</>)}>
                        <rect x={0} y={y - 4} width={W} height={rowH} fill="transparent" />
                        <text x={pad.l - 8} y={y + 12} textAnchor="end" style={{ fill: 'var(--ink)' }}>
                            {d.label.length > 40 ? d.label.slice(0, 39) + '…' : d.label} ({fint(d.n)})
                        </text>
                        <rect x={pad.l} y={y} width={w} height={rowH - 9} rx={3} fill={color} />
                        <text x={pad.l + w + 5} y={y + 12} style={{ fill: 'var(--ink)' }}>
                            {fmt(pcts[i])}%
                        </text>
                    </g>
                )
            })}
        </svg>
    )
}

/** Grouped vertical bars per category (e.g. FY quarters), one bar per series, optional target line. */
export function GroupedBars({ cats, series, target, targetLabel, aria }: { cats: string[]; series: { name: string; values: (number | null)[]; color: string }[]; target?: number; targetLabel?: string; aria: string }) {
    const tip = useTip()
    const W = 640
    const H = 270
    const pad = { l: 36, r: 10, t: 18, b: 30 }
    const vals = series.flatMap((s) => s.values).filter((v): v is number => v != null)
    const nk = nice(Math.max(target || 0, 100, ...vals) * 1.02)
    const top = nk.top
    const y = (v: number) => H - pad.b - ((H - pad.t - pad.b) * v) / top
    const gw = (W - pad.l - pad.r) / Math.max(1, cats.length)
    const bw = (gw - 16) / Math.max(1, series.length)
    return (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={aria}>
            {ticks(top, nk.step).map((v) => (
                <g key={v}>
                    <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
                    <text x={pad.l - 5} y={y(v) + 4} textAnchor="end">
                        {+v.toFixed(1)}
                    </text>
                </g>
            ))}
            {cats.map((c, i) => (
                <g key={c}>
                    {series.map((s, k) => {
                        const v = s.values[i]
                        const x0 = pad.l + i * gw + 8 + k * bw
                        return (
                            <g key={k} {...tip(<><b>{c}</b><br />{s.name}: {v == null ? '—' : fmt(v) + '%'}</>)}>
                                <rect x={x0} y={v == null ? y(0) : y(v)} width={bw - 2} height={v == null ? 0 : Math.max(0, y(0) - y(v))} fill={s.color} rx={2} />
                                {v != null && cats.length <= 6 && (
                                    <text x={x0 + (bw - 2) / 2} y={y(v) - 4} textAnchor="middle" style={{ fontSize: 9.5, fill: 'var(--ink)' }}>
                                        {fmt(v)}
                                    </text>
                                )}
                            </g>
                        )
                    })}
                    <text x={pad.l + i * gw + gw / 2} y={H - 10} textAnchor="middle">
                        {c}
                    </text>
                </g>
            ))}
            {target != null && (
                <>
                    <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} stroke="#c0392b" strokeWidth={1.6} strokeDasharray="7 5" />
                    <text x={W - pad.r - 4} y={y(target) - 5} textAnchor="end" style={{ fill: '#c0392b', fontWeight: 600 }}>
                        {targetLabel}
                    </text>
                </>
            )}
        </svg>
    )
}
