// Full reports: structure (MoH format, no methodology, data quality before discussion), request size, and the checking
// of AI text against the verified figures. Plan tests use the local eHMIS extract and skip without it.
import './stub-browser'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import population from '../src/assets/population.json'
import registry from '../src/assets/registry.json'
import { Engine } from '../src/engine/engine'
import { buildPeriods, comparePeriod } from '../src/engine/periods'
import type { Dataset } from '../src/engine/types'
import { buildPlan, REP_SCOPES, type RepScope } from '../src/ui/fullReport'
import { verifyReport } from '../src/ui/reportVerify'

const FX = join(__dirname, 'fixtures', 'dataset_2026-11-29.js')
const HAVE = existsSync(FX)
function dataset(): Dataset {
    const raw = readFileSync(FX, 'utf8')
    const D = JSON.parse(raw.slice(raw.indexOf('=') + 1).trim().replace(/;$/, ''))
    const units: Dataset['units'] = {}
    for (const [id, u] of Object.entries<any>(D.units)) units[id] = { id, name: u.name, level: u.level, parent: u.parent ?? null, children: u.children ?? [] }
    return { months: D.months, units, root: 'akV6429SUqu', agg: D.agg, epi: D.epi, mpdsr: D.mpdsr, rep: D.rep }
}

describe.skipIf(!HAVE)('full report plan', () => {
    const ds = HAVE ? dataset() : (null as unknown as Dataset)
    const eng = HAVE ? new Engine(ds, registry as any, (population as any).pop) : (null as unknown as Engine)
    const M = HAVE ? ds.months : []
    const P = buildPeriods(M)
    const CUR = P.fy.find((p) => p.months.length === 12) || P.fy[0]
    const CMP = HAVE ? comparePeriod(M, CUR, 'yoy') : null
    const plan = (scope: RepScope, u = ds.root) => buildPlan({ eng, ds, M, P, CUR, CMP, u, rf: null, rfUnit: u, scope })

    it('follows the report format: no methodology, data quality just before the discussion', () => {
        const ids = plan('overall').sections.map((s) => s.id)
        expect(ids).toEqual(['summary', 'background', 'results', 'scorecard', 'dq', 'discussion', 'challenges', 'previous', 'conclusions', 'recommendations', 'wayforward'])
        expect(plan('overall').sections.some((s) => /method/i.test(s.title))).toBe(false)
        // the data quality report has data quality as its results, so no separate data quality section
        expect(plan('dq').sections.map((s) => s.id)).not.toContain('dq')
    })
    it('every section report has results, figures and tables, and fits the request limit', () => {
        for (const sc of REP_SCOPES) {
            const p = plan(sc)
            const res = p.sections.find((s) => s.id === 'results')!
            expect(res.sub!.length).toBeGreaterThan(0)
            expect(res.sub!.flatMap((x) => x.figs).length).toBeGreaterThan(0)
            expect(p.sections.flatMap((s) => [...s.tables, ...(s.sub || []).flatMap((x) => x.tables)]).length).toBeGreaterThan(0)
            // both AI requests together carry every fact; each must stay well under the gateway's 250 kB limit
            expect(JSON.stringify(p.allFacts).length).toBeLessThan(120000)
            // every figure has its values in words, so its insight can be checked
            for (const f of [...p.sections, ...res.sub!].flatMap((s) => s.figs)) expect(f.fact.length).toBeGreaterThan(20)
        }
    })
    it('works for a district and a region', () => {
        const region = ds.units[ds.root].children[0]
        const district = ds.units[region].children[0]
        for (const u of [region, district]) {
            const p = plan('overall', u)
            expect(p.unit).toBe(ds.units[u].name)
            expect(p.allFacts.length).toBeGreaterThan(10)
        }
    })
})

describe('AI report text uses complete dashboard facts', () => {
    const facts = [
        'ANC4 coverage, Region A, FY 2030/31: 44.0%.',
        'ANC1 coverage, Region A, FY 2030/31: 71.0%.',
    ]
    const figureFacts = new Map([['area:anc', new Map([['f1', facts[0]]])]])
    it('resolves only standalone references and checks every action field', () => {
        const { text } = verifyReport([{
            id: 'area:anc',
            paragraphs: ['ANC remains a priority. Coverage was 44.0% for ANC1.'],
            points: ['[[fact:2]]', 'Three maternal deaths were reported.', 'ANC4 recorded 44 maternal deaths.'],
            figures: { f1: '[[fact:1]]', f2: '[[fact:2]]' },
            actions: [
                { action: 'Follow up ANC1 clients', level: 'District', responsible: 'District Health Team', timeline: 'Next quarter', indicator: 'ANC4 coverage' },
                { action: 'Supervise ANC services', level: 'District', responsible: '', timeline: 'Next quarter', indicator: 'ANC4 coverage' },
                { action: 'Raise ANC4 to 80%', level: 'National', responsible: 'Programme team', timeline: 'Immediately', indicator: 'ANC4 coverage' },
            ],
        }], facts, figureFacts)
        const section = text['area:anc']
        expect(section.paragraphs).toEqual(['ANC remains a priority.'])
        expect(section.points).toEqual([facts[1]])
        expect(section.figures).toEqual({ f1: facts[0] })
        expect(section.actions?.map((a) => a.action)).toEqual(['Follow up ANC1 clients'])
    })
    it('rejects a reference to a different figure, even on a cache recheck', () => {
        for (const insight of ['[[fact:2]]', facts[1]]) {
            const { text } = verifyReport([{ id: 'area:anc', paragraphs: [], points: [], figures: { f1: insight } }], facts, figureFacts)
            expect(text['area:anc'].figures).toEqual({})
        }
    })
    it('ignores malformed sections', () => {
        const { text } = verifyReport([null as any, { id: 'summary', paragraphs: 'x' as any, points: undefined as any }], facts)
        expect(text.summary.paragraphs).toEqual([])
        expect(text.summary.points).toEqual([])
    })
})
