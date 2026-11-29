<div align="center">

# Uganda MNCAH & EPI Performance Dashboard

### Turning routine health data into action for mothers, newborns and children

**A health-informatics tool for Uganda's Ministry of Health. It reads the national health information system (eHMIS, DHIS2) live and gives every manager, from the national programme to a single health facility, the maternal, newborn, child health, immunisation and maternal/perinatal death surveillance (MPDSR) picture they need for review meetings, on any device.**

[**Live dashboard →**](https://mncah-dashboard.omodingisaac123.workers.dev) &nbsp;·&nbsp; sign in with an eHMIS account

[![DHIS2 App Platform](https://img.shields.io/badge/DHIS2-App%20Platform-1c5aa0)](https://developers.dhis2.org/docs/app-platform/getting-started)
[![eHMIS](https://img.shields.io/badge/eHMIS-DHIS2%202.43-2a5a50)](#architecture)
[![TypeScript](https://img.shields.io/badge/TypeScript-React-3178c6)](tsconfig.json)
[![Python](https://img.shields.io/badge/Python-validation-3776ab)](validation/)
[![CI](https://github.com/Isaac25-lgtm/MNCAH-DASHBOARD/actions/workflows/ci.yml/badge.svg)](https://github.com/Isaac25-lgtm/MNCAH-DASHBOARD/actions)
[![Licence](https://img.shields.io/badge/licence-BSD--3--Clause-lightgrey)](LICENSE)

</div>

---

## The problem

Uganda reports every facility's antenatal care, deliveries, newborn outcomes, maternal and perinatal deaths and immunisation doses into **eHMIS**, its national DHIS2 system. The data exists, but using it was hard:

- **Performance reviews were built by hand.** Programme staff exported tables, calculated coverage and mortality ratios in spreadsheets, colour-coded them against national targets and rebuilt slide decks for every region and every quarter. The work was slow, repeated and easy to get wrong.
- **The same indicator meant different things.** Population denominators, how a financial-year period is split, and whether a value above 100% counts as good performance were decided again in every spreadsheet.
- **MPDSR learning was locked in forms.** Maternal and perinatal death notifications and reviews sit in separate event programmes linked to death certificates. Notification and review timeliness, causes of death, delays and avoidable factors were not visible without manual line-list work.
- **Data quality problems were invisible.** Hand-typed dates in many formats, records dated before the death, coverage far above 100% and keying errors (a district reporting ten times its usual month) went unnoticed and undermined trust in the figures.
- **Drill-down stopped at the district.** Facility-level comparison needs facility catchment populations, which the national system does not hold.

## What this tool does

It closes the gap between **data collected** and **data used**: the WHO *data-to-action* cycle for MNCAH and immunisation.

| For… | It provides |
|---|---|
| **National programme managers** | A national overview and region-by-region comparison of 16 MNCAH indicators and 16 vaccine antigens, any period, with colour bands against national targets, trends and the biggest changes |
| **Regional and district health teams** | The same view for their own area, **every district or facility in it**, tables in the Ministry's slide-deck format with key findings, and one-click Word, PowerPoint and Excel exports for review meetings |
| **MPDSR committees** | Notification and review performance against the 24-hour and 7-day standards; quarterly process; causes of maternal and perinatal deaths; the three delays and avoidable factors; facility stay before death; cause-documentation quality by facility |
| **Health-information officers** | A data-quality module aligned with the WHO Data Quality Review: reporting completeness and timeliness, 11 internal-consistency rules, MPDSR record quality, and outliers with an optional "replace with the district median" view |
| **Facility in-charges** | Facility performance on service ratios immediately, and on coverage once a catchment population is entered |

**What changes:**
- One validated calculation is used for every screen and every file, so everyone works from the same definitions.
- Reviews that were assembled by hand are available instantly for any unit and period.
- Data problems are surfaced and attributed to the facility that can fix them.
- MPDSR moves from counting deaths to learning *why* they happened.

## Highlights

- **Any level, any period.** National → region → district/city → facility. Month, FY quarter, Uganda financial year (July–June), calendar year or a custom range, compared with last year or the previous period.
- **Permission-aware.** Users sign in with their own eHMIS account and see only what that account may see. MPDSR appears only for accounts with access to those programmes.
- **MPDSR deep dive** structured like the Ministry's analysis:
  1. notification and review table;
  2. perinatal process by quarter, with highest-burden month, active events and wrong dates by facility;
  3. perinatal causes by death type and documentation by facility;
  4. maternal deep dive covering cause groups, delays, facility stay and documentation quality;
  5. further structured answers from the review forms: birth weight, gestation, fetal heart on admission, partograph, ANC exposure, pathway to death.
- **Print-ready maps** laid out like a GIS print composer: legend with class ranges, north arrow, scale bar, graticule, locator inset and sources. Download as PNG (300 dpi, A4), SVG or PDF.
- **Exports for meetings.** Every section exports as a Word report, an editable PowerPoint with native charts and tables, or an Excel workbook with live formulas. Every panel downloads as a PNG.
- **Facility comparison.** Paste or upload catchment populations for all facilities in a district to compare their coverage.
- **Mobile-first.** Works on phones, with a menu drawer, collapsible filters and touch tooltips.
- **AI-ready.** "Ask MNCAH AI" answers questions about the figures and opens the right page. It is rule-based today, and a language model can be connected later, with every number still coming from the validated engine.

## Health-informatics design decisions

| Decision | Why |
|---|---|
| **Build on DHIS2, not around it.** A DHIS2 App Platform application using the standard analytics and event APIs. | No duplicate database, no data extracts to keep in sync. Every figure is as current as eHMIS and respects its sharing rules. |
| **Validate before building.** The Ministry's own regional review deck was reproduced from raw eHMIS data before any code was written. | Definitions such as denominators, timeliness rules and cause grouping were fixed from evidence, not assumed. The outcome indicators and the maternal MPDSR deep dive were reproduced exactly. |
| **One calculation engine, tested against a reference.** A TypeScript engine reproduces an independent Python reference to 1e-9 for 162 units × 6 period types. | Screens, maps, insights and exports cannot disagree. |
| **Ratio of sums; explicit population rules.** UBOS district/city projections; financial-year months use the FY base-year population ÷ 12. | Aggregation across districts and months is mathematically correct and consistent with the Ministry's method. |
| **Recognised frameworks.** WHO Data Quality Review dimensions; MPDSR 24-hour notification and 7-day review standards; the three-delays model; cause groups that map to WHO ICD-MM. | Results are comparable with national and international practice. |
| **Data quality is a first-class output.** Values above 100% are flagged in blue, never shown as good performance. Impossible or unknown dates are reported, never silently dropped. | Users can see how far to trust each number, and who needs to correct it. |
| **Privacy by design.** No names or record numbers; free-text clinical notes are never read; MPDSR charts are suppressed below 5 reviews; event lines are reduced to counts in memory and discarded. | MPDSR is confidential by policy; the tool supports learning without exposing individuals. |
| **Read-only by construction.** The hosted gateway forwards reads, the user's sign-in and the user's own catchment list. Every other write is refused. | The dashboard cannot alter national health records. |

## Architecture

```mermaid
flowchart LR
  U[Health manager<br/>browser or phone] -->|eHMIS username + password| G[Dashboard site<br/>app + read-only gateway]
  G -->|reads only, under the user's own session| E[(eHMIS · DHIS2 2.43<br/>analytics, events, org units)]
  G --> A[App in the browser]
  A --> L[Loader<br/>permission-scoped]
  L --> EN[Calculation engine<br/>registry + UBOS populations]
  EN --> V[Dashboards · maps · MPDSR · data quality]
  EN --> X[Word · PowerPoint · Excel · PNG]
```

| Layer | Technology |
|---|---|
| Application | DHIS2 App Platform, React 18, TypeScript, DHIS2 App Runtime |
| Charts and maps | Hand-built, accessible SVG charts; eHMIS boundaries (repaired and simplified, versioned) |
| Exports | docx (Word), PptxGenJS (PowerPoint, native charts), ExcelJS (Excel with formulas), html-to-image (PNG) |
| Hosting | Cloudflare Workers: static app plus a narrow same-origin gateway to eHMIS. It can also be installed directly inside eHMIS. |
| Validation | **Python**: read-only DHIS2 client, reference calculator, reproduction of the Ministry's analysis, golden-fixture generation, GET-only test proxy ([`validation/`](validation/)) |
| Testing | Vitest (unit, loader, golden), pytest (reference calculator), Playwright (end-to-end against live eHMIS through the GET-only proxy), GitHub Actions CI |

**Data flow.** After sign-in the app reads the user's permitted organisation units and MPDSR access, then loads monthly aggregates for its area by district: HMIS 105/108 data elements, EPI doses with the under-1 split, reporting rates, and MPDSR event counts. Timeliness and review findings come from minimised event lines. These are fetched with a count-first, single-page, audited pattern, which works around a DHIS2 paging defect that drops or duplicates rows. A national load takes about a minute; after that every unit, period and comparison is instant.

## Validation

| Check | Result |
|---|---|
| Engine vs Python reference: 162 organisation units × 6 period types, every indicator, band, numerator and denominator | Identical (tolerance 1e-9) |
| Loader vs a simulated eHMIS: national, district-only, multi-region and no-MPDSR accounts | Each account loads exactly and only what it may see |
| Ministry's regional review deck, outcomes slide | Reproduced exactly |
| Ministry's maternal MPDSR deep dive: cause groups, delays, facility stay, documentation quality, active reviews | Reproduced exactly |
| Notification timeliness | Reproduced exactly after robust parsing of hand-typed dates of death |
| End-to-end against live eHMIS through a GET-only proxy: all pages, exports, facility drill-down, phone layout | Passed; no write could reach eHMIS |

## Live access and installation

- **Hosted:** https://mncah-dashboard.omodingisaac123.workers.dev. Sign in with an eHMIS account. The gateway is in [`deploy/cloudflare/worker.js`](deploy/cloudflare/worker.js).
- **Inside eHMIS:** an administrator uploads the build zip under *App Management*, then grants the app to user roles. CI attaches the zip to every build.

## Development

```bash
npm ci
DHIS2_BASE_URL=https://your-dhis2-test-instance npm start   # http://localhost:3000
npm run typecheck && npm test && npm run build
```

```
src/
  engine/      calculation engine and period logic (pure, fully tested)
  data/        permission-scoped loader, MPDSR review findings, response transforms
  config/      eHMIS identifiers and review-form field maps
  assets/      indicator registry, UBOS populations, boundaries (versioned)
  ui/          layout, charts, maps, print-ready map, pages, insights, assistant
  export/      section model and Word / PowerPoint / Excel writers
deploy/        hosted build: read-only gateway and branded sign-in page
validation/    Python reference calculator, read-only client, GET-only proxy
test/          unit, loader and golden tests
```

Real eHMIS extracts used by the golden tests are not in this repository (Ministry of Health data). Without them those suites skip, and the synthetic tests still run.

## Roadmap

- Connect a language model to "Ask MNCAH AI" and to the written insights, subject to the Ministry's decision on provider and data location.
- Approved coding of free-text "other" causes of perinatal death (MPDSR committee).
- Confirmed national EPI targets for HPV, Td and the malaria vaccine.
- Child death surveillance and review, once facilities report.

---

<sub>Built by [Isaac25-lgtm](https://github.com/Isaac25-lgtm) for the Ministry of Health, Uganda. Data: eHMIS (DHIS2). Population: Uganda Bureau of Statistics. BSD-3-Clause.</sub>
