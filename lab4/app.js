/**
 * HR Field Companion (R = 211) — Tasks 1–5:
 * App Shell, Service Worker, Local Storage Settings, Session Storage Autosave (K = 5s),
 * Geolocation, and IndexedDB (hr_211 v2, CRUD, IDBKeyRange queries, P3 = 6,100 records)
 */
(() => {
  const SETTINGS_KEY = "hr_field_settings_211";
  const DRAFT_KEY = "hr_field_draft_211";
  const SESSION_COUNT_KEY = "hr_field_session_count_211";
  const SESSION_FILTER_KEY = "hr_field_session_filter_211";
  const AUTOSAVE_INTERVAL_MS = 5000; // P6: K = 2 + (211 mod 4) = 5s

  const DB_NAME = "hr_211"; // P4: <domain>_<R>
  const DB_VERSION = 2;
  const STORE_NAME = "entries";
  const P3_SYNTHETIC_COUNT = 6100; // P3: 5000 + 100 * (211 mod 50) = 6100

  const GEO_OPTIONS = {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 60000,
  };

  const CATEGORIES = ["Engineering", "Data & AI", "Product & Design", "Operations"];

  const DEFAULT_SETTINGS = {
    recruiterName: "Field Screener",
    defaultCategory: "Engineering",
    scoreThreshold: 75,
    scoreUnit: "pts",
    palette: "civic",
  };

  const PALETTES = {
    civic: { label: "Civic Slate & Teal", colors: ["#1d3557", "#2a9d8f", "#457b9d", "#e76f51"] },
    emerald: { label: "Forest & Emerald", colors: ["#14532d", "#16a34a", "#0d9488", "#ca8a04"] },
    amber: { label: "Indigo & Amber", colors: ["#312e81", "#4f46e5", "#d97706", "#dc2626"] },
  };

  const networkBadge = document.getElementById("network-badge");
  const swBadge = document.getElementById("sw-badge");
  const installBtn = document.getElementById("install-btn");
  const storageEstimateEl = document.getElementById("storage-estimate");

  const settingsForm = document.getElementById("settings-form");
  const resetSettingsBtn = document.getElementById("reset-settings-btn");
  const settingsStatus = document.getElementById("settings-status");
  const settingsSummary = document.getElementById("settings-preview-summary");
  const settingRecruiter = document.getElementById("setting-recruiter");
  const settingDefaultCategory = document.getElementById("setting-default-category");
  const settingThreshold = document.getElementById("setting-threshold");
  const settingUnit = document.getElementById("setting-unit");
  const settingPalette = document.getElementById("setting-palette");

  const entryForm = document.getElementById("entry-form");
  const entryCategory = document.getElementById("entry-category");
  const entryScore = document.getElementById("entry-score");
  const entryNotes = document.getElementById("entry-notes");
  const entryLat = document.getElementById("entry-lat");
  const entryLng = document.getElementById("entry-lng");
  const entryAcc = document.getElementById("entry-acc");
  const entryLocStatus = document.getElementById("entry-loc-status");
  const editingEntryIdInput = document.getElementById("editing-entry-id");
  const saveEntryBtn = document.getElementById("save-entry-btn");
  const cancelEditBtn = document.getElementById("cancel-edit-btn");

  const captureGeoBtn = document.getElementById("capture-geo-btn");
  const watchGeoBtn = document.getElementById("watch-geo-btn");
  const pendingGeoBtn = document.getElementById("pending-geo-btn");
  const geoAccuracyBadge = document.getElementById("geo-accuracy-badge");
  const geoStatusMsg = document.getElementById("geo-status-msg");

  const clearDraftBtn = document.getElementById("clear-draft-btn");
  const sessionBadge = document.getElementById("session-badge");
  const sessionCountLabel = document.getElementById("session-count-label");
  const sessionFilterSelect = document.getElementById("session-filter-category");
  const entryStatus = document.getElementById("entry-status");

  const idbCountBadge = document.getElementById("idb-count-badge");
  const generateTestBtn = document.getElementById("generate-test-btn");
  const clearAllBtn = document.getElementById("clear-all-btn");
  const idbBenchmarkMsg = document.getElementById("idb-benchmark-msg");
  const filterDateFrom = document.getElementById("filter-date-from");
  const filterDateTo = document.getElementById("filter-date-to");
  const applyIdbQueryBtn = document.getElementById("apply-idb-query-btn");
  const resetIdbQueryBtn = document.getElementById("reset-idb-query-btn");
  const entriesTbody = document.getElementById("entries-tbody");
  const entriesEmptyMsg = document.getElementById("entries-empty-msg");

  const runAnalysisBtn = document.getElementById("run-analysis-btn");
  const cancelWorkerBtn = document.getElementById("cancel-worker-btn");
  const mainThreadToggle = document.getElementById("main-thread-toggle");
  const workerStatusText = document.getElementById("worker-status-text");
  const workerPctText = document.getElementById("worker-pct-text");
  const workerProgressFill = document.getElementById("worker-progress-fill");
  const workerTimingBox = document.getElementById("worker-timing-box");
  const workerResultsBox = document.getElementById("worker-results-box");

  const exportPngBtn = document.getElementById("export-png-btn");
  const canvasSelectionBox = document.getElementById("canvas-selection-box");
  const canvas = document.getElementById("analysis-canvas");

  let currentSettings = loadSettings();
  let deferredPrompt = null;
  let watchId = null;
  let lastKnownCoords = { latitude: 12.971599, longitude: 77.594566 };
  let dbPromise = null;
  let activeWorker = null;
  let lastWorkerDurationMs = null;
  let lastMainDurationMs = null;
  let lastAnalysisResult = null;
  let donutSlices = [];
  let donutGeometry = { cx: 0, cy: 0, innerR: 0, outerR: 0 };
  let hoveredCategory = null;
  let selectedCategory = null;

  /* ---------------- Task 5: Custom Promise Wrapper around IndexedDB (hr_211 v2) ---------------- */
  function promisifyRequest(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
    });
  }

  function promisifyTransaction(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
  }

  function openDatabase() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = (event) => {
        const db = req.result;
        const tx = req.transaction;
        let store;

        if (event.oldVersion < 1) {
          store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          // P4 (R = 211 is odd): required timestamp index + category index
          store.createIndex("by_timestamp", "timestamp", { unique: false });
          store.createIndex("by_category", "category", { unique: false });
        } else {
          store = tx.objectStore(STORE_NAME);
        }

        // Version 2 migration: add syncStatus & rubricScore indexes and backfill existing rows
        if (event.oldVersion < 2) {
          if (!store.indexNames.contains("by_syncStatus")) {
            store.createIndex("by_syncStatus", "syncStatus", { unique: false });
          }
          if (!store.indexNames.contains("by_score")) {
            store.createIndex("by_score", "rubricScore", { unique: false });
          }
          store.openCursor().onsuccess = (cursorEvt) => {
            const cursor = cursorEvt.target.result;
            if (!cursor) return;
            const record = cursor.value;
            if (!record.syncStatus) {
              record.syncStatus = "synced";
              cursor.update(record);
            }
            cursor.continue();
          };
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB hr_211"));
    });
    return dbPromise;
  }

  async function dbPutEntry(entry) {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(entry);
    await promisifyTransaction(tx);
  }

  async function dbDeleteEntry(id) {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    await promisifyTransaction(tx);
  }

  async function dbGetEntry(id) {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, "readonly");
    return promisifyRequest(tx.objectStore(STORE_NAME).get(id));
  }

  async function dbClearAll() {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    await promisifyTransaction(tx);
  }

  async function dbCountAll() {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, "readonly");
    return promisifyRequest(tx.objectStore(STORE_NAME).count());
  }

  /**
   * Queries IndexedDB using IDBKeyRange on by_timestamp or by_category index.
   */
  async function dbQueryEntries({ category = "ALL", dateFrom = "", dateTo = "" } = {}) {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);

    let rows = [];
    if (dateFrom || dateTo) {
      const lower = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : 0;
      const upper = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : Number.MAX_SAFE_INTEGER;
      const range = IDBKeyRange.bound(lower, upper);
      const index = store.index("by_timestamp");
      rows = await promisifyRequest(index.getAll(range));
      if (category !== "ALL") {
        rows = rows.filter((item) => item.category === category);
      }
    } else if (category !== "ALL") {
      const range = IDBKeyRange.only(category);
      rows = await promisifyRequest(store.index("by_category").getAll(range));
    } else {
      rows = await promisifyRequest(store.getAll());
    }

    rows.sort((a, b) => b.timestamp - a.timestamp);
    return rows;
  }

  /**
   * Generates P3 (6,100) synthetic records around user's real location in one transaction.
   */
  async function generateSyntheticRecords() {
    const baseLat = Number.isFinite(Number(entryLat.value)) && entryLat.value.trim()
      ? Number(entryLat.value)
      : lastKnownCoords.latitude;
    const baseLng = Number.isFinite(Number(entryLng.value)) && entryLng.value.trim()
      ? Number(entryLng.value)
      : lastKnownCoords.longitude;

    if (generateTestBtn) generateTestBtn.disabled = true;
    if (idbBenchmarkMsg) idbBenchmarkMsg.textContent = `Inserting ${P3_SYNTHETIC_COUNT.toLocaleString()} records in one transaction...`;

    const start = performance.now();
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const now = Date.now();

      for (let i = 0; i < P3_SYNTHETIC_COUNT; i += 1) {
        const cat = CATEGORIES[i % CATEGORIES.length];
        const jitterLat = (Math.random() - 0.5) * 0.04;
        const jitterLng = (Math.random() - 0.5) * 0.04;
        const baseScore = cat === "Engineering" ? 78 : cat === "Data & AI" ? 81 : cat === "Product & Design" ? 73 : 69;
        const score = Math.max(25, Math.min(100, Math.round(baseScore + (Math.random() - 0.5) * 34)));

        store.put({
          id: `SYN-${now}-${i}`,
          timestamp: now - (P3_SYNTHETIC_COUNT - i) * 60000,
          latitude: Number((baseLat + jitterLat).toFixed(6)),
          longitude: Number((baseLng + jitterLng).toFixed(6)),
          accuracy: Math.round(8 + Math.random() * 22),
          locationStatus: "synthetic",
          rubricScore: score,
          category: cat,
          notes: `Synthetic field screening #${i + 1} (${cat} booth)`,
          syncStatus: "synced",
        });
      }

      await promisifyTransaction(tx);
      const elapsed = Math.round(performance.now() - start);
      if (idbBenchmarkMsg) {
        idbBenchmarkMsg.textContent = `Inserted ${P3_SYNTHETIC_COUNT.toLocaleString()} records around (${baseLat.toFixed(4)}, ${baseLng.toFixed(4)}) in ${elapsed} ms.`;
      }
      await refreshEntriesAndStorage();
      await runAnalysis();
    } catch (err) {
      if (idbBenchmarkMsg) idbBenchmarkMsg.textContent = `Batch insert failed: ${err.message}`;
    } finally {
      if (generateTestBtn) generateTestBtn.disabled = false;
    }
  }

  async function updateStorageEstimate() {
    if (!storageEstimateEl || !navigator.storage || !navigator.storage.estimate) return;
    try {
      const est = await navigator.storage.estimate();
      const usedMB = ((est.usage || 0) / (1024 * 1024)).toFixed(2);
      const quotaMB = ((est.quota || 0) / (1024 * 1024)).toFixed(0);
      storageEstimateEl.textContent = `Storage used: ${usedMB} MB / ${quotaMB} MB`;
    } catch {
      storageEstimateEl.textContent = "Storage estimate unavailable";
    }
  }

  async function refreshEntriesAndStorage() {
    const totalCount = await dbCountAll();
    const category = sessionFilterSelect ? sessionFilterSelect.value : "ALL";
    const dateFrom = filterDateFrom ? filterDateFrom.value : "";
    const dateTo = filterDateTo ? filterDateTo.value : "";

    const matched = await dbQueryEntries({ category, dateFrom, dateTo });
    if (idbCountBadge) {
      idbCountBadge.textContent = `${matched.length.toLocaleString()} shown (${totalCount.toLocaleString()} total)`;
    }

    renderEntriesTable(matched);
    await updateStorageEstimate();
  }

  /* ---------------- Task 6: Web Worker & Main-Thread Comparison ---------------- */
  function setWorkerProgress(percent, statusMsg) {
    if (workerProgressFill) workerProgressFill.style.width = `${percent}%`;
    if (workerPctText) workerPctText.textContent = `${percent}%`;
    if (workerStatusText) workerStatusText.textContent = statusMsg;
  }

  function updateTimingBox() {
    if (!workerTimingBox) return;
    const wText = lastWorkerDurationMs !== null ? `${lastWorkerDurationMs} ms (non-blocking)` : "— ms";
    const mText = lastMainDurationMs !== null ? `${lastMainDurationMs} ms (blocking)` : "— ms";
    workerTimingBox.textContent = `Worker: ${wText} • Main thread: ${mText}`;
  }

  function computeRollingStatsSync(entries, settings, windowSize = 4) {
    const total = entries.length;
    const W = Math.max(2, Number(windowSize) || 4);
    const threshold = Number(settings.scoreThreshold) || 75;
    if (total === 0) {
      return {
        totalEntries: 0,
        windowSize: W,
        threshold,
        latestRollingAvg: 0,
        overallMin: 0,
        overallMax: 0,
        lowestRollingAvg: 0,
        highestRollingAvg: 0,
        flaggedWindows: 0,
        categories: [],
        alerts: [],
      };
    }

    const categoryMap = new Map();
    let overallMin = Infinity;
    let overallMax = -Infinity;
    let lowestRollingAvg = Infinity;
    let highestRollingAvg = -Infinity;
    let latestRollingAvg = 0;
    let flaggedWindows = 0;

    for (let i = 0; i < total; i += 1) {
      const item = entries[i];
      const score = Number(item.rubricScore) || 0;
      if (score < overallMin) overallMin = score;
      if (score > overallMax) overallMax = score;

      if (!categoryMap.has(item.category)) {
        categoryMap.set(item.category, { category: item.category, count: 0, sum: 0, scores: [], entries: [] });
      }
      const bucket = categoryMap.get(item.category);
      bucket.count += 1;
      bucket.sum += score;
      bucket.scores.push(score);
      if (bucket.entries.length < 25) {
        bucket.entries.push({
          id: item.id,
          timestamp: item.timestamp,
          rubricScore: score,
          notes: item.notes,
          latitude: item.latitude,
          longitude: item.longitude,
        });
      }

      const startIdx = Math.max(0, i - W + 1);
      let winSum = 0;
      for (let j = startIdx; j <= i; j += 1) {
        winSum += Number(entries[j].rubricScore) || 0;
      }
      const winLen = i - startIdx + 1;
      const winAvg = winSum / winLen;
      if (winLen === W || total < W) {
        latestRollingAvg = winAvg;
        if (winAvg < lowestRollingAvg) lowestRollingAvg = winAvg;
        if (winAvg > highestRollingAvg) highestRollingAvg = winAvg;
        if (winAvg < threshold) flaggedWindows += 1;
      }
    }

    const categories = [];
    const alerts = [];
    for (const bucket of categoryMap.values()) {
      const tail = bucket.scores.slice(-W);
      const catRollingAvg = tail.reduce((a, b) => a + b, 0) / tail.length;
      const belowThreshold = catRollingAvg < threshold;
      if (belowThreshold) {
        alerts.push(`${bucket.category} latest rolling avg (${catRollingAvg.toFixed(1)}) is below cutoff (${threshold}).`);
      }
      categories.push({
        category: bucket.category,
        count: bucket.count,
        sharePct: Number(((bucket.count / total) * 100).toFixed(1)),
        meanScore: Number((bucket.sum / bucket.count).toFixed(1)),
        rollingAvg: Number(catRollingAvg.toFixed(1)),
        rollingMin: Math.min(...tail),
        rollingMax: Math.max(...tail),
        belowThreshold,
        sampleEntries: bucket.entries,
      });
    }
    categories.sort((a, b) => b.count - a.count);

    return {
      totalEntries: total,
      windowSize: W,
      threshold,
      latestRollingAvg: Number(latestRollingAvg.toFixed(1)),
      overallMin,
      overallMax,
      lowestRollingAvg: Number(lowestRollingAvg.toFixed(1)),
      highestRollingAvg: Number(highestRollingAvg.toFixed(1)),
      flaggedWindows,
      categories,
      alerts,
    };
  }

  function renderAnalysisResults(analysis) {
    lastAnalysisResult = analysis;
    if (!workerResultsBox) return;

    if (analysis.totalEntries === 0) {
      workerResultsBox.textContent = "No entries in IndexedDB yet. Save an entry or generate 6,100 test records.";
      return;
    }

    workerResultsBox.innerHTML = "";
    const summaryLine = document.createElement("p");
    summaryLine.textContent =
      `Analyzed ${analysis.totalEntries.toLocaleString()} entries (W=${analysis.windowSize}): Latest rolling avg = ${analysis.latestRollingAvg} ${currentSettings.scoreUnit} • Rolling min/max avg = ${analysis.lowestRollingAvg} / ${analysis.highestRollingAvg} • Windows below cutoff (${analysis.threshold}): ${analysis.flaggedWindows}`;
    workerResultsBox.appendChild(summaryLine);

    if (analysis.alerts && analysis.alerts.length > 0) {
      const alertDiv = document.createElement("div");
      alertDiv.className = "alert-banner";
      alertDiv.style.marginTop = "0.5rem";
      alertDiv.textContent = `Worker Alert: ${analysis.alerts.join(" | ")}`;
      workerResultsBox.appendChild(alertDiv);
    }

    drawDonutChart(analysis);
  }

  /* ---------------- Task 7: Canvas 2D P2 Donut Chart (DPR + Hit-Testing + PNG Export) ---------------- */
  function drawDonutChart(analysis) {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const cssWidth = Math.max(300, canvas.clientWidth || 540);
    const cssHeight = Math.round(cssWidth * (390 / 540));

    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    const paletteObj = PALETTES[currentSettings.palette] || PALETTES.civic;

    if (!analysis || !analysis.categories || analysis.categories.length === 0) {
      donutSlices = [];
      ctx.fillStyle = "#16202a";
      ctx.font = "600 15px sans-serif";
      ctx.fillText("No entries yet — save an entry or generate test data", 20, 42);
      ctx.fillStyle = "#4b5a6b";
      ctx.font = "13px sans-serif";
      ctx.fillText(`Palette: ${paletteObj.label} • Cutoff: ${currentSettings.scoreThreshold} ${currentSettings.scoreUnit}`, 20, 68);
      return;
    }

    // Header inside canvas
    ctx.fillStyle = "#16202a";
    ctx.font = "700 14px sans-serif";
    ctx.fillText(`Hiring Track Breakdown & P1 Rolling Stats (W=${analysis.windowSize})`, 14, 24);

    const cx = Math.round(cssWidth * 0.34);
    const cy = Math.round(cssHeight * 0.54);
    const outerR = Math.min(cx - 22, cssHeight - cy - 22, 118);
    const innerR = Math.round(outerR * 0.56);
    donutGeometry = { cx, cy, innerR, outerR };

    const total = analysis.totalEntries || 1;
    let angle = -Math.PI / 2;
    donutSlices = [];

    analysis.categories.forEach((catStat, idx) => {
      const sliceAngle = (catStat.count / total) * Math.PI * 2;
      const startAngle = angle;
      const endAngle = angle + sliceAngle;
      const midAngle = (startAngle + endAngle) / 2;
      const color = paletteObj.colors[idx % paletteObj.colors.length];
      const isFocused = catStat.category === hoveredCategory || catStat.category === selectedCategory;
      const offset = isFocused ? 7 : 0;
      const ox = Math.cos(midAngle) * offset;
      const oy = Math.sin(midAngle) * offset;

      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, outerR, startAngle, endAngle);
      ctx.arc(cx + ox, cy + oy, innerR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = isFocused ? 3 : 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      // P1 highlight ring for categories below cutoff threshold
      if (catStat.belowThreshold) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx + ox, cy + oy, outerR + 5, startAngle + 0.03, endAngle - 0.03);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = "#dc2626";
        ctx.setLineDash([5, 3]);
        ctx.stroke();
        ctx.restore();
      }

      // Slice percentage label if slice is wide enough
      if (sliceAngle > 0.32) {
        const labelR = (outerR + innerR) / 2;
        const lx = cx + ox + Math.cos(midAngle) * labelR;
        const ly = cy + oy + Math.sin(midAngle) * labelR;
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 11px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${Math.round(catStat.sharePct)}%`, lx, ly);
      }

      donutSlices.push({
        category: catStat.category,
        startAngle,
        endAngle,
        color,
        stats: catStat,
      });

      angle = endAngle;
    });

    // Center donut readout (P1 rolling summary)
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#16202a";
    ctx.font = "700 18px sans-serif";
    ctx.fillText(`${analysis.latestRollingAvg}`, cx, cy - 12);
    ctx.fillStyle = "#4b5a6b";
    ctx.font = "600 11px sans-serif";
    ctx.fillText(`Rolling Avg (${currentSettings.scoreUnit})`, cx, cy + 7);
    ctx.fillText(`Min ${analysis.lowestRollingAvg} / Max ${analysis.highestRollingAvg}`, cx, cy + 23);

    // Right-hand Legend
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const legendX = Math.round(cssWidth * 0.64);
    let legendY = 54;

    donutSlices.forEach((slice) => {
      const { stats, color } = slice;
      ctx.fillStyle = color;
      ctx.fillRect(legendX, legendY + 2, 12, 12);
      if (stats.belowThreshold) {
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 2;
        ctx.strokeRect(legendX - 1, legendY + 1, 14, 14);
      }

      ctx.fillStyle = "#16202a";
      ctx.font = "700 12px sans-serif";
      ctx.fillText(`${stats.category} (${stats.count})`, legendX + 18, legendY);

      ctx.fillStyle = stats.belowThreshold ? "#b91c1c" : "#4b5a6b";
      ctx.font = "11px sans-serif";
      const flagText = stats.belowThreshold ? " [BELOW CUTOFF]" : " [OK]";
      ctx.fillText(`Roll avg: ${stats.rollingAvg}${flagText}`, legendX + 18, legendY + 15);

      legendY += 44;
    });

    // Legend footer note
    ctx.fillStyle = "#b91c1c";
    ctx.font = "600 11px sans-serif";
    ctx.fillText(`Dashed red arc = P1 rolling avg < ${analysis.threshold}`, legendX, Math.min(cssHeight - 24, legendY + 8));
  }

  function hitTestDonut(clientX, clientY) {
    if (!canvas || donutSlices.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const dx = x - donutGeometry.cx;
    const dy = y - donutGeometry.cy;
    const dist = Math.hypot(dx, dy);

    if (dist < donutGeometry.innerR || dist > donutGeometry.outerR + 10) {
      return null;
    }

    let theta = Math.atan2(dy, dx);
    if (theta < -Math.PI / 2) {
      theta += Math.PI * 2;
    }
    return donutSlices.find((s) => theta >= s.startAngle && theta <= s.endAngle) || null;
  }

  function renderSliceSelectionDetails(slice) {
    if (!canvasSelectionBox) return;
    if (!slice) {
      canvasSelectionBox.textContent = "Hover or click a donut slice to inspect matching entries and P1 rolling statistics.";
      return;
    }
    const { stats } = slice;
    const samples = (stats.sampleEntries || [])
      .slice(-3)
      .reverse()
      .map((e) => `#${e.id.slice(-4)} (${e.rubricScore} ${currentSettings.scoreUnit})`)
      .join(", ");

    canvasSelectionBox.textContent =
      `${stats.category}: ${stats.count} entries (${stats.sharePct}%) • Mean ${stats.meanScore} • P1 Rolling Avg (W=4): ${stats.rollingAvg} (Min ${stats.rollingMin} / Max ${stats.rollingMax}) • Recent: ${samples || "none"}`;
  }

  function exportCanvasAsPng() {
    if (!canvas) return;
    const filename = "hr-field-donut-211.png";
    if (typeof canvas.toBlob === "function") {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
      }, "image/png");
      return;
    }
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = filename;
    link.click();
  }

  function runWorkerPromise(settings) {
    return new Promise((resolve, reject) => {
      if (activeWorker) {
        activeWorker.terminate();
        activeWorker = null;
      }
      const worker = new Worker("./worker.js");
      activeWorker = worker;

      worker.addEventListener("message", (event) => {
        const data = event.data || {};
        if (data.type === "progress") {
          setWorkerProgress(data.percent, `Worker processing ${data.processed.toLocaleString()} / ${data.total.toLocaleString()}...`);
          return;
        }
        if (data.type === "result") {
          worker.terminate();
          activeWorker = null;
          resolve(data);
          return;
        }
        if (data.type === "error") {
          worker.terminate();
          activeWorker = null;
          reject(new Error(data.message || "Worker analysis error"));
        }
      });

      worker.addEventListener("error", (err) => {
        worker.terminate();
        activeWorker = null;
        reject(new Error(err.message || "Web Worker execution error"));
      });

      worker.postMessage({ command: "analyze", settings, windowSize: 4 });
    });
  }

  async function runAnalysis() {
    if (runAnalysisBtn) runAnalysisBtn.disabled = true;
    const runOnMain = mainThreadToggle && mainThreadToggle.checked;

    if (runOnMain) {
      setWorkerProgress(15, "Running synchronously on main thread...");
      try {
        const db = await openDatabase();
        const tx = db.transaction(STORE_NAME, "readonly");
        const entries = await promisifyRequest(tx.objectStore(STORE_NAME).index("by_timestamp").getAll());
        const t0 = performance.now();
        // Run synchronous rolling pass across all entries to measure main-thread compute
        const analysis = computeRollingStatsSync(entries, currentSettings, 4);
        lastMainDurationMs = Math.round((performance.now() - t0) * 100) / 100;
        setWorkerProgress(100, `Main-thread analysis complete in ${lastMainDurationMs} ms`);
        updateTimingBox();
        renderAnalysisResults(analysis);
      } catch (err) {
        setWorkerProgress(0, `Main-thread error: ${err.message}`);
      } finally {
        if (runAnalysisBtn) runAnalysisBtn.disabled = false;
      }
      return;
    }

    if (cancelWorkerBtn) cancelWorkerBtn.disabled = false;
    setWorkerProgress(5, "Starting Web Worker...");
    try {
      const response = await runWorkerPromise(currentSettings);
      lastWorkerDurationMs = response.durationMs;
      setWorkerProgress(100, `Worker complete in ${response.durationMs} ms`);
      updateTimingBox();
      renderAnalysisResults(response.analysis);
    } catch (err) {
      setWorkerProgress(0, `Worker failed: ${err.message}`);
    } finally {
      if (cancelWorkerBtn) cancelWorkerBtn.disabled = true;
      if (runAnalysisBtn) runAnalysisBtn.disabled = false;
    }
  }

  function renderEntriesTable(rows) {
    if (!entriesTbody) return;
    entriesTbody.innerHTML = "";
    const visible = rows.slice(0, 50); // Keep DOM crisp even with 6,100+ records
    if (entriesEmptyMsg) {
      entriesEmptyMsg.hidden = visible.length > 0;
      if (rows.length > 50) {
        entriesEmptyMsg.hidden = false;
        entriesEmptyMsg.textContent = `Showing latest 50 of ${rows.length.toLocaleString()} matching records.`;
      } else {
        entriesEmptyMsg.textContent = "No stored entries match this filter.";
      }
    }

    for (const item of visible) {
      const tr = document.createElement("tr");

      const tdTime = document.createElement("td");
      const dt = new Date(item.timestamp).toLocaleString();
      const strongCat = document.createElement("strong");
      strongCat.textContent = item.category;
      const br = document.createElement("br");
      const timeSpan = document.createElement("span");
      timeSpan.className = "muted-text";
      timeSpan.textContent = dt;
      tdTime.append(strongCat, br, timeSpan);

      const tdScore = document.createElement("td");
      tdScore.textContent = `${item.rubricScore} ${currentSettings.scoreUnit}`;

      const tdLoc = document.createElement("td");
      if (item.latitude !== null && item.longitude !== null) {
        tdLoc.textContent = `${item.latitude}, ${item.longitude} (±${item.accuracy ?? "?"}m)`;
      } else {
        tdLoc.textContent = "location pending";
      }

      const tdNotes = document.createElement("td");
      const noteP = document.createElement("div");
      noteP.textContent = item.notes;
      const syncChip = document.createElement("span");
      syncChip.className = `badge ${item.syncStatus === "pending-sync" ? "badge-offline" : "badge-muted"}`;
      syncChip.textContent = item.syncStatus;
      tdNotes.append(noteP, syncChip);

      const tdAct = document.createElement("td");
      const actWrap = document.createElement("div");
      actWrap.className = "entry-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-sm";
      editBtn.dataset.action = "edit";
      editBtn.dataset.id = item.id;
      editBtn.textContent = "Edit";

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm btn-danger";
      delBtn.dataset.action = "delete";
      delBtn.dataset.id = item.id;
      delBtn.textContent = "Delete";

      actWrap.append(editBtn, delBtn);
      tdAct.appendChild(actWrap);

      tr.append(tdTime, tdScore, tdLoc, tdNotes, tdAct);
      entriesTbody.appendChild(tr);
    }
  }

  /* ---------------- Task 2: Local Storage Settings ---------------- */
  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        scoreThreshold: Math.min(95, Math.max(10, Number(parsed.scoreThreshold) || DEFAULT_SETTINGS.scoreThreshold)),
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(next) {
    currentSettings = { ...next };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(currentSettings));
    applySettingsToUI();
  }

  function applySettingsToUI() {
    if (settingRecruiter) settingRecruiter.value = currentSettings.recruiterName;
    if (settingDefaultCategory) settingDefaultCategory.value = currentSettings.defaultCategory;
    if (settingThreshold) settingThreshold.value = String(currentSettings.scoreThreshold);
    if (settingUnit) settingUnit.value = currentSettings.scoreUnit;
    if (settingPalette) settingPalette.value = currentSettings.palette;

    if (entryCategory && !sessionStorage.getItem(DRAFT_KEY) && !editingEntryIdInput.value) {
      entryCategory.value = currentSettings.defaultCategory;
    }

    const paletteObj = PALETTES[currentSettings.palette] || PALETTES.civic;
    if (settingsSummary) {
      settingsSummary.textContent =
        `Active: ${currentSettings.recruiterName} • Cutoff >= ${currentSettings.scoreThreshold} ${currentSettings.scoreUnit} • Palette: ${paletteObj.label} • Default track: ${currentSettings.defaultCategory}`;
    }
    drawPalettePreviewCanvas(paletteObj);
    if (lastAnalysisResult) {
      drawDonutChart(lastAnalysisResult);
    }
  }

  function drawPalettePreviewCanvas(paletteObj) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "#16202a";
    ctx.font = "600 15px sans-serif";
    ctx.fillText("P2 Donut Preview (ready for Worker in Task 6)", 20, 32);

    paletteObj.colors.forEach((hex, idx) => {
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.arc(60 + idx * 54, 90, 18, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = "#4b5a6b";
    ctx.font = "13px sans-serif";
    ctx.fillText(
      `Threshold rule: rolling avg >= ${currentSettings.scoreThreshold} ${currentSettings.scoreUnit}`,
      20,
      145
    );
  }

  /* ---------------- Task 3: Session Storage Draft & Tab State ---------------- */
  function readDraftPayload() {
    return {
      category: entryCategory ? entryCategory.value : currentSettings.defaultCategory,
      score: entryScore ? entryScore.value : "",
      notes: entryNotes ? entryNotes.value : "",
      lat: entryLat ? entryLat.value : "",
      lng: entryLng ? entryLng.value : "",
      acc: entryAcc ? entryAcc.value : "",
      locStatus: entryLocStatus ? entryLocStatus.value : "location pending",
      savedAt: new Date().toLocaleTimeString(),
    };
  }

  function saveDraftToSession(reason) {
    if (!entryForm || (editingEntryIdInput && editingEntryIdInput.value)) return;
    const draft = readDraftPayload();
    const hasContent = Boolean(draft.score.trim() || draft.notes.trim() || draft.lat.trim() || draft.lng.trim());
    if (!hasContent) {
      sessionStorage.removeItem(DRAFT_KEY);
      if (sessionBadge) sessionBadge.textContent = "Session draft: empty (P6 = 5s)";
      return;
    }
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    if (sessionBadge) sessionBadge.textContent = `Draft saved (${reason}) at ${draft.savedAt}`;
  }

  function restoreSessionState() {
    try {
      const rawDraft = sessionStorage.getItem(DRAFT_KEY);
      if (rawDraft) {
        const draft = JSON.parse(rawDraft);
        if (entryCategory && draft.category) entryCategory.value = draft.category;
        if (entryScore && draft.score !== undefined) entryScore.value = draft.score;
        if (entryNotes && draft.notes !== undefined) entryNotes.value = draft.notes;
        if (entryLat && draft.lat !== undefined) entryLat.value = draft.lat;
        if (entryLng && draft.lng !== undefined) entryLng.value = draft.lng;
        if (entryAcc && draft.acc !== undefined) entryAcc.value = draft.acc;
        if (entryLocStatus && draft.locStatus) entryLocStatus.value = draft.locStatus;
        if (geoAccuracyBadge && draft.acc) geoAccuracyBadge.textContent = `Accuracy: ±${draft.acc} m`;
        if (sessionBadge) sessionBadge.textContent = `Draft restored (saved ${draft.savedAt || "earlier"})`;
      }
    } catch {
      sessionStorage.removeItem(DRAFT_KEY);
    }

    const count = Number(sessionStorage.getItem(SESSION_COUNT_KEY)) || 0;
    if (sessionCountLabel) sessionCountLabel.textContent = `Entries added this tab: ${count}`;

    const savedFilter = sessionStorage.getItem(SESSION_FILTER_KEY) || "ALL";
    if (sessionFilterSelect) sessionFilterSelect.value = savedFilter;
  }

  function incrementSessionCount() {
    const nextCount = (Number(sessionStorage.getItem(SESSION_COUNT_KEY)) || 0) + 1;
    sessionStorage.setItem(SESSION_COUNT_KEY, String(nextCount));
    if (sessionCountLabel) sessionCountLabel.textContent = `Entries added this tab: ${nextCount}`;
  }

  /* ---------------- Task 4: Geolocation ---------------- */
  function getCurrentPositionPromise(options) {
    return new Promise((resolve, reject) => {
      if (!("geolocation" in navigator)) {
        reject({ code: 2, message: "Geolocation API is not supported by this browser." });
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, options);
    });
  }

  function formatGeolocationError(err) {
    switch (err && err.code) {
      case 1:
        return "Location permission denied (Code 1). Enable browser location access or enter coordinates manually / mark as Location Pending.";
      case 2:
        return "Position unavailable (Code 2). GPS/network fix could not be determined (common indoors/offline). Enter coordinates manually or save as Location Pending.";
      case 3:
        return "Location request timed out after 10s (Code 3). Try again outdoors, enter coordinates manually, or mark Location Pending.";
      default:
        return err && err.message ? err.message : "Unable to determine location. Use manual coordinates or Location Pending.";
    }
  }

  function applyCoordinatesToForm(coords, statusLabel) {
    const lat = Number(coords.latitude.toFixed(6));
    const lng = Number(coords.longitude.toFixed(6));
    const acc = Math.round(coords.accuracy * 10) / 10;

    lastKnownCoords = { latitude: lat, longitude: lng };
    if (entryLat) entryLat.value = String(lat);
    if (entryLng) entryLng.value = String(lng);
    if (entryAcc) entryAcc.value = String(acc);
    if (entryLocStatus) entryLocStatus.value = statusLabel;
    if (geoAccuracyBadge) geoAccuracyBadge.textContent = `Accuracy: ±${acc} m`;
    if (geoStatusMsg) {
      geoStatusMsg.classList.remove("geo-error");
      geoStatusMsg.textContent = `Captured (${statusLabel}): ${lat}, ${lng} (±${acc} m accuracy).`;
    }
    saveDraftToSession("geolocation");
  }

  async function handleCaptureLocation() {
    if (geoStatusMsg) {
      geoStatusMsg.classList.remove("geo-error");
      geoStatusMsg.textContent = "Acquiring GPS/network coordinates (timeout 10s)...";
    }
    try {
      const position = await getCurrentPositionPromise(GEO_OPTIONS);
      applyCoordinatesToForm(position.coords, "gps");
    } catch (err) {
      if (entryLocStatus && (!entryLat.value || !entryLng.value)) {
        entryLocStatus.value = "location pending";
      }
      if (geoAccuracyBadge) geoAccuracyBadge.textContent = "Accuracy: fallback";
      if (geoStatusMsg) {
        geoStatusMsg.classList.add("geo-error");
        geoStatusMsg.textContent = formatGeolocationError(err);
      }
    }
  }

  function toggleLocationWatch() {
    if (!("geolocation" in navigator)) {
      if (geoStatusMsg) {
        geoStatusMsg.classList.add("geo-error");
        geoStatusMsg.textContent = "Geolocation watchPosition is unavailable in this browser.";
      }
      return;
    }

    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      if (watchGeoBtn) watchGeoBtn.textContent = "Start Tracking";
      if (geoStatusMsg) geoStatusMsg.textContent = "Continuous tracking stopped.";
      return;
    }

    if (watchGeoBtn) watchGeoBtn.textContent = "Stop Tracking";
    if (geoStatusMsg) {
      geoStatusMsg.classList.remove("geo-error");
      geoStatusMsg.textContent = "Live watchPosition tracking active...";
    }
    watchId = navigator.geolocation.watchPosition(
      (position) => applyCoordinatesToForm(position.coords, "watch"),
      (err) => {
        if (geoStatusMsg) {
          geoStatusMsg.classList.add("geo-error");
          geoStatusMsg.textContent = formatGeolocationError(err);
        }
      },
      GEO_OPTIONS
    );
  }

  function resetEntryFormState() {
    entryForm.reset();
    editingEntryIdInput.value = "";
    saveEntryBtn.textContent = "Save Entry";
    if (cancelEditBtn) cancelEditBtn.hidden = true;
    entryCategory.value = currentSettings.defaultCategory;
    if (entryLocStatus) entryLocStatus.value = "location pending";
    if (geoAccuracyBadge) geoAccuracyBadge.textContent = "Accuracy: —";
  }

  /* ---------------- Event Listeners ---------------- */
  if (captureGeoBtn) captureGeoBtn.addEventListener("click", handleCaptureLocation);
  if (watchGeoBtn) watchGeoBtn.addEventListener("click", toggleLocationWatch);
  if (pendingGeoBtn) {
    pendingGeoBtn.addEventListener("click", () => {
      entryLat.value = "";
      entryLng.value = "";
      entryAcc.value = "";
      entryLocStatus.value = "location pending";
      geoAccuracyBadge.textContent = "Accuracy: pending";
      geoStatusMsg.classList.remove("geo-error");
      geoStatusMsg.textContent = "Entry marked as \"location pending\" — ready to save offline.";
      saveDraftToSession("location pending");
    });
  }

  [entryLat, entryLng].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", () => {
      const hasManual = Boolean(entryLat.value.trim() && entryLng.value.trim());
      entryLocStatus.value = hasManual ? "manual" : "location pending";
      geoAccuracyBadge.textContent = hasManual ? "Accuracy: manual" : "Accuracy: —";
    });
  });

  if (entryForm) {
    ["input", "change"].forEach((evtName) => {
      entryForm.addEventListener(evtName, () => saveDraftToSession("on input"));
    });
    setInterval(() => saveDraftToSession("5s timer"), AUTOSAVE_INTERVAL_MS);

    entryForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const scoreNum = Number(entryScore.value);
      if (!Number.isFinite(scoreNum) || scoreNum < 0 || scoreNum > 100 || !entryNotes.value.trim()) {
        entryStatus.textContent = "Enter a valid score (0–100) and bias-free notes.";
        return;
      }

      const latVal = entryLat.value.trim();
      const lngVal = entryLng.value.trim();
      if ((latVal && !lngVal) || (!latVal && lngVal)) {
        entryStatus.textContent = "Provide both latitude and longitude, or clear both for location pending.";
        return;
      }
      if (latVal && (Number(latVal) < -90 || Number(latVal) > 90 || Number(lngVal) < -180 || Number(lngVal) > 180)) {
        entryStatus.textContent = "Latitude must be -90..90 and longitude -180..180.";
        return;
      }

      const isEditing = Boolean(editingEntryIdInput.value);
      const existing = isEditing ? await dbGetEntry(editingEntryIdInput.value) : null;

      const record = {
        id: isEditing ? editingEntryIdInput.value : `HR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        timestamp: existing ? existing.timestamp : Date.now(),
        latitude: latVal ? Number(latVal) : null,
        longitude: lngVal ? Number(lngVal) : null,
        accuracy: entryAcc.value ? Number(entryAcc.value) : null,
        locationStatus: latVal ? (entryLocStatus.value || "manual") : "location pending",
        rubricScore: scoreNum,
        category: entryCategory.value,
        notes: entryNotes.value.trim(),
        syncStatus: navigator.onLine ? "synced" : "pending-sync",
      };

      try {
        await dbPutEntry(record);
        if (!isEditing) incrementSessionCount();
        sessionStorage.removeItem(DRAFT_KEY);
        resetEntryFormState();
        sessionBadge.textContent = "Draft cleared after save";
        entryStatus.textContent = isEditing
          ? `Updated entry ${record.id} in IndexedDB.`
          : `Saved ${record.id} to IndexedDB (${record.syncStatus}).`;
        await refreshEntriesAndStorage();
        await runAnalysis();
      } catch (err) {
        entryStatus.textContent = `IndexedDB save error: ${err.message}`;
      }
    });
  }

  if (cancelEditBtn) {
    cancelEditBtn.addEventListener("click", () => {
      resetEntryFormState();
      entryStatus.textContent = "Edit cancelled.";
    });
  }

  if (clearDraftBtn) {
    clearDraftBtn.addEventListener("click", () => {
      sessionStorage.removeItem(DRAFT_KEY);
      resetEntryFormState();
      if (sessionBadge) sessionBadge.textContent = "Draft discarded";
    });
  }

  if (entriesTbody) {
    entriesTbody.addEventListener("click", async (event) => {
      const btn = event.target.closest("button[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;

      if (action === "delete") {
        await dbDeleteEntry(id);
        await refreshEntriesAndStorage();
        await runAnalysis();
        return;
      }

      if (action === "edit") {
        const record = await dbGetEntry(id);
        if (!record) return;
        editingEntryIdInput.value = record.id;
        entryCategory.value = record.category;
        entryScore.value = String(record.rubricScore);
        entryNotes.value = record.notes;
        entryLat.value = record.latitude !== null ? String(record.latitude) : "";
        entryLng.value = record.longitude !== null ? String(record.longitude) : "";
        entryAcc.value = record.accuracy !== null ? String(record.accuracy) : "";
        entryLocStatus.value = record.locationStatus || "location pending";
        saveEntryBtn.textContent = "Update Entry";
        cancelEditBtn.hidden = false;
        entryStatus.textContent = `Editing ${record.id}...`;
        entryForm.scrollIntoView({ behavior: "smooth" });
      }
    });
  }

  if (generateTestBtn) {
    generateTestBtn.addEventListener("click", generateSyntheticRecords);
  }

  if (clearAllBtn) {
    clearAllBtn.addEventListener("click", async () => {
      await dbClearAll();
      if (idbBenchmarkMsg) idbBenchmarkMsg.textContent = "All IndexedDB records cleared.";
      await refreshEntriesAndStorage();
      await runAnalysis();
    });
  }

  if (sessionFilterSelect) {
    sessionFilterSelect.addEventListener("change", async () => {
      sessionStorage.setItem(SESSION_FILTER_KEY, sessionFilterSelect.value);
      await refreshEntriesAndStorage();
    });
  }

  if (applyIdbQueryBtn) {
    applyIdbQueryBtn.addEventListener("click", refreshEntriesAndStorage);
  }

  if (resetIdbQueryBtn) {
    resetIdbQueryBtn.addEventListener("click", async () => {
      if (sessionFilterSelect) sessionFilterSelect.value = "ALL";
      sessionStorage.setItem(SESSION_FILTER_KEY, "ALL");
      if (filterDateFrom) filterDateFrom.value = "";
      if (filterDateTo) filterDateTo.value = "";
      await refreshEntriesAndStorage();
    });
  }

  if (runAnalysisBtn) {
    runAnalysisBtn.addEventListener("click", runAnalysis);
  }

  if (cancelWorkerBtn) {
    cancelWorkerBtn.addEventListener("click", () => {
      if (!activeWorker) return;
      activeWorker.terminate();
      activeWorker = null;
      cancelWorkerBtn.disabled = true;
      if (runAnalysisBtn) runAnalysisBtn.disabled = false;
      setWorkerProgress(0, "Worker cancelled via terminate().");
    });
  }

  if (canvas) {
    canvas.addEventListener("mousemove", (event) => {
      const hit = hitTestDonut(event.clientX, event.clientY);
      const nextCat = hit ? hit.category : null;
      canvas.style.cursor = hit ? "pointer" : "default";
      if (nextCat !== hoveredCategory) {
        hoveredCategory = nextCat;
        drawDonutChart(lastAnalysisResult);
        if (!selectedCategory || hit) {
          renderSliceSelectionDetails(hit);
        }
      }
    });

    canvas.addEventListener("mouseleave", () => {
      hoveredCategory = null;
      canvas.style.cursor = "default";
      drawDonutChart(lastAnalysisResult);
    });

    canvas.addEventListener("click", (event) => {
      const hit = hitTestDonut(event.clientX, event.clientY);
      selectedCategory = hit ? hit.category : null;
      drawDonutChart(lastAnalysisResult);
      renderSliceSelectionDetails(hit);
    });

    window.addEventListener("resize", () => {
      if (lastAnalysisResult) drawDonutChart(lastAnalysisResult);
    });
  }

  if (exportPngBtn) {
    exportPngBtn.addEventListener("click", exportCanvasAsPng);
  }

  /* ---------------- Task 8: Offline Sync Queue & Network Events ---------------- */
  async function syncPendingOfflineEntries() {
    if (!navigator.onLine) return;
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const pending = await promisifyRequest(
        store.index("by_syncStatus").getAll(IDBKeyRange.only("pending-sync"))
      );
      if (pending.length === 0) return;

      for (const item of pending) {
        item.syncStatus = "synced";
        store.put(item);
      }
      await promisifyTransaction(tx);
      if (entryStatus) {
        entryStatus.textContent = `Back online: synced ${pending.length} offline-queued entry(ies).`;
      }
      await refreshEntriesAndStorage();
    } catch {
      // Ignore sync errors silently if DB is upgrading
    }
  }

  function updateNetworkBadge() {
    if (!networkBadge) return;
    const online = navigator.onLine;
    networkBadge.textContent = online ? "Online" : "Offline mode";
    networkBadge.className = `badge ${online ? "badge-online" : "badge-offline"}`;
  }

  window.addEventListener("online", () => {
    updateNetworkBadge();
    syncPendingOfflineEntries();
  });
  window.addEventListener("offline", updateNetworkBadge);
  updateNetworkBadge();

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    if (installBtn) installBtn.hidden = false;
  });

  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      installBtn.hidden = true;
    });
  }

  if (settingsForm) {
    settingsForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const threshold = Number(settingThreshold.value);
      if (!Number.isFinite(threshold) || threshold < 10 || threshold > 95) {
        if (settingsStatus) settingsStatus.textContent = "Threshold must be between 10 and 95.";
        return;
      }
      saveSettings({
        recruiterName: settingRecruiter.value.trim() || DEFAULT_SETTINGS.recruiterName,
        defaultCategory: settingDefaultCategory.value,
        scoreThreshold: threshold,
        scoreUnit: settingUnit.value,
        palette: settingPalette.value,
      });
      if (settingsStatus) settingsStatus.textContent = "Settings saved to Local Storage.";
      runAnalysis();
    });
  }

  if (resetSettingsBtn) {
    resetSettingsBtn.addEventListener("click", () => {
      localStorage.removeItem(SETTINGS_KEY);
      saveSettings({ ...DEFAULT_SETTINGS });
      if (settingsStatus) settingsStatus.textContent = "Settings reset to defaults.";
      runAnalysis();
    });
  }

  async function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      if (swBadge) swBadge.textContent = "SW: unsupported";
      return;
    }
    try {
      const reg = await navigator.serviceWorker.register("./service-worker.js");
      if (swBadge) swBadge.textContent = reg.active ? "SW: active (hr-211-v2)" : "SW: registered";
      navigator.serviceWorker.ready.then(() => {
        if (swBadge) swBadge.textContent = "SW: active (hr-211-v2)";
      });
    } catch (err) {
      if (swBadge) swBadge.textContent = `SW error: ${err.message}`;
    }
  }

  restoreSessionState();
  applySettingsToUI();
  registerServiceWorker();
  refreshEntriesAndStorage().then(runAnalysis);
})();
