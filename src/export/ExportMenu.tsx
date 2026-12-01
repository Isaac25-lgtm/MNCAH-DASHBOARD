import { useEffect, useRef, useState } from 'react'
import { cartoMap } from '../ui/cartomap'
import { nodeToPngBlob } from '../ui/Layout'
import { svgToPngBlob } from '../ui/pages/MapPage'
import { useStore } from '../ui/store'
import { downloadBlob, safeName } from './download'
import { buildSection } from './model'
import { lastFull } from '../ui/reportStore'

const blobToDataUrl = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(b) })
async function imageSize(b: Blob): Promise<{ w: number; h: number }> {
    const bmp = await createImageBitmap(b)
    const out = { w: bmp.width / 2, h: bmp.height / 2 }
    bmp.close()
    return out
}

export function ExportMenu() {
    const store = useStore()
    const [open, setOpen] = useState(false)
    const [busy, setBusy] = useState<string | null>(null)
    const [err, setErr] = useState('')
    const ref = useRef<HTMLDivElement>(null)
    useEffect(() => {
        const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
        document.addEventListener('mousedown', close)
        return () => document.removeEventListener('mousedown', close)
    }, [])
    const { eng, ds, P, CUR, CMP, st, page, rowsFor, subUnits, scope } = store
    const run = async (kind: 'docx' | 'pptx' | 'xlsx') => {
        setBusy(kind)
        setErr('')
        try {
            const mapInd = page === 'map' ? st.mapInd : st.ovMapInd
            const withMap = page === 'map' || page === 'overview'
            const mapSvg = withMap ? cartoMap(eng, ds, st.unit, CUR, mapInd, { names: true, values: page === 'overview' }) : undefined
            const m = buildSection({
                page, eng, ds, P, CUR, CMP, cmpMode: st.cmp, unit: st.unit, focus: st.focus, rowsFor, subUnits, user: scope.displayName, mapSvg, mapInd,
                hasMpdsr: scope.mpdsr.notifications || scope.mpdsr.reviews,
            })
            const base = safeName(`${m.title}_${m.unit}_${CUR.label.split(' (')[0]}`)
            if (kind === 'xlsx') {
                const { buildXlsx } = await import('./xlsx')
                downloadBlob(await buildXlsx(m), base + '.xlsx')
            } else if (kind === 'pptx') {
                const { buildPptx } = await import('./pptx')
                const png = mapSvg ? await blobToDataUrl(await svgToPngBlob(mapSvg, 2400)) : undefined
                downloadBlob(await buildPptx(m, png), base + '.pptx')
            } else if (page === 'report' && lastFull.current && lastFull.current.plan.unitId === st.unit) {
                // full report: its own Word layout (A4 report), figures captured from the screen
                const { buildReportDocx } = await import('./reportDocx')
                const r = lastFull.current
                const images: Record<string, { png: ArrayBuffer; w: number; h: number }> = {}
                for (const n of Array.from(document.querySelectorAll<HTMLElement>('.rp-fig-chart'))) {
                    const b = await nodeToPngBlob(n)
                    images[n.id.replace(/^fig-/, '')] = { png: await b.arrayBuffer(), ...(await imageSize(b)) }
                }
                downloadBlob(await buildReportDocx(r, images), safeName(`${r.plan.title}_${r.plan.unit}_${r.plan.period.split(' (')[0]}`) + '.docx')
            } else {
                const { buildDocx } = await import('./docx')
                const images: { title: string; png: ArrayBuffer; w: number; h: number }[] = []
                const nodes = Array.from(document.querySelectorAll<HTMLElement>('main .card, main .panel')).filter((n) => n.querySelector('svg') && !n.closest('.cmp-card'))
                for (const n of nodes.slice(0, 14)) {
                    const title = (n.querySelector('h3')?.textContent || '').replace(/Details →/, '').trim()
                    const b = await nodeToPngBlob(n)
                    const sz = await imageSize(b)
                    images.push({ title, png: await b.arrayBuffer(), ...sz })
                }
                if (mapSvg) {
                    const b = await svgToPngBlob(mapSvg, 2000)
                    images.push({ title: 'Map', png: await b.arrayBuffer(), w: 1000, h: 707 })
                }
                downloadBlob(await buildDocx(m, images), base + '.docx')
            }
            setOpen(false)
        } catch (e: any) {
            setErr(e?.message || 'Export failed')
        } finally {
            setBusy(null)
        }
    }
    const item = (kind: 'docx' | 'pptx' | 'xlsx', label: string, ic: string, color: string, sub: string) => (
        <button type="button" onClick={() => run(kind)} disabled={!!busy}>
            <span className="em-ic" style={{ background: color }}>
                {ic}
            </span>
            <span>
                {busy === kind ? 'Preparing…' : label}
                <br />
                <span className="muted" style={{ fontSize: 11.5 }}>
                    {sub}
                </span>
            </span>
        </button>
    )
    return (
        <span className="export-wrap" ref={ref}>
            <button type="button" id="exp" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} title="Download this section as Word, PowerPoint or Excel">
                ⬇ Export
            </button>
            {open && (
                <div className="export-menu" role="menu">
                    <div className="em-h">This section: {store.page === 'overview' ? 'Overview' : store.page === 'report' ? lastFull.current?.plan.title || 'Report' : document.querySelector('main h2')?.textContent}</div>
                    {item('docx', 'Word report', 'W', '#2B579A', 'tables, key findings, charts and maps')}
                    {item('pptx', 'PowerPoint presentation', 'P', '#C43E1C', 'editable slides with native tables and charts')}
                    {item('xlsx', 'Excel workbook', 'X', '#217346', 'formatted tables + indicator formulas + README')}
                    <div className="em-note">Every panel also has its own ⬇ button to save it as a picture (PNG). Files use exactly the numbers on screen.</div>
                    {err && <div className="em-note" style={{ color: '#b3261e' }}>{err}</div>}
                </div>
            )}
        </span>
    )
}
