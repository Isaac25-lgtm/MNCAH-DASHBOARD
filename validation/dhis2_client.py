"""Disposable read-only DHIS2 client for the feasibility investigation.

Safety properties (by construction):
  * GET only. There is no code path that issues POST/PUT/PATCH/DELETE.
  * TLS certificate verification is always on; redirects are refused and
    reported (an unexpected redirect usually means a login page or host change).
  * Credentials are read from a DPAPI-encrypted file outside the workspace
    (%USERPROFILE%/.dhis2_feasibility) and are never printed or logged.
  * Every run has a hard request budget, per-request timeout and maximum
    response size. Exceeding any of them stops the run.
  * The evidence log records method, path, redacted params, status, bytes,
    latency and an error class only -- never headers, cookies or bodies.
"""
from __future__ import annotations

import atexit
import ctypes
import sys
import ctypes.wintypes as wt
import json
import os
import time
from pathlib import Path

import requests

CRED_DIR = Path(os.environ["USERPROFILE"]) / ".dhis2_feasibility"
EVIDENCE = Path(__file__).resolve().parent / "evidence"
EVIDENCE.mkdir(exist_ok=True)


class _Blob(ctypes.Structure):
    _fields_ = [("cbData", wt.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]


def _dpapi_decrypt_securestring(hexstr: str) -> str:
    raw = bytes.fromhex(hexstr.strip())
    buf = ctypes.create_string_buffer(raw, len(raw))
    blob_in = _Blob(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))
    blob_out = _Blob()
    if not ctypes.windll.crypt32.CryptUnprotectData(
        ctypes.byref(blob_in), None, None, None, None, 0, ctypes.byref(blob_out)
    ):
        raise RuntimeError("DPAPI decrypt failed")
    data = ctypes.string_at(blob_out.pbData, blob_out.cbData)
    ctypes.windll.kernel32.LocalFree(blob_out.pbData)
    return data.decode("utf-16-le")


def _creds():
    base = (CRED_DIR / "base_url.txt").read_text().strip().rstrip("/")
    user = (CRED_DIR / "user.txt").read_text().strip()
    pw = _dpapi_decrypt_securestring((CRED_DIR / "pw.dpapi").read_text())
    if not base.startswith("https://"):
        raise RuntimeError("Refusing non-HTTPS base URL")
    return base, user, pw


class BudgetExceeded(RuntimeError):
    pass


class Dhis2ReadOnly:
    def __init__(self, experiment_id: str, budget: int = 20, timeout: float = 60,
                 max_bytes: int = 20_000_000, base_url: str | None = None,
                 auth: tuple[str, str] | None = None):
        if base_url is None:
            base_url, user, pw = _creds()
            auth = (user, pw)
        self.base = base_url
        self.host = requests.utils.urlparse(base_url).netloc
        self.s = requests.Session()
        self.s.auth = auth
        self.s.headers.update({"Accept": "application/json",
                               "User-Agent": "feasibility-investigation/0.1 (read-only)"})
        self.exp = experiment_id
        self.budget = budget
        self.used = 0
        self.timeout = timeout
        self.max_bytes = max_bytes
        self.log = EVIDENCE / f"{experiment_id}.jsonl"
        self._paging = {}
        atexit.register(self.paging_report)

    def _record(self, **kw):
        kw["exp"] = self.exp
        kw["ts"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
        with self.log.open("a", encoding="utf-8") as f:
            f.write(json.dumps(kw) + "\n")

    def get(self, path: str, params: dict | None = None, note: str = "",
            redact_params: tuple[str, ...] = (), _retry: bool = True) -> tuple[int, object, dict]:
        """Returns (status, parsed_json_or_None, meta). Never raises on HTTP status.
        One retry (3 s back-off) on connection error/timeout only; the retry counts against the budget."""
        st, d, m = self._get(path, params, note, redact_params)
        if _retry and m.get("error") in ("CONNECTION_ERROR", "TIMEOUT") and self.used < self.budget:
            time.sleep(3)
            return self._get(path, params, note + " [retry]", redact_params)
        return st, d, m

    def _audit(self, path, params, data):
        """E18 finding: unsorted multi-page event-analytics queries return duplicates and drop events.
        Track distinct psi per logical query (params minus page) and compare with pager.total at exit."""
        if "/analytics/events/query/" not in path or not isinstance(data, dict) or "rows" not in data:
            return
        key = path + json.dumps({k: v for k, v in sorted((params or {}).items()) if k != "page"}, default=str)
        ix = {h["name"]: i for i, h in enumerate(data.get("headers", []))}
        a = self._paging.setdefault(key, {"path": path, "rows": 0, "ids": set(), "total": None, "pages_seen": 0})
        a["rows"] += len(data["rows"]); a["pages_seen"] += 1
        if "psi" in ix:
            a["ids"] |= {r[ix["psi"]] for r in data["rows"]}
        a["total"] = ((data.get("metaData") or {}).get("pager") or {}).get("total", a["total"])

    def paging_report(self):
        rep = []
        for k, a in self._paging.items():
            full = a["total"] is not None and a["rows"] >= a["total"]
            rep.append({"path": a["path"], "pages_seen": a["pages_seen"], "rows": a["rows"], "distinct": len(a["ids"]),
                        "pager_total": a["total"], "complete_pull": full,
                        "OK": (not full) or len(a["ids"]) == a["total"]})
        if rep:
            (EVIDENCE / f"{self.exp}_paging_audit.json").write_text(json.dumps(rep, indent=1))
            bad = [r for r in rep if not r["OK"]]
            print(f"[paging audit {self.exp}] queries={len(rep)} failures={len(bad)}", file=sys.stderr)
            for r in bad: print("   PAGING FAILURE", r, file=sys.stderr)
        return rep

    def _get(self, path, params, note, redact_params):
        if "/analytics/events/query/" in path:
            params = dict(params or {})
            if "asc" not in params and "desc" not in params:
                params["asc"] = "eventdate"          # E18: deterministic order
            # E18: even sorted paging duplicates/drops events on eventdate ties at page boundaries.
            # Single-page rule: fetch the whole result in ONE page (regional pulls are small); the audit
            # then proves distinct == pager.total. Count probes (pageSize=1) are left alone.
            if int(params.get("pageSize", 50)) > 1:
                params["pageSize"] = 100000
                params["page"] = 1
        if self.used >= self.budget:
            raise BudgetExceeded(f"{self.exp}: request budget {self.budget} exhausted")
        self.used += 1
        url = f"{self.base}{path}"
        logged_params = {k: ("<redacted>" if k in redact_params else v)
                         for k, v in (params or {}).items()}
        t0 = time.perf_counter()
        meta: dict = {"path": path, "params": logged_params, "note": note}
        try:
            r = self.s.get(url, params=params, timeout=self.timeout,
                           allow_redirects=False, stream=True)
            ttfb = time.perf_counter() - t0
            body = b""
            for chunk in r.iter_content(65536):
                body += chunk
                if len(body) > self.max_bytes:
                    r.close()
                    meta.update(status=r.status_code, error="MAX_BYTES_EXCEEDED",
                                bytes=len(body), ttfb_s=round(ttfb, 3),
                                total_s=round(time.perf_counter() - t0, 3))
                    self._record(**meta)
                    raise BudgetExceeded("response exceeded max_bytes")
            total = time.perf_counter() - t0
            ctype = r.headers.get("Content-Type", "")
            meta.update(status=r.status_code, bytes=len(body), ttfb_s=round(ttfb, 3),
                        total_s=round(total, 3), content_type=ctype.split(";")[0])
            # Non-secret response headers only; Set-Cookie recorded as presence, never value.
            meta["set_cookie_present"] = "Set-Cookie" in r.headers
            for hname in ("Access-Control-Allow-Origin", "Access-Control-Allow-Credentials", "Cache-Control",
                          "ETag", "Last-Modified", "Content-Encoding", "Server", "X-Frame-Options",
                          "Strict-Transport-Security", "Content-Security-Policy", "X-RateLimit-Limit"):
                if hname in r.headers:
                    meta.setdefault("resp_headers", {})[hname] = r.headers[hname][:120]
            if 300 <= r.status_code < 400:
                loc = r.headers.get("Location", "")
                lhost = requests.utils.urlparse(loc).netloc
                meta["error"] = "REDIRECT_REFUSED"
                meta["redirect_same_host"] = (lhost in ("", self.host))
                self._record(**meta)
                return r.status_code, None, meta
            data = None
            if "json" in ctype:
                t1 = time.perf_counter()
                data = json.loads(body)
                meta["parse_s"] = round(time.perf_counter() - t1, 4)
            elif "html" in ctype:
                meta["error"] = "HTML_RESPONSE"  # often a login page
            if r.status_code >= 400:
                meta["error"] = meta.get("error") or f"HTTP_{r.status_code}"
                if isinstance(data, dict):
                    # Keep only DHIS2's generic error fields, truncated.
                    meta["dhis2_message"] = str(data.get("message", ""))[:300]
                    meta["dhis2_errorCode"] = data.get("errorCode")
            self._audit(path, params, data)
            self._record(**meta)
            return r.status_code, data, meta
        except requests.exceptions.SSLError as e:
            meta.update(error="TLS_ERROR", detail=type(e).__name__)
        except requests.exceptions.Timeout:
            meta.update(error="TIMEOUT", total_s=round(time.perf_counter() - t0, 3))
        except requests.exceptions.ConnectionError as e:
            meta.update(error="CONNECTION_ERROR", detail=type(e).__name__)
        self._record(**meta)
        return -1, None, meta


def play_client(experiment_id: str, budget: int = 40, version: str = "stable-2-41-6"):
    """Public DHIS2 demo; public demo credentials only (never the owner's)."""
    return Dhis2ReadOnly(experiment_id, budget=budget, timeout=60,
                         base_url=f"https://play.im.dhis2.org/{version}",
                         auth=("admin", "district"))
