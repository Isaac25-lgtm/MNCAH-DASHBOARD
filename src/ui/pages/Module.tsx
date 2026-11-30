import { trendPeriods } from '../../engine/periods'
import { Composition, HBars, Legend, LineChart, Spark, StackedMonths } from '../charts'
import { DECK_GROUPS, DeckTable, ScoreMatrix, UnitCell } from '../common'
import { fint, fmt, shortName } from '../format'
import { Card } from '../Layout'
import { DistrictMap } from '../maps'
import { MODS, useStore, type Mod } from '../store'
import { useTip } from '../Tip'

const LEDE: Record<Mod, [string, string]> = {
    anc: ['Antenatal care — deep dive', 'Access & continuity, timing, prevention, quality of care and adolescent pregnancy. Agreed R1 bands. Click an indicator card to focus the trend, ranking and map on it.'],
    deliv: ['Delivery, newborn care & outcomes — deep dive', 'Institutional delivery uses the population denominator; C-section, KMC and resuscitation use service counts. Outcomes are rates per 1,000 births or deliveries, or per 100,000 live births (lower is better); counts accompany every ratio and small numbers are unstable. Blue = bounded percentage above 100% (data-quality flag, not performance). Click a card to focus.'],
    outcomes: ['Maternal & perinatal outcomes — deep dive', 'Rates per 1,000 deliveries or per 100,000 live births (lower is better). Counts accompany every ratio; small numbers are unstable. Click a card to focus.'],
    epi: ['Immunisation (EPI) — deep dive', 'Coverage = doses ÷ (annual population × target proportion × months/12) × 100 (R3). Infant antigens use doses under 1 year; HPV and Td all ages. Colour bands are provisional (≥90% green, 80–89.9% yellow, <80% red) until EPI targets are confirmed; coverage above 100% is possible, because UBOS population projections can be lower than the population actually served. Click an antigen card to focus.'],
}

export function ModulePage({ mod }: { mod: Mod }) {
    const { eng, ds, st, set, CUR, M, P, rowsFor, subUnits, select } = useStore()
    const tip = useTip()
    const u = st.unit
    const k = st.focus[mod]
    const qpers = trendPeriods(M, P, 'q').filter((p) => p.months.length === 3) // complete quarters only (no provisional jump)
    const pers = trendPeriods(M, P, st.gran[mod])
    const par = ds.units[u].parent
    const series = [{ name: ds.units[u].name, vals: pers.map((p) => eng.valueOf(u, k, p)) }]
    if (par) series.push({ name: ds.units[par].name, vals: pers.map((p) => eng.valueOf(par, k, p)) })
    const top = ds.root
    if (par && par !== top && ds.units[top]) series.push({ name: ds.units[top].name, vals: pers.map((p) => eng.valueOf(top, k, p)) })
    const tg = eng.targetOf(k)
    const lowerBetter = eng.lowerBetter(k)
    const rankRows = subUnits(u).length ? subUnits(u) : rowsFor(u)
    const rankItems = rankRows
        .map((r) => {
            const v = eng.valueOf(r, k, CUR)
            return { label: shortName(ds.units[r].name), value: v, cls: eng.bandOf(k, v), self: r === u, onClick: r === u ? undefined : () => select(r), tip: <><b>{ds.units[r].name}</b><br />{eng.kLabel(k)}: {v == null ? '—' : `${fmt(v)} ${eng.kUnit(k)}`}</> }
        })
        .sort((a, b) => (lowerBetter ? (a.value ?? 1e9) - (b.value ?? 1e9) : (b.value ?? -1) - (a.value ?? -1)))
    const [title, lede] = LEDE[mod]
    return (
        <div className="page">
            <section>
                <h2>{title}</h2>
                <p className="lede">{lede}</p>
                <div className="spark-grid">
                    {MODS[mod].keys.map((kk) => {
                        const v = eng.valueOf(u, kk, CUR)
                        return (
                            <div
                                key={kk}
                                className={`spark c-${eng.bandOf(kk, v)}${k === kk ? ' sel' : ''}`}
                                role="button"
                                tabIndex={0}
                                aria-pressed={k === kk}
                                onKeyDown={(e) => e.key === 'Enter' && set({ focus: { ...st.focus, [mod]: kk } })}
                                {...tip(<><b>{eng.kLabel(kk)}</b><br />{v == null ? 'no value' : `${fmt(v)} ${eng.kUnit(kk)}`}<br />Click to focus the deep dive</>, () => set({ focus: { ...st.focus, [mod]: kk } }))}
                            >
                                <div className="k">{eng.kLabel(kk)}</div>
                                <div className="v">
                                    {v == null ? '—' : fmt(v)}
                                    <span style={{ fontSize: 11, fontWeight: 500 }}> {eng.kUnit(kk)}</span>
                                </div>
                                <Spark vals={qpers.map((p) => eng.valueOf(u, kk, p))} />
                            </div>
                        )
                    })}
                </div>
                {DECK_GROUPS[mod].map((g) => (
                    <DeckTable key={g.t} t={g.t} ks={g.ks} />
                ))}
                <div className="grid g2">
                    <Card
                        name={`${eng.kLabel(k)} trend ${ds.units[u].name}`}
                        title={`${eng.kLabel(k)} — ${st.gran[mod] === 'm' ? 'monthly' : 'quarterly'} trend (${eng.kUnit(k)})`}
                        extra={
                            <div className="mini-controls no-export">
                                <label>
                                    Trend{' '}
                                    <select className="gran" value={st.gran[mod]} onChange={(e) => set({ gran: { ...st.gran, [mod]: e.target.value as 'm' | 'q' } })}>
                                        <option value="m">Monthly</option>
                                        <option value="q">Quarterly (FY)</option>
                                    </select>
                                </label>
                            </div>
                        }
                    >
                        <Legend names={series.map((s) => s.name)} />
                        <LineChart pers={pers} series={series} selected={CUR.months} line={tg.line} band={tg.band} label={tg.label} unit={eng.kUnit(k)} aria={`${eng.kLabel(k)} trend`} />
                    </Card>
                    <Card name={`${eng.kLabel(k)} ranking ${ds.units[u].name}`} title={`${eng.kLabel(k)} — ranking (${CUR.label})${lowerBetter ? ' · lower is better' : ''}`}>
                        <HBars items={rankItems} target={tg.line} targetLabel={tg.label} band={tg.band} status pct={eng.kUnit(k) === '%'} aria="ranking" />
                    </Card>
                </div>
                <ModuleExtras mod={mod} k={k} />
                {mod !== 'epi' ? (
                    <>
                        <h3 className="tbl-t">Full scorecard</h3>
                        <ScoreMatrix keys={MODS[mod].keys} />
                    </>
                ) : (
                    <EpiTable />
                )}
            </section>
        </div>
    )
}

function ModuleExtras({ mod, k }: { mod: Mod; k: string }) {
    const { eng, ds, st, CUR, M, P, select } = useStore()
    const u = st.unit
    const map = (
        <Card name={`${eng.kLabel(k)} map ${ds.units[u].name}`} title={`${eng.kLabel(k)} — map (${CUR.label})`}>
            <DistrictMap k={k} />
        </Card>
    )
    if (mod === 'anc') {
        const s = eng.scorecard(u, CUR)!
        return (
            <div className="grid g2">
                {map}
                <Card name={`ANC contacts ${ds.units[u].name}`} title="ANC contacts on a common denominator (expected pregnancies)">
                    <HBars items={['anc1', 'anc4', 'anc8'].map((kk) => ({ label: eng.IND[kk].label, value: s[kk][0], cls: s[kk][1], tip: <><b>{eng.IND[kk].label}</b><br />{fmt(s[kk][0])}% ({fint(s[kk][2])} of {fint(s[kk][3])})</> }))} status aria="ANC continuum" />
                    <div className="note">Period counts, not a followed cohort: a fall from ANC1 to ANC8 signals a continuity gap, not measured individual drop-out.</div>
                    <div className="warnbox">
                        <b>IFA series break.</b> Reporting element changed on 1 Jul 2025 (105-AN21_2019 → 105-AN10b); AN10b counts about twice ANC1 nationally — trends across the break are not comparable.
                    </div>
                </Card>
            </div>
        )
    }
    if (mod === 'deliv' || mod === 'outcomes') {
        const rows = ds.units[u].children.length ? ds.units[u].children : [u, ...(ds.units[u].parent ? [ds.units[u].parent!] : [])]
        const items = rows
            .map((r) => {
                const a = eng.scorecard(r, CUR)!.cs
                return { label: shortName(ds.units[r].name), value: a[0], cls: a[1], self: r === u, onClick: r === u ? undefined : () => select(r), tip: <><b>{ds.units[r].name}</b><br />C-section rate {fmt(a[0])}%<br />{fint(a[2])} ÷ {fint(a[3])}</> }
            })
            .sort((a, b) => (b.value || 0) - (a.value || 0))

        const last = M.indexOf(CUR.months[CUR.months.length - 1])
        const first = Math.min(M.indexOf(CUR.months[0]), Math.max(0, last - 11))
        const win = M.slice(first, last + 1)
        const L = eng.leaves(u)
        const ser = (key: string) => win.map((m) => { const i = M.indexOf(m); return L.reduce((a, l) => a + (ds.agg[l]?.[key]?.[i] || 0), 0) })
        const cols = ['var(--s1)', 'var(--s2)', 'var(--s3)']
        const names = ['Fresh stillbirths', 'Macerated stillbirths', 'Newborn deaths']
        const qp = trendPeriods(M, P, 'q')
        return (
            <>
                <div className="grid g2">
                    {map}
                    <Card name={`Caesarean section rate ${ds.units[u].name}`} title="Caesarean section rate — desired range 5–15% (shaded)">
                        <HBars items={items} band={[5, 15]} status aria="C-section" />
                    </Card>
                </div>
                <div className="grid g2">
                    <Card name={`Perinatal deaths by month ${ds.units[u].name}`} title="Reported perinatal deaths by month and type">
                        <Legend names={names} note="" />
                        <StackedMonths months={win} selected={CUR.months} series={['fsb', 'msb', 'nd'].map(ser)} colors={cols} names={names} />
                    </Card>
                    <Card name={`Maternal deaths by month ${ds.units[u].name}`} title="Reported maternal deaths by month">
                        <StackedMonths months={win} selected={CUR.months} series={[ser('md')]} colors={['var(--s1)']} names={['Maternal deaths']} />
                        <div className="note">Separate chart on its own scale (no dual axis).</div>
                    </Card>
                </div>
                <div className="grid g2">
                    <Card name={`Perinatal death composition ${ds.units[u].name}`} title="Composition of reported perinatal deaths by FY quarter (%)">
                        <Legend names={names} note="" />
                        <Composition pers={qp} parts={qp.map((p) => { const s = eng.agg(u, p).s; return [s.fsb || 0, s.msb || 0, s.nd || 0] })} colors={cols} names={names} selected={CUR.months} />
                    </Card>
                </div>
            </>
        )
    }
    // epi
    const x0 = eng.epiCov(u, CUR)
    return (
        <div className="grid g2">
            <Card name={`EPI coverage by antigen ${ds.units[u].name}`} title={`Coverage by antigen — ${ds.units[u].name}, ${CUR.label}`}>
                <HBars
                    items={eng.antigens.map((a) => ({ label: a, value: x0.cov[a], cls: x0.cov[a] == null ? null : eng.bandOf('epi:' + a, x0.cov[a]), tip: <><b>{a}</b><br />{x0.cov[a] == null ? 'no doses reported' : fmt(x0.cov[a]) + '%'}<br />Doses: {fint(x0.doses[a])}{(x0.cov[a] ?? 0) > 100 && <><br /><b>Above 100%: check denominator / target</b></>}</> }))}
                    target={90}
                    targetLabel="90% (provisional)"
                    status
                    aria="EPI coverage"
                />
            </Card>
            {map}
        </div>
    )
}

function EpiTable() {
    const { eng, ds, st, CUR, rowsFor } = useStore()
    const tip = useTip()
    const keys = ['BCG', 'DPT1', 'DPT3', 'MR1', 'Malaria1', 'Malaria3', 'HPV1', 'Td1']
    const dband = (v: number | null) => (v == null ? 'N' : v < 0 ? 'B' : v < 10 ? 'G' : 'R')
    return (
        <>
            <h3 className="tbl-t">Coverage across units — key antigens</h3>
            <div className="legend">
                <span><i style={{ background: 'var(--good)' }} />≥90%</span>
                <span><i style={{ background: 'var(--warn)' }} />80–89.9%</span>
                <span><i style={{ background: 'var(--crit)' }} />&lt;80%</span>
                <span><i style={{ background: 'var(--dq)' }} />negative drop-out</span>
                <span className="muted">Provisional bands — awaiting owner/UNEPI confirmation. Coverage above 100% is possible (UBOS population projections can be lower than the population actually served).</span>
            </div>
            <div className="scroll">
                <table>
                    <thead>
                        <tr>
                            <th>Unit</th>
                            {keys.map((k) => (
                                <th key={k}>{k}</th>
                            ))}
                            <th>
                                DPT1→3 drop-out
                                <br />
                                <span className="muted">G &lt;10%</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {rowsFor(st.unit).map((u) => {
                            const x = eng.epiCov(u, CUR)
                            const nm = ds.units[u].name
                            return (
                                <tr key={u} className={u === st.unit ? 'self' : ''}>
                                    <UnitCell id={u} self={u === st.unit} />
                                    {keys.map((k) => {
                                        const v = x.cov[k]
                                        return (
                                            <td key={k} className={`sc c-${eng.bandOf('epi:' + k, v)}`} {...tip(<><b>{nm} · {k}</b><br />{v == null ? 'no doses' : fmt(v) + '% coverage'}<br />Doses: {fint(x.doses[k])}</>)}>
                                                {v == null ? '—' : fmt(v) + '%'}
                                            </td>
                                        )
                                    })}
                                    <td className={`sc c-${dband(x.dropout)}`} {...tip(<><b>{nm}</b><br />DPT1→DPT3 drop-out (period proxy)</>)}>
                                        {x.dropout == null ? '—' : fmt(x.dropout) + '%'}
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>
            <div className="warnbox">Target definitions for HPV, Td and the malaria vaccine (phased introduction) are awaiting owner/UNEPI clarification — values here use the R3 proportions as supplied.</div>
        </>
    )
}
