// Live check (skipped unless LIVE=1): runs the real review-findings loader against eHMIS through the local read-only
// proxy (validation/readonly_proxy.py, GET only) and prints aggregate counts. No case data is printed or stored.
import { describe, expect, it } from 'vitest'
import { loadReviewFindings } from '../src/data/reviews'
import type { DataEngineLike } from '../src/data/loader'

const LIVE = !!process.env.LIVE
const OU = process.env.LIVE_OU || ''
const proxy: DataEngineLike = {
    async query(q: any) {
        const { resource, params = {} } = q.r
        const qs = Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(Array.isArray(v) ? v.join(',') : String(v))}`).join('&')
        const res = await fetch(`http://127.0.0.1:8090/api/${resource}?${qs}`)
        if (!res.ok) throw new Error(`${res.status} ${resource}`)
        return { r: await res.json() }
    },
}

describe.skipIf(!LIVE || !OU)('live review findings', () => {
    it('loads and summarises', async () => {
        const t0 = Date.now()
        const f = await loadReviewFindings(proxy, [OU], process.env.LIVE_START || '2025-07-01', process.env.LIVE_END || '2026-06-30', true, (s) => console.log('step:', s))
        const P = f.perinatal!
        const M = f.maternal!
        console.log('seconds', (Date.now() - t0) / 1000, 'complete', P.complete, M.complete)
        console.log('PERINATAL n', P.n, P.types.map((t) => `${t.type} ${t.n} noCause ${t.noCause} | ${t.causes.map((c) => `${c.label} ${c.n}`).join(', ')}`))
        console.log('weight', JSON.stringify(P.byType.weight.rows.map((r) => [r.label, r.n])))
        console.log('neoAge', JSON.stringify(P.neoAge), 'fsb', JSON.stringify(P.freshSB), 'decision', JSON.stringify(P.decision))
        console.log('avoid', JSON.stringify(P.avoidable.slice(0, 6)), P.avoidAny, P.delayAny, JSON.stringify(P.levels))
        console.log('resus', JSON.stringify(P.neonatal), P.resusDone, JSON.stringify(P.resusActions))
        console.log('docs', JSON.stringify(P.docs), 'anc', JSON.stringify(P.anc), 'hiv', JSON.stringify(P.hiv))
        console.log('MATERNAL n', M.n, 'groups', JSON.stringify(M.groups), 'documented', M.documented)
        console.log('delays', JSON.stringify(M.delayAny), 'stay', JSON.stringify(M.stay), 'targeted', JSON.stringify(M.targeted))
        console.log('outcome', JSON.stringify(M.outcome), 'admission', JSON.stringify(M.admission))
        console.log('text', JSON.stringify(M.text), 'vitals', JSON.stringify(M.vitals))
        console.log('interventions', JSON.stringify(M.interventions.slice(0, 5)))
        expect(P.complete && M.complete).toBe(true)
    }, 600000)
})
