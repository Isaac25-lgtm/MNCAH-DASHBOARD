// "Generate full report" strip at the top of every section: the section's own report, plus the overall report.
import { pageScope, SCOPES } from './fullReport'
import { useStore } from './store'

const DOC = (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
        <path fill="#fff" d="M6 2.5h8.2L19 7.3V20a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V4a1.5 1.5 0 0 1 1-1.5z" />
        <path fill="#c9d6e6" d="M14 2.5V6a1.3 1.3 0 0 0 1.3 1.3H19z" />
        <path fill="#1f4e9e" d="M8 11h8v1.4H8zm0 3h8v1.4H8zm0 3h5.5v1.4H8z" />
        <path fill="#e0a100" d="M8 7.2h4.5v2H8z" />
    </svg>
)

export function ReportBar() {
    const { page, ds, st, CUR, openReport } = useStore()
    if (page === 'report') return null
    const sc = pageScope(page)
    return (
        <div className="rep-bar no-export" role="region" aria-label="Full report">
            <span className="rb-ic">{DOC}</span>
            <div className="rb-t">
                <b>{SCOPES[sc].title}</b>
                <span>
                    {ds.units[st.unit]?.name} · {CUR.label} — full report with figures, insights and an action plan
                </span>
            </div>
            <button type="button" className="rb-go" onClick={() => openReport(sc)}>
                Generate full report
            </button>
            {sc !== 'overall' && (
                <button type="button" className="rb-alt" onClick={() => openReport('overall')}>
                    Overall report
                </button>
            )}
        </div>
    )
}
