/**
 * Reusable 120ms Shutter Flash FX (DOM opacity-only, zero layout thrashing).
 */

export function createShutterFlash(containerEl) {
  const el = document.createElement("div");
  el.className = "shutter-flash-fx";
  el.setAttribute("aria-hidden", "true");
  containerEl.appendChild(el);

  let timer = null;

  return {
    trigger({ bright = true, durationMs = 120 } = {}) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      el.classList.remove("is-flashing", "is-soft");
      // Force single opacity restart without layout read when possible
      el.style.opacity = bright ? "0.92" : "0.28";
      timer = setTimeout(() => {
        el.style.opacity = "0";
        timer = null;
      }, durationMs);
    },
    destroy() {
      if (timer) clearTimeout(timer);
      el.remove();
    },
  };
}
