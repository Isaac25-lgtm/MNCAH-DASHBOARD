import React, { useRef, useState, type ReactNode } from 'react'
import { shortPeriod } from '../engine/periods'
import { clsName, fint, fmt } from './format'
import { benchTxt, compareFindings, deckFindings, unitLong, type Ctx } from './insights'
import { PngButton } from './Layout'
import { useStore } from './store'
import { useTip } from './Tip'

export { Rich } from './rich'
import { AiList } from '../ai/AiList'

export function useCtx(): Ctx {
    const { eng, ds, CUR, CMP, st } = useStore()
    return { eng, ds, CUR, CMP, cmpMode: st.cmp }
}

export function UnitCell({ id, self, short }: { id: string; self: boolean; short?: boolean }) {
    const { ds, select } = useStore()
    const name = short ? ds.units[id].name.replace(' District', '').replace(' region', '') : ds.units[id].name
    if (self) return <td style={{ fontWeight: 700 }}>{name}</td>
    return (
        <td className="click" onClick={() => select(id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && select(id)}>
            {name}
        </td>
    )
}

/** Full scorecard for a module (the mock-up's "matrix"). */
export function ScoreMatrix({ keys }: { keys: string[] }) {
    const { eng, st, CUR, CMP, rowsFor } = useStore()
    const tip = useTip()
    const bandText = (k: string) => {
        const b = eng.IND[k].bands
        const o = eng.IND[k].orientation
        return o === 'higher' ? ` · G ≥${b.green}` : o === 'lower' ? ` · G ${b.green_strict ? '<' : '≤'}${b.green_max}` : ` · G ${b.green_lo}–${b.green_hi}`
    }
    return (
        <div className="scroll">
            <table>
                <thead>
                    <tr>
                        <th>Unit</th>
                        {keys.map((k) => (
                            <th key={k} title={eng.IND[k].label}>
                                {eng.IND[k].label}
                                {k === 'ifa' && (
                                    <span className="chip c-Y" title="Series break 1 Jul 2025">
                                        {' '}
                                        † break
                                    </span>
                                )}
                                <br />
                                <span className="muted">
                                    {eng.IND[k].unit}
                                    {bandText(k)}
                                </span>
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rowsFor(st.unit).map((u) => {
                        const s = eng.scorecard(u, CUR)!
                        const p = CMP && !CMP.missing ? eng.scorecard(u, CMP) : null
                        return (
                            <tr key={u} className={u === st.unit ? 'self' : ''}>
                                <UnitCell id={u} self={u === st.unit} />
                                {keys.map((k) => {
                                    const [v, c, n, d] = s[k]
                                    const i = eng.IND[k]
                                    if (v == null)
                                        return (
                                            <td key={k} className="sc c-N" {...tip(<><b>{i.label}</b><br />No value (missing numerator or zero denominator)</>)}>
                                                —
                                            </td>
                                        )
                                    return (
                                        <td
                                            key={k}
                                            className={`sc c-${c}`}
                                            aria-label={`${fmt(v)} ${i.unit}, ${clsName[c || 'N']}`}
                                            {...tip(
                                                <>
                                                    <b>{i.label}</b>
                                                    <br />
                                                    {fmt(v)} {i.unit} · {clsName[c || 'N']}
                                                    <br />
                                                    Numerator {fint(n)} · Denominator {fint(d)}
                                                    {p && p[k][0] != null && (
                                                        <>
                                                            <br />
                                                            {CMP!.label}: {fmt(p[k][0])}
                                                        </>
                                                    )}
                                                </>
                                            )}
                                        >
                                            {i.unit === '%' ? fmt(v) + '%' : (
                                                <>
                                                    {fmt(v)}
                                                    <span style={{ fontWeight: 600, fontSize: 10.5 }}> {i.unit}</span>
                                                </>
                                            )}
                                        </td>
                                    )
                                })}
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )
}

export const DECK_GROUPS: Record<string, { t: string; ks: string[] }[]> = {
    anc: [
        { t: 'ANC access & continuity', ks: ['anc1', 'anc_tri1', 'anc4', 'anc8', 'ipt3'] },
        { t: 'ANC quality', ks: ['hb', 'ifa', 'us', 'teen'] },
    ],
    deliv: [
        { t: 'Delivery & newborn care', ks: ['inst_del', 'cs', 'kmc', 'resus'] },
        { t: 'Maternal & perinatal outcomes', ks: ['pmr', 'fsbr', 'mmr'] },
    ],
    outcomes: [{ t: 'Maternal & perinatal outcomes', ks: ['pmr', 'fsbr', 'mmr'] }],
    epi: [{ t: 'Immunisation coverage', ks: ['epi:BCG', 'epi:DPT1', 'epi:DPT3', 'epi:PCV3', 'epi:MR1'] }],
}

/** Rows for a deck table: sub-units (facilities with nothing reported are hidden), then the selected unit. */
export function deckRows(c: Ctx, sub: string[], u: string, ks: string[]): { kids: string[]; hidden: number } {
    let kids = sub
    let hidden = 0
    if (c.ds.units[u].level === 3 && kids.length) {
        const keep = kids.filter((f) =>
            ks.some((k) => {
                if (c.eng.gapIn(c.eng.isEpi(k) ? 'epi' : 'agg', c.CUR)) return true
                if (c.eng.isEpi(k)) return (c.eng.epiCov(f, c.CUR).doses[k.slice(4)] || 0) > 0
                const sc = c.eng.scorecard(f, c.CUR)![k]
                return sc && sc[2] > 0
            })
        )
        hidden = kids.length - keep.length
        kids = keep
    }
    return { kids, hidden }
}

/** Owner's slide-deck format: navy header, benchmark row, sub-units then the unit in bold, key findings. */
export function DeckTable({ t, ks }: { t: string; ks: string[] }) {
    const c = useCtx()
    const { st, subUnits, ds } = useStore()
    const tip = useTip()
    const ref = useRef<HTMLDivElement>(null)
    const u = st.unit
    const cl = shortPeriod(c.CUR)
    const { kids, hidden } = deckRows(c, subUnits(u), u, ks)
    const rows = [...kids, u]
    const head = ds.units[u].level === 1 ? 'Region' : ds.units[u].level === 3 && kids.length ? 'Health facility' : kids.length ? 'District / city' : 'Unit'
    const [mode, setMode] = useState<'cur' | 'cmp'>('cur')
    const canCmp = !!c.CMP && !c.CMP.missing
    if (mode === 'cmp' && canCmp) return <DeckCompare t={t} ks={ks} kids={kids} hidden={hidden} head={head} onMode={setMode} />
    return (
        <div className="cmp-card" ref={ref}>
            <h3 className="cmp-h">
                <span>
                    {t} — {ds.units[u].name}, {cl}
                </span>
                <span className="cmp-tools">
                    <ModeSwitch mode="cur" onMode={setMode} cmpLabel={canCmp ? shortPeriod(c.CMP!) : null} />
                    <PngButton target={ref} name={`${t} ${ds.units[u].name} ${cl}`} />
                </span>
            </h3>
            <div className="hscroll">
                <table className="cmp-tbl">
                    <thead>
                        <tr>
                            <th className="cu">{head}</th>
                            {ks.map((k) => (
                                <th key={k}>
                                    {c.eng.kLabel(k)}
                                    {k === 'ifa' && <span className="chip c-Y"> † break</span>}
                                    <br />
                                    <span className="cmp-u">{unitLong(c.eng, k)}</span>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        <tr className="bench">
                            <td>Benchmark</td>
                            {ks.map((k) => (
                                <td key={k}>{benchTxt(c.eng, k)}</td>
                            ))}
                        </tr>
                        {rows.map((r) => (
                            <tr key={r} className={r === u ? 'cmp-self' : ''}>
                                <UnitCell id={r} self={r === u} />
                                {ks.map((k) => {
                                    const v = c.eng.valueOf(r, k, c.CUR)
                                    const sc = c.eng.isEpi(k) ? null : c.eng.scorecard(r, c.CUR)![k]
                                    return (
                                        <td
                                            key={k}
                                            className={`sc c-${c.eng.bandOf(k, v)}`}
                                            {...tip(
                                                <>
                                                    <b>{ds.units[r].name}</b>
                                                    <br />
                                                    {c.eng.kLabel(k)}, {cl}: {v == null ? 'no value' : `${fmt(v)}${c.eng.kUnit(k) === '%' ? '%' : ' ' + c.eng.kUnit(k)}`}
                                                    {sc && (
                                                        <>
                                                            <br />
                                                            {fint(sc[2])} ÷ {fint(sc[3])}
                                                        </>
                                                    )}
                                                </>
                                            )}
                                        >
                                            {v == null ? '—' : fmt(v)}
                                        </td>
                                    )
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {hidden > 0 && (
                <p className="note">
                    {hidden} facilit{hidden > 1 ? 'ies' : 'y'} with nothing reported for these indicators in {cl} not shown. Coverage cells are blank (—) until a catchment population is entered.
                </p>
            )}
            <div className="cmp-find">
                <div className="cmp-fh">Key findings</div>
                <AiList items={deckFindings(c, ks, kids, u)} unit={ds.units[u].name} period={c.CUR.label} />
            </div>
        </div>
    )
}

export function Empty({ children }: { children: ReactNode }) {
    return <div className="empty">{children}</div>
}

function ModeSwitch({ mode, onMode, cmpLabel }: { mode: 'cur' | 'cmp'; onMode: (m: 'cur' | 'cmp') => void; cmpLabel: string | null }) {
    if (!cmpLabel) return null
    return (
        <span className="mode-switch no-export" role="group" aria-label="Table view">
            <button type="button" aria-pressed={mode === 'cur'} className={mode === 'cur' ? 'on' : ''} onClick={() => onMode('cur')}>
                This period
            </button>
            <button type="button" aria-pressed={mode === 'cmp'} className={mode === 'cmp' ? 'on' : ''} onClick={() => onMode('cmp')}>
                Compare with {cmpLabel}
            </button>
        </span>
    )
}

/** Owner's slide format: each indicator as a pair of columns (comparison period | selected period). */
function DeckCompare({ t, ks, kids, hidden, head, onMode }: { t: string; ks: string[]; kids: string[]; hidden: number; head: string; onMode: (m: 'cur' | 'cmp') => void }) {
    const c = useCtx()
    const { st, ds } = useStore()
    const tip = useTip()
    const ref = useRef<HTMLDivElement>(null)
    const u = st.unit
    const pl = shortPeriod(c.CMP!)
    const cl = shortPeriod(c.CUR)
    const rows = [...kids, u]
    return (
        <div className="cmp-card" ref={ref}>
            <h3 className="cmp-h">
                <span>
                    {t} — {ds.units[u].name}, {pl} vs {cl}
                </span>
                <span className="cmp-tools">
                    <ModeSwitch mode="cmp" onMode={onMode} cmpLabel={pl} />
                    <PngButton target={ref} name={`${t} ${ds.units[u].name} ${pl} vs ${cl}`} />
                </span>
            </h3>
            <div className="hscroll">
                <table className="cmp-tbl">
                    <thead>
                        <tr>
                            <th rowSpan={2} className="cu">
                                {head}
                            </th>
                            {ks.map((k) => (
                                <th key={k} colSpan={2}>
                                    {c.eng.kLabel(k)}
                                    {k === 'ifa' && <span className="chip c-Y"> † break</span>}
                                    <br />
                                    <span className="cmp-u">{unitLong(c.eng, k)}</span>
                                </th>
                            ))}
                        </tr>
                        <tr>
                            {ks.map((k) => (
                                <React.Fragment key={k}>
                                    <th>{pl}</th>
                                    <th>{cl}</th>
                                </React.Fragment>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        <tr className="bench">
                            <td>Benchmark</td>
                            {ks.map((k) => (
                                <React.Fragment key={k}>
                                    <td>{benchTxt(c.eng, k)}</td>
                                    <td>{benchTxt(c.eng, k)}</td>
                                </React.Fragment>
                            ))}
                        </tr>
                        {rows.map((r) => (
                            <tr key={r} className={r === u ? 'cmp-self' : ''}>
                                <UnitCell id={r} self={r === u} />
                                {ks.map((k) =>
                                    [c.CMP!, c.CUR].map((p, j) => {
                                        const v = c.eng.valueOf(r, k, p)
                                        return (
                                            <td key={k + j} className={`sc c-${c.eng.bandOf(k, v)}`} {...tip(<><b>{ds.units[r].name}</b><br />{c.eng.kLabel(k)}, {j ? cl : pl}: {v == null ? 'no value' : `${fmt(v)}${c.eng.kUnit(k) === '%' ? '%' : ' ' + c.eng.kUnit(k)}`}</>)}>
                                                {v == null ? '—' : fmt(v)}
                                            </td>
                                        )
                                    })
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {hidden > 0 && <p className="note">{hidden} facilities with nothing reported for these indicators not shown.</p>}
            <div className="cmp-find">
                <div className="cmp-fh">Key findings</div>
                <AiList items={compareFindings(c, ks, kids, u)} unit={ds.units[u].name} period={`${pl} vs ${cl}`} />
            </div>
        </div>
    )
}
