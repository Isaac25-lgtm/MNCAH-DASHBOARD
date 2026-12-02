// Synthetic tests for the MPDSR review-form summaries (no real data).
import { describe, expect, it } from 'vitest'
import { MDR, PDR } from '../src/config/reviewForms'
import { gestBand, summariseMaternal, summarisePerinatal, weightBand } from '../src/data/reviews'
import { avoidRows, causeXTab, facList, maternalCareFindings, maternalCauseRows, poolFacilities, shareOf } from '../src/ui/mpdsrAnalysis'

const row = (psi: string, v: Record<string, string>, ev = '2025-08-10') => ({ psi, ou: 'F1', ouname: 'Facility One', eventdate: ev, ...v })

describe('perinatal summary', () => {
    const rows = [
        row('a', { [PDR.type]: 'Neonatal Death', [PDR.causeFlags['Birth asphyxia']]: '1', [PDR.weight]: '1400', [PDR.weeks]: '31', [PDR.babyAgeHours]: '5', [PDR.resus]: '1', [PDR.resusActions['Bag and mask ventilation']]: '1', [PDR.mode]: 'SVD', [PDR.partograph]: 'No' }),
        row('b', { [PDR.type]: 'Neonatal Death', [PDR.weight]: '3000', [PDR.weeks]: '39', [PDR.babyAgeDays]: '3', [PDR.resus]: '0', [PDR.mode]: 'Caesarean', [PDR.partograph]: 'Yes', [PDR.partographCorrect]: '1' }),
        row('c', { [PDR.type]: 'Fresh Still Birth', [PDR.fetalHeart]: '1', [PDR.weight]: '3200', [PDR.mode]: 'Normal Delivery', [PDR.avoidable['Delay in providing care at the facility'][0]]: '1', [PDR.avoidable.Misdiagnosis[0]]: '1' }, '2025-11-01'),
        row('d', { [PDR.type]: 'Macerated still Birth', [PDR.weight]: '99999', [PDR.avoidable['Delay in seeking care'][0]]: '1' }, '2025-11-02'),
        row('e', {}),
    ]
    const PF = summarisePerinatal(rows, { other: new Set(['d']), prem: new Set(['a']), actions: new Set(['a', 'b']) })
    it('counts types including not recorded', () => {
        expect(PF.types.map((t) => [t.type, t.n])).toEqual([['Neonatal Death', 2], ['Fresh Still Birth', 1], ['Macerated still Birth', 1], ['Type not recorded', 1]])
        expect(PF.typeNotRecorded).toBe(1)
    })
    it('builds the cause x type table with a no-cause row', () => {
        const x = causeXTab(PF)
        const noc = x.rows.find((r) => r.label === 'No probable cause recorded')!
        expect(noc.n['Neonatal Death']).toBe(1) // b
        expect(noc.n['Fresh Still Birth']).toBe(1) // c
        expect(noc.n['Macerated still Birth']).toBe(0) // d has Other
        expect(x.rows.find((r) => r.label === 'Prematurity complications')!.total).toBe(1)
    })
    it('bands weight and gestation, flags implausible', () => {
        expect(weightBand(1400)).toMatch(/very low/)
        expect(weightBand(99999)).toMatch(/Implausible/)
        expect(gestBand(31)).toMatch(/very preterm/)
        expect(shareOf(PF.byType.weight, (l) => !l.startsWith('≥'), ['Neonatal Death'])).toEqual({ n: 1, d: 2 })
    })
    it('neonatal age, resuscitation, mode normalisation', () => {
        expect(PF.neoAge.find((b) => b.label.startsWith('Within'))!.n).toBe(1)
        expect(PF.neoAge.find((b) => b.label.startsWith('1–6'))!.n).toBe(1)
        expect(PF.neonatal).toEqual({ n: 2, resus: 1, resusRecorded: 2 })
        expect(PF.resusActions).toEqual([{ label: 'Bag and mask ventilation', n: 1 }])
        expect(PF.byType.mode.rows.find((r) => r.label === 'Spontaneous vaginal')!.total).toBe(2)
        expect(PF.partographCorrect).toEqual({ yes: 1, recorded: 1 })
        expect(PF.freshSB.fhPresent).toBe(1)
    })
    it('groups avoidable factors by delay', () => {
        expect(PF.delayAny).toEqual([1, 0, 1])
        expect(PF.levels).toEqual({ community: 1, system: 1, worker: 1 })
        const r = avoidRows(PF.avoidable, PF.delayAny)
        expect(r[0]).toMatchObject({ label: 'Delay 1 — deciding to seek care', n: 1, strong: true })
        expect(r.filter((x) => x.indent).map((x) => x.label)).toContain('Misdiagnosis')
        expect(PF.facilities[0].actions).toBe(2)
    })
})

describe('maternal summary', () => {
    const rows = [
        row('m1', { [MDR.causes.CD08a]: '1', [MDR.interventions.Anticonvulsants[2]]: '1', [MDR.stayHours]: '3', [MDR.outcome]: 'Live Birth', [MDR.referred]: '1', [MDR.referredFrom]: 'Health Center IV' }),
        row('m2', { [MDR.causes.CD06a]: '1', [MDR.interventions.Uterotonics[3]]: '1', [MDR.stayDays]: '2', [MDR.daysAfter]: '0' }),
        row('m3', { [MDR.causes.CD03a]: '1', [MDR.daysAfter]: '999', [MDR.vitals['Blood pressure']]: '1' }),
        row('m4', { [MDR.causes.CD14]: '1' }),
    ]
    const MF = summariseMaternal(rows, true, { 'Recommendations & follow-up actions written': new Set(['m1']) })
    it('targeted treatments', () => {
        expect(MF.targeted).toEqual({ hdp: 1, hdpAnticonv: 1, pph: 1, pphUterotonic: 1, haem: 1, haemTransfused: 0 })
    })
    it('stay, days after delivery and referral', () => {
        expect(MF.stay).toMatchObject({ lt1: 0, h1_6: 1, ge48: 1, unknown: 2 })
        expect(MF.daysAfter.find((b) => b.label.startsWith('Same'))!.n).toBe(1)
        expect(MF.daysAfter.reduce((a, b) => a + b.n, 0)).toBe(1) // 999 excluded
        expect(MF.referredFrom).toEqual([{ label: 'Health Center IV', n: 1 }])
    })
    it('cause rows: CD03a counted under two groups, unknown is not documented', () => {
        const r = maternalCauseRows(MF)
        expect(r.filter((x) => x.label === 'Induced abortion — sepsis').length).toBe(2)
        expect(MF.documented).toBe(3)
        expect(r[r.length - 1]).toMatchObject({ label: 'No structured cause recorded', n: 1 })
        expect(MF.facilities[0].recs).toBe(1)
    })
})

describe('integrity fixes (audit)', () => {
    it('per-facility tallies', () => {
        const rows = [
            row('a', { [PDR.type]: 'Neonatal Death', [PDR.causeFlags['Birth asphyxia']]: '1', [PDR.partograph]: 'No' }),
            row('b', { [PDR.type]: 'Fresh Still Birth', [PDR.fetalHeart]: '1', [PDR.decisionInterval]: 'Greater than 1 hour' }),
        ]
        const PF = summarisePerinatal(rows, { other: new Set(), prem: new Set() })
        expect(PF.facilities[0]).toMatchObject({ n: 2, neo: 1, asph: 1, fsb: 1, fhPresent: 1, fhRecorded: 1, pgNo: 1, pgRecorded: 1, decLate: 1, decRecorded: 1 })
    })
    it('facilities below 5 reviews are pooled, never named', () => {
        const rows = [{ name: 'Big', n: 9, x: 3 }, { name: 'Small A', n: 2, x: 1 }, { name: 'Small B', n: 1, x: 1 }]
        const pooled = poolFacilities(rows)
        expect(pooled.map((r) => r.name)).toEqual(['Big'])
        const enoughToPool = poolFacilities([...rows, { name: 'Small C', n: 2, x: 1 }])
        expect(enoughToPool[1]).toEqual({ name: 'Other facilities (3, each with fewer than 5 reviews)', n: 5, x: 3 })
        expect(facList(rows, (f) => f.x, (f) => f.n)).toBe('Big 3/9 (33.3%)')
    })
    it('median of an even sample averages the two middle values', () => {
        const MF = summariseMaternal([row('m1', { [MDR.stayHours]: '2' }), row('m2', { [MDR.stayHours]: '10' })])
        expect(MF.stay.medianHours).toBe(6)
    })
    it('treatment cross-checks below 5 deaths are withheld from findings', () => {
        const MF = summariseMaternal([row('m1', { [MDR.causes.CD08a]: '1', [MDR.interventions.Anticonvulsants[2]]: '1' })])
        expect(MF.targeted.hdp).toBe(1)
        expect(maternalCareFindings(MF).some((t) => /anticonvulsant was recorded/.test(t))).toBe(false)
    })
})

describe('paging audit (audit 2)', () => {
    it('a response without a pager total is never treated as complete', async () => {
        const { loadReviewFindings } = await import('../src/data/reviews')
        const eng = { query: async (q: any) => ({ r: q.r.resource.includes('aggregate') ? { headers: [], rows: [] } : { headers: [{ name: 'psi' }], rows: [['e1']], metaData: {} } }) }
        await expect(loadReviewFindings(eng as any, ['OU'], '2025-07-01', '2026-06-30', true)).rejects.toThrow(/inconsistent/)
    })
})
