/**
 * Tape3 Phase 1 Entry Point:
 * Boot, Audio Unlock Screen, PixiJS v8 30 FPS Scene, Bare-Eyes HUD, Camera UI, Phone OS 85%.
 */

import { GameStore, StorageAdapter } from "./engine/state.js";
import { createAutopsyScene } from "./engine/scene-pixi.js";
import { createShutterFlash } from "./engine/fx/shutter-flash.js";
import { createFoleyEngine } from "./engine/fx/foley.js";
import { createAutopsyHud } from "./ui/autopsy-hud.js";
import { createCameraUi } from "./ui/camera-ui.js";
import { createPhoneOs } from "./ui/phone-os.js";

async function loadCaseData(path = "./src/cases/phase1-sandbox.json") {
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`Failed to load case data: ${res.status}`);
  }
  return res.json();
}

async function boot() {
  const shell = document.getElementById("app-shell");
  const sceneMount = document.getElementById("scene-layer");
  const debugHud = document.getElementById("debug-hud");
  const toastEl = document.getElementById("toast-banner");
  const unlockOverlay = document.getElementById("unlock-overlay");
  const unlockBtn = document.getElementById("unlock-start-btn");

  let toastTimer = null;
  function hideToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastEl.classList.remove("is-visible");
  }

  function showToast(message, durationMs = 2200) {
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      hideToast();
    }, durationMs);
  }

  toastEl.addEventListener("click", () => {
    hideToast();
  });

  const caseData = await loadCaseData();
  const store = new GameStore({
    adapter: new StorageAdapter(),
    caseData,
  });

  const foley = createFoleyEngine();
  const shutterFlash = createShutterFlash(shell);

  const scene = await createAutopsyScene({
    mountEl: sceneMount,
    onContextLost: (reason) => {
      showToast(`GPU ขัดข้อง (${reason}) กรุณารีเฟรชหน้าเว็บ`, 4000);
    },
    onFpsUpdate: ({ fps, rendererType }) => {
      debugHud.textContent = `${rendererType.toUpperCase()} • ${fps} FPS`;
    },
  });

  // Sync persisted scene toggles on boot
  scene.setCorpseFlipped(store.state.corpseFlipped);
  scene.setTrayOpen(store.state.trayOpen);
  debugHud.textContent = `${scene.rendererType.toUpperCase()} • 30 FPS`;

  const hud = createAutopsyHud({ mountEl: shell, store, scene, foley, caseData, showToast });
  const cameraUi = createCameraUi({ mountEl: shell, store, scene, foley, shutterFlash, caseData, showToast });
  const phoneOs = createPhoneOs({ mountEl: shell, store, scene, foley, caseData, showToast });

  const renderAll = (state) => {
    shell.dataset.viewMode = state.viewMode || "autopsy";
    hud.render(state);
    cameraUi.render(state);
    phoneOs.render(state);
  };

  store.subscribe(renderAll);
  renderAll(store.state);

  // Audio Unlock first-tap screen (hide overlay immediately; never block UI on AudioContext.resume)
  unlockBtn.addEventListener("click", () => {
    unlockOverlay.classList.add("is-hidden");
    foley.unlock().then(() => foley.play("tap")).catch(() => {});
  });
}

boot().catch((err) => {
  console.error("Tape3 boot error:", err);
  const debugHud = document.getElementById("debug-hud");
  if (debugHud) {
    debugHud.textContent = "BOOT ERROR";
  }
});
