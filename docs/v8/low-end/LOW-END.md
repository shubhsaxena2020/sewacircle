# Low-end bench: will the demo feel OK on a weak laptop or a cheap phone?

Script: `frontend/scripts/bench-low-end.mjs`. Raw data: `docs/v8/low-end/results.json` (one run per config, 6 Dec 2026). Not changed: any app code.

## What this is, and is not
- **CPU throttling is an emulation** (Chrome DevTools `Emulation.setCPUThrottlingRate`, x4 and x6). It slows the page's renderer only. The backend (uvicorn, replay mode, solver) and vite run at full speed, and the GPU is not throttled. It is not a real low-end device. Treat numbers as "how much worse, roughly", not as a forecast for a particular laptop.
- Stage path = the beats of `walk-stage.mjs`, in `SEWA_LLM_MODE=replay` (saved answers, no model calls), headless Chromium with the GPU flags used by `verify-v4.mjs`, against **vite dev** (what `ops\start.ps1` serves on stage), after an unmeasured warm-up visit. Each number is "click or navigation until the key element is visible" for that beat.
- Long tasks = `PerformanceObserver('longtask')` (main-thread task over 50 ms). Heap = `performance.memory` (coarse, it barely moves). Transfer = CDP `encodedDataLength`.
- Phone = 390x844 viewport, touch, CPU x6, network latency 150 ms, 1.6 Mbps down, 750 kbps up.
- One run per config. Differences under about 0.3 s at baseline are noise.
- **Not done** (the run was stopped by the coordinator while waiting for the shared lock): the production build (`vite build` + preview) runs, so **no bundle-size numbers**; and a rerun of the phone config with a longer navigation timeout.

## Headline
| Config | Total, 20 beats | Slowest beat | Beats over 2 s | Beats over 5 s | Long-task time, all beats | Page errors |
|---|---:|---|---:|---:|---:|---:|
| Baseline, no throttle | 15.4 s | 1e dropout 1.9 s | 0 | 0 | 3.5 s | 0 |
| CPU x4 | 45.9 s | 2d host confirms 14 h 4.7 s | 9 | 0 | 32.9 s | 0 |
| CPU x6 | 94.4 s | 2e internship unlocked 10.1 s | 17 | 8 | 76.6 s | 0 |
| Phone, x6 + 3G | 193.5 s | 1f console extract 53.8 s | 17 | 11 | 64.7 s | 1 (first load timed out) |
| `/` with WebGL off | 1.2 s (2 beats) | first load 1.0 s | 0 | 0 | 0.3 s | 0 |
| `/` with WebGL off, x4 | 5.6 s (2 beats) | first load 4.1 s | 1 | 0 | 4.1 s | 0 |

All beats worked (right element appeared, no role banner, no 404 page, no raw "Failed to fetch") in every config except the one phone failure below. The 404s on `/api/portal/profile` and `/api/agent/mandate` for a new youth id are expected, the same ones the stage walker tolerates.

## Beats over 2 s and 5 s (emulated)
| Beat | Base | x4 | x6 | Phone |
|---|---:|---:|---:|---:|
| 0 first load of `/` | 1.0 | **4.6** | **9.6** | **>30 (timed out)** |
| 1b Plan the crew | 0.3 | 1.7 | **3.1** | **14.4** |
| 1d gap + recruit request | 0.4 | 1.4 | **3.2** | **7.4** |
| 1e dropout | 1.9 | 2.0 | **4.2** | **5.9** |
| 1f console extract (Hindi sample) | 1.2 | **4.4** | **8.0** | **53.8** |
| 1g evidence draft | 0.9 | **2.2** | **3.3** | 4.1 |
| 2a profile + resume | 1.1 | **3.6** | **5.9** | **8.7** |
| 2b pathway: internship locked | 0.9 | **3.2** | **6.5** | **10.0** |
| 2d host confirms 14 h | 1.6 | **4.7** | **9.4** | **13.2** |
| 2e internship unlocked | 1.2 | **3.2** | **10.1** | **10.3** |
| 3a /trust | 0.3 | 1.4 | **3.3** | 4.1 |
| 4a issue passport | 1.0 | **3.3** | **7.2** | **9.4** |
| 5a/5b mandate + Run overnight | 1.1 | **3.2** | **7.0** | **7.5** |
(bold = over 2 s; the ones over 5 s are marked in the headline counts.) Full per-beat rows with long-task counts, heap, transfer and request counts are in `results.json`.

Phone, first load of `/`: the run's page navigation timeout (30 s) fired with 3.1 MB and 38 requests done, so the true time is **not measured**, only "more than 30 s on the emulated 3G through the dev server". The 53.8 s console extract beat moved 8.7 MB over 70 requests (the unbundled dev modules of the Console page), that is network-bound, not CPU-bound.

## Long-task hotspots (what the long-animation-frame attribution says)
Totals across all beats of the x6 run, ms of script time attributed:
- `node_modules/.vite/deps/scheduler-*.js` 39,200: this is React's scheduler running render work, so "React rendering" in general. The attribution cannot name the component.
- `deps/client-*.js` (react-dom) 8,900.
- `src/main.tsx` 2,100, `deps/react-three-fiber*.js` 1,560, `src/Console.tsx` 650, `src/Profile.tsx` 410, `src/Pathway.tsx` small.
- At baseline the same files appear: scheduler 2.0 s, react-three-fiber 0.8 s, `RingScene.tsx` 0.24 s. So the 3D ring (`RingScene.tsx` plus react-three-fiber) is the named hotspot on `/`; at x6 the single longest task was 4.1 s at beat 1c (scrolling to the verdict, right after Plan the crew), and 2.8 s at beat 2e.
- Component-level attribution beyond this would need a CPU profile; not done.

Desktop JS heap stayed about 18-21 MB through the whole path (coarse reading), phone viewport about 9.5 MB. Memory is not the problem; main-thread time is.

First load of `/` through vite dev: **about 6.6 MB over 64 requests** (unbundled modules and fonts). Other pages add 60-75 requests each. This is what the stage laptop and a phone on the LAN actually fetch when started with `ops\start.ps1`.

## WebGL off (the "story-nowebgl" path)
With `--disable-webgl --disable-3d-apis` the page loads, shows the SVG fallback (`.stage-fallback` present, no canvases), and "Plan the crew" works and plans a crew: **1.0 s first load and 0.24 s to plan at baseline; 4.1 s and 1.5 s at x4.** The WebGL-on first load was 1.0 s and 4.6 s respectively, so the fallback is no slower; on this machine it was slightly faster. Still image (not the SVG) is what shows when WebGL works but the 3D scene has not mounted yet. No page errors in either WebGL-off run. Note this machine's GPU run does not say how a real weak iGPU or software-GL laptop behaves: the earlier dry run (`docs/v8/dryrun`) saw 6 to 8 s steps on the Story page under software GL, which is why the GPU flag matters.

## Advice for the run sheet
Measured under emulation, so read as direction:
1. **Weak laptop (about x4 slower): it still works, with 2 to 5 s waits on the heavy beats** (first load of `/`, console extract, profile + resume, host confirms, passport). Open `/` once before the demo (and click through `/console`, `/profile`, `/pathway`, `/trust`, `/agent`) so vite has compiled everything and the browser cache is warm. The first load of each page is the slow part.
2. **On a weak laptop do not start with a cold browser or a cold vite.** After `-Stage` goes green, open the pages above once, then reset the demo.
3. **Keep Chrome graphics acceleration ON** (already on the sheet). If the laptop has no GPU acceleration the 3D ring is the main cost; the no-WebGL fallback is fine and not slower, so it is a safe degradation, not a failure.
4. **Do not let judges try the full path on a phone over a slow link through the dev server**: first load of `/` took over 30 s on emulated 3G x6 and the console page about 54 s. Use the phone only for the passport QR and the verify link (small page, beat 4b was 4.6 s on the emulated phone), on venue Wi-Fi or the laptop's hotspot, not on mobile data. Keep `?mock=1` as the backup.
5. When a beat is slow, **keep talking**: all beats completed correctly under every throttle. Budget about 3x the baseline timings in a rehearsal on the weak laptop.
6. Sugandhi's laptop (the replay one) should be rehearsed once with the DevTools "CPU 4x slowdown" on the main laptop, or on the real machine, before Tuesday 15:00.

## Proposed work (not done; no app code changed)
- **Serve the production build on stage (`vite build` + `vite preview`) instead of `vite dev`.** The dev server sends about 6.6 MB over about 64 requests for `/`; a production build is far smaller and fewer requests. This is inferred, not measured here (the preview runs did not complete), so it should be measured before changing `ops\start.ps1`. It also has a freeze risk: judge the trade against HMR-free deploys.
- Check that `three` + `@react-three/fiber` are loaded only on `/` (the manual chunks in `vite.config.ts` suggest they are split); the attribution shows them on `/` only, not on the other pages.
- Page `pathway` (2b/2e) and `profile` (2d) cost the most long-task time after `/`; a CPU profile of those would name the component.

## Measured vs inferred
Measured: every timing, long-task, heap, transfer and request number above, under emulated throttling, one run each; the WebGL-off render. Inferred: how a real weak laptop or phone behaves, that production build would be much lighter, the component behind "React scheduler" time.
