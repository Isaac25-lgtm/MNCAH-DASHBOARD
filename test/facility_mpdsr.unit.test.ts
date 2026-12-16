// Facility-level MPDSR: every facility with MPDSR activity is kept, records entered below facility level count for their
// facility, records above facility level are accounted for, and malformed analytics replies are rejected (never zeros).
import { describe, expect, it } from 'vitest'
import { applyFacilityMpdsr, loadFacilities } from '../src/data/loader'
import { addAggRows, addEventCountRows, addTimelinessRows, InvalidResponse } from '../src/data/transform'
import { MPDSR_PROGRAMS } from '../src/config/elements'
import type { Dataset } from '../src/engine/types'

const months = ['202601', '202602']
const unit = (id: string, level: number, parent: string | null) => ({ id, name: id, level, parent, children: [] as string[] })
const base = (): Dataset => ({
    months,
    units: { DIST: unit('DIST', 3, null) },
    root: 'DIST',
    agg: { DIST: { anc1: [10, 10] } },
    epi: {},
    rep: {},
    mpdsr: {},
})
// org-unit paths: FA, FB, FC are level-6 facilities; L7 sits under FA; SUB is a level-5 sub-county (above facility level)
const facOf: Record<string, string | null> = { FA: 'FA', FB: 'FB', FC: 'FC', L7: 'FA', SUB: null }
const reviewRows = [
    ['e1', '2026-01-05', 'FA', '2026-01-03'], ['e2', '2026-01-06', 'FA', '2026-01-04'],
    ['e3', '2026-01-07', 'FB', '2026-01-05'], ['e4', '2026-01-08', 'FB', '2026-01-06'],
    ['e5', '2026-01-09', 'FC', '2026-01-08'], // FC has MPDSR records only (no HMIS 105 rows)
    ['e6', '2026-02-02', 'L7', '2026-02-01'], // entered below facility level -> counts for FA
    ['e7', '2026-02-03', 'SUB', '2026-02-02'], // entered above facility level -> district only
]
function timeliness(ds: Dataset) {
    addTimelinessRows(ds, { headers: ['psi', 'eventdate', 'ou', 'STG.COL'].map((name) => ({ name })), rows: reviewRows }, {
        stage: 'STG', column: 'COL', metric: 'per_review', limitDays: 7, via: 'date', leafOf: () => 'DIST', facOf: (ou) => facOf[ou] ?? null,
    })
}

describe('facility MPDSR reconciliation', () => {
    it('district = facilities + above-facility records, with sub-facility records attributed to their facility', () => {
        const ds = base()
        timeliness(ds)
        const ok = applyFacilityMpdsr(ds, 'DIST', ['FA', 'FB', 'FC'], {})
        const tot = (u: string) => (ds.mpdsr[u]?.per_review_in || []).reduce((a, b) => a + b, 0)
        expect(tot('DIST')).toBe(7)
        expect([tot('FA'), tot('FB'), tot('FC')]).toEqual([3, 2, 1])
        expect(ok).toBe(true)
        const r = ds.mpdsrRecon!.DIST.find((x) => x.metric === 'per_review_in')!
        expect(r).toMatchObject({ district: 7, facilities: 6, aboveFacility: 1, unexplained: 0 })
    })

    it('a facility whose only data is MPDSR records is still selectable', async () => {
        const ds = base()
        timeliness(ds)
        const fac = [{ id: 'FA', displayName: 'FA' }, { id: 'FB', displayName: 'FB' }, { id: 'FC', displayName: 'FC' }]
        const eng = {
            query: async (q: any) => {
                const { resource, params } = q.r
                if (resource === 'organisationUnits') return { r: { organisationUnits: fac } }
                const dims: string[] = params.dimension
                if (resource === 'analytics') {
                    const pe = dims.find((d) => d.startsWith('pe:'))!.slice(3).split(';')
                    const withCo = dims.includes('co')
                    const rows = withCo ? [] : pe.flatMap((p) => ['FA', 'FB'].map((f) => (dims[0].includes('jw') ? [] : [dims[0].slice(3).split(';')[0], f, p, '1']))).filter((r) => r.length)
                    return { r: { headers: (withCo ? ['dx', 'co', 'ou', 'pe', 'value'] : ['dx', 'ou', 'pe', 'value']).map((name) => ({ name })), rows, metaData: { items: {} } } }
                }
                if (resource.startsWith('analytics/events/aggregate/')) return { r: { headers: ['ou', 'pe', 'value'].map((name) => ({ name })), rows: [] } }
                throw new Error('unexpected ' + resource)
            },
        }
        const ids = await loadFacilities(eng, ds, 'DIST')
        expect(ids).toContain('FC')
        expect(ds.mpdsrFacOk?.DIST).toBe(true)
    })

    it('facility totals larger than the district total are an integrity failure: facility figures are withheld', () => {
        const ds = base()
        ds.mpdsr.DIST = { pdr_com: [2, 0] }
        const ok = applyFacilityMpdsr(ds, 'DIST', ['FA'], { FA: { pdr_com: [3, 0] } })
        expect(ok).toBe(false)
        expect(ds.mpdsr.FA).toEqual({})
        expect(ds.mpdsrFacOk?.DIST).toBe(false)
    })

    it('a failed facility request leaves the facilities without MPDSR figures and marks them unavailable', () => {
        const ds = base()
        expect(applyFacilityMpdsr(ds, 'DIST', ['FA'], null)).toBe(false)
        expect(ds.mpdsr.FA).toEqual({})
    })
})

describe('malformed analytics replies are rejected, not read as zeros', () => {
    it('missing period column', () => {
        const ds = base()
        ds.units.FA = unit('FA', 6, 'DIST')
        expect(() => addEventCountRows(ds, { headers: ['ou', 'period', 'value'].map((name) => ({ name })), rows: [['FA', '202601', '2']] }, 'pdr', 'COMPLETED')).toThrow(InvalidResponse)
    })
    it('non-numeric value', () => {
        const ds = base()
        expect(() => addAggRows(ds, { headers: ['dx', 'ou', 'pe', 'value'].map((name) => ({ name })), rows: [[Object.values(MPDSR_PROGRAMS)[0].program, 'DIST', '202601', 'abc']] })).not.toThrow() // unknown dx is skipped
        const dx = 'Q9nSogNmKPt' // HMIS ANC1 element used by the registry
        expect(() => addAggRows(ds, { headers: ['dx', 'ou', 'pe', 'value'].map((name) => ({ name })), rows: [[dx, 'DIST', '202601', 'abc']] })).toThrow(InvalidResponse)
    })
    it('period outside the request', () => {
        const ds = base()
        expect(() => addEventCountRows(ds, { headers: ['ou', 'pe', 'value'].map((name) => ({ name })), rows: [['DIST', '209912', '1']] }, 'pdr', 'COMPLETED')).toThrow(InvalidResponse)
    })
})
