/**
 * HR Field Companion — Web Worker (Task 1 baseline stub, expanded in Task 6 for P1 rolling stats)
 */
self.addEventListener("message", (event) => {
  self.postMessage({
    type: "status",
    message: "Worker ready for P1 rolling statistics (W = 4).",
    received: event.data || null,
  });
});
