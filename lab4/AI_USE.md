# AI-Use Declaration — Lab 4 (`HR Field Companion`, `R = 211`)

**AI Tool Used:** Antigravity (Google Deepmind coding assistant)

## Prompts Used & Modifications Made

1. **Task 1–3 Prompt (PWA Shell, Local Storage, Session Storage):**
   - *Task:* Build an offline-first PWA shell (`index.html`, `style.css`, `app.js`, `manifest.json`, `service-worker.js`) for HR Field Companion with `R = 211`, Local Storage JSON settings, and Session Storage `5s` draft autosave (`P6`).
   - *Modifications:* Generated deterministic PNG icons (`192x192`, `512x512`) alongside `icon.svg` so the manifest satisfies strict installability checks, and ensured `applySettingsToUI()` only applies `defaultCategory` when no Session Storage draft is being restored.

2. **Task 4–5 Prompt (Geolocation & IndexedDB `hr_211` v2):**
   - *Task:* Wrap `getCurrentPosition` and `indexedDB.open`/requests in custom Promises using `async/await`, implement v1 -> v2 migration with `timestamp` index (`211` is odd), `IDBKeyRange` queries, and `6,100`-record stress generator (`P3`).
   - *Modifications:* Added `"location pending"` and manual coordinate fallbacks so offline/denied permission never blocks entry saving, capped visible DOM table rows to 50 while keeping all `6,100` records in IndexedDB so the UI stays fast, and added `by_syncStatus` in v2 to support an automatic offline sync queue.

3. **Task 6–8 Prompt (Web Worker P1, Canvas P2 Donut, Cache v2 & Docs):**
   - *Task:* Implement P1 rolling statistics (`W = 4`) inside `worker.js` reading IndexedDB directly, draw the P2 Donut chart with `devicePixelRatio` scaling, hit-testing, and PNG export, and bump the Service Worker cache to `hr-211-v2`.
   - *Modifications:* Added a 30ms chunk yield per 10% progress batch on datasets `>= 200` records inside `worker.js` so the mid-run progress bar and `Cancel (worker.terminate())` button are testable and visible, while also keeping a synchronous main-thread comparison path timed with `performance.now()`.
