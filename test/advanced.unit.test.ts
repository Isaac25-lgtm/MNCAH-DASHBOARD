// The Advanced analytics page is an inactive preview: it must never show a figure. Every tab is rendered and its visible
// text (SVG geometry excluded) is checked so that only the allowed process facts and labels contain digits.
import './stub-browser'
import { createElement as h, type ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/ui/Layout', () => ({
    Panel: ({ title, extra, children }: { title: ReactNode; extra?: ReactNode; children: ReactNode }) => h('section', null, h('h3', null, title, extra), children),
}))

const ALLOWED = new Set([
    // indicator and form names
    'ANC1', 'ANC4', 'ANC8', 'IPTp3', 'DPT1', 'DPT3', 'PCV3', 'MR1', '105', '108',
    // process facts: models, indicators, districts, history start, e-register start, small-number threshold
    '13', '11', '146', '2021', '2026', '5',
    // step / section numbers, delay numbers, recorded interval categories
    '1', '2', '3', '4', '24', '30',
    // definition: teenage pregnancy = girls under 20
    '20',
    // model name: 12-month average
    '12',
])

const TABS = ['all', 'mpdsr', 'anc', 'deliv', 'epi', 'dq']

async function textOf(tab: string): Promise<string> {
    ;(globalThis as any).location = { hash: tab === 'all' ? '#/predict' : `#/predict/${tab}` }
    vi.resetModules()
    const { AdvancedPage } = await import('../src/ui/pages/Advanced')
    const html = renderToString(h(AdvancedPage))
    return html
        .replace(/<svg[\s\S]*?<\/svg>/g, (svg) => ' ' + [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join(' ') + ' ')
        .replace(/aria-label="([^"]*)"/g, ' $1 ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&quot;/g, '"')
}

describe('Advanced analytics preview shows no figures', () => {
    for (const tab of TABS) {
        it(`tab ${tab}: only allowed numbers, no percentages or decimals`, async () => {
            const text = await textOf(tab)
            expect(text.length).toBeGreaterThan(500)
            expect(text).not.toMatch(/\d\s*%/)
            expect(text).not.toMatch(/\d[.,]\d/)
            const tokens = text.match(/[A-Za-z]*\d+[A-Za-z]*/g) || []
            const bad = [...new Set(tokens.filter((t) => !ALLOWED.has(t)))]
            expect(bad).toEqual([])
        })
    }

    it('MPDSR tab: no causal or individual-level promises', async () => {
        const text = await textOf('mpdsr')
        expect(text).not.toMatch(/sign of thin staffing/i)
        expect(text).not.toMatch(/if removed, would prevent/i)
        expect(text).not.toMatch(/Days since death/i)
        expect(text).not.toMatch(/risk climbs/i)
        expect(text).toMatch(/no text is downloaded/i)
    })
})
