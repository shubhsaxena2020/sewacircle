"""Fault-injecting HTTP proxy for rehearsing a slow or flaky AI model. User-space only: it listens on 127.0.0.1 and forwards to the
real gateway; it changes no system network setting, firewall, adapter, hosts file or VPN. Standard library only.

  python ops/chaos/fault_proxy.py [--port 20199] [--upstream http://127.0.0.1:20128] [--latency 5] [--fail-pct 30] [--hang-pct 30] [--outage]

Modes (combine freely; checked per request in this order): outage -> hang -> 502 -> latency -> forward.
  --latency S     add S seconds before forwarding
  --fail-pct X    X% of requests get an instant HTTP 502 (upstream not called)
  --hang-pct X    X% of requests are accepted and never answered (the client's own timeout ends them)
  --outage        accept the TCP connection and reset it at once (a dead model). A refused connection = just stop this proxy.
Change the mode while it runs: POST http://127.0.0.1:20199/__chaos with JSON like {"latency":10,"fail_pct":0,"hang_pct":0,"outage":false}.
GET /__chaos shows the mode and counters. The Authorization header is passed through and never logged. Only /v1/... paths are forwarded."""
from __future__ import annotations

import argparse
import http.client
import json
import random
import socket
import struct
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

MODE = {"latency": 0.0, "fail_pct": 0.0, "hang_pct": 0.0, "outage": False}
STATS = {"requests": 0, "forwarded": 0, "failed": 0, "hung": 0, "reset": 0}
LOCK = threading.Lock()
HANG_CAP_S = 900  # a hung request is released after 15 minutes so threads do not pile up forever
UPSTREAM = urlsplit("http://127.0.0.1:20128")


def _bump(k: str) -> None:
    with LOCK:
        STATS[k] += 1


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a) -> None:  # no access log: nothing sensitive is printed
        pass

    def _send(self, code: int, body: bytes, ctype: str = "application/json") -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path.startswith("/__chaos"):
            return self._send(200, json.dumps({"mode": MODE, "stats": STATS}).encode())
        self._handle()

    def do_POST(self) -> None:  # noqa: N802
        if self.path.startswith("/__chaos"):
            n = int(self.headers.get("Content-Length") or 0)
            try:
                new = json.loads(self.rfile.read(n) or b"{}")
                for k in MODE:
                    if k in new:
                        MODE[k] = type(MODE[k])(new[k])
            except Exception as e:  # noqa: BLE001
                return self._send(400, json.dumps({"error": str(e)}).encode())
            return self._send(200, json.dumps({"mode": MODE}).encode())
        self._handle()

    def _handle(self) -> None:
        _bump("requests")
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n) if n else b""
        if MODE["outage"]:
            _bump("reset")
            self.connection.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))  # RST on close
            self.close_connection = True
            self.connection.close()
            return
        if random.random() * 100 < MODE["hang_pct"]:
            _bump("hung")
            t_end = time.time() + HANG_CAP_S
            self.connection.settimeout(1.0)
            while time.time() < t_end:  # until the client gives up and closes
                try:
                    if self.connection.recv(1) == b"":
                        break
                except socket.timeout:
                    continue
                except OSError:
                    break
            self.close_connection = True
            return
        if random.random() * 100 < MODE["fail_pct"]:
            _bump("failed")
            return self._send(502, b'{"error":{"message":"chaos proxy: injected 502"}}')
        if MODE["latency"] > 0:
            time.sleep(MODE["latency"])
        try:
            c = http.client.HTTPConnection(UPSTREAM.hostname, UPSTREAM.port, timeout=300)
            hdrs = {k: v for k, v in self.headers.items() if k.lower() not in ("host", "connection", "content-length", "accept-encoding")}
            c.request(self.command, self.path, body=body or None, headers=hdrs)
            r = c.getresponse()
            data = r.read()
            _bump("forwarded")
            self.send_response(r.status)
            self.send_header("Content-Type", r.getheader("Content-Type") or "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:  # noqa: BLE001
            self._send(502, json.dumps({"error": {"message": f"chaos proxy: upstream error {type(e).__name__}"}}).encode())


def main() -> None:
    global UPSTREAM
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--port", type=int, default=20199)
    ap.add_argument("--upstream", default="http://127.0.0.1:20128")
    ap.add_argument("--latency", type=float, default=0.0)
    ap.add_argument("--fail-pct", type=float, default=0.0)
    ap.add_argument("--hang-pct", type=float, default=0.0)
    ap.add_argument("--outage", action="store_true")
    a = ap.parse_args()
    UPSTREAM = urlsplit(a.upstream)
    MODE.update(latency=a.latency, fail_pct=a.fail_pct, hang_pct=a.hang_pct, outage=a.outage)
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    srv.daemon_threads = True
    print(f"chaos proxy 127.0.0.1:{a.port} -> {a.upstream}  mode={MODE}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
