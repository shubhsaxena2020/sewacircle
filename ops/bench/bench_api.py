"""API under concurrency: p50/p95 latency and errors at 10/50/100 concurrent users, plus backend process memory.

Starts uvicorn on a free port with SEWA_LLM_MODE=replay (no model is called) and a scratch SEWA_DATA_DIR, at BelowNormal priority,
runs asyncio+httpx closed-loop users (each sends its next request as soon as the last returns) for --seconds per level, then stops
ONLY the process it started (by PID).
Usage: python ops/bench/bench_api.py [--out file.json] [--seconds 20]
"""
from __future__ import annotations

import argparse, asyncio, json, os, socket, subprocess, sys, tempfile, time
import _common as C
import httpx

PROFILE = {"age": 20, "lat": 26.84, "lon": 80.9, "district": "Lucknow", "skills": ["first_aid", "hindi_fluent", "event_coordination"],
           "interests": ["health", "education"], "available_slots": ["sat_morning", "sun_morning"]}


def free_port() -> int:
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


async def user(client, ep, stop, lat, errs):
    name, method, path, body = ep
    while time.perf_counter() < stop:
        t = time.perf_counter()
        try:
            r = await client.request(method, path, json=body, timeout=60)
            ok = r.status_code == 200
        except Exception:
            ok = False
        lat.append((time.perf_counter() - t) * 1000)
        if not ok:
            errs.append(1)


async def level(base, ep, users, seconds):
    lat, errs = [], []
    async with httpx.AsyncClient(base_url=base, limits=httpx.Limits(max_connections=users + 5)) as c:
        stop = time.perf_counter() + seconds
        t0 = time.perf_counter()
        await asyncio.gather(*[user(c, ep, stop, lat, errs) for _ in range(users)])
        el = time.perf_counter() - t0
    return dict(endpoint=ep[0], users=users, requests=len(lat), errors=len(errs), rps=len(lat) / el,
                p50_ms=C.pct(lat, .5), p95_ms=C.pct(lat, .95), max_ms=max(lat))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", default="api_results.json"); ap.add_argument("--seconds", type=int, default=15)
    a = ap.parse_args()
    port = free_port(); base = f"http://127.0.0.1:{port}"
    data = tempfile.mkdtemp(prefix="sewa-bench-")
    env = dict(os.environ, SEWA_LLM_MODE="replay", SEWA_DATA_DIR=data, SEWA_PUBLIC_DEMO="", PYTHONPATH=str(C.ROOT / "backend"))
    with C.run_lock():
        C.wait_for_cpu()
        p = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)],
                             cwd=str(C.ROOT / "backend"), env=env, stdout=open(os.path.join(data, "uvicorn.log"), "w"), stderr=subprocess.STDOUT)
        try:
            C.below_normal(p.pid)
            for _ in range(120):
                try:
                    if httpx.get(base + "/api/health", timeout=2).status_code == 200: break
                except Exception: time.sleep(1)
            else:
                raise SystemExit("backend did not start")
            time.sleep(3)
            srv = int(subprocess.run(["powershell", "-NoProfile", "-Command", f"(Get-NetTCPConnection -State Listen -LocalPort {port}).OwningProcess | Select -First 1"],
                                     capture_output=True, text=True).stdout.strip())   # the real server process (the venv launcher is a stub)
            C.below_normal(srv)
            idle = C.mem_mb(srv)
            tasks = httpx.get(base + "/api/tasks").json()
            task = next(t for t in tasks if t["id"] == "task-01")
            task.pop("display", None)
            eps = []
            for u in range(100):    # 100 demo youth profiles for /api/portal/match
                httpx.put(base + "/api/portal/profile", json=dict(youth_id=f"bench-{u}", age=21, district="Lucknow", education="ug_student",
                                                                   skills=["first_aid", "hindi_fluent"], interests=["health"], slots=["sat_morning"]))
            cnt = iter(range(10**9))
            eps = [("GET /api/health", "GET", "/api/health", None), ("GET /api/tasks", "GET", "/api/tasks", None),
                   ("POST /api/youth/recommend", "POST", "/api/youth/recommend", dict(profile=PROFILE)),
                   ("POST /api/portal/match", "POST", "/api/portal/match", dict(youth_id="bench-0", lang="en")),
                   ("POST /api/roster (task-01, 80 volunteers)", "POST", "/api/roster", dict(task=task))]
            rows, peak = [], 0.0
            for ep in eps:
                for users in (10, 50):    # capped at 50 users by the shared-laptop CPU rule (100 not run)
                    C.wait_for_cpu()
                    rows.append(asyncio.run(level(base, ep, users, a.seconds)))
                    cur, pk = C.mem_mb(srv); peak = max(peak, pk)
                    rows[-1]["rss_mb_after"] = cur
                    rows[-1]["cpu_after"] = C.cpu_percent()
                    print(rows[-1], flush=True)
            json.dump(dict(idle_mb=idle, peak_mb=peak, port=port, rows=rows), open(a.out, "w"), indent=1)
        finally:
            p.terminate()
            try: p.wait(15)
            except Exception: p.kill()


if __name__ == "__main__":
    main()
