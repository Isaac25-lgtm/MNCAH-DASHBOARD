<div align="center">

# Uganda MNCAH & EPI Performance Dashboard

**Ministry of Health · Uganda — maternal, newborn, child and adolescent health, immunisation and MPDSR performance, live from eHMIS**

[![DHIS2 App Platform](https://img.shields.io/badge/DHIS2-App%20Platform-1c5aa0)](https://developers.dhis2.org/docs/app-platform/getting-started)
[![eHMIS](https://img.shields.io/badge/eHMIS-DHIS2%202.43-2a5a50)](#requirements)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)](tsconfig.json)
[![Tests](https://img.shields.io/badge/tests-vitest-6e9f18)](#testing)
[![Licence](https://img.shields.io/badge/licence-BSD--3--Clause-lightgrey)](LICENSE)

</div>

---

A DHIS2 application installed inside **eHMIS** (Uganda's national DHIS2). Users sign in with their usual eHMIS username and password and see a full performance dashboard for **any administrative level their account is permitted to see** — the country, a region, a district or city, or a single health facility — for any period. Every figure is computed in the browser from live eHMIS analytics with one tested calculation engine, and every section can be exported to **Word, PowerPoint and Excel**, with every panel downloadable as a picture.

## Contents
- [Live access](#live-access)
- [What it does](#what-it-does)
- [Who sees what — permissions](#who-sees-what--permissions)
- [How it works](#how-it-works)
- [Indicators and methods](#indicators-and-methods)
- [Installing in eHMIS](#installing-in-ehmis)
- [Development](#development)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Privacy and security](#privacy-and-security)
- [Roadmap and open decisions](#roadmap-and-open-decisions)

## Live access

**https://mncah-dashboard.omodingisaac123.workers.dev** — sign in with your own eHMIS username and password.

eHMIS does not allow other websites to call its API directly (no CORS), so the hosted build includes a narrow same-origin gateway ([`deploy/cloudflare/worker.js`](deploy/cloudflare/worker.js)):

- it forwards reads (`GET`) to `https://hmis.health.go.ug` under the **signed-in user's own session**, so each user sees only what their eHMIS account permits;
- the only writes allowed are the user's own sign-in (`/api/auth/login`) and their personal catchment list (`userDataStore/mncah-epi-dashboard/*`); **every other write is refused (403)**;
- nothing is stored by the gateway — no credentials, no data, no request logs; pages are marked `noindex`.

Deploy (maintainers): `npm run build -- --standalone` with `DHIS2_BASE_URL` set to the site address, copy `build/app` to `deploy/cloudflare/public`, then `npx wrangler deploy` in `deploy/cloudflare`.

Installing the app inside eHMIS ([below](#installing-in-ehmis)) remains the recommended long-term home; it needs no gateway.

## What it does

| Section | Highlights |
|---|---|
| **Overview** | KPI cards with illustrated icons and change vs comparison period · performance map (regions nationally, districts within a region) with insights · key quarterly trends · 24-indicator scorecard (scrolls sideways) · EPI coverage · outcomes · MPDSR · biggest changes · alerts · insights & suggested actions |
| **Antenatal care · Delivery & newborn · Outcomes · Immunisation** | Indicator cards with sparklines (click to focus) · tables in the MoH slide-deck format (benchmark row, sub-units, parent unit, *Key findings*) · monthly/quarterly trend vs parent and national · ranking · district map · module panels (ANC continuum, C-section 5–15% band, monthly deaths, composition, antigen coverage, DPT1→3 drop-out) · full scorecard |
| **MPDSR** | Perinatal and maternal deaths in **separate** tables: reported (HMIS 105) vs notified vs reviewed, **% on time** (notification ≤24 h; review ≤7 days of the death-certificate date), with unknown and impossible dates shown, never hidden · quarterly process trends |
| **Map** | Print-ready thematic map laid out like a GIS print composer — title, legend with class ranges and counts, north arrow, scale bar, graticule, locator inset, CRS and sources — downloadable as **PNG (300 dpi A4)**, **SVG** or **PDF**, identical to the screen |
| **Data quality** | WHO DQR-aligned: reporting completeness & timeliness (HMIS 105/108), 11 internal-consistency rules, MPDSR record quality, outliers and unexpected zeros (with an optional *replace with district median* view) |
| **Facilities** | A selected district shows district performance by default. *Compare facilities* lets the user type, paste from Excel or upload a CSV of **catchment populations**; coverage is then computed per facility. Service ratios (e.g. C-section, first-trimester ANC) work without a population |
| **Ask MNCAH AI** | Floating assistant that answers questions about the dashboard's figures and opens the right page and unit. Today it is rule-based and runs entirely in the browser; a language model can be plugged in later, with numbers still coming only from the engine |
| **Exports** | Each section → **Word report** (tables, key findings, charts and maps) · **PowerPoint** (editable native tables and charts) · **Excel** (formatted tables, README, and an *Indicators* sheet with live formulas). Each panel → **PNG**. Files use exactly the numbers on screen |
| **Mobile** | Responsive down to 360 px: menu drawer, collapsible filters, two-column cards, tap-to-show tooltips, full-screen assistant |

Periods: month, FY quarter, Uganda financial year (July–June), calendar year, or any custom start–end month range; comparison with the same period last year or the previous period.

## Who sees what — permissions

The app runs **inside the user's own eHMIS session**; it never holds credentials.

- **Organisation units:** the user's *data view* organisation units (falling back to data-capture units). A district account sees that district only; a regional account sees its region; multiple assignments are combined. No national or other-region data is requested for restricted accounts.
- **MPDSR:** shown only if the account can read the MPDSR programmes (MCH 004, 017, 019, 020); review timeliness additionally needs the HMIS 100 death-certificate programme. Otherwise the section explains that access is not granted and **no MPDSR request is ever sent**.
- **Maps:** districts outside the user's area are drawn as faint context only — no values, no tooltips.
- **Catchment populations** are saved in the user's personal eHMIS data store (`userDataStore`, namespace `mncah-epi-dashboard`) — visible only to that user.

## How it works

```mermaid
flowchart LR
  U[User signs in to eHMIS] --> A[App opens inside eHMIS]
  A -->|/api/me + programme sharing| S[Scope: units and MPDSR access]
  S -->|analytics, events aggregate, minimised event lines| L[Loader]
  L --> D[(Monthly dataset per district<br/>in browser memory)]
  D --> E[Calculation engine<br/>registry + UBOS populations]
  E --> V[Screens]
  E --> X[Section model]
  X --> W[Word]
  X --> P[PowerPoint]
  X --> XL[Excel]
```

1. **Scope** — `GET /api/me` (data-view units) and programme sharing decide what is loaded.
2. **Load** (read-only `GET` only; three requests in parallel at most):
   - HMIS 105/108 data elements, EPI doses with the *<1 year* category split, reporting rates — `analytics`, monthly, by district/city, over a window from July two financial years back to the last complete month;
   - MPDSR counts — `analytics/events/aggregate` (completed and active events);
   - MPDSR timeliness — minimised event lines (date of event, date of death or the linked death-certificate event, org unit) via `analytics/events/query` using a **count-first, single-page, audited** pattern (eHMIS drops or duplicates rows across pages of this endpoint), plus death-certificate dates from `tracker/events`. Lines are reduced to monthly counts in memory and discarded;
   - facility (level 6) data for a district on demand when it is selected.
3. **Compute** — one TypeScript engine produces every number on screen and in every export.

Typical national load: about one minute, after which every unit, period and comparison is instant. Restricted accounts load far less.

## Indicators and methods

- **Registry** — `src/assets/registry.json`: 16 MNCAH indicators with orientation and colour bands (MoH-agreed R1–R4), and 16 EPI antigens.
- **Ratio of sums** — numerators and denominators are summed over units and months before dividing.
- **Population (owner rule D-045)** — `src/assets/population.json` (UBOS district/city projections, SHA-256 of the source workbook recorded). Financial-year months use the FY base-year population ÷ 12; calendar-year presets use that year's population; facilities use the user-entered catchment.
- **Denominators** — expected pregnancies 5% of population; expected deliveries 4.85%; EPI target populations per antigen (R3).
- **Bands** — green / yellow / red; **blue** marks bounded percentages above 100% (a data-quality flag, never good performance). EPI bands are provisional until UNEPI confirms targets.
- **Known break** — iron & folic acid switched from `105-AN21_2019` to `105-AN10b` on 1 July 2025; periods crossing the break are flagged.
- **Outliers** — a month ≥5× the district's median month (median ≥10) is *extreme*, 3–5× *moderate*; zeros where the median is ≥10 are listed. HPV and Td are excluded (campaign-delivered).
- **MPDSR timeliness** — notification on time = ≤1 calendar day after death; review on time = ≤7 days after the death-certificate date of death; missing and negative intervals are reported separately and excluded from the percentage.

## Installing in eHMIS

> Installation is done by an eHMIS administrator.

1. Download `mncah-epi-dashboard-<version>.zip` from the release (or build it — see below).
2. In eHMIS open **App Management → Manual install** and upload the zip.
3. Grant the app to the intended user roles (authority `M_mncah-epi-dashboard`).
4. Users need read access to the HMIS 105/108 data sets and, for MPDSR, to the MPDSR and HMIS 100 programmes.

### Requirements
- DHIS2 2.40 or later (developed and verified against eHMIS **2.43.2**).
- A modern browser (Chrome, Edge, Firefox, Safari; Android and iOS).

## Development

```bash
npm ci
# run against an eHMIS / DHIS2 instance (a login dialog appears)
DHIS2_BASE_URL=https://your-dhis2-test-instance npm start      # http://localhost:3000
npm run typecheck
npm test
npm run build      # -> build/bundle/mncah-epi-dashboard-<version>.zip
```

Node 20 or later. Use a **test instance** for development. The repository deliberately has no `deploy` script, so nothing can be pushed to an eHMIS server from a developer machine.

## Testing

| Suite | What it proves |
|---|---|
| `test/engine.unit.test.ts` | Synthetic data: ratio of sums, D-045 populations, IFA break, colour bands, EPI coverage and drop-out, facility catchments, comparison periods, outlier replacement |
| `test/loader.test.ts` | Against a simulated eHMIS returning DHIS2 response shapes: every district series rebuilt exactly; district-only, multi-region and no-MPDSR accounts load only what they may see; facility drill-down; MPDSR timeliness categories |
| `test/engine.golden.test.ts` | 162 units × 6 period types: every indicator, band, numerator, denominator, coverage, MPDSR and reporting figure equals the validated reference engine to 1e-9, plus outlier detection and the median-replacement view |

The golden and loader suites use a real eHMIS extract, which is **not stored in this repository** (Ministry of Health data). Without it those suites are skipped. Authorised developers can regenerate the fixtures locally into `test/fixtures/` (ignored by git).

End-to-end verification used a local proxy that forwards **GET only** and rejects every write, against live eHMIS.

## Project structure

```
src/
  App.tsx                 sign-in scope, loading screen, shell and routing
  config/elements.ts      eHMIS UIDs (data elements, antigens, data sets, MPDSR programmes)
  data/                   loader (App Runtime, read-only) and pure response transforms
  engine/                 calculation engine and period logic (no UI, fully tested)
  assets/                 indicator registry, UBOS populations, eHMIS boundaries (versioned)
  ui/                     layout, charts, maps, print-ready map, pages, insights, assistant
  export/                 section model, Word / PowerPoint / Excel writers, export menu
test/                     unit, loader and golden tests
```

## Privacy and security

- Runs inside eHMIS with the user's own session and permissions; **no credentials** in code or configuration.
- **Read-only**: the only write is the user's own catchment list in their personal data store.
- MPDSR: aggregates only; event lines are processed in memory and discarded; no names, record numbers or free text are requested.
- No analytics, tracking or external services; nothing leaves eHMIS except the files a user chooses to download.
- The assistant has no network access today; connecting a language model is a separate MoH decision (provider, data location).

## Roadmap and open decisions

- **MPDSR review findings** — critical obstetric analysis from the MCH 020 / 017 review forms: causes (ICD-MM / ICD-PM), three delays, avoidable factors, care pathway (planned).
- **AI assistant and AI-written insights** — needs a decision on the provider and where data may be processed.
- **EPI targets** for HPV, Td and the malaria vaccine — awaiting UNEPI confirmation; bands are provisional.
- **Child death surveillance (CDSR)** — section reserved until facilities report.

## Licence

BSD-3-Clause — see [LICENSE](LICENSE).

<sub>Ministry of Health · Uganda — Division of Health Information. Data: eHMIS (DHIS2). Population: Uganda Bureau of Statistics projections.</sub>
