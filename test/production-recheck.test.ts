import './stub-browser'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import registry from '../src/assets/registry.json'
import { loadDataset, type DataEngineLike, type UserScope } from '../src/data/loader'
import { addTimelinessRows, completeTimelinessPage } from '../src/data/transform'
import { Engine } from '../src/engine/engine'
import { buildPeriods, monthRange } from '../src/engine/periods'
import type { Dataset, Registry } from '../src/engine/types'
import { buildSection, type ModelInput } from '../src/export/model'
import { buildReportDocx } from '../src/export/reportDocx'
import { buildXlsx } from '../src/export/xlsx'
import { applyCatchmentEdits, pendingCatchments } from '../src/ui/catchmentStorage'
import { buildPlan } from '../src/ui/fullReport'
import { reviewShareCells, reviewStatistic } from '../src/ui/mpdsrAnalysis'
import { completeReportSection, verifyReport } from '../src/ui/reportVerify'

const months = monthRange('203007', '203106')
const periods = buildPeriods(months)
const period = periods.fy[0]
const district = { id: 'D', name: 'District A', level: 3, parent: null, children: [] }
function setup(gap = false) {
    const ds: Dataset = {
        root: 'D', units: { D: district }, months,
        agg: { D: { anc1: months.map(() => 71), anc4: months.map(() => 44), md: months.map((_, i) => i === 0 ? 7 : 0) } },
        epi: { D: { DPT1: { u1: months.map(() => 10), all: months.map(() => 10) }, DPT3: { u1: months.map(() => 5), all: months.map(() => 5) } } },
        rep: {}, mpdsr: {},
        loadGaps: gap ? [{ source: 'agg', months: ['203008'] }, { source: 'epi', months: ['203008'] }] : [],
    }
    const eng = new Engine(ds, registry as Registry, { D: { 2030: 24000, 2031: 24000 } })
    const model: ModelInput = { page: 'anc', eng, ds, P: periods, CUR: period, CMP: null, cmpMode: 'none', unit: 'D', focus: { anc: 'anc4' }, rowsFor: () => ['D'], subUnits: () => [], user: 'Tester', hasMpdsr: true }
    const plan = (scope: 'anc' | 'mpdsr') => buildPlan({ eng, ds, M: months, P: periods, CUR: period, CMP: null, u: 'D', rf: null, rfUnit: 'D', scope })
    return { ds, eng, model, plan }
}

describe('production recheck on synthetic data', () => {
    it('writes exact cited facts to Word and omits unsupported claims', async () => {
        const p = setup().plan('anc')
        const index = p.allFacts.findIndex((f) => f.startsWith('ANC1, ANC4 and IPTp3 coverage by quarter'))
        expect(index).toBeGreaterThanOrEqual(0)
        const swapped = 'Coverage was 44% for ANC1 and 71% for ANC4.'
        const unsupported = 'Three maternal deaths were reported.'
        const { text } = verifyReport([{ id: 'summary', paragraphs: [], points: [swapped, unsupported, '[[fact:' + (index + 1) + ']]'] }], p.allFacts)
        const doc = await buildReportDocx({ id: 'synthetic', plan: p, text, hasAi: true, previous: null, figNo: {}, tabNo: {}, generatedAt: 'Today', by: 'Tester' }, {})
        const zip = await JSZip.loadAsync(await doc.arrayBuffer())
        const xml = await zip.file('word/document.xml')!.async('string')
        expect(text.summary.points).toEqual([p.allFacts[index]])
        expect(xml).toContain('ANC1, ANC4 and IPTp3 coverage by quarter')
        expect(xml).not.toContain(swapped)
        expect(xml).not.toContain(unsupported)
        expect(xml).not.toContain('[[fact:')
    })

    it('masks every cell of a small share and the median of a single stay', () => {
        expect(reviewShareCells(1, 1)).toEqual([null, null, null])
        expect(reviewShareCells(1, 5)).toEqual([1, 5, 20])
        expect(reviewStatistic(1, 1)).toBeNull()
        expect(reviewStatistic(1, 5)).toBe(1)
    })

    it('withholds partial-period deaths and dropout while preserving complete periods', () => {
        const { eng, plan } = setup(true)
        const facts = plan('mpdsr').allFacts
        expect(facts.some((fact) => fact.includes('batch failed to load'))).toBe(true)
        expect(facts).not.toContainEqual(expect.stringMatching(/deaths reported 7|7 maternal deaths reported/))
        expect(eng.epiCov('D', period).dropout).toBeNull()
        expect(setup().eng.epiCov('D', period).dropout).toBe(50)
    })

    it('omits unavailable ANC formulas and serializes no non-finite MPDSR values', async () => {
        const { model } = setup(true)
        const read = async (input: ModelInput) => {
            const zip = await JSZip.loadAsync(await (await buildXlsx(buildSection(input))).arrayBuffer())
            const files = Object.values(zip.files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name))
            return (await Promise.all(files.map((f) => f.async('string')))).join('')
        }
        expect(await read(model)).not.toContain('<f>')
        expect(await read(setup().model)).toContain('<f>')
        expect(await read({ ...model, page: 'mpdsr' })).not.toContain('<v>NaN</v>')
    })

    it('replays legacy catchments, gives newer operations precedence and retains unrelated account entries', () => {
        const key = 'catchments:synthetic'
        localStorage.setItem(key + ':pending', JSON.stringify({ F: 2000, H: 900 }))
        localStorage.setItem(key + ':ops', JSON.stringify({ H: null }))
        expect(applyCatchmentEdits({ F: 1000, G: 3000, H: 800 }, pendingCatchments(key))).toEqual({ F: 2000, G: 3000 })
    })

    it('requires a complete action plan and every requested figure insight', () => {
        const section = { id: 'recommendations', figs: [{ id: 'f1' }] }
        const action = { action: 'Review reporting completeness', level: 'District', responsible: 'District team', timeline: 'Next quarter', indicator: 'Reporting completeness' }
        const result = (actions: typeof action[], figures: Record<string, string> = { f1: 'Review the evidence.' }) =>
            verifyReport([{ id: section.id, paragraphs: ['Follow the evidence.'], points: [], actions, figures }], [], new Map([[section.id, new Map([['f1', 'Chart fact']])]])).text[section.id]
        expect(completeReportSection(section, result([{ ...action, timeline: '' }]))).toBe(false)
        expect(completeReportSection(section, result(Array(6).fill(action)))).toBe(false)
        const actions = ['ANC1', 'ANC4', 'DPT1', 'DPT3', 'MR1', 'IPTp3'].map((k) => ({ ...action, action: 'Review ' + k }))
        expect(completeReportSection(section, result(actions, {}))).toBe(false)
        expect(completeReportSection(section, result(actions))).toBe(true)
    })

    it('retries malformed timeliness data and records a genuine blank as unknown', async () => {
        const root = { id: 'D', name: district.name, level: 3, path: '/D' }
        const scope: UserScope = { username: 'test', displayName: 'Tester', roots: [root], mpdsr: { notifications: true, reviews: false, certificates: false, programs: { pdn: true, pdr: false, mdn: false, mdr: false } } }
        let detailReads = 0
        const fake: DataEngineLike = { async query({ r }) {
            if (r.resource === 'organisationUnits') return { r: { organisationUnits: [{ ...root, displayName: district.name }] } }
            if (r.resource.startsWith('analytics/events/query/')) {
                if (r.params?.totalPages === true) return { r: { pager: { total: 1 }, rows: [['event']] } }
                detailReads++
                return { r: { headers: [{ name: 'psi' }], rows: [['event']] } }
            }
            return { r: { headers: [], rows: [] } }
        } }
        const loaded = await loadDataset(fake, scope, ['203007'])
        expect(detailReads).toBe(2)
        expect(loaded.ds.mpdsrUnavailable).toContain('per_notif')
        const { ds } = setup()
        const headers = ['psi', 'eventdate', 'ou', 'S.C'].map((name) => ({ name }))
        const good = { headers, rows: [['event', '2030-07-02', 'D', '']] }
        const leafOf = (id: string) => id === 'D' ? id : null
        expect(completeTimelinessPage(good, 1, 'S.C', leafOf)).toBe(true)
        expect(completeTimelinessPage({ headers, rows: [['event', '2030-06-31', 'D', '']] }, 1, 'S.C', leafOf)).toBe(false)
        addTimelinessRows(ds, good, { stage: 'S', column: 'C', metric: 'per_notif', limitDays: 1, via: 'date', leafOf })
        expect(ds.mpdsr.D.per_notif_unk[0]).toBe(1)
    })
})
