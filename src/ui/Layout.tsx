import { toPng } from 'html-to-image'
import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import population from '../assets/population.json'
import { fyBase, mlab } from '../engine/periods'
import { downloadBlob, safeName } from '../export/download'
import { fint, fmt } from './format'
import { NAV } from './icons'
import { useStore, type Page } from './store'

// ---------- panel with "download as picture" ----------
/** Colours set through CSS variables (fill="var(--good)" etc.) are not resolved by the picture renderer and come out
 *  black. Before capturing, every var(...) in SVG paint attributes and inline styles is replaced by its computed value;
 *  the originals are restored afterwards. */
function resolveCssVars(root: HTMLElement): () => void {
    const undo: (() => void)[] = []
    const resolve = (el: Element, text: string) =>
        text.replace(/var\((--[\w-]+)(?:\s*,\s*([^)]+))?\)/g, (_m, name: string, fb?: string) => getComputedStyle(el).getPropertyValue(name).trim() || (fb || '').trim() || 'currentColor')
    root.querySelectorAll('*').forEach((el) => {
        for (const a of ['fill', 'stroke', 'stop-color', 'color']) {
            const v = el.getAttribute(a)
            if (v && v.includes('var(')) {
                el.setAttribute(a, resolve(el, v))
                undo.push(() => el.setAttribute(a, v))
            }
        }
        const st = el.getAttribute('style')
        if (st && st.includes('var(')) {
            el.setAttribute('style', resolve(el, st))
            undo.push(() => el.setAttribute('style', st))
        }
    })
    return () => undo.forEach((f) => f())
}
export async function nodeToPngBlob(node: HTMLElement): Promise<Blob> {
    const restore = resolveCssVars(node)
    try {
        const url = await toPng(node, {
            pixelRatio: 2,
            backgroundColor: '#ffffff',
            filter: (n) => !(n instanceof HTMLElement && n.classList.contains('no-export')),
        })
        return await (await fetch(url)).blob()
    } finally {
        restore()
    }
}
export function PngButton({ target, name }: { target: React.RefObject<HTMLElement | null>; name: string }) {
    const [busy, setBusy] = useState(false)
    return (
        <button
            type="button"
            className="png-btn no-export"
            title="Download this panel as a picture (PNG)"
            aria-label={`Download ${name} as a picture`}
            disabled={busy}
            onClick={async (e) => {
                e.preventDefault()
                if (!target.current) return
                setBusy(true)
                try {
                    downloadBlob(await nodeToPngBlob(target.current), safeName(name) + '.png')
                } finally {
                    setBusy(false)
                }
            }}
        >
            <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                <path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        </button>
    )
}
export function Panel({ title, sub, details, extra, className = '', children, name }: { title: ReactNode; sub?: ReactNode; details?: Page; extra?: ReactNode; className?: string; children: ReactNode; name: string }) {
    const ref = useRef<HTMLDivElement>(null)
    const { go } = useStore()
    return (
        <div className={`panel ${className}`} ref={ref}>
            <div className="ph">
                <h3>
                    {title} {sub && <span className="muted">{sub}</span>}
                    {extra}
                </h3>
                <span className="ph-r">
                    <PngButton target={ref} name={name} />
                    {details && (
                        <a className="det no-export" href={`#/${details}`} onClick={(e) => (e.preventDefault(), go(details))}>
                            Details →
                        </a>
                    )}
                </span>
            </div>
            <div className="pb">{children}</div>
        </div>
    )
}
export function Card({ title, children, name, extra }: { title: ReactNode; children: ReactNode; name: string; extra?: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)
    return (
        <div className="card" ref={ref}>
            <h3 className="card-h">
                <span>{title}</span>
                <PngButton target={ref} name={name} />
            </h3>
            {extra}
            {children}
        </div>
    )
}

// ---------- sidebar ----------
export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
    const { page, go, scope, loadedAt } = useStore()
    const items = NAV.filter((n) => n.page !== 'mpdsr' || scope.mpdsr.notifications || scope.mpdsr.reviews)
    return (
        <aside className="side" id="side" aria-label="Sections" data-open={open || undefined}>
            <div className="brand">
                <div className="flag" aria-hidden="true" />
                <div>
                    <span>Ministry of Health · Uganda</span>
                    <b>MNCAH &amp; EPI Performance</b>
                </div>
            </div>
            <nav id="nav">
                {items.map((n) => (
                    <a
                        key={n.page}
                        href={`#/${n.page}`}
                        className={page === n.page ? 'active' : ''}
                        aria-current={page === n.page ? 'page' : undefined}
                        onClick={(e) => {
                            e.preventDefault()
                            go(n.page as Page)
                            onClose()
                        }}
                    >
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: n.svg }} />
                        <span>{n.label}</span>
                    </a>
                ))}
            </nav>
            <div className="sep" />
            <div className="foot">
                Signed in: {scope.displayName}
                <br />
                Source: eHMIS (live)
                <br />
                Loaded {loadedAt.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                <br />
                Population: UBOS projections
            </div>
        </aside>
    )
}

// ---------- top bar: unit, period, comparison, outliers, export ----------
export function Topbar({ onMenu, exportMenu }: { onMenu: () => void; exportMenu: ReactNode }) {
    const { ds, st, set, P, M, CUR, select, facIndex, loadFacIndex, ensureFacilities, selectSeq, claimSelect } = useStore()
    const [filtersOpen, setFiltersOpen] = useState(false)
    const [q, setQ] = useState('')
    const [open, setOpen] = useState(false)
    const [note, setNote] = useState('')
    const options = useMemo(() => {
        const out: { id: string; label: string }[] = []
        const walk = (id: string, depth: number) => {
            const u = ds.units[id]
            if (!u || u.level > 3) return
            out.push({ id, label: (depth === 0 ? '' : depth === 1 ? '— ' : '      · ') + u.name })
            u.children.forEach((c) => walk(c, depth + 1))
        }
        walk(ds.root, 0)
        return out
    }, [ds])
    const selVal = ds.units[st.unit]?.level === 6 ? ds.units[st.unit].parent! : st.unit
    const mm = (m: string) => `${m.slice(0, 4)}-${m.slice(4)}`
    const list = st.ptype === 'custom' ? [] : P[st.ptype]
    return (
        <div className={`topbar ${filtersOpen ? 'filters-open' : ''}`}>
            <div className="m-head">
                <button type="button" onClick={onMenu} aria-label="Open menu" aria-controls="side">
                    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                        <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                </button>
                <div className="m-title">
                    <b>MNCAH &amp; EPI dashboard</b>
                    <span>
                        {ds.units[st.unit]?.name} · {CUR.label.split(' (')[0]}
                    </span>
                </div>
                <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                        <path d="M4 6h16l-6 7v5l-4 2v-7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                    </svg>
                    <span>Filters</span>
                </button>
            </div>
            <h1>Uganda MNCAH &amp; EPI Performance Dashboard</h1>
            <div className="sub">Maternal, newborn and child health · immunisation · MPDSR — select any administrative unit and period</div>
            <div className="controls">
                <label>
                    Administrative unit
                    <select value={selVal} onChange={(e) => select(e.target.value)}>
                        {options.map((o) => (
                            <option key={o.id} value={o.id}>
                                {o.label}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="srch">
                    Search
                    <input
                        placeholder="District or health facility…"
                        size={22}
                        value={q}
                        role="combobox"
                        aria-expanded={open}
                        aria-autocomplete="list"
                        onFocus={() => (loadFacIndex(), setOpen(true))}
                        onBlur={() => setTimeout(() => setOpen(false), 180)}
                        onChange={(e) => (setQ(e.target.value), setOpen(true), setNote(''))}
                    />
                    {open && q.trim().length >= 2 && (
                        <SearchHits
                            q={q}
                            options={options}
                            onPick={async (h) => {
                                setQ('')
                                setOpen(false)
                                if (!h.district) return select(h.id)
                                setNote(`Loading ${h.label}…`)
                                const seq = claimSelect() // this pick's own generation, claimed now
                                const ids = await ensureFacilities(h.district)
                                if (selectSeq() !== seq) return // a later pick or selection has taken over
                                if (ids && ids.includes(h.id)) {
                                    setNote('')
                                    select(h.id)
                                } else {
                                    select(h.district)
                                    setNote(ids ? `${h.label} has no reports in the loaded months — showing its district.` : 'Facilities could not be loaded — please try again.')
                                }
                            }}
                            facIndex={facIndex}
                        />
                    )}
                    {note && <span className="srch-note">{note}</span>}
                </label>
                <label>
                    Period type
                    <select
                        value={st.ptype}
                        onChange={(e) => {
                            const t = e.target.value as typeof st.ptype
                            if (t === 'custom') set({ ptype: t })
                            else {
                                const l = P[t]
                                const def = (t === 'fy' ? l.find((p) => !p.partial) : t === 'q' ? l.find((p) => !p.partial) : l[0]) || l[0]
                                set({ ptype: t, pid: def.id! })
                            }
                        }}
                    >
                        <option value="fy">Financial year</option>
                        <option value="q">Quarter (FY)</option>
                        <option value="m">Month</option>
                        <option value="cy">Calendar year</option>
                        <option value="custom">Custom range (start – end month)</option>
                    </select>
                </label>
                {st.ptype !== 'custom' ? (
                    <label>
                        Period
                        <select value={st.pid} onChange={(e) => set({ pid: e.target.value })}>
                            {list.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.label}
                                </option>
                            ))}
                        </select>
                    </label>
                ) : (
                    <>
                        <label>
                            Start month
                            <select value={st.from} onChange={(e) => set({ from: e.target.value, to: e.target.value > st.to ? e.target.value : st.to })}>
                                {M.map((m) => (
                                    <option key={m} value={mm(m)}>
                                        {mlab(m)}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            End month
                            <select value={st.to} onChange={(e) => set({ to: e.target.value, from: e.target.value < st.from ? e.target.value : st.from })}>
                                {M.map((m) => (
                                    <option key={m} value={mm(m)}>
                                        {mlab(m)}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </>
                )}
                <label>
                    Compare with
                    <select value={st.cmp} onChange={(e) => set({ cmp: e.target.value as typeof st.cmp })}>
                        <option value="yoy">Same period last year</option>
                        <option value="prev">Previous period (same length)</option>
                        <option value="none">No comparison</option>
                    </select>
                </label>
                <label>&nbsp;{exportMenu}</label>
                <label className="m-only">
                    &nbsp;
                    <button type="button" id="m-done" onClick={() => (setFiltersOpen(false), window.scrollTo({ top: 0 }))}>
                        Done
                    </button>
                </label>
            </div>
            <Crumbs />
        </div>
    )
}

type Hit = { id: string; label: string; sub: string; district?: string }
function SearchHits({ q, options, facIndex, onPick }: { q: string; options: { id: string; label: string }[]; facIndex: { id: string; name: string; district: string }[] | null; onPick: (h: Hit) => void }) {
    const { ds } = useStore()
    const qq = q.trim().toLowerCase()
    const lv: Record<number, string> = { 1: 'national', 2: 'region', 3: 'district / city' }
    const units: Hit[] = options
        .map((o) => ({ id: o.id, label: o.label.replace(/^[—· ]+/, ''), sub: lv[ds.units[o.id]?.level] || '' }))
        .filter((o) => o.label.toLowerCase().includes(qq))
        .slice(0, 6)
    const facs: Hit[] = (facIndex || [])
        .filter((f) => f.name.toLowerCase().includes(qq))
        .slice(0, 12)
        .map((f) => ({ id: f.id, label: f.name, sub: `health facility · ${ds.units[f.district]?.name || ''}`, district: f.district }))
    return (
        <ul className="srch-list" role="listbox">
            {[...units, ...facs].map((h) => (
                <li key={h.id} role="option" aria-selected={false} onMouseDown={(e) => (e.preventDefault(), onPick(h))}>
                    <b>{h.label}</b>
                    <span>{h.sub}</span>
                </li>
            ))}
            {!facIndex && <li className="srch-wait">Loading health facilities…</li>}
            {facIndex && !units.length && !facs.length && <li className="srch-wait">No match.</li>}
        </ul>
    )
}

/** A facility view needs its catchment population first: coverage indicators cannot be computed without it. */
export function FacilityGate({ children }: { children: ReactNode }) {
    const { ds, st, catchments, select } = useStore()
    const u = ds.units[st.unit]
    if (!u || u.level !== 6 || catchments[st.unit]) return <>{children}</>
    const d = u.parent ? ds.units[u.parent] : null
    return (
        <div className="page">
            <section className="fac-gate">
                <h2>Enter the catchment population for {u.name}</h2>
                <p className="lede">
                    Facility coverage indicators (ANC1, ANC4, ANC8, IPT3, institutional delivery and immunisation) need the number of people this facility serves. Enter its annual catchment population to continue. It is saved to your own eHMIS account (or, if eHMIS cannot be reached, on this browser for your account only) and can be changed at any time from the facility bar.
                </p>
                <div className="fb-row">
                    <SingleCatchment fid={st.unit} />
                </div>
                {d && (
                    <button type="button" className="more-btn ghost" onClick={() => select(d.id)}>
                        ← Back to {d.name}
                    </button>
                )}
            </section>
        </div>
    )
}

function Crumbs() {
    const { ds, st, select } = useStore()
    const path: string[] = []
    let u: string | null = st.unit
    while (u && ds.units[u]) {
        path.unshift(u)
        u = ds.units[u].parent
    }
    return (
        <div className="crumbs">
            {path.map((p, i) =>
                i < path.length - 1 ? (
                    <React.Fragment key={p}>
                        <a href="#" onClick={(e) => (e.preventDefault(), select(p))}>
                            {ds.units[p].name}
                        </a>{' '}
                        ›{' '}
                    </React.Fragment>
                ) : (
                    <b key={p}>{ds.units[p].name}</b>
                )
            )}
            {ds.units[st.unit]?.level === 6 && <span className="muted"> · health facility</span>}
        </div>
    )
}

// ---------- facility bar: district default; facility picker; catchment populations ----------
export function FacilityBar() {
    const { ds, st, set, select, FAC, facLoading, catchments, saveCatchments, distOf, CUR } = useStore()
    const d = distOf(st.unit)
    const [editor, setEditor] = useState(false)
    if (!d) return null
    const fl = FAC[d]
    if (!fl)
        return (
            <div className="fac-bar">
                <div className="fb-row">
                    <span className="muted">{facLoading === d ? `Loading ${ds.units[d].name} facilities…` : 'Facilities not loaded.'}</span>
                </div>
            </div>
        )
    const withPop = fl.filter((f) => catchments[f]).length
    const sumPop = fl.reduce((a, f) => a + (catchments[f] || 0), 0)
    const popTable = (population as { pop: Record<string, Record<string, number>> }).pop
    const dpop = popTable[d]?.[String(fyBase(CUR.months[0] || ds.months[0]))] ?? null
    const isFac = ds.units[st.unit].level === 6
    return (
        <div className="fac-bar">
            <div className="fb-row">
                <label>
                    Health facility
                    <select value={isFac ? st.unit : ''} onChange={(e) => select(e.target.value || d)}>
                        <option value="">— {ds.units[d].name}: district total (default) —</option>
                        {fl.map((f) => (
                            <option key={f} value={f}>
                                {ds.units[f].name}
                            </option>
                        ))}
                    </select>
                </label>
                {isFac ? (
                    catchments[st.unit] ? <SingleCatchment fid={st.unit} /> : null
                ) : (
                    <>
                        <span className="fb-note">
                            {st.facMode ? (
                                <>
                                    Comparing <b>{fl.length}</b> facilities in tables · catchment entered for <b>{withPop}</b>
                                    {withPop ? ` (total ${fint(sumPop)}${dpop ? `, ${fmt((100 * sumPop) / dpop)}% of the district's UBOS population` : ''})` : ''}.
                                </>
                            ) : (
                                <>
                                    Showing <b>district</b> performance (UBOS population). {fl.length} facilities report.
                                </>
                            )}
                        </span>
                        <button
                            type="button"
                            className={`more-btn ${st.facMode ? 'ghost' : ''}`}
                            onClick={() => {
                                set({ facMode: !st.facMode })
                                if (!st.facMode && !withPop) setEditor(true)
                            }}
                        >
                            {st.facMode ? 'Back to district view' : 'Compare facilities →'}
                        </button>
                        <button type="button" className="more-btn ghost" onClick={() => setEditor(!editor)}>
                            Enter catchment populations{withPop ? ` (${withPop}/${fl.length})` : ''}
                        </button>
                    </>
                )}
            </div>
            {editor && !isFac && (
                <CatchmentEditor
                    district={d}
                    facilities={fl}
                    dpop={dpop}
                    initial={catchments}
                    onClose={() => setEditor(false)}
                    onApply={async (vals) => {
                        await saveCatchments(vals)
                        set({ facMode: true })
                        setEditor(false)
                    }}
                />
            )}
        </div>
    )
}

function SingleCatchment({ fid }: { fid: string }) {
    const { catchments, saveCatchments, catchSaved } = useStore()
    const [v, setV] = useState(String(catchments[fid] || ''))
    useEffect(() => setV(String(catchments[fid] || '')), [fid, catchments])
    return (
        <>
            <label>
                Catchment population (annual)
                <span className="fb-in">
                    <input type="number" min={0} step={1} value={v} placeholder="e.g. 25000" onChange={(e) => setV(e.target.value)} />
                    <button
                        type="button"
                        className="more-btn"
                        onClick={() => {
                            const n = Math.round(+v)
                            const c = { ...catchments }
                            if (n > 0) c[fid] = n
                            else delete c[fid]
                            void saveCatchments(c)
                        }}
                    >
                        Apply
                    </button>
                </span>
            </label>
            <span className="fb-note">
                {catchments[fid] ? (
                    <>
                        Coverage uses <b>{fint(catchments[fid])}</b> people (prorated to the period).
                        {catchSaved === 'ehmis' && ' Saved to your eHMIS account.'}
                        {catchSaved === 'browser' && ' Saved on this browser only — eHMIS could not be reached; enter it again later to keep it in your account.'}
                    </>
                ) : (
                    <>
                        <b>Enter the catchment population</b> to continue to this facility's figures.
                    </>
                )}
            </span>
        </>
    )
}

function CatchmentEditor({ district, facilities, dpop, initial, onClose, onApply }: { district: string; facilities: string[]; dpop: number | null; initial: Record<string, number>; onClose: () => void; onApply: (v: Record<string, number>) => void }) {
    const { ds } = useStore()
    const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(facilities.map((f) => [f, initial[f] ? String(initial[f]) : ''])))
    const [paste, setPaste] = useState<string | null>(null)
    const [msg, setMsg] = useState('')
    const entered = facilities.filter((f) => +vals[f] > 0)
    const total = entered.reduce((a, f) => a + +vals[f], 0)
    const byName = (map: Record<string, number>) => {
        let hit = 0
        const nv = { ...vals }
        facilities.forEach((f) => {
            const nm = ds.units[f].name.toLowerCase().trim()
            if (nm in map) {
                nv[f] = String(map[nm])
                hit++
            }
        })
        setVals(nv)
        return hit
    }
    const parse = (txt: string) => {
        const map: Record<string, number> = {}
        txt.split(/\r?\n/).forEach((line) => {
            const parts = line.split(/\t|,|;/).map((x) => x.trim().replace(/^"|"$/g, ''))
            if (parts.length < 2) return
            const v = +parts[parts.length - 1].replace(/[ ,]/g, '')
            const nm = parts.slice(0, -1).join(',').toLowerCase()
            if (v > 0 && nm) map[nm] = Math.round(v)
        })
        return map
    }
    return (
        <div id="fac-editor">
            <div className="fe-head">
                <b>Catchment populations — {ds.units[district].name}</b> <span className="muted">annual people served by each facility; used only for coverage indicators</span>
            </div>
            <div className="fe-tools">
                <button
                    type="button"
                    className="more-btn ghost"
                    onClick={() => {
                        const csv = 'facility,catchment_population\n' + facilities.map((f) => `"${ds.units[f].name.replace(/"/g, '""')}",${vals[f] || ''}`).join('\n')
                        downloadBlob(new Blob([csv], { type: 'text/csv' }), `${safeName(ds.units[district].name)}_facility_catchments.csv`)
                    }}
                >
                    Download template (CSV)
                </button>
                <label className="more-btn ghost fe-up">
                    Upload CSV
                    <input
                        type="file"
                        accept=".csv,.txt"
                        hidden
                        onChange={async (e) => {
                            const f = e.target.files?.[0]
                            if (f) setMsg(`${byName(parse(await f.text()))} of ${facilities.length} facilities matched by name.`)
                        }}
                    />
                </label>
                <button type="button" className="more-btn ghost" onClick={() => setPaste(paste == null ? '' : null)}>
                    Paste from Excel
                </button>
                <button type="button" className="more-btn ghost" onClick={() => setVals(Object.fromEntries(facilities.map((f) => [f, ''])))}>
                    Clear all
                </button>
                <span className="fe-sum">
                    {entered.length} of {facilities.length} entered · total {fint(total)}
                    {dpop ? ` = ${fmt((100 * total) / dpop)}% of ${ds.units[district].name} UBOS population (${fint(dpop)})` : ''}
                    {dpop && total > dpop * 1.05 ? <b className="warn-t"> — more than the district: check for overlaps</b> : null}
                    {msg ? ` · ${msg}` : ''}
                </span>
            </div>
            {paste != null && (
                <textarea
                    id="fe-paste"
                    placeholder="Paste two columns from Excel: facility name [tab] population — one facility per line"
                    value={paste}
                    onChange={(e) => setPaste(e.target.value)}
                    onBlur={() => paste && setMsg(`pasted: ${byName(parse(paste))} matched`)}
                />
            )}
            <div className="fe-grid">
                {facilities.map((f) => (
                    <label key={f}>
                        <span>{ds.units[f].name}</span>
                        <input type="number" min={0} step={1} value={vals[f]} onChange={(e) => setVals({ ...vals, [f]: e.target.value })} />
                    </label>
                ))}
            </div>
            <div className="fe-foot">
                <button
                    type="button"
                    className="more-btn"
                    onClick={() => {
                        const out = { ...initial }
                        facilities.forEach((f) => {
                            const v = Math.round(+vals[f])
                            if (v > 0) out[f] = v
                            else delete out[f]
                        })
                        onApply(out)
                    }}
                >
                    Apply and compare facilities
                </button>
                <button type="button" className="more-btn ghost" onClick={onClose}>
                    Close
                </button>
                <span className="muted">Saved to your eHMIS account (your personal data store); only you see these figures.</span>
            </div>
        </div>
    )
}

export function Footer() {
    return (
        <footer>
            <span>
                <b>Ministry of Health — Uganda</b> · Division of Health Information · MNCAH &amp; EPI performance dashboard
            </span>
            <span>Source: eHMIS (DHIS2) · population: UBOS projections</span>
        </footer>
    )
}
