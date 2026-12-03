/**
 * HR Field Companion (R = 211) — Tasks 1–4:
 * App Shell, Service Worker, Local Storage Settings, Session Storage Autosave (K = 5s), and Geolocation
 */
(() => {
  const SETTINGS_KEY = "hr_field_settings_211";
  const DRAFT_KEY = "hr_field_draft_211";
  const SESSION_COUNT_KEY = "hr_field_session_count_211";
  const SESSION_FILTER_KEY = "hr_field_session_filter_211";
  const AUTOSAVE_INTERVAL_MS = 5000; // P6 (R = 211): K = 2 + (211 mod 4) = 5s

  // High accuracy distinguishes campus booths/halls; 10s timeout avoids indoor hang; 60s maxAge speeds consecutive logs
  const GEO_OPTIONS = {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 60000,
  };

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
  const canvas = document.getElementById("analysis-canvas");

  let currentSettings = loadSettings();
  let deferredPrompt = null;
  let watchId = null;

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

    if (entryCategory && !sessionStorage.getItem(DRAFT_KEY)) {
      entryCategory.value = currentSettings.defaultCategory;
    }

    const paletteObj = PALETTES[currentSettings.palette] || PALETTES.civic;
    if (settingsSummary) {
      settingsSummary.textContent =
        `Active: ${currentSettings.recruiterName} • Cutoff >= ${currentSettings.scoreThreshold} ${currentSettings.scoreUnit} • Palette: ${paletteObj.label} • Default track: ${currentSettings.defaultCategory}`;
    }
    drawPalettePreviewCanvas(paletteObj);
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
    ctx.fillText("P2 Donut Preview (awaiting IndexedDB + Worker)", 20, 32);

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

  /* ---------------- Task 3: Session Storage (Tab-only Draft + State) ---------------- */
  function readDraftPayload() {
    return {
      category: entryCategory ? entryCategory.value : currentSettings.defaultCategory,
      score: entryScore ? entryScore.value : "",
      notes: entryNotes ? entryNotes.value : "",
      lat: entryLat ? entryLat.value : "",
      lng: entryLng ? entryLng.value : "",
      acc: entryAcc ? entryAcc.value : "",
      locStatus: entryLocStatus ? entryLocStatus.value : "pending",
      savedAt: new Date().toLocaleTimeString(),
    };
  }

  function saveDraftToSession(reason) {
    if (!entryForm) return;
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
        if (geoAccuracyBadge && draft.acc) {
          geoAccuracyBadge.textContent = `Accuracy: ±${draft.acc} m`;
        }
        if (sessionBadge) {
          sessionBadge.textContent = `Draft restored (saved ${draft.savedAt || "earlier"})`;
        }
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

  /* ---------------- Task 4: Geolocation (Promise + 3 Error Codes + Fallback + Watch) ---------------- */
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
      case 1: // PERMISSION_DENIED
        return "Location permission denied (Code 1). Enable browser location access or enter coordinates manually / mark as Location Pending.";
      case 2: // POSITION_UNAVAILABLE
        return "Position unavailable (Code 2). GPS/network fix could not be determined (common indoors/offline). Enter coordinates manually or save as Location Pending.";
      case 3: // TIMEOUT
        return "Location request timed out after 10s (Code 3). Try again outdoors, enter coordinates manually, or mark Location Pending.";
      default:
        return err && err.message ? err.message : "Unable to determine location. Use manual coordinates or Location Pending.";
    }
  }

  function applyCoordinatesToForm(coords, statusLabel) {
    const lat = Number(coords.latitude.toFixed(6));
    const lng = Number(coords.longitude.toFixed(6));
    const acc = Math.round(coords.accuracy * 10) / 10;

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

  if (captureGeoBtn) {
    captureGeoBtn.addEventListener("click", handleCaptureLocation);
  }

  if (watchGeoBtn) {
    watchGeoBtn.addEventListener("click", toggleLocationWatch);
  }

  if (pendingGeoBtn) {
    pendingGeoBtn.addEventListener("click", () => {
      if (entryLat) entryLat.value = "";
      if (entryLng) entryLng.value = "";
      if (entryAcc) entryAcc.value = "";
      if (entryLocStatus) entryLocStatus.value = "location pending";
      if (geoAccuracyBadge) geoAccuracyBadge.textContent = "Accuracy: pending";
      if (geoStatusMsg) {
        geoStatusMsg.classList.remove("geo-error");
        geoStatusMsg.textContent = "Entry marked as \"location pending\" — you can still save offline.";
      }
      saveDraftToSession("location pending");
    });
  }

  [entryLat, entryLng].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", () => {
      const hasManual = Boolean(entryLat.value.trim() && entryLng.value.trim());
      if (entryLocStatus) entryLocStatus.value = hasManual ? "manual" : "location pending";
      if (geoAccuracyBadge) geoAccuracyBadge.textContent = hasManual ? "Accuracy: manual" : "Accuracy: —";
    });
  });

  if (entryForm) {
    ["input", "change"].forEach((evtName) => {
      entryForm.addEventListener(evtName, () => saveDraftToSession("on input"));
    });

    setInterval(() => {
      saveDraftToSession("5s timer");
    }, AUTOSAVE_INTERVAL_MS);

    entryForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const scoreNum = Number(entryScore.value);
      if (!Number.isFinite(scoreNum) || scoreNum < 0 || scoreNum > 100 || !entryNotes.value.trim()) {
        if (entryStatus) entryStatus.textContent = "Enter a valid score (0–100) and bias-free notes.";
        return;
      }

      const latVal = entryLat.value.trim();
      const lngVal = entryLng.value.trim();
      if ((latVal && !lngVal) || (!latVal && lngVal)) {
        if (entryStatus) entryStatus.textContent = "Provide both latitude and longitude, or clear both for location pending.";
        return;
      }
      if (latVal && (Number(latVal) < -90 || Number(latVal) > 90 || Number(lngVal) < -180 || Number(lngVal) > 180)) {
        if (entryStatus) entryStatus.textContent = "Latitude must be -90..90 and longitude -180..180.";
        return;
      }

      incrementSessionCount();
      sessionStorage.removeItem(DRAFT_KEY);
      entryForm.reset();
      entryCategory.value = currentSettings.defaultCategory;
      if (entryLocStatus) entryLocStatus.value = "location pending";
      if (geoAccuracyBadge) geoAccuracyBadge.textContent = "Accuracy: —";
      if (sessionBadge) sessionBadge.textContent = "Draft cleared after save";
      if (entryStatus) entryStatus.textContent = "Entry & location validated (IndexedDB persistence next in Task 5).";
    });
  }

  if (clearDraftBtn) {
    clearDraftBtn.addEventListener("click", () => {
      sessionStorage.removeItem(DRAFT_KEY);
      if (entryForm) entryForm.reset();
      if (entryCategory) entryCategory.value = currentSettings.defaultCategory;
      if (entryLocStatus) entryLocStatus.value = "location pending";
      if (geoAccuracyBadge) geoAccuracyBadge.textContent = "Accuracy: —";
      if (sessionBadge) sessionBadge.textContent = "Draft discarded";
    });
  }

  if (sessionFilterSelect) {
    sessionFilterSelect.addEventListener("change", () => {
      sessionStorage.setItem(SESSION_FILTER_KEY, sessionFilterSelect.value);
    });
  }

  /* ---------------- Task 1 & 2 Events ---------------- */
  function updateNetworkBadge() {
    if (!networkBadge) return;
    const online = navigator.onLine;
    networkBadge.textContent = online ? "Online" : "Offline mode";
    networkBadge.className = `badge ${online ? "badge-online" : "badge-offline"}`;
  }

  window.addEventListener("online", updateNetworkBadge);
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
    });
  }

  if (resetSettingsBtn) {
    resetSettingsBtn.addEventListener("click", () => {
      localStorage.removeItem(SETTINGS_KEY);
      saveSettings({ ...DEFAULT_SETTINGS });
      if (settingsStatus) settingsStatus.textContent = "Settings reset to defaults.";
    });
  }

  async function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      if (swBadge) swBadge.textContent = "SW: unsupported";
      return;
    }
    try {
      const reg = await navigator.serviceWorker.register("./service-worker.js");
      if (swBadge) swBadge.textContent = reg.active ? "SW: active (hr-211-v1)" : "SW: registered";
      navigator.serviceWorker.ready.then(() => {
        if (swBadge) swBadge.textContent = "SW: active (hr-211-v1)";
      });
    } catch (err) {
      if (swBadge) swBadge.textContent = `SW error: ${err.message}`;
    }
  }

  restoreSessionState();
  applySettingsToUI();
  registerServiceWorker();
})();
