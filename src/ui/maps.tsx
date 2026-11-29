// Choropleth maps from the bundled, versioned eHMIS boundary asset (UID-keyed). Units outside the user's permitted area
// are drawn as faint context only: no values, no tooltips.
import geometry from '../assets/geometry.json'
import { bandVar, fmt, shortName } from './format'
import { useStore } from './store'
import { useTip } from './Tip'

export interface Feature {
    id: string
    type: string
    coordinates: any
    label?: [number, number]
    lw?: number
}
export const GEO = geometry as unknown as { districts: Feature[]; regions: Feature[] }

type Pt = [number, number]
export function extent(feats: Feature[]): [number, number, number, number] {
    let minx = 99
    let miny = 99
    let maxx = -99
    let maxy = -99
    const walk = (c: any): void => {
        if (typeof c[0] === 'number') {
            const [x, y] = c as Pt
            minx = Math.min(minx, x)
            maxx = Math.max(maxx, x)
            miny = Math.min(miny, y)
            maxy = Math.max(maxy, y)
        } else c.forEach(walk)
    }
    feats.forEach((f) => walk(f.coordinates))
    return [minx, miny, maxx, maxy]
}
export function projector(ext: [number, number, number, number], W: number, H: number, pad: number) {
    const [minx, miny, maxx, maxy] = ext
    const k = Math.cos(((miny + maxy) / 2) * (Math.PI / 180))
    const sx = (maxx - minx) * k
    const sy = maxy - miny
    const sc = Math.min((W - 2 * pad) / sx, (H - 2 * pad) / sy)
    const px = (x: number) => pad + (x - minx) * k * sc + (W - 2 * pad - sx * sc) / 2
    const py = (y: number) => pad + (maxy - y) * sc + (H - 2 * pad - sy * sc) / 2
    const path = (c: any): string =>
        typeof c[0][0] === 'number' ? 'M' + (c as Pt[]).map(([x, y]) => `${px(x).toFixed(1)},${py(y).toFixed(1)}`).join('L') + 'Z' : (c as any[]).map(path).join('')
    return { px, py, path, sc, k }
}

/** Overview map: regions with name + value at national level; the region's districts below. */
export function LabelledMap({ k }: { k: string }) {
    const { ds, eng, st, CUR, select } = useStore()
    const tip = useTip()
    const u = ds.units[st.unit]
    const lvl = u.level === 6 ? 3 : u.level
    const parent = lvl === 1 ? null : lvl === 2 ? u.id : u.level === 6 ? ds.units[u.parent!].parent : u.parent
    const inScope = (id: string) => !!ds.units[id]
    let feats: Feature[]
    if (lvl === 1 && ds.units[st.unit].children.every((c) => ds.units[c]?.level === 2)) feats = GEO.regions.filter((g) => inScope(g.id))
    else {
        const kids = new Set(parent && ds.units[parent] ? ds.units[parent].children : ds.units[st.unit].children)
        feats = GEO.districts.filter((g) => kids.has(g.id))
    }
    if (!feats.length) return <p className="muted">No boundaries available for this selection.</p>
    const W = 560
    const H = 470
    const P = projector(extent(feats), W, H, 8)
    const placed: number[][] = []
    const selfId = u.level === 6 ? u.parent : u.id
    return (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="map">
            {feats.map((g) => {
                const v = eng.valueOf(g.id, k, CUR)
                return (
                    <path
                        key={g.id}
                        d={P.path(g.coordinates)}
                        fill={bandVar(eng.bandOf(k, v))}
                        stroke="#fff"
                        strokeWidth={g.id === selfId ? 3 : 1}
                        style={{ cursor: 'pointer' }}
                        {...tip(
                            <>
                                <b>{ds.units[g.id].name}</b>
                                <br />
                                {eng.kLabel(k)}: {v == null ? 'no value' : `${fmt(v)} ${eng.kUnit(k)}`}
                            </>,
                            () => select(g.id)
                        )}
                    />
                )
            })}
            {feats.map((g) => {
                if (!g.label) return null
                const v = eng.valueOf(g.id, k, CUR)
                const nm = shortName(ds.units[g.id].name).replace(/ City$/, ' C.')
                const fs = Math.max(9.5, Math.min(14, ((g.lw || 0) * P.sc * P.k) / (nm.length * 0.55)))
                const x = P.px(g.label[0])
                const y = P.py(g.label[1])
                const w = fs * 0.6 * Math.max(nm.length, 6)
                const box = [x - w / 2, y - fs, x + w / 2, y + fs * 1.3]
                if (placed.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) return null
                placed.push(box)
                return (
                    <g key={'t' + g.id} style={{ pointerEvents: 'none' }}>
                        <text x={x} y={y - 2} textAnchor="middle" style={{ fontSize: fs, fill: '#0b0b0b', fillOpacity: 0.8, fontWeight: 400 }}>
                            {nm}
                        </text>
                        <text x={x} y={y + fs} textAnchor="middle" style={{ fontSize: fs, fill: '#0b0b0b', fontWeight: 800 }}>
                            {v == null ? '—' : fmt(v) + (eng.kUnit(k) === '%' ? '%' : '')}
                        </text>
                    </g>
                )
            })}
        </svg>
    )
}

/** Deep-dive mini map: all permitted districts, focus area in full colour, the rest faded. */
export function DistrictMap({ k, H = 460, W = 640 }: { k: string; H?: number; W?: number }) {
    const { ds, eng, st, CUR, select } = useStore()
    const tip = useTip()
    const u = ds.units[st.unit]
    const self = u.level === 6 ? u.parent! : u.id
    const lvl = ds.units[self].level
    const focus = lvl === 1 ? null : new Set(lvl === 2 ? ds.units[self].children : [self])
    const sibs = lvl === 3 ? new Set(ds.units[ds.units[self].parent || '']?.children || []) : null
    const all = GEO.districts
    const extFeats = all.filter((g) => ds.units[g.id] && (!focus || focus.has(g.id) || (sibs && sibs.has(g.id))))
    if (!extFeats.length) return <p className="muted">No boundaries available for this selection.</p>
    const P = projector(extent(extFeats), W, H, 10)
    const placed: number[][] = []
    const cand: { nm: string; fs: number; dim: boolean; x: number; y: number }[] = []
    all.forEach((g) => {
        if (!g.label || !ds.units[g.id]) return
        const dim = !!focus && !focus.has(g.id) && !(sibs && sibs.has(g.id))
        const nm = shortName(ds.units[g.id].name).replace(/ City$/, ' C.')
        const fs = Math.min(13, ((g.lw || 0) * P.sc * P.k) / (nm.length * 0.62))
        if (fs >= 6.5) cand.push({ nm, fs, dim, x: P.px(g.label[0]), y: P.py(g.label[1]) })
    })
    cand.sort((a, b) => Number(a.dim) - Number(b.dim) || b.fs - a.fs)
    return (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="District map">
            {all.map((g) => {
                const permitted = !!ds.units[g.id]
                if (!permitted) return <path key={g.id} d={P.path(g.coordinates)} fill="var(--na)" fillOpacity={0.25} stroke="var(--surface)" strokeWidth={0.5} />
                const v = eng.valueOf(g.id, k, CUR)
                const dim = !!focus && !focus.has(g.id)
                return (
                    <path
                        key={g.id}
                        d={P.path(g.coordinates)}
                        fill={bandVar(eng.bandOf(k, v))}
                        fillOpacity={dim ? 0.18 : 0.9}
                        stroke="var(--surface)"
                        strokeWidth={g.id === self ? 2.5 : 0.6}
                        style={{ cursor: 'pointer' }}
                        {...tip(
                            <>
                                <b>{ds.units[g.id].name}</b>
                                <br />
                                {eng.kLabel(k)}: {v == null ? 'no value' : `${fmt(v)} ${eng.kUnit(k)}`}
                                <br />
                                {CUR.label}
                            </>,
                            () => select(g.id)
                        )}
                    />
                )
            })}
            {all.filter((g) => g.id === self).map((g) => <path key="sel" d={P.path(g.coordinates)} fill="none" stroke="var(--ink)" strokeWidth={2} pointerEvents="none" />)}
            {cand.map((c, i) => {
                const w = c.fs * 0.58 * c.nm.length + 4
                const h = c.fs + 3
                const box = [c.x - w / 2, c.y - h / 2, c.x + w / 2, c.y + h / 2]
                if (placed.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) return null
                placed.push(box)
                return (
                    <text
                        key={i}
                        x={c.x.toFixed(1)}
                        y={c.y.toFixed(1)}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        style={{ fontSize: c.fs, fill: '#1a1a1a', fillOpacity: c.dim ? 0.3 : 0.75, stroke: '#fff', strokeOpacity: c.dim ? 0.15 : 0.3, strokeWidth: 0.8, paintOrder: 'stroke', pointerEvents: 'none', fontWeight: 300, letterSpacing: 0.2 }}
                    >
                        {c.nm}
                    </text>
                )
            })}
        </svg>
    )
}
