/**
 * HR Field Companion (R = 211) — Tasks 1 & 2: App Shell, Service Worker & Local Storage Settings
 */
(() => {
  const SETTINGS_KEY = "hr_field_settings_211";
  const DEFAULT_SETTINGS = {
    recruiterName: "Field Screener",
    defaultCategory: "Engineering",
    scoreThreshold: 75,
    scoreUnit: "pts",
    palette: "civic",
  };

  const PALETTES = {
    civic: {
      label: "Civic Slate & Teal",
      colors: ["#1d3557", "#2a9d8f", "#457b9d", "#e76f51"],
    },
    emerald: {
      label: "Forest & Emerald",
      colors: ["#14532d", "#16a34a", "#0d9488", "#ca8a04"],
    },
    amber: {
      label: "Indigo & Amber",
      colors: ["#312e81", "#4f46e5", "#d97706", "#dc2626"],
    },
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
  const entryCategory = document.getElementById("entry-category");
  const canvas = document.getElementById("analysis-canvas");

  let currentSettings = loadSettings();
  let deferredPrompt = null;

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
    if (entryCategory) entryCategory.value = currentSettings.defaultCategory;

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

  applySettingsToUI();
  registerServiceWorker();
})();
