/**
 * HR Field Companion (R = 211) — Task 1: App Shell, Online/Offline Status & Service Worker
 */
(() => {
  const networkBadge = document.getElementById("network-badge");
  const swBadge = document.getElementById("sw-badge");
  const installBtn = document.getElementById("install-btn");
  let deferredPrompt = null;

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
    if (installBtn) {
      installBtn.hidden = false;
    }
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

  async function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      if (swBadge) swBadge.textContent = "SW: unsupported";
      return;
    }
    try {
      const reg = await navigator.serviceWorker.register("./service-worker.js");
      if (swBadge) {
        swBadge.textContent = reg.active ? "SW: active (hr-211-v1)" : "SW: registered";
      }
      navigator.serviceWorker.ready.then(() => {
        if (swBadge) swBadge.textContent = "SW: active (hr-211-v1)";
      });
    } catch (err) {
      if (swBadge) swBadge.textContent = `SW error: ${err.message}`;
    }
  }

  registerServiceWorker();
})();
