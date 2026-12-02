// @vitest-environment jsdom
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AdvancedPage } from '../src/ui/pages/Advanced'

vi.mock('../src/ui/Layout', () => ({
    Panel: ({ title, extra, children }: { title: ReactNode; extra?: ReactNode; children: ReactNode }) => h('section', null, h('h3', null, title, extra), children),
}))

const ALLOWED = new Set([
    'ANC1', 'ANC4', 'ANC8', 'IPTp3', 'DPT1', 'DPT3', 'PCV3', 'MR1', '105', '108',
    '13', '11', '146', '2021', '2026', '5', // modelling, history and suppression threshold
    '1', '2', '3', '4', '24', '30', '20', '12', // sections, clinical categories and model names
])
const TABS = ['all', 'mpdsr', 'anc', 'deliv', 'epi', 'dq']
let host: HTMLDivElement
let root: Root

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
})

afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
})

function renderTab(tab: string) {
    history.replaceState(null, '', '#/predict/' + tab)
    act(() => root.render(h(AdvancedPage)))
}

function openDetail(key: string) {
    const opener = host.querySelector<HTMLElement>(`[data-aa="${key}"] .aa-hit, button[data-aa="${key}"]`)
    if (!opener) throw new Error('Missing detail opener: ' + key)
    act(() => opener.click())
    const detail = host.querySelector<HTMLElement>('.aa-full')
    if (!detail) throw new Error('Detail did not open: ' + key)
    return detail
}

// Read text nodes individually so neighbouring labels remain separate. Include SVG text and accessible names.
function previewText() {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT)
    const parts = Array.from(host.querySelectorAll('[aria-label]'), (el) => el.getAttribute('aria-label'))
    while (walker.nextNode()) parts.push(walker.currentNode.textContent)
    return parts.join(' ')
}

describe('Advanced analytics preview', () => {
    it.each(TABS)('tab %s shows only allowed numbers, without percentages or decimals', (tab) => {
        renderTab(tab)
        const text = previewText()
        expect(text.length).toBeGreaterThan(500)
        expect(text).not.toMatch(/\d\s*%|\d[.,]\d/)
        const tokens = text.match(/[A-Za-z]*\d+[A-Za-z]*/g) || []
        expect(tokens.filter((token) => !ALLOWED.has(token))).toEqual([])
    })

    it('keeps MPDSR review promises aggregate and descriptive', () => {
        renderTab('mpdsr')
        expect(previewText()).not.toMatch(/sign of thin staffing|if removed, would prevent|Days since death|risk climbs/i)
        expect(previewText()).toMatch(/no text is downloaded/i)
    })

    it('returns to the new programme list when an external address reuses the previous detail key', () => {
        renderTab('mpdsr')
        openDetail('intrapartum-stillbirths')
        history.replaceState(null, '', '#/predict/anc/intrapartum-stillbirths')
        act(() => { window.dispatchEvent(new HashChangeEvent('hashchange')) })
        expect(host.querySelector('.aa-full')).toBeNull()
        expect(host.querySelector('[aria-selected="true"]')?.id).toBe('aa-tab-anc')
    })

    it('names the stillbirth denominator and both coverage checks', () => {
        renderTab('mpdsr')
        const text = openDetail('intrapartum-stillbirths').textContent
        expect(text).toContain('per thousand reported deliveries')
        expect(text).toContain('Review coverage')
        expect(text).toContain('Heartbeat documentation')
        expect(text).not.toMatch(/per births/i)
    })

    it('lists waiting-time categories without drawing frequencies', () => {
        renderTab('mpdsr')
        const visual = openDetail('decision-to-delivery').querySelector('.aa-big')!
        expect(Array.from(visual.querySelectorAll('li'), (li) => li.textContent)).toEqual(['Less than 30 minutes', '30 minutes to 1 hour', 'More than 1 hour', 'Not recorded'])
        expect(visual.querySelector('.aa-bar,svg')).toBeNull()
    })

    it.each([
        ['epi', 'measles-risk', 'Routine MR1 doses', 'Campaign dates and coverage', 'Last campaign'],
        ['anc', 'iptp-season', 'Monthly IPTp3 counts', 'district malaria surveillance series', 'before the high malaria months'],
    ])('separates available and missing inputs for %s', (tab, key, input, missing, unsupported) => {
        renderTab(tab)
        const detail = openDetail(key)
        const fields = Object.fromEntries(Array.from(detail.querySelectorAll('.aa-card dt'), (dt) => [dt.textContent, dt.nextElementSibling?.textContent]))
        expect(fields['Data used']).toContain(input)
        expect(fields['Not available yet']).toContain(missing)
        expect(detail.textContent).not.toContain(unsupported)
    })

    it('describes future training and leaves the direction of forecast error open', () => {
        renderTab('all')
        const detail = openDetail('learning')
        expect(detail.textContent).toContain('Future training runs will exclude')
        expect(detail.querySelector('.aa-big')?.textContent).toContain('Forecast error')
        expect(detail.textContent).not.toMatch(/Error falls|are flagged and kept out/i)
    })
})
