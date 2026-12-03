# HR Field Companion — Lab 4: Integrated HTML5 APIs PWA

**Domain:** HR Field Recruiting & Blind Screening (`HR Field Companion`)  
**Register Number Parameter:** `R = 211`  
**Stack:** Plain HTML, CSS, and JavaScript (no external libraries or frameworks).

---

## Personal Parameter Calculations (`R = 211`)

| Code | Rule | Calculation (`R = 211`) | Result in App |
|------|------|-------------------------|---------------|
| **P1** | Web Worker analysis: `R mod 3`; window `W = 3 + (R mod 5)` | `211 mod 3 = 1` (Rolling statistics); `211 mod 5 = 1` -> `W = 3 + 1 = 4` | `worker.js` computes moving average, min, and max of `rubricScore` over window **`W = 4`** in chronological order |
| **P2** | Canvas visual: `R mod 4` | `211 mod 4 = 3` | **Donut chart by category** (`Engineering`, `Data & AI`, `Product & Design`, `Operations`) |
| **P3** | Stress-test dataset size: `5,000 + 100 × (R mod 50)` | `211 mod 50 = 11` -> `5,000 + 1,100` | **`6,100`** synthetic records inserted in one IndexedDB transaction |
| **P4** | IndexedDB name `<domain>_<R>`, index on `category` (even) or `timestamp` (odd), v2 migration | `211` is **odd** | DB **`hr_211`** at **version 2**; indexes `by_timestamp`, `by_category`, plus v2 migration adding `by_syncStatus` and `by_score` |
| **P5** | Service Worker cache `<domain>-<R>-v1` -> `-v2` | `hr` + `211` | **`hr-211-v1`** (Task 1) bumped to **`hr-211-v2`** (Task 8) with old cache deleted in `activate` |
| **P6** | Session draft autosave `K = 2 + (R mod 4)` seconds | `211 mod 4 = 3` -> `K = 2 + 3` | Autosave to `sessionStorage` every **`5` seconds** and on every input change |

---

## How to Run on `localhost`

Service Workers and Geolocation require a secure context (`http://localhost` or HTTPS) and will not work via `file://`.

```bash
cd /Users/snehasinha/resume/lab4
python3 -m http.server 8000
```

Then open **`http://localhost:8000/`** in Chrome/Edge/Firefox.

*(Alternatively, run `python3 -m http.server 8000` from `/Users/snehasinha/resume` and open `http://localhost:8000/lab4/`.)*

---

## Geolocation Options Justification (`Task 4`)

- `enableHighAccuracy: true` — Distinguishes separate campus career fair booths or nearby assessment halls.
- `timeout: 10000` (10 seconds) — Prevents indefinite hangs indoors or when offline, triggering fallback to manual coordinates or `"location pending"`.
- `maximumAge: 60000` (60 seconds) — Allows recruiters logging consecutive candidates at the same booth to reuse a fresh fix without waiting on repeated cold GPS locks.

---

## Offline Verification Steps (`Task 8`)

1. Load `http://localhost:8000/` online once; confirm DevTools -> **Application -> Service Workers** shows `hr-211-v2` activated.
2. Open DevTools -> **Network** -> set throttling to **Offline** (and verify top-right badge switches to `Offline mode`).
3. Reload the page (`Cmd+R` / `F5`) — app shell (`index.html`, `style.css`, `app.js`, `worker.js`, `manifest.json`, icons) loads from Cache Storage `hr-211-v2`.
4. Add a new entry (mark `"location pending"` or enter manual coordinates); it saves to IndexedDB `hr_211` with `syncStatus: "pending-sync"`, `worker.js` re-runs P1 rolling stats, and the Canvas P2 Donut chart updates.
5. Switch back to **Online** — the `online` event triggers `syncPendingOfflineEntries()` via the `by_syncStatus` `IDBKeyRange` index and updates entries to `"synced"`.
