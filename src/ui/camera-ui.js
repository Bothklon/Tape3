/**
 * Layer 2: Transparent iPhone Camera Viewfinder over PixiJS Canvas.
 * Controls zoom (.5x / 1x / 2x), pan drag, tap-to-focus (#FFD60A 68x68px),
 * PHOTO / UV / VIDEO (stub), Flash (120ms), Live Photo, Front Cam switch, and Shutter.
 */

import {
  applyFacingSwitch,
  canvasNormalizedToViewfinderPercent,
  clampPan,
  clientPointToCanvasNormalized,
  createDefaultCameraState,
  evaluateHotspot,
} from "../engine/camera-math.js";
import { iconSvg } from "./icons.js";

export function createCameraUi({ mountEl, store, scene, foley, shutterFlash, caseData, showToast }) {
  const root = document.createElement("section");
  root.className = "camera-layer";
  root.setAttribute("aria-label", "กล้องถ่ายภาพ");

  root.innerHTML = `
    <div class="camera-top-bar">
      <div class="cam-top-group">
        <button type="button" class="cam-icon-btn" data-action="flash" aria-label="แฟลช">
          ${iconSvg("flash", 20)}
        </button>
        <button type="button" class="cam-icon-btn" data-action="live" aria-label="Live Photo">
          ${iconSvg("livePhoto", 20)}
        </button>
      </div>
      <div class="cam-top-group">
        <button type="button" class="cam-icon-btn" data-action="close" aria-label="กลับหน้าโฮมมือถือ">
          ${iconSvg("close", 20)}
        </button>
      </div>
    </div>

    <div class="camera-viewfinder" data-el="viewfinder">
      <div class="camera-grid" aria-hidden="true">
        <span class="camera-grid-line v1"></span>
        <span class="camera-grid-line v2"></span>
        <span class="camera-grid-line h1"></span>
        <span class="camera-grid-line h2"></span>
      </div>
      <div class="camera-focus-box" data-el="focus-box" style="left:50%;top:50%;"></div>
      <div class="camera-hotspot-pill is-hidden" data-el="hotspot-pill"></div>

      <div class="camera-zoom-row" role="group" aria-label="ระดับซูม">
        <button type="button" class="cam-zoom-btn" data-zoom="0.5x">.5x</button>
        <button type="button" class="cam-zoom-btn is-active" data-zoom="1x">1x</button>
        <button type="button" class="cam-zoom-btn" data-zoom="2x">2x</button>
      </div>
    </div>

    <div class="camera-bottom-deck">
      <div class="camera-mode-strip" role="tablist" aria-label="โหมดกล้อง">
        <button type="button" class="cam-mode-btn is-active" data-mode="PHOTO">PHOTO</button>
        <button type="button" class="cam-mode-btn is-uv-mode" data-mode="UV">UV</button>
        <button type="button" class="cam-mode-btn is-stub" data-mode="VIDEO">VIDEO</button>
      </div>

      <div class="camera-shutter-row">
        <button type="button" class="cam-thumb-btn" data-action="gallery" aria-label="เปิดคลังรูป">
          <span data-el="thumb-slot"></span>
        </button>
        <button type="button" class="cam-shutter-btn" data-action="shutter" aria-label="กดถ่ายภาพ">
          <span class="cam-shutter-inner"></span>
        </button>
        <button type="button" class="cam-flip-btn" data-action="switch-facing" aria-label="สลับกล้องหน้าและหลัง">
          ${iconSvg("switchCam", 22)}
        </button>
      </div>
    </div>
  `;

  mountEl.appendChild(root);

  const viewfinder = root.querySelector('[data-el="viewfinder"]');
  const focusBox = root.querySelector('[data-el="focus-box"]');
  const hotspotPill = root.querySelector('[data-el="hotspot-pill"]');
  const thumbSlot = root.querySelector('[data-el="thumb-slot"]');

  const btnFlash = root.querySelector('[data-action="flash"]');
  const btnLive = root.querySelector('[data-action="live"]');
  const btnClose = root.querySelector('[data-action="close"]');
  const btnGallery = root.querySelector('[data-action="gallery"]');
  const btnShutter = root.querySelector('[data-action="shutter"]');
  const btnSwitch = root.querySelector('[data-action="switch-facing"]');
  const zoomBtns = [...root.querySelectorAll("[data-zoom]")];
  const modeBtns = [...root.querySelectorAll("[data-mode]")];

  let camState = createDefaultCameraState();

  function resetCameraState() {
    camState = createDefaultCameraState();
    syncControls();
  }

  const unsubReset = typeof store.onReset === "function" ? store.onReset(resetCameraState) : () => {};

  function updateFocusVisuals(pulse = false) {
    const isFront = camState.facing === "front";
    focusBox.classList.toggle("is-hidden", isFront);

    if (!isFront) {
      const canvasRect = mountEl.getBoundingClientRect();
      const vfRect = viewfinder.getBoundingClientRect();
      if (canvasRect.width > 0 && vfRect.width > 0) {
        const { leftPct, topPct } = canvasNormalizedToViewfinderPercent(
          camState.focusPoint,
          canvasRect,
          vfRect
        );
        focusBox.style.left = `${leftPct.toFixed(2)}%`;
        focusBox.style.top = `${topPct.toFixed(2)}%`;
      } else {
        focusBox.style.left = `${(camState.focusPoint.x * 100).toFixed(1)}%`;
        focusBox.style.top = `${(camState.focusPoint.y * 100).toFixed(1)}%`;
      }
      if (pulse) {
        focusBox.classList.add("is-pulse");
        setTimeout(() => focusBox.classList.remove("is-pulse"), 140);
      }
    }

    const prevLocked = camState.lockedHotspotId;
    const hotspots = caseData?.hotspots || [];
    const matchedId = evaluateHotspot({
      hotspots,
      focusPoint: camState.focusPoint,
      pan: camState.pan,
      zoom: camState.zoom,
      mode: camState.mode,
      facing: camState.facing,
      corpseFlipped: store.state.corpseFlipped,
    });
    camState.lockedHotspotId = matchedId;

    if (matchedId && pulse && matchedId !== prevLocked) {
      foley.play("focus_lock");
    }

    if (matchedId) {
      const meta = hotspots.find((h) => h.id === matchedId);
      hotspotPill.textContent = `โฟกัสล็อก: ${meta?.label || matchedId}`;
      hotspotPill.classList.remove("is-hidden");
    } else {
      hotspotPill.classList.add("is-hidden");
    }
  }

  function syncControls() {
    const isFront = camState.facing === "front";
    const effectiveMode = isFront ? "PHOTO" : camState.mode;

    btnFlash.classList.toggle("is-active", !isFront && camState.flash && effectiveMode === "PHOTO");
    btnLive.classList.toggle("is-active", camState.isLive);
    btnShutter.classList.toggle("is-uv", effectiveMode === "UV");

    for (const b of zoomBtns) {
      b.classList.toggle("is-active", !isFront && b.dataset.zoom === camState.zoom);
      b.disabled = isFront;
    }
    for (const b of modeBtns) {
      const modeKey = b.dataset.mode;
      b.classList.toggle("is-active", modeKey === effectiveMode);
      if (modeKey === "UV") {
        b.disabled = isFront;
      }
    }

    scene.setCameraState({
      mode: effectiveMode,
      zoom: camState.zoom,
      facing: camState.facing,
      pan: camState.pan,
      focusPoint: camState.focusPoint,
    });
    if (store.state.viewMode === "camera") {
      foley.setAmbient?.(effectiveMode === "UV" ? "ambient_uv" : "ambient_morgue");
    }
    updateFocusVisuals(false);
  }

  // Pointer drag (pan) & tap (focus) inside transparent viewfinder
  let dragStart = null;
  let panStart = null;
  let movedPx = 0;
  let lastRustleAt = 0;

  viewfinder.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    dragStart = { x: e.clientX, y: e.clientY };
    panStart = { ...camState.pan };
    movedPx = 0;
    viewfinder.setPointerCapture?.(e.pointerId);
  });

  viewfinder.addEventListener("pointermove", (e) => {
    if (!dragStart) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    movedPx = Math.max(movedPx, Math.hypot(dx, dy));

    if (camState.facing === "back" && movedPx > 6) {
      camState.pan = clampPan({ x: panStart.x + dx, y: panStart.y + dy }, camState.zoom);
      scene.setCameraState({ pan: camState.pan });
      const now = performance.now();
      if (now - lastRustleAt > 260) {
        lastRustleAt = now;
        const velocity = Math.min(1, Math.hypot(e.movementX || 0, e.movementY || 0) / 24);
        foley.play("paper_rustle", { velocity: Math.max(0.2, velocity) });
      }
      updateFocusVisuals(false);
    }
  });

  const endPointer = (e) => {
    if (!dragStart) return;
    const wasTap = movedPx <= 8;
    dragStart = null;
    panStart = null;

    if (wasTap && camState.facing === "back") {
      const canvasRect = mountEl.getBoundingClientRect();
      camState.focusPoint = clientPointToCanvasNormalized(e.clientX, e.clientY, canvasRect);
      scene.setCameraState({ focusPoint: camState.focusPoint });
      foley.play("tap");
      updateFocusVisuals(true);
    }
  };

  viewfinder.addEventListener("pointerup", endPointer);
  viewfinder.addEventListener("pointercancel", () => {
    dragStart = null;
    panStart = null;
  });

  // Top controls
  btnFlash.addEventListener("click", () => {
    if (camState.facing === "front") {
      showToast("แฟลชใช้ได้เฉพาะกล้องหลัง");
      return;
    }
    if (camState.mode !== "PHOTO") {
      showToast("แฟลชใช้ได้เฉพาะโหมด PHOTO");
      return;
    }
    camState.flash = !camState.flash;
    foley.play("tap");
    syncControls();
  });

  btnLive.addEventListener("click", () => {
    camState.isLive = !camState.isLive;
    foley.play("tap");
    showToast(camState.isLive ? "เปิด Live Photo" : "ปิด Live Photo");
    syncControls();
  });

  btnClose.addEventListener("click", () => {
    foley.play("tap");
    store.setState((s) => ({
      ...s,
      viewMode: "phone",
      activeApp: "home",
    }));
  });

  // Zoom controls
  for (const b of zoomBtns) {
    b.addEventListener("click", () => {
      if (camState.facing === "front") return;
      camState.zoom = b.dataset.zoom;
      camState.pan = clampPan(camState.pan, camState.zoom);
      foley.play("zoom_tick", { zoom: camState.zoom });
      syncControls();
    });
  }

  // Mode controls (PHOTO / UV / VIDEO stub)
  for (const b of modeBtns) {
    b.addEventListener("click", () => {
      const m = b.dataset.mode;
      if (m === "VIDEO") {
        foley.play("tap");
        showToast("โหมดวิดีโอยังไม่เปิดใช้ใน Phase 1");
        return;
      }
      if (m === "UV" && camState.facing === "front") {
        foley.play("tap");
        showToast("โหมด UV ใช้ได้เฉพาะกล้องหลัง");
        return;
      }
      camState.mode = m;
      if (m === "UV") {
        camState.flash = false;
        foley.play("uv");
      } else {
        foley.play("tap");
      }
      syncControls();
    });
  }

  // Switch front / back camera (resets focus box & forces hotspotId = null)
  btnSwitch.addEventListener("click", () => {
    const nextFacing = camState.facing === "back" ? "front" : "back";
    camState = applyFacingSwitch(camState, nextFacing);
    foley.play("tap");
    syncControls();
  });

  // Open Gallery from bottom-left thumbnail
  btnGallery.addEventListener("click", () => {
    foley.play("tap");
    store.setState((s) => ({
      ...s,
      viewMode: "phone",
      activeApp: "gallery",
    }));
  });

  // Shutter button (re-evaluates hotspot fresh on every press)
  btnShutter.addEventListener("click", () => {
    const res = store.capturePhoto({
      mode: camState.mode,
      zoom: camState.zoom,
      facing: camState.facing,
      isLive: camState.isLive,
      flash: camState.flash,
      pan: camState.pan,
      focusPoint: camState.focusPoint,
      hotspots: caseData?.hotspots || [],
    });

    if (!res.ok) {
      if (res.reason === "cooldown") return;
      if (res.reason === "video_stub") {
        showToast("โหมดวิดีโอยังไม่เปิดใช้ใน Phase 1");
      }
      return;
    }

    foley.play("shutter");
    shutterFlash.trigger({
      bright: camState.mode === "PHOTO" && camState.flash,
      durationMs: 120,
    });

    if (res.photo.hotspotId) {
      const meta = caseData?.hotspots?.find((h) => h.id === res.photo.hotspotId);
      showToast(`บันทึกภาพติดจุดตรวจ: ${meta?.label || res.photo.hotspotId}`);
    } else {
      showToast("บันทึกภาพเข้าคลังรูปแล้ว");
    }
  });

  function updateThumbPreview(photos) {
    thumbSlot.innerHTML = "";
    const latest = photos[photos.length - 1];
    if (!latest) return;
    const canvas = scene.renderThumbnailCanvas(latest, 80, 107);
    thumbSlot.appendChild(canvas);
  }

  function render(state) {
    const isOpen = state.viewMode === "camera";
    root.classList.toggle("is-open", isOpen);
    updateThumbPreview(state.photos || []);
    if (isOpen) {
      syncControls();
    } else {
      // Reset UV glow off when leaving camera view
      scene.setCameraState({ mode: "PHOTO", facing: "back", zoom: "1x", pan: { x: 0, y: 0 } });
    }
  }

  return {
    el: root,
    render,
    resetCameraState,
    getCameraState: () => ({ ...camState }),
    destroy() {
      unsubReset();
      root.remove();
    },
  };
}
