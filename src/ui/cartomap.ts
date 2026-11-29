// Print-composer map sheet (A4 landscape proportions) as one self-contained SVG string: title block, map frame with
// graticule and degree labels, district fills by band, region boundaries, labels, legend with class ranges and counts,
// locator inset, north arrow, scale bar, CRS, sources and date. Literal colours and inline text styles, so the screen,
// the PNG (300 dpi), the SVG and the PDF are identical. All text is XML-escaped.
import type { Engine } from '../engine/engine'
import type { Dataset, Period } from '../engine/types'
import { fmt } from './format'
import { extent, GEO, projector, type Feature } from './maps'

export const MAPW = 1400
export const MAPH = 990
const MF = { x: 34, y: 118, w: 960, h: 778 }
const LP = { x: 1016, y: 118, w: 350 }
const FONT = 'Segoe UI, Roboto, Arial, Helvetica, sans-serif'
const C: Record<string, string> = { G: '#7cc47f', Y: '#ffd35c', R: '#ec7a74', B: '#9fcbf2', N: '#eef1f5' }
export const xmlEsc = (s: unknown): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const degLab = (v: number, pos: string, neg: string) => {
    const a = Math.abs(v)
    const d = Math.floor(a + 1e-9)
    const m = Math.round((a - d) * 60)
    return v === 0 ? '0°' : `${d}°${m ? String(m).padStart(2, '0') + '′' : ''}${v > 0 ? pos : neg}`
}
function wrap(txt: string, max: number): string[] {
    const lines: string[] = []
    let cur = ''
    txt.split(' ').forEach((w) => {
        if ((cur + ' ' + w).trim().length > max) {
            lines.push(cur.trim())
            cur = w
        } else cur += ' ' + w
    })
    if (cur.trim()) lines.push(cur.trim())
    return lines
}
export function bandRanges(eng: Engine, k: string): [string, string][] {
    const u = eng.kUnit(k) === '%' ? '%' : ''
    const f = (v: number) => fmt(v, Number.isInteger(v) ? 0 : 1) + u
    if (eng.isEpi(k)) return [['G', `≥ ${f(90)}`], ['Y', `${f(80)} – ${f(89.9)}`], ['R', `< ${f(80)}`]]
    const i = eng.IND[k]
    const b = i.bands
    const out: [string, string][] = []
    if (i.orientation === 'higher') out.push(['G', `≥ ${f(b.green!)}`], ['Y', `${f(b.yellow!)} – < ${f(b.green!)}`], ['R', `< ${f(b.yellow!)}`])
    else if (i.orientation === 'lower')
        out.push(['G', `${b.green_strict ? '<' : '≤'} ${f(b.green_max!)}`], ['Y', `${b.green_strict ? '≥' : '>'} ${f(b.green_max!)} – ${b.yellow_strict ? '<' : '≤'} ${f(b.yellow_max!)}`], ['R', `${b.yellow_strict ? '≥' : '>'} ${f(b.yellow_max!)}`])
    else out.push(['G', `${f(b.green_lo!)} – ${f(b.green_hi!)}`], ['Y', `${f(b.yellow_lo!)} – < ${f(b.green_lo!)} or > ${f(b.green_hi!)} – ${f(b.yellow_hi!)}`], ['R', `< ${f(b.yellow_lo!)} or > ${f(b.yellow_hi!)}`])
    if (i.bounded) out.push(['B', '> 100% (data-quality flag)'])
    return out
}

export function cartoMap(eng: Engine, ds: Dataset, unit: string, CUR: Period, k: string, opt: { names: boolean; values: boolean }): string {
    const self = ds.units[unit].level === 6 ? ds.units[unit].parent! : unit
    const lvl = ds.units[self].level
    const permitted = (id: string) => !!ds.units[id]
    const focusIds = lvl === 1 ? null : new Set(lvl === 2 ? ds.units[self].children : ds.units[ds.units[self].parent || '']?.children || [self])
    const inFocus = (id: string) => permitted(id) && (!focusIds || focusIds.has(id))
    const focusFeats = GEO.districts.filter((g) => inFocus(g.id))
    if (!focusFeats.length) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAPW} 200"><text x="40" y="100" font-family="${FONT}" font-size="20">No boundaries available for this selection.</text></svg>`
    let [minx, miny, maxx, maxy] = extent(focusFeats)
    const mx = (maxx - minx) * 0.05
    const my = (maxy - miny) * 0.05
    minx -= mx
    maxx += mx
    miny -= my
    maxy += my
    const kc = Math.cos(((miny + maxy) / 2) * (Math.PI / 180))
    const sx = (maxx - minx) * kc
    const sy = maxy - miny
    const sc = Math.min(MF.w / sx, MF.h / sy)
    const ox = MF.x + (MF.w - sx * sc) / 2
    const oy = MF.y + (MF.h - sy * sc) / 2
    const px = (x: number) => ox + (x - minx) * kc * sc
    const py = (y: number) => oy + (maxy - y) * sc
    const path = (c: any): string => (typeof c[0][0] === 'number' ? 'M' + c.map(([x, y]: number[]) => `${px(x).toFixed(1)},${py(y).toFixed(1)}`).join('L') + 'Z' : c.map(path).join(''))
    const vals = Object.fromEntries(GEO.districts.filter((g) => permitted(g.id)).map((g) => { const v = eng.valueOf(g.id, k, CUR); return [g.id, { v, b: eng.bandOf(k, v) }] }))
    const unitTxt = (v: number | null) => (v == null ? 'no value' : eng.kUnit(k) === '%' ? fmt(v) + '%' : `${fmt(v)} ${eng.kUnit(k)}`)
    const title = `${eng.kLabel(k)}${eng.kUnit(k) === '%' ? ' (%)' : ` (${eng.kUnit(k)})`}`
    const place = ds.units[self].name
    const T = (x: number, y: number, size: number, txt: string, extra = '', anchor = 'start') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" style="font-family:${FONT};font-size:${size}px;text-anchor:${anchor};${extra}">${xmlEsc(txt)}</text>`
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAPW} ${MAPH}" width="100%" role="img" aria-label="${xmlEsc(title + ' map, ' + place)}">`
    s += `<defs><clipPath id="mfclip"><rect x="${MF.x}" y="${MF.y}" width="${MF.w}" height="${MF.h}"/></clipPath></defs>`
    s += `<rect width="${MAPW}" height="${MAPH}" fill="#ffffff"/><rect x="12" y="12" width="${MAPW - 24}" height="${MAPH - 24}" fill="none" stroke="#1b2733" stroke-width="1.4"/>`
    s += T(MF.x, 52, 27, `${title} — ${place}`, 'font-weight:700;fill:#0b2545')
    s += T(MF.x, 80, 15, `${CUR.label} · by district / city · Ministry of Health Uganda — MNCAH & EPI performance`, 'fill:#3a4a5c')
    s += `<line x1="${MF.x}" x2="${MAPW - 34}" y1="96" y2="96" stroke="#c9d3de"/>`
    s += `<rect x="${MF.x}" y="${MF.y}" width="${MF.w}" height="${MF.h}" fill="#f3f6f9"/><g clip-path="url(#mfclip)">`
    const step = maxx - minx > 2.6 ? 1 : maxx - minx > 1.2 ? 0.5 : 0.25
    const gx: number[] = []
    const gy: number[] = []
    let gl = ''
    for (let x = Math.ceil(minx / step) * step; x <= maxx; x += step) {
        gx.push(+x.toFixed(4))
        gl += `<line x1="${px(x)}" x2="${px(x)}" y1="${MF.y}" y2="${MF.y + MF.h}"/>`
    }
    for (let y = Math.ceil(miny / step) * step; y <= maxy; y += step) {
        gy.push(+y.toFixed(4))
        gl += `<line x1="${MF.x}" x2="${MF.x + MF.w}" y1="${py(y)}" y2="${py(y)}"/>`
    }
    s += `<g stroke="#c4cfdb" stroke-width="0.6" stroke-dasharray="3 3">${gl}</g>`
    GEO.districts.forEach((g) => {
        if (!permitted(g.id)) {
            s += `<path d="${path(g.coordinates)}" fill="#e6ebf0" fill-opacity="0.5" stroke="#ffffff" stroke-width="0.6"/>`
            return
        }
        const { b } = vals[g.id]
        s += `<path data-id="${g.id}" d="${path(g.coordinates)}" fill="${C[b] || C.N}" fill-opacity="${inFocus(g.id) ? 1 : 0.28}" stroke="#ffffff" stroke-width="0.7" stroke-linejoin="round" style="cursor:pointer"/>`
    })
    s += `<g fill="none" stroke="#4a5866" stroke-width="1.4" stroke-linejoin="round" pointer-events="none">${GEO.regions.map((r) => `<path d="${path(r.coordinates)}"/>`).join('')}</g>`
    if (lvl > 1) {
        const sel: Feature | undefined = lvl === 2 ? GEO.regions.find((r) => r.id === self) : GEO.districts.find((g) => g.id === self)
        if (sel) s += `<path d="${path(sel.coordinates)}" fill="none" stroke="#0b2545" stroke-width="2.6" stroke-linejoin="round" pointer-events="none"/>`
    }
    const cand: { nm: string; fs: number; x: number; y: number; v: number | null }[] = []
    GEO.districts.forEach((g) => {
        if (!g.label || !inFocus(g.id)) return
        const nm = ds.units[g.id].name.replace(/ District$/, '')
        const fs = Math.max(lvl === 1 ? 7 : 9, Math.min(lvl === 1 ? 12 : 16, ((g.lw || 0) * sc * kc) / (nm.length * 0.6)))
        cand.push({ nm, fs, x: px(g.label[0]), y: py(g.label[1]), v: vals[g.id].v })
    })
    cand.sort((a, b) => b.fs - a.fs)
    const placed: number[][] = []
    const halo = 'stroke:#ffffff;stroke-width:2.2px;stroke-opacity:0.55;paint-order:stroke;pointer-events:none'
    cand.forEach((c) => {
        const showV = opt.values && c.v != null
        if (!opt.names && !showV) return
        const w = c.fs * 0.56 * Math.max(c.nm.length, 5) + 4
        const h = (showV ? c.fs * 2.2 : c.fs) + 3
        const box = [c.x - w / 2, c.y - h / 2, c.x + w / 2, c.y + h / 2]
        if (placed.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) return
        placed.push(box)
        if (opt.names) s += T(c.x, c.y - (showV ? c.fs * 0.45 : -c.fs * 0.35), c.fs, c.nm, `font-weight:300;fill:#1a1a1a;fill-opacity:0.8;${halo}`, 'middle')
        if (showV) s += T(c.x, c.y + (opt.names ? c.fs * 0.85 : c.fs * 0.35), c.fs * 0.95, unitTxt(c.v).replace(' /', '/'), `font-weight:700;fill:#0b0b0b;${halo}`, 'middle')
    })
    s += `</g><rect x="${MF.x}" y="${MF.y}" width="${MF.w}" height="${MF.h}" fill="none" stroke="#1b2733" stroke-width="1"/>`
    gx.forEach((x) => {
        const X = px(x)
        if (X < MF.x + 18 || X > MF.x + MF.w - 18) return
        s += `<line x1="${X}" x2="${X}" y1="${MF.y}" y2="${MF.y - 5}" stroke="#1b2733"/><line x1="${X}" x2="${X}" y1="${MF.y + MF.h}" y2="${MF.y + MF.h + 5}" stroke="#1b2733"/>`
        s += T(X, MF.y - 8, 11, degLab(x, 'E', 'W'), 'fill:#3a4a5c', 'middle') + T(X, MF.y + MF.h + 17, 11, degLab(x, 'E', 'W'), 'fill:#3a4a5c', 'middle')
    })
    gy.forEach((y) => {
        const Y = py(y)
        if (Y < MF.y + 14 || Y > MF.y + MF.h - 14) return
        s += `<line x1="${MF.x}" x2="${MF.x - 5}" y1="${Y}" y2="${Y}" stroke="#1b2733"/><line x1="${MF.x + MF.w}" x2="${MF.x + MF.w + 5}" y1="${Y}" y2="${Y}" stroke="#1b2733"/>`
        s += `<text x="${MF.x - 8}" y="${Y + 4}" transform="rotate(-90 ${MF.x - 8} ${Y})" dx="22" style="font-family:${FONT};font-size:11px;fill:#3a4a5c;text-anchor:end">${degLab(y, 'N', 'S')}</text>`
    })
    const nx = MF.x + MF.w - 46
    const ny = MF.y + 26
    s += `<g transform="translate(${nx},${ny})"><circle r="24" fill="#ffffff" fill-opacity="0.85" stroke="#9aa8b6"/><path d="M0,-17 L9,12 L0,6 L-9,12 Z" fill="#1b2733"/><path d="M0,-17 L0,6 L-9,12 Z" fill="#ffffff" stroke="#1b2733" stroke-width="1"/>${T(0, -29, 13, 'N', 'font-weight:700;fill:#1b2733', 'middle')}</g>`
    const pxkm = sc / 111.32
    const target = (MF.w * 0.22) / pxkm
    const niceKm = [5, 10, 20, 25, 50, 75, 100, 150, 200, 250].reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a))
    const seg = (niceKm / 4) * pxkm
    const sbx = MF.x + MF.w - seg * 4 - 52
    const sby = MF.y + MF.h - 34
    s += `<g><rect x="${sbx - 10}" y="${sby - 22}" width="${seg * 4 + 52}" height="44" rx="3" fill="#ffffff" fill-opacity="0.85"/>`
    for (let i = 0; i < 4; i++) s += `<rect x="${sbx + i * seg}" y="${sby}" width="${seg}" height="7" fill="${i % 2 ? '#ffffff' : '#1b2733'}" stroke="#1b2733" stroke-width="0.8"/>`
    ;[0, 2, 4].forEach((i) => (s += T(sbx + i * seg, sby - 5, 11, fmt((niceKm / 4) * i, 0), 'fill:#1b2733', 'middle')))
    s += T(sbx + seg * 4 + 8, sby + 7, 11, 'km', 'fill:#1b2733') + T(sbx, sby + 19, 9.5, 'Approximate at map centre', 'fill:#5b6b7d') + '</g>'
    // legend
    let ly = LP.y
    const counts: Record<string, number> = {}
    focusFeats.forEach((g) => (counts[vals[g.id].b] = (counts[vals[g.id].b] || 0) + 1))
    s += T(LP.x, ly + 4, 16, 'Legend', 'font-weight:700;fill:#0b2545')
    ly += 22
    s += T(LP.x, ly + 6, 13, title, 'font-weight:600;fill:#1b2733')
    ly += 16
    s += T(LP.x, ly + 6, 11.5, `${place} overall: ${unitTxt(eng.valueOf(self, k, CUR))}${eng.isEpi(k) ? ' · provisional bands' : ''}`, 'fill:#5b6b7d')
    ly += 18
    ;[...bandRanges(eng, k), ['N', 'No data'] as [string, string]].forEach(([b, txt]) => {
        s += `<rect x="${LP.x}" y="${ly}" width="30" height="19" fill="${C[b]}" stroke="#8795a3" stroke-width="0.6"/>`
        const lines = wrap(txt, 30)
        lines.forEach((t, j) => (s += T(LP.x + 40, ly + 14 + j * 14, 12.5, t, 'fill:#1b2733')))
        s += T(LP.x + LP.w, ly + 14, 12.5, String(counts[b] || 0), 'font-weight:600;fill:#1b2733', 'end')
        ly += Math.max(25, 14 * lines.length + 11)
    })
    s += T(LP.x + LP.w, ly + 2, 10.5, `number of districts / cities (of ${focusFeats.length})`, 'fill:#5b6b7d', 'end')
    ly += 16
    s += `<line x1="${LP.x}" x2="${LP.x + 30}" y1="${ly + 9}" y2="${ly + 9}" stroke="#4a5866" stroke-width="1.6"/>` + T(LP.x + 40, ly + 13, 12.5, 'Region boundary', 'fill:#1b2733')
    ly += 22
    s += `<rect x="${LP.x}" y="${ly + 1}" width="30" height="16" fill="#dfe5ec" stroke="#ffffff" stroke-width="1.2"/>` + T(LP.x + 40, ly + 13, 12.5, 'District / city boundary', 'fill:#1b2733')
    ly += 22
    if (lvl > 1) {
        s += `<rect x="${LP.x}" y="${ly + 1}" width="30" height="16" fill="none" stroke="#0b2545" stroke-width="2.4"/>` + T(LP.x + 40, ly + 13, 12.5, `Selected: ${place}`, 'fill:#1b2733')
        ly += 22
        s += `<rect x="${LP.x}" y="${ly + 1}" width="30" height="16" fill="#c9d3de" fill-opacity="0.5"/>` + T(LP.x + 40, ly + 13, 12.5, 'Outside the selected area (faded)', 'fill:#1b2733')
        ly += 22
    }
    // locator inset
    ly += 10
    const IW = 170
    const IH = 170
    const IP = projector(extent(GEO.regions), IW, IH, 5)
    const ipath = (c: any): string => (typeof c[0][0] === 'number' ? 'M' + c.map(([x, y]: number[]) => `${(LP.x + IP.px(x)).toFixed(1)},${(ly + IP.py(y)).toFixed(1)}`).join('L') + 'Z' : c.map(ipath).join(''))
    s += `<rect x="${LP.x}" y="${ly}" width="${IW}" height="${IH}" fill="#f3f6f9" stroke="#8795a3" stroke-width="0.8"/>`
    const shadeReg = lvl === 2 ? self : lvl === 3 ? ds.units[self].parent : null
    s += GEO.regions.map((r) => `<path d="${ipath(r.coordinates)}" fill="${r.id === shadeReg ? '#9fb3c8' : '#dfe5ec'}" stroke="#ffffff" stroke-width="0.6"/>`).join('')
    if (lvl > 1) s += `<rect x="${LP.x + IP.px(minx)}" y="${ly + IP.py(maxy)}" width="${IP.px(maxx) - IP.px(minx)}" height="${IP.py(miny) - IP.py(maxy)}" fill="none" stroke="#c0392b" stroke-width="1.6"/>`
    s += T(LP.x + IW + 12, ly + 16, 12.5, 'Location', 'font-weight:600;fill:#1b2733')
    wrap(lvl > 1 ? `Red box = area shown.${shadeReg ? ` Shaded = ${ds.units[shadeReg]?.name ?? ''}.` : ''}` : 'Uganda, 15 health regions.', 22).forEach((t, j) => (s += T(LP.x + IW + 12, ly + 34 + j * 15, 11.5, t, 'fill:#3a4a5c')))
    ly += IH + 18
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    ;[
        ['Data', 'eHMIS (DHIS2) HMIS 105/108 and EPI aggregates, read live.'],
        ['Denominator', 'UBOS population projections (district/city), owner rule D-045.'],
        ['Boundaries', 'eHMIS organisation-unit geometry (146 districts/cities), repaired and simplified.'],
        ['Reference', 'Geographic coordinates, WGS 84 (EPSG:4326); latitude-corrected display.'],
        ['Produced', `${today} · MoH MNCAH & EPI dashboard.`],
    ].forEach(([h, t]) => {
        const lines = wrap(t, 50)
        s += `<text x="${LP.x}" y="${ly}" style="font-family:${FONT};font-size:11px;fill:#1b2733"><tspan style="font-weight:700">${xmlEsc(h)}: </tspan>${xmlEsc(lines[0])}</text>`
        lines.slice(1).forEach((l, j) => (s += T(LP.x, ly + 13 * (j + 1), 11, l, 'fill:#1b2733')))
        ly += 13 * lines.length + 5
    })
    s += T(MF.x, MAPH - 26, 10.5, `Colour bands are the dashboard's MoH thresholds${eng.isEpi(k) ? ' (EPI bands provisional, awaiting UNEPI confirmation)' : ''}. Values above 100% indicate denominator or reporting issues, not performance.`, 'fill:#5b6b7d')
    return s + '</svg>'
}
