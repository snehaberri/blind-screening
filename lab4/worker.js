/**
 * HR Field Companion (R = 211) — Task 6: Web Worker
 * P1 (211 mod 3 = 1): Rolling statistics (moving average, min, max) over window W = 3 + (211 mod 5) = 4.
 * Reads directly from IndexedDB ("hr_211", v2) via by_timestamp index; receives Local Storage settings via postMessage.
 */

const DB_NAME = "hr_211";
const DB_VERSION = 2;
const STORE_NAME = "entries";
const DEFAULT_WINDOW = 4; // W = 3 + (211 mod 5) = 4

function openWorkerDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Worker failed to open IndexedDB hr_211"));
  });
}

function readEntriesInTimeOrder(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const index = tx.objectStore(STORE_NAME).index("by_timestamp");
    const req = index.getAll(); // IDB index getAll returns ascending by timestamp
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error || new Error("Worker failed to read entries by_timestamp"));
  });
}

function yieldTick(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function computeRollingStats(entries, settings, windowSize, onProgress) {
  const total = entries.length;
  const W = Math.max(2, Number(windowSize) || DEFAULT_WINDOW);
  const threshold = Number(settings && settings.scoreThreshold) || 75;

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
      recentWindows: [],
    };
  }

  const categoryMap = new Map();
  let overallMin = Infinity;
  let overallMax = -Infinity;
  let lowestRollingAvg = Infinity;
  let highestRollingAvg = -Infinity;
  let latestRollingAvg = 0;
  let flaggedWindows = 0;
  const recentWindows = [];

  const chunkSize = Math.max(1, Math.ceil(total / 10));
  let nextProgressAt = chunkSize;

  for (let i = 0; i < total; i += 1) {
    const item = entries[i];
    const score = Number(item.rubricScore) || 0;

    if (score < overallMin) overallMin = score;
    if (score > overallMax) overallMax = score;

    if (!categoryMap.has(item.category)) {
      categoryMap.set(item.category, {
        category: item.category,
        count: 0,
        sum: 0,
        scores: [],
        entries: [],
      });
    }
    const catBucket = categoryMap.get(item.category);
    catBucket.count += 1;
    catBucket.sum += score;
    catBucket.scores.push(score);
    if (catBucket.entries.length < 25) {
      catBucket.entries.push({
        id: item.id,
        timestamp: item.timestamp,
        rubricScore: score,
        notes: item.notes,
        latitude: item.latitude,
        longitude: item.longitude,
      });
    }

    // Rolling window calculation over last W entries in chronological order
    const startIdx = Math.max(0, i - W + 1);
    let winSum = 0;
    let winMin = Infinity;
    let winMax = -Infinity;
    for (let j = startIdx; j <= i; j += 1) {
      const s = Number(entries[j].rubricScore) || 0;
      winSum += s;
      if (s < winMin) winMin = s;
      if (s > winMax) winMax = s;
    }
    const winLen = i - startIdx + 1;
    const winAvg = winSum / winLen;

    if (winLen === W || total < W) {
      latestRollingAvg = winAvg;
      if (winAvg < lowestRollingAvg) lowestRollingAvg = winAvg;
      if (winAvg > highestRollingAvg) highestRollingAvg = winAvg;
      if (winAvg < threshold) flaggedWindows += 1;
      if (i >= total - 12) {
        recentWindows.push({
          entryId: item.id,
          category: item.category,
          movingAvg: Number(winAvg.toFixed(1)),
          min: winMin,
          max: winMax,
        });
      }
    }

    if (onProgress && (i + 1 >= nextProgressAt || i + 1 === total)) {
      const pct = Math.min(100, Math.round(((i + 1) / total) * 100));
      onProgress(pct, i + 1, total);
      nextProgressAt += chunkSize;
      // Brief non-blocking yield on large datasets so UI progress bar & Cancel remain responsive
      if (total >= 200 && i + 1 < total) {
        await yieldTick(30);
      }
    }
  }

  // Per-category rolling stats (last W entries in each category)
  const categories = [];
  const alerts = [];
  for (const bucket of categoryMap.values()) {
    const tail = bucket.scores.slice(-W);
    const tailSum = tail.reduce((acc, v) => acc + v, 0);
    const catRollingAvg = tailSum / tail.length;
    const catRollingMin = Math.min(...tail);
    const catRollingMax = Math.max(...tail);
    const belowThreshold = catRollingAvg < threshold;

    if (belowThreshold) {
      alerts.push(
        `${bucket.category} latest rolling avg (${catRollingAvg.toFixed(1)}) is below cutoff (${threshold}).`
      );
    }

    categories.push({
      category: bucket.category,
      count: bucket.count,
      sharePct: Number(((bucket.count / total) * 100).toFixed(1)),
      meanScore: Number((bucket.sum / bucket.count).toFixed(1)),
      rollingAvg: Number(catRollingAvg.toFixed(1)),
      rollingMin: catRollingMin,
      rollingMax: catRollingMax,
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
    overallMin: Number.isFinite(overallMin) ? overallMin : 0,
    overallMax: Number.isFinite(overallMax) ? overallMax : 0,
    lowestRollingAvg: Number.isFinite(lowestRollingAvg) ? Number(lowestRollingAvg.toFixed(1)) : 0,
    highestRollingAvg: Number.isFinite(highestRollingAvg) ? Number(highestRollingAvg.toFixed(1)) : 0,
    flaggedWindows,
    categories,
    alerts,
    recentWindows,
  };
}

if (typeof self !== "undefined" && typeof document === "undefined") {
  self.addEventListener("message", async (event) => {
    const payload = event.data || {};
    if (payload.command !== "analyze") return;

    const start = performance.now();
    try {
      const db = await openWorkerDb();
      const entries = await readEntriesInTimeOrder(db);
      db.close();

      const analysis = await computeRollingStats(
        entries,
        payload.settings || {},
        payload.windowSize || DEFAULT_WINDOW,
        (percent, processed, total) => {
          self.postMessage({ type: "progress", percent, processed, total });
        }
      );

      const durationMs = Math.round(performance.now() - start);
      self.postMessage({ type: "result", durationMs, analysis });
    } catch (err) {
      self.postMessage({
        type: "error",
        message: err && err.message ? err.message : "Worker analysis failed.",
      });
    }
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { computeRollingStats };
}
