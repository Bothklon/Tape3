/**
 * Pure camera & hotspot math (Headless, zero PixiJS/DOM dependencies).
 * Tested directly via `node --test`.
 */

export const ZOOM_PRESETS = Object.freeze({
  "0.5x": 0.72,
  "1x": 1.0,
  "2x": 2.1,
});

export const VALID_ZOOMS = Object.freeze(Object.keys(ZOOM_PRESETS));
export const VALID_MODES = Object.freeze(["PHOTO", "UV"]);
export const VALID_FACINGS = Object.freeze(["back", "front"]);

export const DEFAULT_SCENE_SIZE = Object.freeze({
  width: 390,
  height: 844,
});

export function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function getZoomScale(zoomKey) {
  return ZOOM_PRESETS[zoomKey] ?? ZOOM_PRESETS["1x"];
}

/**
 * Compute max pan offset (in world pixels from center) for a given zoom scale.
 * At 0.5x (0.72) pan is tightly restricted; at 1x slight pan; at 2x wide pan within room.
 */
export function getPanLimits(zoomKey, sceneSize = DEFAULT_SCENE_SIZE) {
  const scale = getZoomScale(zoomKey);
  const w = Number.isFinite(sceneSize?.width) ? sceneSize.width : DEFAULT_SCENE_SIZE.width;
  const h = Number.isFinite(sceneSize?.height) ? sceneSize.height : DEFAULT_SCENE_SIZE.height;

  if (scale <= 0.8) {
    return { maxX: Math.round(w * 0.08), maxY: Math.round(h * 0.08) };
  }
  if (scale <= 1.1) {
    return { maxX: Math.round(w * 0.22), maxY: Math.round(h * 0.18) };
  }
  const extraFactor = (scale - 1) / scale;
  return {
    maxX: Math.round(w * (0.28 + extraFactor * 0.35)),
    maxY: Math.round(h * (0.24 + extraFactor * 0.35)),
  };
}

export function clampPan(pan, zoomKey, sceneSize = DEFAULT_SCENE_SIZE) {
  const { maxX, maxY } = getPanLimits(zoomKey, sceneSize);
  return {
    x: Math.round(clamp(Number(pan?.x ?? 0), -maxX, maxX) * 100) / 100,
    y: Math.round(clamp(Number(pan?.y ?? 0), -maxY, maxY) * 100) / 100,
  };
}

export function clampFocusPoint(focusPoint) {
  return {
    x: Math.round(clamp(Number(focusPoint?.x ?? 0.5), 0.08, 0.92) * 1000) / 1000,
    y: Math.round(clamp(Number(focusPoint?.y ?? 0.5), 0.08, 0.92) * 1000) / 1000,
  };
}

/**
 * Default camera UI state (shared by camera-ui.js and store.reset() recovery).
 */
export function createDefaultCameraState() {
  return {
    mode: "PHOTO",
    savedBackMode: null,
    zoom: "1x",
    facing: "back",
    flash: false,
    isLive: false,
    pan: { x: 0, y: 0 },
    focusPoint: { x: 0.5, y: 0.5 },
    lockedHotspotId: null,
  };
}

/**
 * Map a pointer client coordinate (clientX, clientY) into normalized full-canvas coordinates (0..1, 0..1).
 * Prevents vertical offset drift between .camera-viewfinder and full PixiJS canvas.
 */
export function clientPointToCanvasNormalized(clientX, clientY, canvasRect) {
  const left = Number(canvasRect?.left ?? 0);
  const top = Number(canvasRect?.top ?? 0);
  const width = Math.max(1, Number(canvasRect?.width ?? DEFAULT_SCENE_SIZE.width));
  const height = Math.max(1, Number(canvasRect?.height ?? DEFAULT_SCENE_SIZE.height));
  return clampFocusPoint({
    x: (clientX - left) / width,
    y: (clientY - top) / height,
  });
}

/**
 * Convert a full-canvas normalized focusPoint (0..1, 0..1) into percentage coordinates
 * relative to .camera-viewfinder so the yellow 68x68px focus box lands exactly under the tap.
 */
export function canvasNormalizedToViewfinderPercent(focusPoint, canvasRect, viewfinderRect) {
  const fp = clampFocusPoint(focusPoint);
  const cLeft = Number(canvasRect?.left ?? 0);
  const cTop = Number(canvasRect?.top ?? 0);
  const cW = Math.max(1, Number(canvasRect?.width ?? DEFAULT_SCENE_SIZE.width));
  const cH = Math.max(1, Number(canvasRect?.height ?? DEFAULT_SCENE_SIZE.height));

  const vLeft = Number(viewfinderRect?.left ?? cLeft);
  const vTop = Number(viewfinderRect?.top ?? cTop);
  const vW = Math.max(1, Number(viewfinderRect?.width ?? cW));
  const vH = Math.max(1, Number(viewfinderRect?.height ?? cH));

  const clientX = cLeft + fp.x * cW;
  const clientY = cTop + fp.y * cH;

  const leftPct = Math.round(clamp(((clientX - vLeft) / vW) * 100, 0, 100) * 100) / 100;
  const topPct = Math.round(clamp(((clientY - vTop) / vH) * 100, 0, 100) * 100) / 100;
  return { leftPct, topPct };
}

/**
 * Convert normalized viewfinder focus point (0..1, 0..1) into scene world coordinates.
 * Scene world origin is (0, 0) at top-left of sceneSize; camera pivots around center.
 */
export function focusPointToWorld({
  focusPoint = { x: 0.5, y: 0.5 },
  pan = { x: 0, y: 0 },
  zoom = "1x",
  sceneSize = DEFAULT_SCENE_SIZE,
}) {
  const fp = clampFocusPoint(focusPoint);
  const scale = getZoomScale(zoom);
  const clampedPan = clampPan(pan, zoom, sceneSize);
  const cx = sceneSize.width / 2;
  const cy = sceneSize.height / 2;

  // Offset from viewfinder center in screen pixels
  const screenDx = (fp.x - 0.5) * sceneSize.width;
  const screenDy = (fp.y - 0.5) * sceneSize.height;

  // World coordinate under that screen point
  const worldX = cx + (screenDx - clampedPan.x) / scale;
  const worldY = cy + (screenDy - clampedPan.y) / scale;

  return {
    x: Math.round(worldX * 100) / 100,
    y: Math.round(worldY * 100) / 100,
  };
}

/**
 * Reset focus & pan when switching facing (e.g. back <-> front).
 * Front camera forces PHOTO mode temporarily (restoring previous back mode when returning to back).
 */
export function applyFacingSwitch(rig, nextFacing) {
  const facing = VALID_FACINGS.includes(nextFacing) ? nextFacing : "back";
  const prevMode = VALID_MODES.includes(rig?.mode) ? rig.mode : "PHOTO";

  if (facing === "front") {
    return {
      ...rig,
      facing: "front",
      mode: "PHOTO",
      flash: false,
      savedBackMode: rig?.facing === "front" ? (rig.savedBackMode ?? prevMode) : prevMode,
      focusPoint: { x: 0.5, y: 0.5 },
      pan: { x: 0, y: 0 },
      lockedHotspotId: null,
    };
  }

  const restoredMode = VALID_MODES.includes(rig?.savedBackMode) ? rig.savedBackMode : prevMode;
  return {
    ...rig,
    facing: "back",
    mode: restoredMode,
    savedBackMode: null,
    focusPoint: { x: 0.5, y: 0.5 },
    pan: { x: 0, y: 0 },
    lockedHotspotId: null,
  };
}

/**
 * Evaluate which hotspot (if any) is captured under current camera state.
 * Enforces all Phase 1 rules:
 *  - Front camera ALWAYS returns null (never captures corpse hotspots).
 *  - UV-only hotspots (requiresUV === true) NEVER match in PHOTO mode.
 *  - Back-side hotspots (side === "back") NEVER match when corpseFlipped === false.
 *  - Front-side hotspots (side === "front") NEVER match when corpseFlipped === true.
 *  - minZoom (if set) requires current zoom scale >= minZoom.
 */
export function evaluateHotspot({
  hotspots = [],
  focusPoint = { x: 0.5, y: 0.5 },
  pan = { x: 0, y: 0 },
  zoom = "1x",
  mode = "PHOTO",
  facing = "back",
  corpseFlipped = false,
  sceneSize = DEFAULT_SCENE_SIZE,
}) {
  if (facing === "front") {
    return null;
  }

  const world = focusPointToWorld({ focusPoint, pan, zoom, sceneSize });
  const scale = getZoomScale(zoom);
  const currentSide = corpseFlipped ? "back" : "front";

  let bestMatch = null;
  let bestDist = Infinity;

  for (const hs of hotspots) {
    if (!hs || typeof hs.id !== "string") continue;

    // Side check (defaults to "front" if omitted)
    const hsSide = hs.side || "front";
    if (hsSide !== "both" && hsSide !== currentSide) {
      continue;
    }

    // UV visibility check
    if (hs.requiresUV === true && mode !== "UV") {
      continue;
    }

    // Minimum zoom check
    if (typeof hs.minZoom === "number" && scale < hs.minZoom) {
      continue;
    }

    const dx = world.x - hs.x;
    const dy = world.y - hs.y;
    const dist = Math.hypot(dx, dy);
    const hitRadius = Number.isFinite(hs.radius) ? hs.radius : 36;

    if (dist <= hitRadius && dist < bestDist) {
      bestDist = dist;
      bestMatch = hs.id;
    }
  }

  return bestMatch;
}
