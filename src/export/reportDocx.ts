// Word version of a full report (A4 portrait), in the same order as the screen: cover, contents, abbreviations,
// acknowledgements, numbered sections with their tables and figures (figures captured from the screen, each followed by
// its insight), previous recommendations, action plan, references, annexes, disclaimer.
import { AlignmentType, BorderStyle, Document, HeadingLevel, ImageRun, Packer, PageBreak, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from 'docx'
import type { RSection, RTable } from '../ui/fullReport'
import { ACK, DATA_NOTE, DISCLAIMER } from '../ui/pages/Report'
import type { FullReport } from '../ui/reportStore'
import { BAND_HEX, BAND_TEXT, fmtCell } from './model'

const NAVY = '1F3864'
const GOLD = 'B8892E'
const runs = (s: string, size = 22, extra: { italics?: boolean; color?: string } = {}) =>
    s
        .split(/(\*\*[^*]+\*\*)/g)
        .filter(Boolean)
        .map((p) => (p.startsWith('**') ? new TextRun({ text: p.slice(2, -2), bold: true, size, ...extra }) : new TextRun({ text: p, size, ...extra })))
const P = (text: string, o: { size?: number; bold?: boolean; color?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number; before?: number; italics?: boolean } = {}) =>
    new Paragraph({ alignment: o.align, spacing: { after: o.after ?? 120, before: o.before }, children: [new TextRun({ text, size: o.size ?? 22, bold: o.bold, color: o.color, italics: o.italics })] })
const H = (text: string, level: 1 | 2) => new Paragraph({ heading: level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2, spacing: { before: level === 1 ? 360 : 240, after: 120 }, children: [new TextRun({ text, color: NAVY, bold: true, size: level === 1 ? 30 : 25 })] })
const thin = { style: BorderStyle.SINGLE, size: 4, color: 'C9D3DE' }
const borders = { top: thin, bottom: thin, left: thin, right: thin }
const cellP = (text: string, o: { bold?: boolean; color?: string; size?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}) =>
    new Paragraph({ alignment: o.align, children: [new TextRun({ text, bold: o.bold, color: o.color, size: o.size ?? 17 })] })

function table(head: string[], rows: { v: string; band?: string | null; bold?: boolean }[][], small = head.length > 7): Table {
    const sz = small ? 14 : 17
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            new TableRow({ tableHeader: true, children: head.map((h) => new TableCell({ borders, shading: { type: ShadingType.CLEAR, color: 'auto', fill: NAVY }, margins: { top: 40, bottom: 40, left: 60, right: 60 }, children: [cellP(h, { bold: true, color: 'FFFFFF', size: sz, align: AlignmentType.CENTER })] })) }),
            ...rows.map(
                (r) =>
                    new TableRow({
                        children: r.map(
                            (c, i) =>
                                new TableCell({
                                    borders,
                                    margins: { top: 30, bottom: 30, left: 60, right: 60 },
                                    shading: c.band && c.band !== 'N' ? { type: ShadingType.CLEAR, color: 'auto', fill: BAND_HEX[c.band] } : undefined,
                                    children: [cellP(c.v, { bold: c.bold || (!!c.band && c.band !== 'N'), color: c.band && c.band !== 'N' ? BAND_TEXT(c.band) : undefined, size: sz, align: i === 0 ? AlignmentType.LEFT : AlignmentType.CENTER })],
                                })
                        ),
                    })
            ),
        ],
    })
}
const rtable = (t: RTable, cap: string) => [
    new Paragraph({ spacing: { before: 200, after: 80 }, children: [new TextRun({ text: cap, bold: true, size: 19, color: NAVY })] }),
    table(t.head, t.rows.map((r) => r.map((c) => ({ v: fmtCell(c.v, c.band), band: c.band, bold: c.bold })))),
]

export async function buildReportDocx(r: FullReport, images: Record<string, { png: ArrayBuffer; w: number; h: number }>, logo?: { png: ArrayBuffer; w: number; h: number }): Promise<Blob> {
    const { plan, text } = r
    const out: (Paragraph | Table)[] = []
    // cover
    if (logo) {
        // the Ministry of Health logo (coat of arms with "The Republic of Uganda / Ministry of Health")
        const h = 260
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 900, after: 600 }, children: [new ImageRun({ type: 'png', data: logo.png, transformation: { width: Math.round((logo.w * h) / logo.h), height: h } })] }))
    } else {
        out.push(P('THE REPUBLIC OF UGANDA', { align: AlignmentType.CENTER, bold: true, size: 26, before: 1600, after: 80 }))
        out.push(P('MINISTRY OF HEALTH', { align: AlignmentType.CENTER, bold: true, size: 30, color: GOLD, after: 900 }))
    }
    out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 300 }, children: [new TextRun({ text: plan.title, bold: true, size: 48, color: NAVY })] }))
    out.push(P(plan.unit, { align: AlignmentType.CENTER, size: 32, bold: true, after: 120 }))
    out.push(P(`${plan.period}${plan.comparison ? ` · compared with ${plan.comparison}` : ''}`, { align: AlignmentType.CENTER, size: 26, after: 1400 }))
    out.push(P(`Data source: eHMIS (DHIS2) · Generated ${r.generatedAt} by ${r.by}`, { align: AlignmentType.CENTER, size: 19, italics: true, color: '5B6B7D' }))
    out.push(new Paragraph({ children: [new PageBreak()] }))
    // contents
    out.push(H('Contents', 1))
    out.push(P('Abbreviations and acronyms'))
    out.push(P('Acknowledgements'))
    plan.sections.forEach((s, i) => {
        out.push(P(`${i + 1}   ${s.title}`, { bold: true, after: 60 }))
        s.sub?.forEach((x, j) => out.push(P(`      ${i + 1}.${j + 1}   ${x.title}`, { after: 60 })))
    })
    out.push(P('References'))
    if (plan.annexes.length) out.push(P('Annexes'))
    out.push(H('Abbreviations and acronyms', 1))
    out.push(table(['Abbreviation', 'Meaning'], plan.abbreviations.map(([a, d]) => [{ v: a, bold: true }, { v: d }]), false))
    out.push(H('Acknowledgements', 1))
    out.push(P(ACK))
    out.push(new Paragraph({ children: [new PageBreak()] }))
    // body
    const body = (s: RSection, no: string, level: 1 | 2) => {
        out.push(H(`${no}   ${s.title}`, level))
        const t = text[s.id]
        if (t && (t.paragraphs.length || t.points.length)) {
            t.paragraphs.forEach((p) => out.push(new Paragraph({ spacing: { after: 140 }, children: runs(p) })))
            if (t.points.length) {
                out.push(P('Key findings', { bold: true, color: NAVY, size: 21, before: 80, after: 60 }))
                t.points.forEach((p) => out.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: runs(p, 21) })))
            }
        } else if (s.ai) s.facts.forEach((f) => out.push(new Paragraph({ bullet: { level: 0 }, children: runs(f, 20) })))
        s.tables.forEach((tb) => out.push(...rtable(tb, `Table ${r.tabNo[tb.id]}. ${tb.title}`)))
        s.figs.forEach((f) => {
            out.push(new Paragraph({ spacing: { before: 220, after: 60 }, children: [new TextRun({ text: `Figure ${r.figNo[f.id]}. ${f.title}`, bold: true, size: 19, color: NAVY })] }))
            const im = images[f.id]
            if (im) {
                const w = Math.min(600, im.w)
                out.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: 'png', data: im.png, transformation: { width: w, height: Math.min(780, Math.round((im.h * w) / im.w)) } })] }))
            }
            const ins = t?.figures?.[f.id]
            if (ins) out.push(new Paragraph({ spacing: { after: 160 }, children: runs(ins, 20, { italics: true, color: '33465C' }) }))
        })
        if (s.id === 'previous') {
            const pv = r.previous
            if (pv && pv.actions.length) {
                out.push(P(`Recommendations from the report for ${pv.period} (status to be completed by the responsible teams)`, { bold: true, size: 19, color: NAVY, before: 120 }))
                out.push(table(['#', 'Recommendation', 'Responsible', 'Timeline', 'Status', 'Comment'], pv.actions.map((a, i) => [{ v: String(i + 1) }, { v: a.action }, { v: a.responsible }, { v: a.timeline }, { v: '' }, { v: '' }]), false))
            } else out.push(P(`No earlier report for ${plan.unit} has been generated with this dashboard. The recommendations in this report will be followed up in the next report.`))
        }
        if (s.id === 'recommendations') {
            const acts = t?.actions || []
            if (acts.length) {
                out.push(P('Action plan', { bold: true, size: 19, color: NAVY, before: 120 }))
                out.push(table(['#', 'Action', 'Level', 'Responsible', 'Timeline', 'Indicator to track'], acts.map((a, i) => [{ v: String(i + 1) }, { v: a.action.replace(/\*\*/g, '') }, { v: a.level }, { v: a.responsible }, { v: a.timeline }, { v: a.indicator }]), false))
            }
        }
        s.sub?.forEach((x, j) => body(x, `${no}.${j + 1}`, 2))
    }
    plan.sections.forEach((s, i) => body(s, String(i + 1), 1))
    out.push(H('References', 1))
    plan.references.forEach((x, i) => out.push(P(`${i + 1}. ${x}`, { size: 20 })))
    if (plan.annexes.length) {
        out.push(new Paragraph({ children: [new PageBreak()] }))
        out.push(H('Annexes', 1))
        plan.annexes.forEach((t, i) => out.push(...rtable(t, `Annex ${String.fromCharCode(65 + i)}. Table ${r.tabNo[t.id]}. ${t.title}`)))
    }
    out.push(P('Data note', { bold: true, size: 20, before: 360, after: 60 }))
    out.push(P(DATA_NOTE, { size: 18, italics: true, color: '33465C' }))
    if (r.hasAi) {
        out.push(P('Disclaimer', { bold: true, size: 20, before: 360, after: 60 }))
        out.push(P(DISCLAIMER, { size: 18, italics: true, color: '33465C' }))
    }
    const doc = new Document({
        creator: r.by,
        title: `${plan.title} — ${plan.unit}`,
        styles: { default: { document: { run: { font: 'Calibri' } } } },
        sections: [{ properties: { page: { margin: { top: 1200, bottom: 1200, left: 1200, right: 1200 } } }, children: out }],
    })
    return await Packer.toBlob(doc)
}
