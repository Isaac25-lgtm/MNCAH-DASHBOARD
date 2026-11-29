# Python validation toolkit

The dashboard runs in the browser (TypeScript), but every number it shows was **validated in Python first**. This folder holds the reusable parts of that validation layer. It contains no data and no credentials.

| File | Purpose |
|---|---|
| `indicator_calc.py` | Independent **reference calculator** for the indicator registry: ratio of sums, population rules (D-045), colour bands, including the edge cases (bounded indicators above 100%, range indicators such as C-section 5–15%, strict vs inclusive thresholds). The TypeScript engine is tested against the results it produced. |
| `test_indicator_calc.py` | 40 pytest cases for the reference calculator. |
| `dhis2_client.py` | **Read-only** DHIS2 client used for every extraction experiment. It sends GET only (there is no code path for writes), keeps TLS on, refuses redirects, enforces a request budget, timeout and response-size cap, and audits paged event queries. It keeps a log of each request without headers, cookies or bodies. Credentials come from a Windows DPAPI-encrypted file outside the repository. |
| `readonly_proxy.py` | Local proxy for end-to-end testing of the app against a live DHIS2. It forwards **GET only** and answers **405 to every write**, so a test session cannot change data. |

```bash
pip install -r requirements.txt
python -m pytest -q                 # 40 tests
python readonly_proxy.py            # http://127.0.0.1:8090 -> DHIS2 (GET only)
```

## How it was used

1. **Discovery and feasibility.** About 30 read-only experiments against eHMIS (DHIS2 2.43) covered API compatibility after the 2.42 removal of legacy event endpoints, query timing at national to facility level, a paging defect in `analytics/events/query` (rows dropped or duplicated across pages; fixed by a count-first, single-page, audited pattern), MPDSR record linkage, and geometry repair.
2. **Reproducing the Ministry's own analysis.** The owner's regional slide deck was reproduced from raw eHMIS data to pin down every definition before any code was written:
   - ANC, delivery and outcome indicators match exactly;
   - maternal MPDSR cause groups, delays, facility stay and documentation quality match exactly;
   - notification timeliness matched only after robust parsing of hand-typed dates of death.
3. **Golden fixtures.** The validated reference figures for 162 organisation units × 6 period types became the golden tests that the TypeScript engine must reproduce to 1e-9. They are kept outside this public repository because they are real MoH data.
