// "Download Word report": the full report on screen as an organised Word document (see reportDocx.ts).
import { nodeToPngBlob } from '../ui/Layout'
import { lastFull } from '../ui/reportStore'
import { downloadBlob, safeName } from './download'

async function imageSize(b: Blob): Promise<{ w: number; h: number }> {
    const bmp = await createImageBitmap(b)
    const out = { w: bmp.width / 2, h: bmp.height / 2 }
    bmp.close()
    return out
}

/** `id` is the identity of the report the user is looking at; the download refuses anything else (a changed selection). */
export async function downloadReportWord(id?: string): Promise<void> {
    const r = lastFull.current
    if (!r || (id && r.id !== id)) throw new Error('The report is not ready yet.')
    const { buildReportDocx } = await import('./reportDocx')
    const images: Record<string, { png: ArrayBuffer; w: number; h: number }> = {}
    for (const n of Array.from(document.querySelectorAll<HTMLElement>('.rp-fig-chart'))) {
        const b = await nodeToPngBlob(n)
        images[n.id.replace(/^fig-/, '')] = { png: await b.arrayBuffer(), ...(await imageSize(b)) }
    }
    // the selection must not have changed while the figures were captured
    if (lastFull.current?.id !== r.id) throw new Error('The selection changed while the report was being prepared — please try again.')
    let logo: { png: ArrayBuffer; w: number; h: number } | undefined
    try {
        const res = await fetch('./moh-logo.png')
        if (res.ok) {
            const b = await res.blob()
            const bmp = await createImageBitmap(b)
            logo = { png: await b.arrayBuffer(), w: bmp.width, h: bmp.height }
            bmp.close()
        }
    } catch {
        /* the cover then shows the Ministry's name in text */
    }
    const blob = await buildReportDocx(r, images, logo)
    // last check, immediately before saving: the file must belong to the report now on screen
    if (lastFull.current?.id !== r.id) throw new Error('The selection changed while the report was being prepared — please try again.')
    downloadBlob(blob, safeName(`${r.plan.title}_${r.plan.unit}_${r.plan.period.split(' (')[0]}`) + '.docx')
}
