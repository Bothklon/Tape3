/**
 * Tape3 PixiJS v8 Scene Engine (30 FPS, WebGPU-First + WebGL2 Auto-Fallback).
 * Cold Watercolor Shadow-Box Paper-Cut Autopsy Room + Camera Rig + UV Reveal + Front Cam.
 */

import * as PIXI from "https://cdn.jsdelivr.net/npm/pixi.js@8.9.2/dist/pixi.min.mjs";
import {
  DEFAULT_SCENE_SIZE,
  clampFocusPoint,
  clampPan,
  focusPointToWorld,
  getZoomScale,
} from "./camera-math.js";
import { createPaperOverlay } from "./fx/paper-overlay.js";
import { createUvGlowRig } from "./fx/uv-glow.js";
import { createPaperCutPart, stepSpring } from "./fx/shadow-puppetry.js";

const SCENE_W = DEFAULT_SCENE_SIZE.width;
const SCENE_H = DEFAULT_SCENE_SIZE.height;

/**
 * Quarter-resolution Cold Watercolor Wash canvas (baked once into static walls).
 * Adds hand-painted pigment depth without any runtime filter cost.
 */
function createColdWashCanvas(width = 195, height = 422) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");

  const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
  baseGrad.addColorStop(0, "#1c2b2f");
  baseGrad.addColorStop(0.42, "#192629");
  baseGrad.addColorStop(0.43, "#141e21");
  baseGrad.addColorStop(1, "#0d1417");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // Soft watercolor pigment blooms (cool teal-slate & damp wall shadow)
  const blooms = [
    { x: width * 0.5, y: height * 0.16, r: width * 0.62, color: "rgba(130, 178, 172, 0.14)" },
    { x: width * 0.18, y: height * 0.34, r: width * 0.42, color: "rgba(18, 28, 42, 0.24)" },
    { x: width * 0.85, y: height * 0.32, r: width * 0.44, color: "rgba(18, 28, 42, 0.22)" },
    { x: width * 0.5, y: height * 0.68, r: width * 0.68, color: "rgba(10, 16, 26, 0.28)" },
  ];
  for (const b of blooms) {
    const g = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r);
    g.addColorStop(0, b.color);
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
  return c;
}

// Cold Watercolor Morgue Palette (2:14 AM State Hospital)
const PALETTE = {
  bgDeep: 0x0f1619,
  wallBase: 0x1d2b2e,
  wallTileLine: 0x2a3d40,
  coolerDoor: 0x243538,
  coolerHandle: 0x8ea6a2,
  tableSteel: 0x6f8387,
  tableEdge: 0x9ab0b3,
  sheetCloth: 0xd9dfd9,
  skinPale: 0xc2cbc6,
  hairDark: 0x1e252b,
  uvMark: 0xb980ff,
  uvMarkCore: 0xe3c6ff,
  backMark: 0x4b3b4e,
  trayMetal: 0x7e9296,
  doctorCoat: 0xcfd9d6,
  doctorMask: 0x8db2b5,
};

export async function createAutopsyScene({
  mountEl,
  onContextLost = () => {},
  onFpsUpdate = () => {},
} = {}) {
  const app = new PIXI.Application();

  await app.init({
    preference: "webgpu",
    width: SCENE_W,
    height: SCENE_H,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
    backgroundColor: PALETTE.bgDeep,
    antialias: true,
    powerPreference: "low-power",
  });

  app.ticker.maxFPS = 30;
  app.canvas.className = "pixi-stage-canvas";
  mountEl.appendChild(app.canvas);

  // Detect active renderer type ("webgpu" | "webgl")
  const rawType = app.renderer?.name || app.renderer?.type || "webgl";
  const rendererType = String(rawType).toLowerCase().includes("gpu") || rawType === 2 ? "webgpu" : "webgl";

  // Context loss guards (WebGL2 & WebGPU)
  const handleWebglLost = (e) => {
    e.preventDefault();
    onContextLost("webglcontextlost");
  };
  app.canvas.addEventListener("webglcontextlost", handleWebglLost, false);

  if (app.renderer?.gpu?.device?.lost) {
    app.renderer.gpu.device.lost.then((info) => {
      onContextLost(`webgpu_device_lost:${info?.reason || "unknown"}`);
    });
  }

  // Pause ticker when tab is hidden to save battery & prevent heat
  const handleVisibility = () => {
    if (document.hidden) {
      app.ticker.stop();
    } else {
      app.ticker.start();
    }
  };
  document.addEventListener("visibilitychange", handleVisibility);

  // Root world container (transformed by camera zoom & pan)
  const cameraWorld = new PIXI.Container();
  cameraWorld.pivot.set(SCENE_W / 2, SCENE_H / 2);
  cameraWorld.position.set(SCENE_W / 2, SCENE_H / 2);
  app.stage.addChild(cameraWorld);

  // --- Layer 0: bgDeep ---
  const bgDeep = new PIXI.Graphics();
  bgDeep.rect(-120, -120, SCENE_W + 240, SCENE_H + 240).fill({ color: PALETTE.bgDeep });
  cameraWorld.addChild(bgDeep);

  // --- Layer 1: walls (Static Morgue Architecture, baked with cacheAsTexture) ---
  const walls = new PIXI.Container();
  const wallWashTex = PIXI.Texture.from(createColdWashCanvas(195, 422));
  const wallWashSprite = new PIXI.Sprite(wallWashTex);
  wallWashSprite.width = SCENE_W;
  wallWashSprite.height = SCENE_H;

  const wallBg = new PIXI.Graphics();
  // Hospital cold ceramic tile grid over watercolor wash
  for (let x = 0; x <= SCENE_W; x += 39) {
    wallBg.moveTo(x, 0).lineTo(x, 340).stroke({ color: PALETTE.wallTileLine, width: 1, alpha: 0.52 });
  }
  for (let y = 0; y <= 340; y += 34) {
    wallBg.moveTo(0, y).lineTo(SCENE_W, y).stroke({ color: PALETTE.wallTileLine, width: 1, alpha: 0.52 });
  }

  // Morgue cooler drawers on upper wall (Paper-cut layered rectangles)
  for (let i = 0; i < 3; i++) {
    const dx = 28 + i * 116;
    const dy = 74;
    const door = createPaperCutPart(PIXI, {
      drawShape: (g) => g.roundRect(dx, dy, 102, 72, 6),
      fillColor: PALETTE.coolerDoor,
      shadowOffsetX: 3,
      shadowOffsetY: 5,
      shadowAlpha: 0.34,
      edgeWidth: 1.2,
    });
    walls.addChild(door.group);

    const handle = new PIXI.Graphics();
    handle.roundRect(dx + 34, dy + 48, 34, 6, 3).fill({ color: PALETTE.coolerHandle, alpha: 0.85 });
    walls.addChild(handle);
  }

  // Subtle floor seam line
  const floor = new PIXI.Graphics();
  floor.moveTo(0, 340).lineTo(SCENE_W, 340).stroke({ color: 0x0c1316, width: 2, alpha: 0.65 });
  walls.addChildAt(wallWashSprite, 0);
  walls.addChildAt(wallBg, 1);
  walls.addChild(floor);
  if (typeof walls.cacheAsTexture === "function") {
    walls.cacheAsTexture(true);
  }
  cameraWorld.addChild(walls);

  // --- Layer 2: backlightGlow (Cold 2 AM Fluorescent Lamp) ---
  const backlightGlow = new PIXI.Container();
  const lampBeam = new PIXI.Graphics();
  lampBeam.poly([100, 12, 290, 12, 355, 560, 35, 560]).fill({ color: 0xa8d1cc, alpha: 0.08 });
  const lampFixture = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(118, 12, 154, 14, 5),
    fillColor: 0xdff2ef,
    shadowOffsetX: 0,
    shadowOffsetY: 5,
    shadowAlpha: 0.28,
    edgeWidth: 1,
  });
  backlightGlow.addChild(lampBeam, lampFixture.group);
  cameraWorld.addChild(backlightGlow);

  // --- Layer 3: roomInterior (Autopsy Table + Paper-Cut Corpse + Tray) ---
  const roomInterior = new PIXI.Container();
  cameraWorld.addChild(roomInterior);

  // Stainless steel autopsy table
  const table = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(54, 210, 282, 480, 18),
    fillColor: PALETTE.tableSteel,
    shadowOffsetX: 6,
    shadowOffsetY: 10,
    shadowAlpha: 0.36,
    edgeWidth: 1.5,
  });
  const tableRim = new PIXI.Graphics();
  tableRim
    .roundRect(66, 222, 258, 456, 12).stroke({ color: PALETTE.tableEdge, width: 2, alpha: 0.55 })
    // Subtle cold-steel diagonal sheen (watercolor highlight, no filter)
    .poly([72, 228, 178, 228, 72, 360]).fill({ color: 0xdff0ec, alpha: 0.08 });
  roomInterior.addChild(table.group, tableRim);

  // Corpse container (front & back groups, flip spring)
  const corpseRoot = new PIXI.Container();
  corpseRoot.position.set(SCENE_W / 2, 430);
  roomInterior.addChild(corpseRoot);

  // Front view of corpse (face up, covered from chest down by paper sheet)
  const corpseFront = new PIXI.Container();
  const headFront = createPaperCutPart(PIXI, {
    drawShape: (g) => g.ellipse(0, -158, 34, 42),
    fillColor: PALETTE.skinPale,
    shadowOffsetX: 4,
    shadowOffsetY: 6,
    shadowAlpha: 0.32,
  });
  const neckFront = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-16, -124, 32, 30, 8),
    fillColor: 0xb4beb9,
    shadowOffsetX: 3,
    shadowOffsetY: 4,
    shadowAlpha: 0.28,
  });
  const shouldersFront = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-78, -98, 156, 76, 28),
    fillColor: PALETTE.skinPale,
    shadowOffsetX: 4,
    shadowOffsetY: 7,
    shadowAlpha: 0.32,
  });
  const sheetFront = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-84, -42, 168, 256, 16),
    fillColor: PALETTE.sheetCloth,
    shadowOffsetX: 5,
    shadowOffsetY: 8,
    shadowAlpha: 0.34,
  });
  const faceDetail = new PIXI.Graphics();
  // Closed eyelids & paper nose bridge
  faceDetail
    .moveTo(-16, -162).lineTo(-5, -160)
    .moveTo(5, -160).lineTo(16, -162)
    .moveTo(0, -156).lineTo(0, -142)
    .moveTo(-9, -133).lineTo(9, -133)
    .stroke({ color: 0x3b484d, width: 1.8, alpha: 0.75 });
  const sheetFolds = new PIXI.Graphics();
  sheetFolds
    .moveTo(-66, 12).quadraticCurveTo(0, 26, 68, 8)
    .moveTo(-62, 86).quadraticCurveTo(-8, 102, 64, 82)
    .moveTo(-58, 154).quadraticCurveTo(6, 168, 60, 148)
    .stroke({ color: 0x8ea09e, width: 2, alpha: 0.34 });
  corpseFront.addChild(shouldersFront.group, neckFront.group, headFront.group, faceDetail, sheetFront.group, sheetFolds);
  corpseRoot.addChild(corpseFront);

  // Back view of corpse (flipped, revealing back_mark hotspot at world ~195, 412 -> local 0, -18)
  const corpseBack = new PIXI.Container();
  corpseBack.visible = false;
  const headBack = createPaperCutPart(PIXI, {
    drawShape: (g) => g.ellipse(0, -158, 35, 42),
    fillColor: PALETTE.hairDark,
    shadowOffsetX: 4,
    shadowOffsetY: 6,
    shadowAlpha: 0.34,
  });
  const backTorso = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-78, -104, 156, 160, 26),
    fillColor: PALETTE.skinPale,
    shadowOffsetX: 4,
    shadowOffsetY: 7,
    shadowAlpha: 0.32,
  });
  const sheetBack = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-84, 34, 168, 180, 16),
    fillColor: PALETTE.sheetCloth,
    shadowOffsetX: 5,
    shadowOffsetY: 8,
    shadowAlpha: 0.34,
  });
  // Back mark clue (visible in PHOTO & UV when flipped)
  const backMark = new PIXI.Graphics();
  backMark
    .circle(0, -18, 18)
    .stroke({ color: PALETTE.backMark, width: 3, alpha: 0.78 })
    .moveTo(-10, -24).lineTo(10, -12)
    .moveTo(10, -24).lineTo(-10, -12)
    .stroke({ color: PALETTE.backMark, width: 2.2, alpha: 0.72 });
  corpseBack.addChild(backTorso.group, headBack.group, backMark, sheetBack.group);
  corpseRoot.addChild(corpseBack);

  // Personal effects tray (slides in from right when trayOpen)
  const trayGroup = new PIXI.Container();
  trayGroup.position.set(SCENE_W + 90, 560);
  const trayBase = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-64, -56, 128, 112, 12),
    fillColor: PALETTE.trayMetal,
    shadowOffsetX: 4,
    shadowOffsetY: 7,
    shadowAlpha: 0.36,
  });
  const trayTape = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-42, -32, 52, 34, 4),
    fillColor: 0x262e33,
    shadowOffsetX: 2,
    shadowOffsetY: 3,
    shadowAlpha: 0.28,
    edgeWidth: 1,
  });
  const trayBand = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(14, -18, 34, 44, 6),
    fillColor: 0xdce4df,
    shadowOffsetX: 2,
    shadowOffsetY: 3,
    shadowAlpha: 0.25,
    edgeWidth: 1,
  });
  trayGroup.addChild(trayBase.group, trayTape.group, trayBand.group);
  roomInterior.addChild(trayGroup);

  // --- Layer 4: uvRevealLayer (Hidden UV Clues + Quarter-Res UV Glow) ---
  const uvRevealLayer = new PIXI.Container();
  uvRevealLayer.visible = false;

  // Neck bruise UV hotspot at world (195, 318) -> matches phase1-sandbox.json
  const neckBruise = new PIXI.Graphics();
  neckBruise
    .ellipse(195, 318, 22, 11)
    .fill({ color: PALETTE.uvMark, alpha: 0.65 })
    .ellipse(193, 317, 13, 6)
    .fill({ color: PALETTE.uvMarkCore, alpha: 0.85 });
  // Subtle fingerprint streaks
  neckBruise
    .circle(182, 318, 4.5).fill({ color: PALETTE.uvMarkCore, alpha: 0.72 })
    .circle(208, 319, 4.2).fill({ color: PALETTE.uvMarkCore, alpha: 0.72 });
  neckBruise.blendMode = "add";
  uvRevealLayer.addChild(neckBruise);
  cameraWorld.addChild(uvRevealLayer);

  // Quarter-res UV glow overlay on stage
  const uvGlowRig = createUvGlowRig(PIXI, SCENE_W, SCENE_H);
  app.stage.addChild(uvGlowRig.container);

  // --- Layer 5: frontCamLayer (Doctor Selfie View + Morgue Background, Pre-uploaded) ---
  const frontCamLayer = new PIXI.Container();
  frontCamLayer.visible = false;

  const frontBg = new PIXI.Graphics();
  frontBg.rect(0, 0, SCENE_W, SCENE_H).fill({ color: 0x162124 });
  // Blurred-feel flat cooler doors behind doctor
  for (let i = 0; i < 3; i++) {
    frontBg.roundRect(22 + i * 118, 96, 104, 150, 8).fill({ color: 0x203033 });
  }
  // Distant bed silhouette behind doctor
  frontBg.roundRect(40, 490, 310, 62, 12).fill({ color: 0x2d3f42 });

  // Doctor paper-cut silhouette (foreground)
  const docShoulders = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(78, 468, 234, 340, 46),
    fillColor: PALETTE.doctorCoat,
    shadowOffsetX: 6,
    shadowOffsetY: 8,
    shadowAlpha: 0.35,
  });
  const docHead = createPaperCutPart(PIXI, {
    drawShape: (g) => g.ellipse(SCENE_W / 2, 348, 66, 82),
    fillColor: 0xd4cbc2,
    shadowOffsetX: 5,
    shadowOffsetY: 7,
    shadowAlpha: 0.34,
  });
  const docMask = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(SCENE_W / 2 - 48, 356, 96, 56, 16),
    fillColor: PALETTE.doctorMask,
    shadowOffsetX: 2,
    shadowOffsetY: 4,
    shadowAlpha: 0.25,
    edgeWidth: 1.2,
  });
  const docEyes = new PIXI.Graphics();
  docEyes
    .ellipse(SCENE_W / 2 - 22, 330, 7, 4).fill({ color: 0x1c2529 })
    .ellipse(SCENE_W / 2 + 22, 330, 7, 4).fill({ color: 0x1c2529 });
  frontCamLayer.addChild(frontBg, docShoulders.group, docHead.group, docMask.group, docEyes);
  app.stage.addChild(frontCamLayer);

  // Pre-upload frontCamLayer to GPU if prepare plugin exists (prevents hitch on first toggle)
  try {
    if (app.renderer?.prepare?.upload) {
      await app.renderer.prepare.upload(frontCamLayer);
    }
  } catch {
    // non-fatal fallback
  }

  // --- Layer 6: fgCutoutFrame (Shadow-Box Vignette Frame) ---
  const fgCutoutFrame = new PIXI.Graphics();
  fgCutoutFrame
    .rect(0, 0, SCENE_W, 18).fill({ color: 0x0a0e12, alpha: 0.5 })
    .rect(0, SCENE_H - 18, SCENE_W, 18).fill({ color: 0x0a0e12, alpha: 0.5 })
    .rect(0, 0, 10, SCENE_H).fill({ color: 0x0a0e12, alpha: 0.35 })
    .rect(SCENE_W - 10, 0, 10, SCENE_H).fill({ color: 0x0a0e12, alpha: 0.35 });
  fgCutoutFrame.eventMode = "none";
  app.stage.addChild(fgCutoutFrame);

  // --- Layer 7: paperOverlay (Cold-Press Watercolor Paper Grain) ---
  const paperOverlay = createPaperOverlay(PIXI, SCENE_W, SCENE_H, 0.16);
  app.stage.addChild(paperOverlay.sprite);

  // --- Camera Rig & Animation State ---
  const rig = {
    mode: "PHOTO",
    zoom: "1x",
    facing: "back",
    targetScale: 1.0,
    currentScale: 1.0,
    targetPan: { x: 0, y: 0 },
    currentPan: { x: 0, y: 0 },
    focusPoint: { x: 0.5, y: 0.5 },
    corpseFlipped: false,
    trayOpen: false,
    trayX: SCENE_W + 90,
    trayVel: 0,
    flipScaleX: 1,
    flipVel: 0,
    elapsed: 0,
  };

  let fpsFrames = 0;
  let fpsTimer = 0;
  let measuredFps = 30;

  app.ticker.add((ticker) => {
    // Clamp delta time to prevent jumps after tab switch
    const dt = Math.min(ticker.deltaMS / 1000, 0.1);
    rig.elapsed += dt;

    // Smooth camera scale & pan lerp
    const lerpK = Math.min(1, dt * 10);
    rig.currentScale += (rig.targetScale - rig.currentScale) * lerpK;
    rig.currentPan.x += (rig.targetPan.x - rig.currentPan.x) * lerpK;
    rig.currentPan.y += (rig.targetPan.y - rig.currentPan.y) * lerpK;

    cameraWorld.scale.set(rig.currentScale);
    cameraWorld.position.set(SCENE_W / 2 + rig.currentPan.x, SCENE_H / 2 + rig.currentPan.y);
    paperOverlay.setZoomCompensation(rig.currentScale);

    // Subtle overhead fluorescent 2 AM breath
    lampBeam.alpha = 0.075 + Math.sin(rig.elapsed * 2.4) * 0.012;

    // Tray spring pop-in
    const trayTargetX = rig.trayOpen ? SCENE_W - 76 : SCENE_W + 90;
    const trayStep = stepSpring(rig.trayX, trayTargetX, rig.trayVel, 160, 16, dt);
    rig.trayX = trayStep.value;
    rig.trayVel = trayStep.velocity;
    trayGroup.position.x = rig.trayX;

    // Corpse paper-flip spring squash
    const flipStep = stepSpring(rig.flipScaleX, 1, rig.flipVel, 220, 18, dt);
    rig.flipScaleX = flipStep.value;
    rig.flipVel = flipStep.velocity;
    corpseRoot.scale.x = Math.max(0.15, rig.flipScaleX);

    // UV spotlight follows focus point
    if (uvGlowRig.container.visible) {
      uvGlowRig.setSpotPosition(rig.focusPoint.x * SCENE_W, rig.focusPoint.y * SCENE_H);
    }

    // FPS measurement (report every 500ms)
    fpsFrames += 1;
    fpsTimer += ticker.deltaMS;
    if (fpsTimer >= 500) {
      measuredFps = Math.min(30, Math.round((fpsFrames * 1000) / fpsTimer));
      fpsFrames = 0;
      fpsTimer = 0;
      onFpsUpdate({
        fps: measuredFps,
        rendererType,
      });
    }
  });

  function syncSceneVisibility() {
    const isFront = rig.facing === "front";
    frontCamLayer.visible = isFront;
    cameraWorld.visible = !isFront;

    const isUV = rig.mode === "UV" && !isFront;
    uvRevealLayer.visible = isUV && !rig.corpseFlipped;
    uvGlowRig.setActive(isUV);

    corpseFront.visible = !rig.corpseFlipped;
    corpseBack.visible = rig.corpseFlipped;
  }

  function setCameraState({ mode, zoom, facing, pan, focusPoint } = {}) {
    if (mode !== undefined) rig.mode = mode;
    if (zoom !== undefined) {
      rig.zoom = zoom;
      rig.targetScale = getZoomScale(zoom);
      rig.targetPan = clampPan(rig.targetPan, zoom);
    }
    if (facing !== undefined) {
      rig.facing = facing;
      if (facing === "front") {
        rig.targetPan = { x: 0, y: 0 };
        rig.focusPoint = { x: 0.5, y: 0.5 };
      }
    }
    if (pan !== undefined) {
      rig.targetPan = clampPan(pan, rig.zoom);
    }
    if (focusPoint !== undefined) {
      rig.focusPoint = clampFocusPoint(focusPoint);
    }
    syncSceneVisibility();
  }

  function setCorpseFlipped(flipped) {
    if (rig.corpseFlipped !== Boolean(flipped)) {
      rig.corpseFlipped = Boolean(flipped);
      rig.flipScaleX = 0.2;
      rig.flipVel = 0;
      syncSceneVisibility();
    }
  }

  function setTrayOpen(open) {
    rig.trayOpen = Boolean(open);
  }

  /**
   * Lightweight 160x214 thumbnail renderer (Canvas 2D vector recreation from PhotoRecord).
   * Zero GPU RenderTexture allocation — safe for long Gallery / Chat lists.
   */
  function renderThumbnailCanvas(photoRecord, width = 160, height = 214) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const ctx = c.getContext("2d");

    const isFront = photoRecord.facing === "front";
    const isUV = photoRecord.mode === "UV" && !isFront;

    // Background
    ctx.fillStyle = isUV ? "#1d1236" : "#1a272a";
    ctx.fillRect(0, 0, width, height);

    if (isFront) {
      // Doctor silhouette thumbnail
      ctx.fillStyle = "#26373a";
      ctx.fillRect(14, 18, 40, 56);
      ctx.fillRect(60, 18, 40, 56);
      ctx.fillRect(106, 18, 40, 56);

      ctx.fillStyle = "#cfd9d6";
      ctx.beginPath();
      ctx.roundRect(30, 126, 100, 96, 20);
      ctx.fill();

      ctx.fillStyle = "#d4cbc2";
      ctx.beginPath();
      ctx.ellipse(80, 92, 26, 32, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#8db2b5";
      ctx.beginPath();
      ctx.roundRect(60, 94, 40, 24, 6);
      ctx.fill();
    } else {
      const scale = getZoomScale(photoRecord.zoom);
      const sx = width / SCENE_W;
      const sy = height / SCENE_H;

      ctx.save();
      ctx.translate(width / 2 + (photoRecord.pan?.x || 0) * sx, height / 2 + (photoRecord.pan?.y || 0) * sy);
      ctx.scale(scale, scale);
      ctx.translate(-width / 2, -height / 2);

      // Table
      ctx.fillStyle = isUV ? "#362c59" : "#6f8387";
      ctx.beginPath();
      ctx.roundRect(54 * sx, 210 * sy, 282 * sx, 480 * sy, 8);
      ctx.fill();
      ctx.strokeStyle = "#efebe0";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Corpse silhouette
      ctx.fillStyle = photoRecord.corpseFlipped ? "#252f35" : "#c2cbc6";
      ctx.beginPath();
      ctx.ellipse(195 * sx, 272 * sy, 34 * sx, 42 * sy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#d9dfd9";
      ctx.beginPath();
      ctx.roundRect(111 * sx, 388 * sy, 168 * sx, 220 * sy, 6);
      ctx.fill();

      // Neck bruise in UV front
      if (isUV && !photoRecord.corpseFlipped) {
        const g = ctx.createRadialGradient(195 * sx, 318 * sy, 2, 195 * sx, 318 * sy, 36);
        g.addColorStop(0, "rgba(227, 198, 255, 0.95)");
        g.addColorStop(0.5, "rgba(123, 63, 228, 0.5)");
        g.addColorStop(1, "rgba(123, 63, 228, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(195 * sx, 318 * sy, 36, 0, Math.PI * 2);
        ctx.fill();
      }

      // Back mark when flipped
      if (photoRecord.corpseFlipped) {
        ctx.strokeStyle = isUV ? "#b980ff" : "#4b3b4e";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(195 * sx, 412 * sy, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle focus reticle mark
    const fx = (photoRecord.focusPoint?.x ?? 0.5) * width;
    const fy = (photoRecord.focusPoint?.y ?? 0.5) * height;
    ctx.strokeStyle = "rgba(255, 214, 10, 0.65)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(fx - 12, fy - 12, 24, 24);

    return c;
  }

  /**
   * Render a full-resolution photo on demand using a temporary PixiJS RenderTexture,
   * export it to a data URL, and immediately call renderTexture.destroy(true) to keep VRAM clean.
   */
  function captureFullPreview(photoRecord) {
    // Save live rig state
    const prev = {
      mode: rig.mode,
      zoom: rig.zoom,
      facing: rig.facing,
      pan: { ...rig.currentPan },
      targetPan: { ...rig.targetPan },
      scale: rig.currentScale,
      targetScale: rig.targetScale,
      focusPoint: { ...rig.focusPoint },
      corpseFlipped: rig.corpseFlipped,
    };

    // Temporarily apply PhotoRecord state
    rig.mode = photoRecord.mode;
    rig.zoom = photoRecord.zoom;
    rig.facing = photoRecord.facing;
    rig.corpseFlipped = Boolean(photoRecord.corpseFlipped);
    rig.focusPoint = clampFocusPoint(photoRecord.focusPoint);
    const scale = getZoomScale(photoRecord.zoom);
    const pan = clampPan(photoRecord.pan, photoRecord.zoom);
    cameraWorld.scale.set(scale);
    cameraWorld.position.set(SCENE_W / 2 + pan.x, SCENE_H / 2 + pan.y);
    paperOverlay.setZoomCompensation(scale);
    syncSceneVisibility();
    if (uvGlowRig.container.visible) {
      uvGlowRig.setSpotPosition(rig.focusPoint.x * SCENE_W, rig.focusPoint.y * SCENE_H);
    }

    let rt = null;
    let dataUrl = null;
    try {
      rt = PIXI.RenderTexture.create({
        width: SCENE_W,
        height: SCENE_H,
        resolution: 1,
      });
      app.renderer.render({ container: app.stage, target: rt });
      const extracted = app.renderer.extract.canvas(rt);
      dataUrl = extracted.toDataURL("image/jpeg", 0.86);
      extracted.width = 0;
      extracted.height = 0;
    } catch {
      // Fallback to high-res 2D canvas if GPU extract unavailable
      const fallback = renderThumbnailCanvas(photoRecord, SCENE_W, SCENE_H);
      dataUrl = fallback.toDataURL("image/jpeg", 0.86);
      fallback.width = 0;
      fallback.height = 0;
    } finally {
      if (rt) {
        rt.destroy(true);
      }
      // Restore live rig state immediately
      rig.mode = prev.mode;
      rig.zoom = prev.zoom;
      rig.facing = prev.facing;
      rig.corpseFlipped = prev.corpseFlipped;
      rig.focusPoint = prev.focusPoint;
      rig.currentPan = prev.pan;
      rig.targetPan = prev.targetPan;
      rig.currentScale = prev.scale;
      rig.targetScale = prev.targetScale;
      cameraWorld.scale.set(prev.scale);
      cameraWorld.position.set(SCENE_W / 2 + prev.pan.x, SCENE_H / 2 + prev.pan.y);
      paperOverlay.setZoomCompensation(prev.scale);
      syncSceneVisibility();
    }

    return {
      dataUrl,
      worldPoint: focusPointToWorld({
        focusPoint: photoRecord.focusPoint,
        pan: photoRecord.pan,
        zoom: photoRecord.zoom,
      }),
      destroy() {
        dataUrl = null;
      },
    };
  }

  return {
    app,
    rendererType,
    getRig: () => ({
      mode: rig.mode,
      zoom: rig.zoom,
      facing: rig.facing,
      pan: { ...rig.targetPan },
      focusPoint: { ...rig.focusPoint },
      corpseFlipped: rig.corpseFlipped,
    }),
    setCameraState,
    setCorpseFlipped,
    setTrayOpen,
    renderThumbnailCanvas,
    captureFullPreview,
    destroy() {
      document.removeEventListener("visibilitychange", handleVisibility);
      app.canvas.removeEventListener("webglcontextlost", handleWebglLost);
      wallWashTex.destroy(true);
      paperOverlay.destroy();
      uvGlowRig.destroy();
      app.destroy(true, { children: true, texture: true });
    },
  };
}