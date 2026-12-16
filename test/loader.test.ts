// Loader tests against a simulated eHMIS that answers in DHIS2's response shapes, built from the 29 Nov 2026 extract.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ANTIGENS, DATASETS, DX, MPDSR_PROGRAMS, REPORT_METRICS } from '../src/config/elements'
import { defaultWindow, loadDataset, loadFacilities, loadUserScope, type DataEngineLike } from '../src/data/loader'
import { addTimelinessRows, parseLooseDate } from '../src/data/transform'
import type { Dataset } from '../src/engine/types'

const FXF = join(__dirname, 'fixtures', 'dataset_2026-11-29.js')
const HAVE = existsSync(FXF)
const raw = HAVE ? readFileSync(FXF, 'utf8') : 'x={"units":{},"months":[],"agg":{},"epi":{},"mpdsr":{},"rep":{}}'
const D = JSON.parse(raw.slice(raw.indexOf('=') + 1).trim().replace(/;$/, ''))
const NAT = 'akV6429SUqu'
const L3 = Object.keys(D.units).filter((u) => D.units[u].level === 3)

function fakeEhmis(opts: { roots?: string[]; mpdsr?: boolean; log?: string[] } = {}): DataEngineLike {
    const roots = opts.roots ?? [NAT]
    const pathOf = (id: string): string => (D.units[id].parent ? pathOf(D.units[id].parent) : '') + '/' + id
    return {
        async query(q) {
            const { resource, params = {} } = q.r as any
            opts.log?.push(resource)
            if (resource === 'me')
                return { r: { username: 'tester', displayName: 'Test User', dataViewOrganisationUnits: roots.map((id) => ({ id, displayName: D.units[id].name, level: D.units[id].level, path: pathOf(id) })) } }
            if (resource === 'programs')
                return { r: { programs: opts.mpdsr === false ? [] : [...Object.values(MPDSR_PROGRAMS).map((p) => p.program), 'vf8dN49jprI'].map((id) => ({ id, access: { data: { read: true } } })) } }
            if (resource === 'organisationUnits') {
                const f: string[] = params.filter
                const like = f.find((x) => x.startsWith('path:like:'))!.slice(10)
                if (f.includes('level:eq:6')) return { r: { organisationUnits: [{ id: 'FAC00000001', displayName: 'Test HC III' }] } }
                const ous = Object.keys(D.units).filter((id) => pathOf(id).includes(like) && (f.includes('level:le:3') ? D.units[id].level <= 3 : D.units[id].level >= 3))
                return { r: { organisationUnits: ous.map((id) => ({ id, displayName: D.units[id].name, level: D.units[id].level, parent: D.units[id].parent ? { id: D.units[id].parent } : null, path: pathOf(id) })) } }
            }
            if (resource === 'analytics') {
                const dims: string[] = params.dimension
                const dx = dims.find((d) => d.startsWith('dx:'))!.slice(3).split(';')
                const ouDim = dims.find((d) => d.startsWith('ou:'))!.slice(3).split(';')[0]
                const pe = dims.find((d) => d.startsWith('pe:'))!.slice(3).split(';')
                if (ouDim === 'DISTFAC' || dims.some((d) => d.endsWith('LEVEL-6'))) {
                    // facility drill-down: one facility with ANC1=7 every month
                    // (like eHMIS, the reply carries every requested dimension, including the category option combo)
                    if (dims.includes('co')) return { r: { headers: ['dx', 'co', 'ou', 'pe', 'value'].map((name) => ({ name })), rows: [], metaData: { items: {} } } }
                    return { r: { headers: [{ name: 'dx' }, { name: 'ou' }, { name: 'pe' }, { name: 'value' }], rows: dx.includes(DX.anc1) ? pe.map((p) => [DX.anc1, 'FAC00000001', p, '7']) : [] } }
                }
                const ous = L3.filter((u) => pathOf(u).includes(ouDim))
                const MI = new Map<string, number>(D.months.map((m: string, i: number) => [m, i]))
                const rows: string[][] = []
                if (dims.includes('co')) {
                    const inv = Object.fromEntries(Object.entries(ANTIGENS).map(([k, v]) => [v, k]))
                    for (const u of ous) for (const id of dx) for (const p of pe) {
                        const x = D.epi[u]?.[inv[id]]; const i = MI.get(p)!
                        if (!x) continue
                        if (x.u1[i]) rows.push([id, 'U1', u, p, String(x.u1[i]), ''])
                        if (x.all[i] - x.u1[i]) rows.push([id, 'O1', u, p, String(x.all[i] - x.u1[i])])
                    }
                    return { r: { headers: ['dx', 'co', 'ou', 'pe', 'value'].map((name) => ({ name })), rows, metaData: { items: { U1: { name: '<1 Year' }, O1: { name: '>1 Year' } } } } }
                }
                const inv = Object.fromEntries(Object.entries(DX).map(([k, v]) => [v, k]))
                const repMap: Record<string, [string, string]> = {}
                for (const [k, id] of Object.entries(DATASETS)) for (const [f, m] of Object.entries(REPORT_METRICS)) repMap[`${id}.${m}`] = [k, f]
                for (const u of ous) for (const id of dx) for (const p of pe) {
                    const i = MI.get(p)!
                    const v = inv[id] ? D.agg[u][inv[id]]?.[i] : repMap[id] ? D.rep[u][repMap[id][0]][repMap[id][1]][i] : 0
                    if (v) rows.push([id, u, p, String(v)])
                }
                return { r: { headers: ['dx', 'ou', 'pe', 'value'].map((name) => ({ name })), rows } }
            }
            if (resource.startsWith('analytics/events/aggregate/')) {
                const prog = resource.split('/').pop()
                const key = Object.entries(MPDSR_PROGRAMS).find(([, p]) => p.program === prog)![0]
                const name = `${key}_${params.eventStatus.slice(0, 3).toLowerCase()}`
                const ouDims = params.dimension[0].slice(3).split(';')
                const ouDim = ouDims[0]
                const pe = params.dimension[1].slice(3).split(';')
                const MI = new Map<string, number>(D.months.map((m: string, i: number) => [m, i]))
                const rows: string[][] = []
                if (ouDims.includes('LEVEL-6')) return { r: { headers: ['ou', 'pe', 'value'].map((name) => ({ name })), rows } } // facility level: no MPDSR events in this fixture
                for (const u of L3.filter((x) => pathOf(x).includes(ouDim))) for (const p of pe) { const v = D.mpdsr[u]?.[name]?.[MI.get(p)!]; if (v) rows.push([u, p, String(v)]) }
                return { r: { headers: ['ou', 'pe', 'value'].map((name) => ({ name })), rows } }
            }
            if (resource.startsWith('analytics/events/query/')) return { r: { headers: [], rows: [], metaData: { pager: { total: 0 } } } }
            if (resource === 'tracker/events') return { r: { events: [], pager: { pageCount: 1 } } }
            throw new Error('unexpected resource ' + resource)
        },
    }
}

describe.skipIf(!HAVE)('loader', () => {
    it('national user: rebuilds every district series exactly (MNCAH, EPI, reporting, MPDSR counts)', async () => {
        const eng = fakeEhmis()
        const scope = await loadUserScope(eng)
        expect(scope.roots.map((r) => r.id)).toEqual([NAT])
        const { ds, warnings } = await loadDataset(eng, scope, D.months)
        expect(warnings).toEqual([])
        expect(Object.values(ds.units).filter((u) => u.level === 3)).toHaveLength(146)
        for (const u of L3) {
            for (const k of Object.keys(DX)) expect(ds.agg[u]?.[k] ?? new Array(D.months.length).fill(0)).toEqual(D.agg[u][k])
            for (const an of Object.keys(D.epi[u])) if (D.epi[u][an].all.some((x: number) => x)) expect(ds.epi[u][an]).toEqual(D.epi[u][an])
            expect(ds.rep[u]).toEqual(D.rep[u])
            for (const k of Object.keys(D.mpdsr[u]).filter((k) => /_(com|act)$/.test(k))) expect(ds.mpdsr[u]?.[k] ?? new Array(D.months.length).fill(0)).toEqual(D.mpdsr[u][k])
        }
    })
    it('district-only account sees only its district; no national or regional units are loaded', async () => {
        const pader = L3.find((u) => D.units[u].name === 'Pader District')!
        const eng = fakeEhmis({ roots: [pader] })
        const scope = await loadUserScope(eng)
        const { ds } = await loadDataset(eng, scope, D.months)
        expect(Object.keys(ds.units)).toEqual([pader])
        expect(ds.root).toBe(pader)
        expect(Object.keys(ds.agg)).toEqual([pader])
    })
    it('two regions assigned: synthetic root holds both; nothing else leaks in', async () => {
        const regs = Object.keys(D.units).filter((u) => D.units[u].level === 2).slice(0, 2)
        const eng = fakeEhmis({ roots: regs })
        const { ds } = await loadDataset(eng, await loadUserScope(eng), D.months)
        expect(ds.units[ds.root].children.sort()).toEqual(regs.sort())
        const allowed = new Set(regs.flatMap((r) => [r, ...D.units[r].children]).concat(ds.root))
        expect(Object.keys(ds.units).every((u) => allowed.has(u))).toBe(true)
    })
    it('no MPDSR programme access: MPDSR is never queried', async () => {
        const log: string[] = []
        const eng = fakeEhmis({ mpdsr: false, log })
        const scope = await loadUserScope(eng)
        expect(scope.mpdsr).toEqual({ notifications: false, reviews: false, certificates: false, programs: { pdn: false, pdr: false, mdn: false, mdr: false } })
        await loadDataset(eng, scope, D.months.slice(0, 3))
        expect(log.some((r) => r.startsWith('analytics/events') || r === 'tracker/events')).toBe(false)
    })
    it('facility drill-down adds facility units and series under the district', async () => {
        const pader = L3.find((u) => D.units[u].name === 'Pader District')!
        const eng = fakeEhmis()
        const { ds } = await loadDataset(eng, await loadUserScope(eng), D.months)
        const ids = await loadFacilities(eng, ds, pader)
        expect(ids).toEqual(['FAC00000001'])
        expect(ds.units.FAC00000001).toMatchObject({ level: 6, parent: pader })
        expect(ds.agg.FAC00000001.anc1.every((v) => v === 7)).toBe(true)
    })
    it('default window runs from July two FYs back to the last complete month', () => {
        const w = defaultWindow(new Date(2026, 10, 29))
        expect([w[0], w[w.length - 1], w.length]).toEqual(['202407', '202610', 28])
    })
})

describe('MPDSR timeliness categories', () => {
    const ds: Dataset = { months: ['202606', '202607'], units: { D1: { id: 'D1', name: 'D', level: 3, parent: null, children: [] } }, root: 'D1', agg: {}, epi: {}, mpdsr: {}, rep: {} }
    const headers = ['psi', 'eventdate', 'ou', 'STG.COL'].map((name) => ({ name }))
    it('in / late / unknown / negative, by event month', () => {
        const rows = [
            ['a', '2026-06-10 00:00:00.0', 'F1', '2026-06-09'], // 1 day: in
            ['b', '2026-06-20 00:00:00.0', 'F1', '15/06/2026'], // 5 days: late (limit 1)
            ['c', '2026-07-02 00:00:00.0', 'F1', ''], // unknown
            ['d', '2026-07-02 00:00:00.0', 'F1', '2026-07-05'], // negative (event before death)
            ['e', '2026-07-02 00:00:00.0', 'OUT', '2026-07-01'], // outside scope: ignored
        ]
        const audit = addTimelinessRows(ds, { headers, rows }, { stage: 'STG', column: 'COL', metric: 'per_notif', limitDays: 1, via: 'date', leafOf: (o) => (o === 'F1' ? 'D1' : null) })
        expect(audit).toEqual({ rows: 5, distinct: 5 })
        expect(ds.mpdsr.D1).toEqual({ per_notif_in: [1, 0], per_notif_late: [1, 0], per_notif_unk: [0, 1], per_notif_neg: [0, 1] })
    })
    it('loose dates: rejects impossible months', () => {
        expect(parseLooseDate('2026-13-01')).toBeNull()
        expect(parseLooseDate('31.12.2025')?.toISOString().slice(0, 10)).toBe('2025-12-31')
    })
})
