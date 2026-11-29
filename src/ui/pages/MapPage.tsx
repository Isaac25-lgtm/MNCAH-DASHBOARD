import React, { useMemo } from 'react'
import { r1 } from '../../engine/engine'
import { downloadBlob, safeName } from '../../export/download'
import { cartoMap, MAPH, MAPW } from '../cartomap'
import { Rich, useCtx } from '../common'
import { fmt, shortName } from '../format'
import { benchTxt } from '../insights'
import { MODS, useStore } from '../store'
import { useTip } from '../Tip'

export const mapSvgFile = (svg: string) => '<?xml version="1.0" encoding="UTF-8"?>\n' + svg.replace('width="100%"', `width="${MAPW}" height="${MAPH}"`).replace(/ style="cursor:pointer"/g, '')
export async function svgToPngBlob(svg: string, widthPx = 3508): Promise<Blob> {
    const url = URL.createObjectURL(new Blob([mapSvgFile(svg)], { type: 'image/svg+xml' }))
    try {
        const img = new Image()
        await new Promise<void>((res, rej) => {
            img.onload = () => res()
            img.onerror = () => rej(new Error('image'))
            img.src = url
        })
        const scale = widthPx / MAPW
        const c = document.createElement('canvas')
        c.width = Math.round(MAPW * scale)
        c.height = Math.round(MAPH * scale)
        const g = c.getContext('2d')!
        g.fillStyle = '#fff'
        g.fillRect(0, 0, c.width, c.height)
        g.drawImage(img, 0, 0, c.width, c.height)
        return await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'))
    } finally {
        URL.revokeObjectURL(url)
    }
}

export function mapPageInsights(c: ReturnType<typeof useCtx>, k: string, unit: string): string[] {
    const { eng, ds, CUR, CMP } = c
    const u = ds.units[unit].level === 6 ? ds.units[unit].parent! : unit
    const ids = ds.units[u].level === 3 ? ds.units[ds.units[u].parent || '']?.children || [u] : eng.leaves(u)
    const pct = eng.kUnit(k) === '%'
    const lower = eng.lowerBetter(k)
    const range = !eng.isEpi(k) && eng.IND[k].orientation === 'range'
    const vt = (v: number | null) => (v == null ? '—' : pct ? fmt(v) + '%' : `${fmt(v)} ${eng.kUnit(k)}`)
    const rows = ids
        .map((id) => ({ id, v: eng.valueOf(id, k, CUR) }))
        .filter((r): r is { id: string; v: number } => r.v != null)
        .map((r) => ({ ...r, b: eng.bandOf(k, r.v), over: eng.bandOf(k, r.v) === 'B' || (pct && r.v > 100) }))
    if (!rows.length) return ['No values for this selection.']
    const nm = (id: string) => shortName(ds.units[id].name)
    const cnt = (b: string) => rows.filter((r) => r.b === b).length
    const scope = ds.units[u].level === 3 ? ds.units[ds.units[u].parent || u].name : ds.units[u].name
    const tv = eng.valueOf(u, k, CUR)
    const li = [`**${ds.units[u].name}** overall: **${vt(tv)}** — benchmark ${benchTxt(eng, k)}.`, `Of ${rows.length} districts/cities in ${scope}: **${cnt('G')}** green, **${cnt('Y')}** yellow, **${cnt('R')}** red${cnt('B') ? `, **${cnt('B')}** blue` : ''}.`]
    const ok = rows.filter((r) => !r.over)
    const score = (r: { v: number }) => (range ? -Math.abs(r.v - (eng.IND[k].bands.green_lo! + eng.IND[k].bands.green_hi!) / 2) : lower ? -r.v : r.v)
    ok.sort((a, b) => score(b) - score(a))
    if (ok.length >= 6) {
        li.push(`Strongest: ${ok.slice(0, 3).map((r) => `${nm(r.id)} (${vt(r.v)})`).join(', ')}.`)
        li.push(`Weakest: ${ok.slice(-3).reverse().map((r) => `${nm(r.id)} (${vt(r.v)})`).join(', ')}.`)
    }
    if (ds.units[u].level === 1) {
        const reg = ds.units[u].children.map((r) => { const d = rows.filter((x) => ds.units[x.id].parent === r); return { r, red: d.filter((x) => x.b === 'R').length, n: d.length } }).filter((x) => x.n).sort((a, b) => b.red / b.n - a.red / a.n)
        if (reg[0]?.red) li.push(`Red districts are most concentrated in ${reg.slice(0, 2).filter((x) => x.red).map((x) => `${nm(x.r)} (${x.red} of ${x.n})`).join(' and ')}.`)
    }
    if (CMP && !CMP.missing && !range) {
        const ch = ok
            .map((r) => { const pv = eng.valueOf(r.id, k, CMP); return pv == null || eng.bandOf(k, pv) === 'B' || (pct && pv > 100) ? null : { ...r, d: r1(r.v - pv), pb: eng.bandOf(k, pv) } })
            .filter((x): x is NonNullable<typeof x> => !!x)
        const better = (d: number) => (lower ? d < 0 : d > 0)
        li.push(`Versus ${c.cmpMode === 'yoy' ? 'the same period last year' : 'the previous period'}: **${ch.filter((r) => better(r.d)).length}** of ${ch.length} improved; ${ch.filter((r) => r.pb !== 'R' && r.b === 'R').length} newly red, ${ch.filter((r) => r.pb === 'R' && r.b !== 'R').length} moved out of red.`)
        ch.sort((a, b) => (lower ? a.d - b.d : b.d - a.d))
        const sg = (d: number) => (d > 0 ? '+' : '') + fmt(d)
        if (ch.length > 3) {
            const g = ch.slice(0, 2).filter((r) => better(r.d)).map((r) => `${nm(r.id)} (${sg(r.d)}${pct ? ' points' : ''})`).join(', ') || 'none'
            const f = ch.slice(-2).reverse().filter((r) => !better(r.d) && r.d !== 0).map((r) => `${nm(r.id)} (${sg(r.d)}${pct ? ' points' : ''})`).join(', ') || 'none'
            li.push(`Largest gains: ${g}; largest falls: ${f}.`)
        }
    }
    const blue = rows.filter((r) => r.over).sort((a, b) => b.v - a.v)
    if (blue.length) li.push(`**${blue.length}** above 100% (${blue.slice(0, 4).map((r) => `${nm(r.id)} ${vt(r.v)}`).join(', ')}${blue.length > 4 ? '…' : ''}): check the population denominator, cross-border clients or duplicate reports.`)
    return li
}

export function MapPage() {
    const c = useCtx()
    const { eng, ds, st, set, CUR, select, version } = useStore()
    const tip = useTip()
    const k = st.mapInd
    const svg = useMemo(() => cartoMap(eng, ds, st.unit, CUR, k, { names: st.mapNames, values: st.mapValues }), [eng, ds, st.unit, CUR, k, st.mapNames, st.mapValues, version])
    const fileBase = safeName(`${ds.units[st.unit].name}_${eng.kLabel(k)}_${CUR.label.split(' (')[0]}`)
    const keys = [...Object.keys(eng.IND), ...MODS.epi.keys]
    const hoverId = (e: React.MouseEvent) => (e.target as Element).closest?.('[data-id]')?.getAttribute('data-id') || null
    return (
        <div className="page">
            <section>
                <h2>Map</h2>
                <p className="lede">Print-ready thematic map by district/city, laid out like a GIS print composer: title, legend with class ranges and counts, north arrow, scale bar, graticule, locator inset, reference system and sources. Click a district to select it. The download is identical to what you see.</p>
                <div className="map-tools">
                    <label>
                        Indicator
                        <select value={k} onChange={(e) => set({ mapInd: e.target.value })}>
                            {keys.map((x) => (
                                <option key={x} value={x}>
                                    {eng.kLabel(x)}
                                    {eng.isEpi(x) ? ' (EPI, provisional bands)' : ''}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="chk">
                        <input type="checkbox" checked={st.mapNames} onChange={(e) => set({ mapNames: e.target.checked })} /> District names
                    </label>
                    <label className="chk">
                        <input type="checkbox" checked={st.mapValues} onChange={(e) => set({ mapValues: e.target.checked })} /> Values
                    </label>
                    <span className="map-dl">
                        <button type="button" className="more-btn" onClick={async () => downloadBlob(await svgToPngBlob(svg), fileBase + '.png')}>
                            Download PNG (300 dpi, A4)
                        </button>
                        <button type="button" className="more-btn ghost" onClick={() => downloadBlob(new Blob([mapSvgFile(svg)], { type: 'image/svg+xml' }), fileBase + '.svg')}>
                            SVG (vector)
                        </button>
                        <button
                            type="button"
                            className="more-btn ghost"
                            onClick={() => {
                                const w = window.open('', '_blank')
                                if (!w) return alert('Allow pop-ups to print the map.')
                                w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${fileBase}</title><style>@page{size:A4 landscape;margin:6mm}html,body{margin:0}svg{width:100%;height:auto;display:block}</style></head><body>${mapSvgFile(svg).replace(/^<\?xml[^>]*>\n/, '')}<script>onload=()=>print()<\/script></body></html>`)
                                w.document.close()
                            }}
                        >
                            Print / PDF
                        </button>
                    </span>
                </div>
                <div
                    className="map-sheet"
                    dangerouslySetInnerHTML={{ __html: svg }}
                    onClick={(e) => {
                        const id = hoverId(e)
                        if (id) select(id)
                    }}
                    onMouseMove={(e) => {
                        const id = hoverId(e)
                        if (!id) return tip(null).onMouseLeave()
                        const v = eng.valueOf(id, k, CUR)
                        tip(<><b>{ds.units[id].name}</b><br />{eng.kLabel(k)}: {v == null ? 'no value' : `${fmt(v)} ${eng.kUnit(k)}`}<br />{CUR.label}</>).onMouseMove(e)
                    }}
                    onMouseLeave={() => tip(null).onMouseLeave()}
                />
                <div className="map-ins map-ins-page">
                    <div className="ins-h">
                        Insights <span className="muted">· rule-based draft; AI-written once the AI service is connected</span>
                    </div>
                    <ul>
                        {mapPageInsights(c, k, st.unit).map((x, i) => (
                            <li key={i}>
                                <Rich text={x} />
                            </li>
                        ))}
                    </ul>
                </div>
            </section>
        </div>
    )
}
