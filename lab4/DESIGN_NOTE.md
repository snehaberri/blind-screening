# Design Note — HR Field Companion (`R = 211`)

## 1. Data & Storage API Mapping

| Data Item | Domain Justification | Storage API | Why This API (and Not Another) |
|-----------|----------------------|-------------|--------------------------------|
| `id`, `timestamp` | Unique entry key & chronological ordering for P1 rolling window (`W=4`) | **IndexedDB** (`hr_211` v2, `by_timestamp` index) | Supports indexed range queries (`IDBKeyRange`) and thousands of structured records (`6,100+`), which `localStorage` (~5 MB, synchronous) cannot handle efficiently. |
| `latitude`, `longitude`, `accuracy`, `locationStatus` | Records which campus fair / hub the screening occurred at, or marks `"location pending"` offline | **IndexedDB** (`hr_211` v2) | Persists alongside each field record offline across browser restarts and ties spatial context to evaluations. |
| `rubricScore` (numeric, 0–100) | Standardized blind-screening readiness score for P1 rolling stats | **IndexedDB** (`by_score` index) | Enables numeric threshold analysis in the Web Worker across 6,100+ historical entries without blocking UI. |
| `category` (categorical) | Hiring track (`Engineering`, `Data & AI`, `Product & Design`, `Operations`) for P2 Donut chart | **IndexedDB** (`by_category` index) | Allows fast indexed category filtering (`IDBKeyRange.only`) directly from persistent storage. |
| `notes` (free text) | Bias-free qualitative observation from the field recruiter | **IndexedDB** (`hr_211` v2) | Variable-length text tied to each record; survives offline sessions until synced. |
| `syncStatus` (`synced` / `pending-sync`) | Tracks entries created offline for automatic sync when online | **IndexedDB** (`by_syncStatus` v2 index) | Indexed lookup on reconnect finds pending entries in O(log n) without scanning all 6,100 records. |
| `settings` JSON (`recruiterName`, `defaultCategory`, `scoreThreshold`, `scoreUnit`, `palette`) | Persistent recruiter preferences shaping both Worker analysis and Canvas drawing | **Local Storage** (`hr_field_settings_211`) | Small synchronous JSON configuration needed immediately at startup across tabs and restarts; overkill for IndexedDB, and Session Storage would lose it on tab close. |
| Unfinished form draft (`draft`) | Protects in-progress typing every `K = 5s` and on input | **Session Storage** (`hr_field_draft_211`) | Drafts belong only to the active tab workflow; closing the tab intentionally discards stale half-filled forms rather than polluting permanent storage. |
| `sessionEntryCount`, `sessionFilter` | Tracks tab productivity & active list filter for current tab | **Session Storage** | Tab-scoped UI state should survive accidental refresh (`F5`) without leaking across other open tabs. |
| App shell (`index.html`, `style.css`, `app.js`, `worker.js`, `manifest.json`, icons) | Enables full offline loading & execution | **Cache API** (`hr-211-v2`) | Intercepts network `fetch` requests in the Service Worker; `localStorage`/`IndexedDB` cannot serve HTML/JS/CSS navigation responses offline. |

---

## 2. Seven-API Data-Flow Diagram

```mermaid
flowchart LR
  SW["Service Worker + Cache (hr-211-v2) + Manifest"] -.->|serves app shell offline| GEO
  GEO["1. Geolocation API (lat, lng, accuracy)"] -->|populates coordinates| FORM["2. Entry Form + Session Storage (5s draft)"]
  FORM -->|saves entry CRUD| IDB["3. IndexedDB (hr_211 v2, by_timestamp / by_category)"]
  IDB -->|worker opens directly| WW["4. Web Worker (P1 Rolling Stats W=4)"]
  LS["5. Local Storage (threshold, palette, unit)"] -->|postMessage settings| WW
  LS -->|colors & cutoff| CVS["6. Canvas 2D (P2 Donut Chart + DPR + PNG)"]
  WW -->|category totals & rolling stats| CVS
```

---

## 3. Task 6 Architectural Decision: Worker Opens IndexedDB Directly

- **Choice:** `worker.js` opens `IndexedDB` (`hr_211`, version 2) directly via `indexedDB.open` and reads entries in chronological order using `objectStore("entries").index("by_timestamp").getAll()`. The main thread sends only `{ command: "analyze", settings, windowSize: 4 }` via `postMessage`.
- **Justification:**
  1. When testing **P3 (`6,100` records)**, reading all records on the main thread and cloning them across `postMessage` wastes main-thread CPU and memory. Letting the worker read IndexedDB directly keeps the main thread completely free for scrolling, clicking **Cancel (`terminate()`)**, and UI updates.
  2. Web Workers have full access to `indexedDB` (`self.indexedDB`), whereas they **cannot** access `localStorage` or the DOM. Passing only the tiny `settings` JSON object via `postMessage` cleanly bridges that boundary.
