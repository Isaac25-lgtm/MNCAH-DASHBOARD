"""Read-only test proxy for end-to-end testing of the DHIS2 app against eHMIS.

The app (dev server on http://localhost:3000) talks to this proxy on http://127.0.0.1:8090. The proxy:
  * forwards GET/HEAD only, adding the stored credential (DPAPI) as Basic auth on the eHMIS side;
  * REJECTS every other method (POST, PUT, PATCH, DELETE) with 405 - nothing can be written to eHMIS;
  * strips Set-Cookie (no eHMIS session is created in the browser), never logs credentials;
  * logs method, path and status to evidence/readonly_proxy.jsonl.
Run:  python e32_readonly_proxy.py   (Ctrl+C to stop)"""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import requests

from dhis2_client import EVIDENCE, _creds

BASE, USER, PW = _creds()
ORIGINS = {"http://localhost:3000", "http://127.0.0.1:3000"}
LOG = EVIDENCE / "readonly_proxy.jsonl"
S = requests.Session()
S.auth = (USER, PW)
HOP = {"connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length", "set-cookie", "www-authenticate", "strict-transport-security"}


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):  # quiet console
        pass

    def _cors(self):
        o = self.headers.get("Origin")
        if o in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Access-Control-Allow-Credentials", "true")
            self.send_header("Access-Control-Allow-Headers", self.headers.get("Access-Control-Request-Headers", "*"))
            self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
            self.send_header("Vary", "Origin")

    def _log(self, status, n=0, ms=0):
        with LOG.open("a", encoding="utf-8") as f:
            f.write(json.dumps({"t": time.strftime("%H:%M:%S"), "m": self.command, "path": self.path.split("?")[0], "status": status, "bytes": n, "ms": ms}) + "\n")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _blocked(self):
        body = json.dumps({"status": "ERROR", "message": "Read-only test proxy: write requests are blocked."}).encode()
        self.send_response(405)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        self._log(405)
        print("BLOCKED", self.command, self.path.split("?")[0], file=sys.stderr)

    do_POST = do_PUT = do_PATCH = do_DELETE = _blocked

    def do_GET(self):
        t0 = time.time()
        try:
            r = S.get(BASE + self.path, headers={"Accept": self.headers.get("Accept", "*/*")}, timeout=600, allow_redirects=False)
            body = r.content
            self.send_response(r.status_code)
            for k, v in r.headers.items():
                if k.lower() not in HOP:
                    self.send_header(k, v)
            self._cors()
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            self._log(r.status_code, len(body), int((time.time() - t0) * 1000))
        except Exception as e:  # noqa: BLE001
            msg = json.dumps({"status": "ERROR", "message": f"proxy error: {type(e).__name__}"}).encode()
            self.send_response(502)
            self._cors()
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            self.wfile.write(msg)
            self._log(502)

    do_HEAD = do_GET


if __name__ == "__main__":
    print("read-only proxy on http://127.0.0.1:8090 ->", requests.utils.urlparse(BASE).netloc, file=sys.stderr)
    ThreadingHTTPServer(("127.0.0.1", 8090), H).serve_forever()
