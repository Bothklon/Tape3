/**
 * Tape3 PixiJS v8 Scene Engine (30 FPS, WebGPU-First + WebGL2 Auto-Fallback).
 * Cute-Uncanny Paper-Cut (70% Tape1 DNA / 30% Cold Morgue Tape3) + Camera Rig + UV Reveal + Front Cam.
 * Zero BlurFilter / DropShadowFilter — all shadows are layered offset paper shapes.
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
import {
  createCutoutUvOverlay,
  createParallaxRig,
  createPendulumSpring,
  createPerspectiveFlipController,
  createPrebakedDofLayer,
} from "./fx/paper-25d.js";

const SCENE_W = DEFAULT_SCENE_SIZE.width;
const SCENE_H = DEFAULT_SCENE_SIZE.height;

// 70% Tape1 Cute-Uncanny Paper-Cut Ink/Paper + 30% Cold 2 AM State Hospital Morgue Palette
const PALETTE = {
  bgDeep: 0x0d151a,
  wallBase: 0x18272c,
  wallTileLine: 0x263b40,
  coolerDoor: 0x22343a,
  coolerRecess: 0x172429,
  coolerHandle: 0x8ea6a4,
  tableSteel: 0x6c8085,
  tableDrain: 0x46585d,
  tableEdge: 0x9bb2b5,
  sheetCloth: 0xd8ded8,
  sheetFold: 0x8f9fa0,
  // Tape1 dark sepia-brown ink & paper shadow
  ink: 0x261d1b,
  paperShadow: 0x161b33,
  paperRim: 0xefebe0,
  // Ruled paper tags (Tape1 notebook/card DNA)
  tagCream: 0xf4eedb,
  tagRule: 0xb9c5c4,
  tagRed: 0xc8463c,
  tagOchre: 0xd9b24c,
  tagTeal: 0x4d8e9c,
  // Corpse cold pale gray-lavender skin
  skinBase: 0xc3cbc7,
  skinLight: 0xd5ddd9,
  skinShade: 0x9ba5a6,
  skinDeep: 0x6d7284,
  skinLid: 0x969aa8,
  skinLip: 0x897f8b,
  skinNail: 0x8b88a0,
  hairBase: 0x232026,
  hairLight: 0x3b3640,
  // UV & Back forensic clues
  uvMark: 0x7b3fe4,
  uvMarkMid: 0xb980ff,
  uvMarkCore: 0xefe0ff,
  backMark: 0x49354d,
  trayMetal: 0x7d9196,
  // Front Cam Doctor (Tape1 warm-tired skin + clinical coat/mask)
  docSkinBase: 0xdcc4b0,
  docSkinLight: 0xebd8c7,
  docSkinShade: 0xbc9f89,
  docSkinDeep: 0x876758,
  docHair: 0x2a201d,
  docHairLight: 0x4a3832,
  docIris: 0x5c3e2c,
  doctorCoat: 0xd2dcd8,
  doctorScrub: 0x456b72,
  doctorMask: 0x8db2b5,
  doctorMaskShade: 0x6c9094,
};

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
  baseGrad.addColorStop(0, "#17272e");
  baseGrad.addColorStop(0.42, "#152329");
  baseGrad.addColorStop(0.43, "#111b20");
  baseGrad.addColorStop(1, "#0b1216");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  const blooms = [
    { x: width * 0.5, y: height * 0.14, r: width * 0.65, color: "rgba(128, 182, 178, 0.15)" },
    { x: width * 0.16, y: height * 0.34, r: width * 0.44, color: "rgba(14, 22, 38, 0.28)" },
    { x: width * 0.86, y: height * 0.32, r: width * 0.46, color: "rgba(14, 22, 38, 0.26)" },
    { x: width * 0.5, y: height * 0.72, r: width * 0.7, color: "rgba(10, 16, 28, 0.32)" },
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

/**
 * Tape1-style ruled-line cream paper tag with colored left stripe and crisp label.
 */
function createRuledPaperTag(PIXI, { x, y, w, h, stripeColor, label, rotation = 0 }) {
  const g = new PIXI.Container();
  g.position.set(x, y);
  g.rotation = rotation;

  const card = new PIXI.Graphics();
  // Offset paper shadow
  card.roundRect(2, 3, w, h, 3).fill({ color: PALETTE.paperShadow, alpha: 0.34 });
  // Cream paper body + dark sepia outline
  card.roundRect(0, 0, w, h, 3)
    .fill({ color: PALETTE.tagCream })
    .stroke({ color: PALETTE.ink, width: 1.2, alpha: 0.85 });
  // Colored left index stripe (Tape1 notebook DNA)
  card.roundRect(0, 0, Math.max(4, Math.round(w * 0.14)), h, 2).fill({ color: stripeColor });
  // Ruled lines
  for (let ly = 7; ly < h - 3; ly += 6) {
    card.moveTo(Math.max(6, Math.round(w * 0.18)), ly)
      .lineTo(w - 4, ly)
      .stroke({ color: PALETTE.tagRule, width: 1, alpha: 0.65 });
  }
  g.addChild(card);

  if (label) {
    const txt = new PIXI.Text({
      text: label,
      style: {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: Math.max(10, Math.min(13, Math.round(h * 0.54))),
        fontWeight: "700",
        fill: PALETTE.ink,
      },
    });
    txt.anchor.set(0.5);
    txt.position.set(Math.round(w * 0.57), Math.round(h * 0.52));
    g.addChild(txt);
  }
  return g;
}

/**
 * Draw a Tape1-style pointed paper hair lock with shadow.
 */
function drawHairLock(g, x0, y0, cx1, cy1, x1, y1, cx2, cy2, fillColor) {
  g.moveTo(x0 + 2, y0 + 3)
    .quadraticCurveTo(cx1 + 2, cy1 + 3, x1 + 2, y1 + 3)
    .quadraticCurveTo(cx2 + 2, cy2 + 3, x0 + 2, y0 + 3)
    .fill({ color: PALETTE.paperShadow, alpha: 0.24 });

  g.moveTo(x0, y0)
    .quadraticCurveTo(cx1, cy1, x1, y1)
    .quadraticCurveTo(cx2, cy2, x0, y0)
    .fill({ color: fillColor })
    .stroke({ color: PALETTE.ink, width: 1.4, alpha: 0.9 });
}

/**
 * Draw a Cute-Uncanny Paper-Cut hand with 5 distinct fingers, knuckle creases, and pale nails.
 * side = -1 (left of viewer) or +1 (right of viewer).
 */
function createPaperHand(PIXI, side = 1) {
  const hand = new PIXI.Container();
  const s = side;

  // Offset shadow
  const sh = new PIXI.Graphics();
  sh.roundRect(-10, -14, 20, 32, 8).fill({ color: PALETTE.paperShadow, alpha: 0.3 });
  sh.position.set(3, 5);
  hand.addChild(sh);

  const g = new PIXI.Graphics();
  // Forearm cuff peeking out from under sheet
  g.roundRect(-10, -34, 20, 26, 7)
    .fill({ color: PALETTE.skinShade })
    .stroke({ color: PALETTE.ink, width: 1.6 });

  // Palm
  g.roundRect(-11, -12, 22, 24, 9)
    .fill({ color: PALETTE.skinBase })
    .stroke({ color: PALETTE.ink, width: 1.6 });
  // Palm crease
  g.moveTo(-6, -2).quadraticCurveTo(0, 2, 6, -1).stroke({ color: PALETTE.skinDeep, width: 1.1, alpha: 0.65 });

  // Thumb + 4 fingers with knuckle creases and cyanotic nails
  const fingers = [
    { x: -s * 11, y: -3, w: 6, h: 15, rot: -s * 0.25 },
    { x: -s * 6, y: 10, w: 5.5, h: 17, rot: 0 },
    { x: -s * 0.5, y: 11, w: 5.8, h: 19, rot: 0 },
    { x: s * 5, y: 10, w: 5.4, h: 17, rot: 0 },
    { x: s * 10, y: 8, w: 4.8, h: 13, rot: 0 },
  ];
  for (const f of fingers) {
    g.roundRect(f.x - f.w / 2, f.y, f.w, f.h, f.w / 2)
      .fill({ color: PALETTE.skinBase })
      .stroke({ color: PALETTE.ink, width: 1.35 });
    // Two Micro-Uncanny knuckle crease lines per finger (Tape1 signature)
    g.moveTo(f.x - f.w * 0.34, f.y + f.h * 0.34)
      .lineTo(f.x + f.w * 0.34, f.y + f.h * 0.34)
      .moveTo(f.x - f.w * 0.32, f.y + f.h * 0.62)
      .lineTo(f.x + f.w * 0.32, f.y + f.h * 0.62)
      .stroke({ color: PALETTE.skinDeep, width: 1, alpha: 0.75 });
    // Pale-violet fingernail tip
    g.roundRect(f.x - f.w * 0.3, f.y + f.h - 4.2, f.w * 0.6, 3.2, 1.4)
      .fill({ color: PALETTE.skinNail, alpha: 0.85 });
  }

  hand.addChild(g);
  return hand;
}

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

  // Optional 2x Baked Watercolor Paper-Cut module (src/engine/art/morgue-baker.js)
  let bakedArt = null;
  try {
    const bakerMod = await import("./art/morgue-baker.js");
    const bakerFn = bakerMod?.bakeMorgueAssets || bakerMod?.createMorgueBakedAssets || bakerMod?.default;
    if (typeof bakerFn === "function") {
      bakedArt = await bakerFn(PIXI, { width: SCENE_W, height: SCENE_H });
    }
  } catch {
    bakedArt = null;
  }

  // Root world container (transformed by camera zoom & pan)
  const cameraWorld = new PIXI.Container();
  cameraWorld.pivot.set(SCENE_W / 2, SCENE_H / 2);
  cameraWorld.position.set(SCENE_W / 2, SCENE_H / 2);
  app.stage.addChild(cameraWorld);

  // --- Layer 0: bgDeep ---
  const bgDeep = new PIXI.Graphics();
  bgDeep.rect(-120, -120, SCENE_W + 240, SCENE_H + 240).fill({ color: PALETTE.bgDeep });
  cameraWorld.addChild(bgDeep);

  // --- Layer 1: walls (Static Morgue Shadow-Box Architecture, baked with cacheAsTexture) ---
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

  walls.addChild(wallWashSprite, wallBg);

  // Morgue cooler drawers 01-03 on upper wall with Tape1 ruled-line paper tags
  const coolerMeta = [
    { num: "01", stripe: PALETTE.tagTeal },
    { num: "02", stripe: PALETTE.tagOchre },
    { num: "03", stripe: PALETTE.tagRed },
  ];
  for (let i = 0; i < 3; i++) {
    const dx = 24 + i * 118;
    const dy = 72;
    const door = createPaperCutPart(PIXI, {
      drawShape: (g) => g.roundRect(dx, dy, 106, 76, 6),
      fillColor: PALETTE.coolerDoor,
      shadowOffsetX: 3,
      shadowOffsetY: 6,
      shadowAlpha: 0.36,
      edgeWidth: 1.4,
      edgeColor: PALETTE.ink,
    });
    walls.addChild(door.group);

    // Inner recessed metal panel + cold rim highlight + handle
    const panel = new PIXI.Graphics();
    panel.roundRect(dx + 6, dy + 6, 94, 64, 4)
      .stroke({ color: PALETTE.paperRim, width: 1, alpha: 0.22 })
      .roundRect(dx + 34, dy + 54, 38, 6, 3)
      .fill({ color: PALETTE.coolerHandle, alpha: 0.9 })
      .stroke({ color: PALETTE.ink, width: 1, alpha: 0.7 });
    walls.addChild(panel);

    // Tape1-style ruled paper label (01, 02, 03)
    const tag = createRuledPaperTag(PIXI, {
      x: dx + 12,
      y: dy + 14,
      w: 44,
      h: 22,
      stripeColor: coolerMeta[i].stripe,
      label: coolerMeta[i].num,
      rotation: (i - 1) * 0.025,
    });
    walls.addChild(tag);
  }

  // Subtle floor seam line
  const floor = new PIXI.Graphics();
  floor.moveTo(0, 340).lineTo(SCENE_W, 340).stroke({ color: 0x090f13, width: 2.5, alpha: 0.75 });
  walls.addChild(floor);

  if (typeof walls.cacheAsTexture === "function") {
    walls.cacheAsTexture(true);
  }
  walls.isRenderGroup = true;
  cameraWorld.addChild(walls);

  // Pre-baked 1/4-res Depth-of-Field backdrop (fades in smoothly at 2x macro zoom, zero BlurFilter)
  const dofLayer = createPrebakedDofLayer(PIXI, {
    width: SCENE_W,
    height: SCENE_H,
    sourceCanvas: bakedArt?.dofCanvas || null,
  });
  cameraWorld.addChild(dofLayer.sprite);

  // --- Layer 2: backlightGlow (Cold 2 AM Overhead Fluorescent Tube) ---
  const backlightGlow = new PIXI.Container();
  const lampBeam = new PIXI.Graphics();
  lampBeam.poly([96, 16, 294, 16, 362, 580, 28, 580]).fill({ color: 0xa6d6d0, alpha: 0.085 });
  const lampFixture = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(112, 10, 166, 14, 5),
    fillColor: 0xdff5f1,
    shadowOffsetX: 0,
    shadowOffsetY: 5,
    shadowAlpha: 0.3,
    edgeWidth: 1.4,
    edgeColor: PALETTE.ink,
  });
  backlightGlow.addChild(lampBeam, lampFixture.group);
  cameraWorld.addChild(backlightGlow);

  // --- Layer 3: roomInterior (Stainless Autopsy Table + Cute-Uncanny Paper-Cut Corpse + Tray) ---
  const roomInterior = new PIXI.Container();
  roomInterior.isRenderGroup = true;
  cameraWorld.addChild(roomInterior);

  // Stainless steel autopsy table with drainage channel rim
  const table = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(50, 206, 290, 488, 18),
    fillColor: PALETTE.tableSteel,
    shadowOffsetX: 6,
    shadowOffsetY: 11,
    shadowAlpha: 0.38,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });
  const tableRim = new PIXI.Graphics();
  tableRim
    // Outer warm paper cut rim
    .roundRect(52, 208, 286, 484, 17).stroke({ color: PALETTE.paperRim, width: 1.2, alpha: 0.48 })
    // Recessed drainage channel
    .roundRect(62, 218, 266, 464, 12).stroke({ color: PALETTE.tableDrain, width: 4, alpha: 0.72 })
    .roundRect(66, 222, 258, 456, 10).stroke({ color: PALETTE.tableEdge, width: 1.5, alpha: 0.65 })
    // Drain hole at foot of table
    .circle(SCENE_W / 2, 658, 8).fill({ color: PALETTE.tableDrain }).stroke({ color: PALETTE.ink, width: 1.2 })
    // Subtle cold-steel diagonal sheen
    .poly([70, 226, 184, 226, 70, 368]).fill({ color: 0xe2f2ef, alpha: 0.08 });
  roomInterior.addChild(table.group, tableRim);

  // Tape1 ruled-line Case Tag (#03) clipped to lower-right corner of autopsy table (top-pivoted pendulum)
  const caseTag = createRuledPaperTag(PIXI, {
    x: 252,
    y: 626,
    w: 64,
    h: 30,
    stripeColor: PALETTE.tagRed,
    label: "#03",
    rotation: -0.08,
  });
  const caseTagSpring = createPendulumSpring({ baseRotation: -0.08, stiffness: 88, damping: 5.5 });
  roomInterior.addChild(caseTag);

  // Corpse container (front & back groups, flip spring)
  // World anchor at (195, 430): neck_bruise is at world (195, 318) -> local (0, -112)
  // back_mark is at world (195, 412) -> local (0, -18)
  const corpseRoot = new PIXI.Container();
  corpseRoot.position.set(SCENE_W / 2, 430);
  roomInterior.addChild(corpseRoot);

  // === CORPSE FRONT (Cute-Uncanny Paper-Cut, Face Up) ===
  const corpseFront = new PIXI.Container();

  // Back hair silhouette behind head
  const backHairF = createPaperCutPart(PIXI, {
    drawShape: (g) => {
      g.ellipse(0, -162, 48, 52);
      g.roundRect(-48, -162, 96, 48, 18);
    },
    fillColor: PALETTE.hairBase,
    shadowOffsetX: 4,
    shadowOffsetY: 7,
    shadowAlpha: 0.34,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });

  // Shoulders & upper chest
  const shouldersFront = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-78, -98, 156, 78, 30),
    fillColor: PALETTE.skinBase,
    shadowOffsetX: 4,
    shadowOffsetY: 7,
    shadowAlpha: 0.32,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });
  const clavicleDetail = new PIXI.Graphics();
  clavicleDetail
    .moveTo(-48, -76).quadraticCurveTo(-18, -68, -6, -78)
    .moveTo(48, -76).quadraticCurveTo(18, -68, 6, -78)
    .stroke({ color: PALETTE.skinDeep, width: 1.5, alpha: 0.55 });

  // Neck (centered on world y=318 -> local y=-112)
  const neckFront = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-18, -128, 36, 36, 9),
    fillColor: PALETTE.skinShade,
    shadowOffsetX: 3,
    shadowOffsetY: 4,
    shadowAlpha: 0.28,
    edgeWidth: 1.6,
    edgeColor: PALETTE.ink,
  });
  const neckShadow = new PIXI.Graphics();
  // Cast shadow from chin + subtle tendon lines
  neckShadow
    .ellipse(0, -124, 17, 9).fill({ color: PALETTE.skinDeep, alpha: 0.48 })
    .moveTo(-9, -114).lineTo(-12, -96)
    .moveTo(9, -114).lineTo(12, -96)
    .stroke({ color: PALETTE.skinDeep, width: 1.2, alpha: 0.42 });

  // Ears (Tape1 expressive rounded ears with inner fold)
  const earsFront = new PIXI.Graphics();
  for (const s of [-1, 1]) {
    earsFront
      .ellipse(s * 38, -158, 9, 13)
      .fill({ color: PALETTE.skinBase })
      .stroke({ color: PALETTE.ink, width: 1.6 })
      .ellipse(s * 37, -157, 4.5, 7)
      .fill({ color: PALETTE.skinShade, alpha: 0.85 })
      .moveTo(s * 35, -161).quadraticCurveTo(s * 40, -157, s * 35, -153)
      .stroke({ color: PALETTE.skinDeep, width: 1.2, alpha: 0.7 });
  }

  // Head (Tape1 soft-jaw oval with layered paper-cut shading)
  const headFront = createPaperCutPart(PIXI, {
    drawShape: (g) => g.ellipse(0, -160, 38, 46),
    fillColor: PALETTE.skinBase,
    shadowOffsetX: 4,
    shadowOffsetY: 6,
    shadowAlpha: 0.34,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });

  // Layered face shading, closed Micro-Uncanny eyelids, nose & dry lips
  const faceDetail = new PIXI.Graphics();
  // Soft cheek/jaw paper plane shadow (right & lower chin)
  faceDetail
    .ellipse(14, -154, 22, 34).fill({ color: PALETTE.skinShade, alpha: 0.35 })
    .ellipse(-10, -172, 16, 18).fill({ color: PALETTE.skinLight, alpha: 0.42 });

  // Eyes: sockets, under-eye bags, closed bruised eyelids, dark ink lashes (no catchlight)
  for (const s of [-1, 1]) {
    const ex = s * 15;
    const ey = -162;
    // Socket shadow
    faceDetail.ellipse(ex, ey + 1, 11.5, 7.5).fill({ color: PALETTE.skinShade, alpha: 0.65 });
    // Closed eyelid
    faceDetail.ellipse(ex, ey, 10.5, 6.2).fill({ color: PALETTE.skinLid });
    // Dark ink closed lash line with outer flick
    faceDetail
      .moveTo(ex - s * 10, ey + 1)
      .quadraticCurveTo(ex, ey + 5.5, ex + s * 10.5, ey + 0.5)
      .stroke({ color: PALETTE.ink, width: 2.1 })
      .moveTo(ex + s * 9.5, ey + 0.5).lineTo(ex + s * 13, ey + 2.5)
      .stroke({ color: PALETTE.ink, width: 1.5 });
    // Under-eye crease & brow
    faceDetail
      .moveTo(ex - s * 7.5, ey + 9).quadraticCurveTo(ex, ey + 11.5, ex + s * 7.5, ey + 8.5)
      .stroke({ color: PALETTE.skinDeep, width: 1.2, alpha: 0.68 })
      .moveTo(ex - s * 10, ey - 10).quadraticCurveTo(ex, ey - 13, ex + s * 9.5, ey - 9.5)
      .stroke({ color: PALETTE.hairBase, width: 2.2, alpha: 0.85 });
  }

  // Tape1-style layered nose (highlight bridge + shadow base)
  faceDetail
    .poly([-2, -162, 2, -162, 3.5, -145, -3.5, -145]).fill({ color: PALETTE.skinLight, alpha: 0.72 })
    .moveTo(-6, -144).quadraticCurveTo(0, -140, 6, -144)
    .stroke({ color: PALETTE.skinDeep, width: 1.6, alpha: 0.85 });

  // Pale parted dry lips
  faceDetail
    .moveTo(-10, -132).quadraticCurveTo(0, -135, 10, -132)
    .quadraticCurveTo(0, -127, -10, -132)
    .fill({ color: PALETTE.skinLip, alpha: 0.8 })
    .moveTo(-9, -132).lineTo(9, -132)
    .stroke({ color: PALETTE.ink, width: 1.3, alpha: 0.85 });

  // Layered Tape1 hair bangs on forehead
  const bangsFront = new PIXI.Graphics();
  drawHairLock(bangsFront, -36, -172, -32, -198, -16, -206, -24, -184, PALETTE.hairBase);
  drawHairLock(bangsFront, -26, -204, -22, -184, -12, -172, -10, -192, PALETTE.hairBase);
  drawHairLock(bangsFront, -12, -208, -8, -184, 0, -170, 6, -190, PALETTE.hairBase);
  drawHairLock(bangsFront, 4, -208, 12, -184, 16, -171, 18, -194, PALETTE.hairBase);
  drawHairLock(bangsFront, 18, -205, 32, -192, 37, -172, 26, -184, PALETTE.hairBase);
  // Subtle hair sheen highlight
  bangsFront
    .moveTo(-18, -194).quadraticCurveTo(0, -200, 18, -194)
    .stroke({ color: PALETTE.hairLight, width: 2.5, alpha: 0.55 });

  // Left & Right Paper-Cut Hands resting alongside the paper sheet
  const handLeft = createPaperHand(PIXI, -1);
  handLeft.position.set(-96, 12);
  handLeft.rotation = 0.08;
  const handRight = createPaperHand(PIXI, 1);
  handRight.position.set(96, 12);
  handRight.rotation = -0.08;

  // Cold Paper Sheet covering chest down
  const sheetFront = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-84, -44, 168, 258, 16),
    fillColor: PALETTE.sheetCloth,
    shadowOffsetX: 5,
    shadowOffsetY: 9,
    shadowAlpha: 0.36,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });
  const sheetFolds = new PIXI.Graphics();
  sheetFolds
    // Warm paper-cut top rim
    .roundRect(-82, -42, 164, 254, 14).stroke({ color: PALETTE.paperRim, width: 1.2, alpha: 0.7 })
    // Top hem stitch line
    .moveTo(-76, -32).lineTo(76, -32).stroke({ color: PALETTE.sheetFold, width: 1.2, alpha: 0.55 })
    // Hand-drawn cloth drape creases
    .moveTo(-66, 14).quadraticCurveTo(0, 28, 68, 10)
    .moveTo(-62, 88).quadraticCurveTo(-8, 104, 64, 84)
    .moveTo(-58, 156).quadraticCurveTo(6, 170, 60, 150)
    .stroke({ color: PALETTE.sheetFold, width: 2, alpha: 0.42 });

  corpseFront.addChild(
    backHairF.group,
    handLeft,
    handRight,
    shouldersFront.group,
    clavicleDetail,
    neckFront.group,
    neckShadow,
    earsFront,
    headFront.group,
    faceDetail,
    bangsFront,
    sheetFront.group,
    sheetFolds
  );
  corpseRoot.addChild(corpseFront);

  // === CORPSE BACK (Flipped Face Down, revealing back_mark at world 195, 412 -> local 0, -18) ===
  const corpseBack = new PIXI.Container();
  corpseBack.visible = false;

  const backHandLeft = createPaperHand(PIXI, -1);
  backHandLeft.position.set(-96, 12);
  backHandLeft.rotation = 0.08;
  const backHandRight = createPaperHand(PIXI, 1);
  backHandRight.position.set(96, 12);
  backHandRight.rotation = -0.08;

  const backTorso = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-78, -104, 156, 162, 28),
    fillColor: PALETTE.skinBase,
    shadowOffsetX: 4,
    shadowOffsetY: 7,
    shadowAlpha: 0.34,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });
  const backAnatomy = new PIXI.Graphics();
  // Spine valley & scapula paper-cut shading
  backAnatomy
    .moveTo(0, -96).lineTo(0, 32).stroke({ color: PALETTE.skinShade, width: 3, alpha: 0.5 })
    .ellipse(-34, -48, 22, 30).fill({ color: PALETTE.skinLight, alpha: 0.3 })
    .ellipse(34, -48, 22, 30).fill({ color: PALETTE.skinLight, alpha: 0.3 });

  const earsBack = new PIXI.Graphics();
  for (const s of [-1, 1]) {
    earsBack.ellipse(s * 38, -158, 8, 12).fill({ color: PALETTE.skinShade }).stroke({ color: PALETTE.ink, width: 1.5 });
  }
  const headBack = createPaperCutPart(PIXI, {
    drawShape: (g) => g.ellipse(0, -160, 42, 48),
    fillColor: PALETTE.hairBase,
    shadowOffsetX: 4,
    shadowOffsetY: 6,
    shadowAlpha: 0.34,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });
  const hairBackTufts = new PIXI.Graphics();
  drawHairLock(hairBackTufts, -26, -124, -22, -108, -14, -104, -10, -118, PALETTE.hairBase);
  drawHairLock(hairBackTufts, -4, -122, 0, -104, 6, -102, 10, -118, PALETTE.hairBase);
  drawHairLock(hairBackTufts, 16, -124, 24, -110, 26, -105, 28, -120, PALETTE.hairBase);
  hairBackTufts.moveTo(-22, -182).quadraticCurveTo(0, -194, 24, -180).stroke({ color: PALETTE.hairLight, width: 2.5, alpha: 0.45 });

  const sheetBack = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-84, 34, 168, 180, 16),
    fillColor: PALETTE.sheetCloth,
    shadowOffsetX: 5,
    shadowOffsetY: 8,
    shadowAlpha: 0.34,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });
  // Back mark clue (centered at local 0, -18 -> world 195, 412)
  const backMark = new PIXI.Graphics();
  backMark
    .circle(0, -18, 20).fill({ color: PALETTE.backMark, alpha: 0.22 })
    .circle(0, -18, 18).stroke({ color: PALETTE.backMark, width: 2.8, alpha: 0.85 })
    .moveTo(-11, -25).lineTo(11, -11)
    .moveTo(11, -25).lineTo(-11, -11)
    .moveTo(0, -32).lineTo(0, -4)
    .stroke({ color: PALETTE.backMark, width: 2.2, alpha: 0.82 });

  corpseBack.addChild(
    backHandLeft,
    backHandRight,
    backTorso.group,
    backAnatomy,
    earsBack,
    headBack.group,
    hairBackTufts,
    backMark,
    sheetBack.group
  );
  corpseRoot.addChild(corpseBack);

  // Separated Paper-Doll Rig handles (ready for Phase 2 micro-uncanny eye/finger animations)
  const corpseRigParts = {
    corpseRoot,
    corpseFront,
    corpseBack,
    handLeft,
    handRight,
    faceDetail,
    neckUv: null,
    baked: bakedArt?.rig || null,
  };

  // If morgue-baker.js provides 2x baked hero sprites, mount them cleanly over procedural base
  if (bakedArt?.corpseFrontTexture) {
    corpseFront.removeChildren();
    const sFront = new PIXI.Sprite(bakedArt.corpseFrontTexture);
    sFront.anchor.set(0.5);
    corpseFront.addChild(sFront);
    if (bakedArt.rig?.eyelids) corpseFront.addChild(bakedArt.rig.eyelids);
    if (bakedArt.rig?.hands) corpseFront.addChild(bakedArt.rig.hands);
  }
  if (bakedArt?.corpseBackTexture) {
    corpseBack.removeChildren();
    const sBack = new PIXI.Sprite(bakedArt.corpseBackTexture);
    sBack.anchor.set(0.5);
    corpseBack.addChild(sBack);
  }

  // PerspectiveMesh 0 -> 180 deg Y-axis flip controller (immediate destroy(true) after flip)
  const flipController = createPerspectiveFlipController(PIXI, {
    renderer: app.renderer,
    parent: corpseRoot,
    frontNode: corpseFront,
    backNode: corpseBack,
    captureWidth: 260,
    captureHeight: 460,
    pivotOffsetX: 130,
    pivotOffsetY: 230,
    durationMs: 360,
    initialFlipped: false,
  });

  // Personal effects tray (slides in from right when trayOpen)
  const trayGroup = new PIXI.Container();
  trayGroup.position.set(SCENE_W + 90, 560);
  const trayBase = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-64, -56, 128, 112, 12),
    fillColor: PALETTE.trayMetal,
    shadowOffsetX: 4,
    shadowOffsetY: 7,
    shadowAlpha: 0.36,
    edgeWidth: 1.6,
    edgeColor: PALETTE.ink,
  });
  const trayTape = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(-42, -32, 52, 34, 4),
    fillColor: 0x262e33,
    shadowOffsetX: 2,
    shadowOffsetY: 3,
    shadowAlpha: 0.28,
    edgeWidth: 1.2,
    edgeColor: PALETTE.ink,
  });
  const trayBand = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(14, -18, 34, 44, 6),
    fillColor: PALETTE.tagCream,
    shadowOffsetX: 2,
    shadowOffsetY: 3,
    shadowAlpha: 0.25,
    edgeWidth: 1.2,
    edgeColor: PALETTE.ink,
  });
  trayGroup.addChild(trayBase.group, trayTape.group, trayBand.group);
  roomInterior.addChild(trayGroup);

  // --- Layer 4: uvRevealLayer (Sharp 2x Forensic UV Clues at world 195, 318) ---
  const uvRevealLayer = new PIXI.Container();
  uvRevealLayer.visible = false;

  const neckBruise = new PIXI.Graphics();
  // Ligature / rope pressure band across neck
  neckBruise
    .moveTo(176, 315).quadraticCurveTo(195, 323, 214, 315)
    .stroke({ color: PALETTE.uvMark, width: 7, alpha: 0.55 })
    .moveTo(178, 316).quadraticCurveTo(195, 323, 212, 316)
    .stroke({ color: PALETTE.uvMarkMid, width: 3.2, alpha: 0.85 })
    .moveTo(180, 320).quadraticCurveTo(195, 326, 210, 320)
    .stroke({ color: PALETTE.uvMarkCore, width: 1.4, alpha: 0.9 });
  // Crisp fingerprint pressure ovals (thumb on left, 3 fingers on right — razor sharp at 2x)
  const prints = [
    { x: 183, y: 317, rx: 5.5, ry: 3.8 },
    { x: 199, y: 316, rx: 4.5, ry: 3.2 },
    { x: 206, y: 319, rx: 4.2, ry: 3.0 },
    { x: 211, y: 322, rx: 3.6, ry: 2.6 },
  ];
  for (const p of prints) {
    neckBruise
      .ellipse(p.x, p.y, p.rx, p.ry).fill({ color: PALETTE.uvMarkMid, alpha: 0.72 })
      .ellipse(p.x, p.y, p.rx * 0.55, p.ry * 0.55).fill({ color: PALETTE.uvMarkCore, alpha: 0.92 })
      .ellipse(p.x, p.y, p.rx * 0.82, p.ry * 0.82).stroke({ color: PALETTE.uvMarkCore, width: 0.9, alpha: 0.8 });
  }
  neckBruise.blendMode = "add";
  uvRevealLayer.addChild(neckBruise);
  if (bakedArt?.uvNeckTexture) {
    const uvSprite = new PIXI.Sprite(bakedArt.uvNeckTexture);
    uvSprite.anchor.set(0.5);
    uvSprite.position.set(195, 318);
    uvSprite.blendMode = "add";
    uvRevealLayer.addChild(uvSprite);
    corpseRigParts.neckUv = uvSprite;
  } else {
    corpseRigParts.neckUv = neckBruise;
  }
  cameraWorld.addChild(uvRevealLayer);

  // Cut-out UV Spotlight overlay (Graphics.cut()) + Quarter-res UV radial glow
  const cutoutUv = createCutoutUvOverlay(PIXI, SCENE_W, SCENE_H);
  app.stage.addChild(cutoutUv.graphics);

  const uvGlowRig = createUvGlowRig(PIXI, SCENE_W, SCENE_H);
  app.stage.addChild(uvGlowRig.container);

  // --- Layer 5: frontCamLayer (Tape1 Cute-Uncanny Doctor Selfie + Morgue 01-03 Background, Pre-uploaded) ---
  const frontCamLayer = new PIXI.Container();
  frontCamLayer.visible = false;
  frontCamLayer.isRenderGroup = true;

  const frontBg = new PIXI.Graphics();
  frontBg.rect(0, 0, SCENE_W, SCENE_H).fill({ color: 0x132025 });
  // Overhead cold neon light & beam
  frontBg
    .poly([70, 26, 320, 26, 390, 560, 0, 560]).fill({ color: 0xa4d4ce, alpha: 0.07 })
    .roundRect(102, 20, 186, 12, 5).fill({ color: 0xdff5f1 }).stroke({ color: PALETTE.ink, width: 1.4 });
  // 3 Morgue cooler doors behind doctor
  for (let i = 0; i < 3; i++) {
    const cx = 18 + i * 120;
    frontBg
      .roundRect(cx, 108, 110, 148, 8).fill({ color: 0x1e2e33 }).stroke({ color: PALETTE.ink, width: 1.4 })
      .roundRect(cx + 36, 224, 38, 6, 3).fill({ color: 0x6f8685, alpha: 0.7 });
  }
  // Distant autopsy bed silhouette behind doctor
  frontBg.roundRect(36, 488, 318, 66, 12).fill({ color: 0x26383c }).stroke({ color: PALETTE.ink, width: 1.4 });
  frontCamLayer.addChild(frontBg);

  // Ruled-line cooler labels 01-03 behind doctor
  for (let i = 0; i < 3; i++) {
    frontCamLayer.addChild(
      createRuledPaperTag(PIXI, {
        x: 28 + i * 120,
        y: 120,
        w: 42,
        h: 20,
        stripeColor: coolerMeta[i].stripe,
        label: coolerMeta[i].num,
      })
    );
  }

  // Doctor Paper-Cut Figure (Tape1 Cute-Uncanny Proportions)
  const docBackHair = createPaperCutPart(PIXI, {
    drawShape: (g) => {
      g.ellipse(SCENE_W / 2, 338, 76, 86);
      g.roundRect(SCENE_W / 2 - 74, 338, 148, 62, 22);
    },
    fillColor: PALETTE.docHair,
    shadowOffsetX: 6,
    shadowOffsetY: 9,
    shadowAlpha: 0.36,
    edgeWidth: 2,
    edgeColor: PALETTE.ink,
  });

  // Lab coat shoulders + inner scrub + lapels + lanyard ID badge
  const docShoulders = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(72, 466, 246, 350, 48),
    fillColor: PALETTE.doctorCoat,
    shadowOffsetX: 6,
    shadowOffsetY: 9,
    shadowAlpha: 0.36,
    edgeWidth: 2,
    edgeColor: PALETTE.ink,
  });
  const docCoatDetail = new PIXI.Graphics();
  // Inner teal scrubs V-neck
  docCoatDetail
    .poly([156, 468, 234, 468, 195, 558]).fill({ color: PALETTE.doctorScrub }).stroke({ color: PALETTE.ink, width: 1.8 })
    // White coat lapels
    .poly([156, 468, 134, 520, 178, 566, 195, 558]).fill({ color: 0xe3ebe8 }).stroke({ color: PALETTE.ink, width: 1.6 })
    .poly([234, 468, 256, 520, 212, 566, 195, 558]).fill({ color: 0xe3ebe8 }).stroke({ color: PALETTE.ink, width: 1.6 })
    // Center seam
    .moveTo(195, 558).lineTo(195, 760).stroke({ color: PALETTE.ink, width: 1.4, alpha: 0.5 })
    // Lanyard strap around neck
    .moveTo(164, 468).lineTo(222, 594)
    .moveTo(226, 468).lineTo(228, 594)
    .stroke({ color: 0x2c424a, width: 4 });

  // Staff ID Badge on lanyard (Tape1 ruled-line card style)
  const docIdCard = createRuledPaperTag(PIXI, {
    x: 204,
    y: 590,
    w: 48,
    h: 60,
    stripeColor: PALETTE.tagTeal,
    label: "MD",
    rotation: 0.06,
  });

  // Doctor neck
  const docNeck = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(SCENE_W / 2 - 26, 418, 52, 62, 12),
    fillColor: PALETTE.docSkinShade,
    shadowOffsetX: 3,
    shadowOffsetY: 5,
    shadowAlpha: 0.28,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });

  // Doctor ears + mask ear-loops
  const docEars = new PIXI.Graphics();
  for (const s of [-1, 1]) {
    docEars
      .ellipse(SCENE_W / 2 + s * 66, 354, 14, 20)
      .fill({ color: PALETTE.docSkinBase })
      .stroke({ color: PALETTE.ink, width: 1.8 })
      .ellipse(SCENE_W / 2 + s * 64, 356, 6.5, 10)
      .fill({ color: PALETTE.docSkinShade, alpha: 0.85 })
      // Mask elastic ear loop
      .moveTo(SCENE_W / 2 + s * 46, 366)
      .quadraticCurveTo(SCENE_W / 2 + s * 74, 356, SCENE_W / 2 + s * 62, 344)
      .stroke({ color: 0xe6eeec, width: 2.6 });
  }

  // Doctor head (Tape1 soft-jaw shape)
  const docHead = createPaperCutPart(PIXI, {
    drawShape: (g) => g.ellipse(SCENE_W / 2, 348, 66, 80),
    fillColor: PALETTE.docSkinBase,
    shadowOffsetX: 5,
    shadowOffsetY: 7,
    shadowAlpha: 0.34,
    edgeWidth: 2,
    edgeColor: PALETTE.ink,
  });

  // Doctor Tape1 expressive tired almond eyes + brows + subtle catchlight
  const docFace = new PIXI.Graphics();
  docFace.ellipse(SCENE_W / 2 + 22, 352, 36, 56).fill({ color: PALETTE.docSkinShade, alpha: 0.28 });
  for (const s of [-1, 1]) {
    const ex = SCENE_W / 2 + s * 27;
    const ey = 334;
    // Socket & under-eye tired bag
    docFace
      .ellipse(ex, ey + 2, 18, 12).fill({ color: PALETTE.docSkinShade, alpha: 0.55 })
      .moveTo(ex - s * 13, ey + 15).quadraticCurveTo(ex, ey + 20, ex + s * 13, ey + 14)
      .stroke({ color: PALETTE.docSkinDeep, width: 1.6, alpha: 0.65 });
    // Sclera (warm off-white)
    docFace
      .ellipse(ex, ey, 16, 10.5)
      .fill({ color: 0xf7f1e6 })
      .stroke({ color: PALETTE.ink, width: 2.2 });
    // Iris & pupil
    docFace
      .circle(ex, ey + 0.5, 8.2).fill({ color: PALETTE.docIris }).stroke({ color: PALETTE.ink, width: 1.4 })
      .circle(ex, ey + 0.5, 3.8).fill({ color: 0x110e14 })
      // Subtle rectangular fluorescent tube catchlight (alive, unlike corpse!)
      .rect(ex + 2, ey - 5, 4.2, 3.2).fill({ color: 0xfffef8 });
    // Heavy upper lid + lash + tired eyebrow
    docFace
      .moveTo(ex - s * 17, ey - 3).quadraticCurveTo(ex, ey - 13, ex + s * 17, ey - 2)
      .stroke({ color: PALETTE.ink, width: 3.2 })
      .moveTo(ex - s * 16, ey - 17).quadraticCurveTo(ex, ey - 21, ex + s * 15, ey - 15)
      .stroke({ color: PALETTE.docHair, width: 3.4 });
  }
  // Nose bridge peeking above mask
  docFace
    .poly([SCENE_W / 2 - 4, 336, SCENE_W / 2 + 4, 336, SCENE_W / 2 + 5, 358, SCENE_W / 2 - 5, 358])
    .fill({ color: PALETTE.docSkinLight, alpha: 0.7 });

  // Doctor pleated surgical mask
  const docMask = createPaperCutPart(PIXI, {
    drawShape: (g) => g.roundRect(SCENE_W / 2 - 50, 358, 100, 58, 18),
    fillColor: PALETTE.doctorMask,
    shadowOffsetX: 3,
    shadowOffsetY: 5,
    shadowAlpha: 0.28,
    edgeWidth: 1.8,
    edgeColor: PALETTE.ink,
  });
  const maskPleats = new PIXI.Graphics();
  maskPleats
    .moveTo(SCENE_W / 2 - 40, 376).quadraticCurveTo(SCENE_W / 2, 381, SCENE_W / 2 + 40, 376)
    .moveTo(SCENE_W / 2 - 42, 391).quadraticCurveTo(SCENE_W / 2, 396, SCENE_W / 2 + 42, 391)
    .moveTo(SCENE_W / 2 - 36, 405).quadraticCurveTo(SCENE_W / 2, 409, SCENE_W / 2 + 36, 405)
    .stroke({ color: PALETTE.doctorMaskShade, width: 1.8, alpha: 0.85 });

  // Doctor layered Tape1 hair bangs
  const docBangs = new PIXI.Graphics();
  drawHairLock(docBangs, 130, 326, 136, 282, 166, 266, 150, 304, PALETTE.docHair);
  drawHairLock(docBangs, 152, 268, 164, 296, 174, 314, 180, 286, PALETTE.docHair);
  drawHairLock(docBangs, 178, 264, 192, 296, 202, 312, 208, 284, PALETTE.docHair);
  drawHairLock(docBangs, 206, 266, 224, 294, 232, 314, 236, 284, PALETTE.docHair);
  drawHairLock(docBangs, 228, 268, 256, 288, 262, 328, 244, 302, PALETTE.docHair);
  docBangs
    .moveTo(160, 284).quadraticCurveTo(195, 272, 232, 284)
    .stroke({ color: PALETTE.docHairLight, width: 3.5, alpha: 0.5 });

  frontCamLayer.addChild(
    docBackHair.group,
    docShoulders.group,
    docCoatDetail,
    docIdCard,
    docNeck.group,
    docEars,
    docHead.group,
    docFace,
    docMask.group,
    maskPleats,
    docBangs
  );
  if (bakedArt?.frontCamTexture) {
    frontCamLayer.removeChildren();
    const frontSprite = new PIXI.Sprite(bakedArt.frontCamTexture);
    frontSprite.width = SCENE_W;
    frontSprite.height = SCENE_H;
    frontCamLayer.addChild(frontSprite);
  }
  app.stage.addChild(frontCamLayer);

  // Pre-upload frontCamLayer to GPU if prepare plugin exists (prevents hitch on first toggle)
  try {
    if (app.renderer?.prepare?.upload) {
      await app.renderer.prepare.upload(frontCamLayer);
    }
  } catch {
    // non-fatal fallback
  }

  // --- Layer 6: fgCutoutFrame (Shadow-Box Vignette Frame, RenderGroup) ---
  const fgCutoutFrame = new PIXI.Graphics();
  fgCutoutFrame
    .rect(0, 0, SCENE_W, 18).fill({ color: 0x0a0e12, alpha: 0.5 })
    .rect(0, SCENE_H - 18, SCENE_W, 18).fill({ color: 0x0a0e12, alpha: 0.5 })
    .rect(0, 0, 10, SCENE_H).fill({ color: 0x0a0e12, alpha: 0.35 })
    .rect(SCENE_W - 10, 0, 10, SCENE_H).fill({ color: 0x0a0e12, alpha: 0.35 });
  fgCutoutFrame.eventMode = "none";
  fgCutoutFrame.isRenderGroup = true;
  app.stage.addChild(fgCutoutFrame);

  // 2.5D Shadow-Box Parallax Rig across RenderGroups
  const parallaxRig = createParallaxRig();
  parallaxRig.addLayer(walls, { depth: -0.14, baseX: 0, baseY: 0, renderGroup: true });
  parallaxRig.addLayer(dofLayer.sprite, { depth: -0.14, baseX: 0, baseY: 0, renderGroup: false });
  parallaxRig.addLayer(backlightGlow, { depth: -0.06, baseX: 0, baseY: 0, renderGroup: false });
  parallaxRig.addLayer(roomInterior, { depth: 0, baseX: 0, baseY: 0, renderGroup: true });
  parallaxRig.addLayer(fgCutoutFrame, { depth: 0.22, baseX: 0, baseY: 0, renderGroup: true });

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

    // 2.5D Shadow-Box Parallax & Pre-baked 1/4-res DoF at 2x zoom
    if (rig.facing === "back") {
      parallaxRig.update({
        focusPoint: rig.focusPoint,
        pan: rig.currentPan,
        zoomScale: rig.currentScale,
        dt,
      });
      dofLayer.setZoomScale(rig.currentScale);
      dofLayer.update(dt);
    }

    // Subtle overhead fluorescent 2 AM breath + pendulum case tag sway
    lampBeam.alpha = 0.08 + Math.sin(rig.elapsed * 2.4) * 0.012;
    caseTag.rotation = caseTagSpring.step(dt);

    // Tray spring pop-in
    const trayTargetX = rig.trayOpen ? SCENE_W - 76 : SCENE_W + 90;
    const trayStep = stepSpring(rig.trayX, trayTargetX, rig.trayVel, 160, 16, dt);
    rig.trayX = trayStep.value;
    rig.trayVel = trayStep.velocity;
    trayGroup.position.x = rig.trayX;

    // PerspectiveMesh 180-deg flip animation tick
    flipController.update(dt);

    // Cut-out UV spotlight + glow follow focus point
    if (uvGlowRig.container.visible) {
      const spotX = rig.focusPoint.x * SCENE_W;
      const spotY = rig.focusPoint.y * SCENE_H;
      const spotR = rig.currentScale > 1.4 ? 126 : 104;
      cutoutUv.setSpot(spotX, spotY, spotR);
      uvGlowRig.setSpotPosition(spotX, spotY);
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
    uvRevealLayer.visible = isUV && !rig.corpseFlipped && !flipController.isFlipping();
    cutoutUv.setActive(isUV);
    uvGlowRig.setActive(isUV);

    if (!flipController.isFlipping()) {
      corpseFront.visible = !rig.corpseFlipped;
      corpseBack.visible = rig.corpseFlipped;
    }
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

  function setCorpseFlipped(flipped, { animate = true, onComplete } = {}) {
    const target = Boolean(flipped);
    if (!animate) {
      rig.corpseFlipped = flipController.setImmediate(target);
      syncSceneVisibility();
      onComplete?.(rig.corpseFlipped);
      return { accepted: true, animated: false, to: rig.corpseFlipped };
    }

    const res = flipController.startFlip(target, {
      onComplete: (finalFlipped) => {
        rig.corpseFlipped = finalFlipped;
        syncSceneVisibility();
        onComplete?.(finalFlipped);
      },
    });
    if (res.accepted) {
      rig.corpseFlipped = target;
      caseTagSpring.kick(target ? 0.24 : -0.24);
      syncSceneVisibility();
    }
    return res;
  }

  function setTrayOpen(open) {
    rig.trayOpen = Boolean(open);
  }

  /**
   * Lightweight 160x214 thumbnail renderer (Canvas 2D vector recreation from PhotoRecord).
   * Zero GPU RenderTexture allocation — safe for long Gallery / Chat lists.
   */
  function renderThumbnailCanvas(photoRecord, width = 160, height = 214) {
    if (typeof bakedArt?.renderThumbnailCanvas === "function") {
      return bakedArt.renderThumbnailCanvas(photoRecord, width, height);
    }
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const ctx = c.getContext("2d");

    const isFront = photoRecord.facing === "front";
    const isUV = photoRecord.mode === "UV" && !isFront;

    // Background
    ctx.fillStyle = isUV ? "#1b1033" : "#162429";
    ctx.fillRect(0, 0, width, height);

    if (isFront) {
      // Cooler doors + ruled tags behind doctor
      ctx.fillStyle = "#1e2e33";
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(10 + i * 48, 22, 42, 54);
        ctx.fillStyle = "#f4eedb";
        ctx.fillRect(14 + i * 48, 28, 16, 8);
        ctx.fillStyle = "#1e2e33";
      }
      // Doctor lab coat + hair + head + mask
      ctx.fillStyle = "#2a201d";
      ctx.beginPath();
      ctx.ellipse(80, 86, 30, 34, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#d2dcd8";
      ctx.beginPath();
      ctx.roundRect(28, 124, 104, 96, 20);
      ctx.fill();
      ctx.strokeStyle = "#261d1b";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = "#dcc4b0";
      ctx.beginPath();
      ctx.ellipse(80, 90, 26, 32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#8db2b5";
      ctx.beginPath();
      ctx.roundRect(60, 94, 40, 24, 6);
      ctx.fill();
      ctx.stroke();
    } else {
      const scale = getZoomScale(photoRecord.zoom);
      const sx = width / SCENE_W;
      const sy = height / SCENE_H;

      ctx.save();
      ctx.translate(width / 2 + (photoRecord.pan?.x || 0) * sx, height / 2 + (photoRecord.pan?.y || 0) * sy);
      ctx.scale(scale, scale);
      ctx.translate(-width / 2, -height / 2);

      // Table
      ctx.fillStyle = isUV ? "#342a57" : "#6c8085";
      ctx.beginPath();
      ctx.roundRect(50 * sx, 206 * sy, 290 * sx, 488 * sy, 8);
      ctx.fill();
      ctx.strokeStyle = "#261d1b";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Back hair + Head
      ctx.fillStyle = "#232026";
      ctx.beginPath();
      ctx.ellipse(195 * sx, 268 * sy, 46 * sx, 50 * sy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = photoRecord.corpseFlipped ? "#232026" : "#c3cbc7";
      ctx.beginPath();
      ctx.ellipse(195 * sx, 270 * sy, 38 * sx, 46 * sy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#d8ded8";
      ctx.beginPath();
      ctx.roundRect(111 * sx, 386 * sy, 168 * sx, 224 * sy, 6);
      ctx.fill();
      ctx.stroke();

      // Neck bruise in UV front
      if (isUV && !photoRecord.corpseFlipped) {
        const g = ctx.createRadialGradient(195 * sx, 318 * sy, 2, 195 * sx, 318 * sy, 36);
        g.addColorStop(0, "rgba(239, 224, 255, 0.95)");
        g.addColorStop(0.5, "rgba(123, 63, 228, 0.52)");
        g.addColorStop(1, "rgba(123, 63, 228, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(195 * sx, 318 * sy, 36, 0, Math.PI * 2);
        ctx.fill();
      }

      // Back mark when flipped
      if (photoRecord.corpseFlipped) {
        ctx.strokeStyle = isUV ? "#b980ff" : "#49354d";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(195 * sx, 412 * sy, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle focus reticle mark (only on back cam)
    if (!isFront) {
      const fx = (photoRecord.focusPoint?.x ?? 0.5) * width;
      const fy = (photoRecord.focusPoint?.y ?? 0.5) * height;
      ctx.strokeStyle = "rgba(255, 214, 10, 0.65)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(fx - 12, fy - 12, 24, 24);
    }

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
      const spotX = rig.focusPoint.x * SCENE_W;
      const spotY = rig.focusPoint.y * SCENE_H;
      cutoutUv.setSpot(spotX, spotY, scale > 1.4 ? 126 : 104);
      uvGlowRig.setSpotPosition(spotX, spotY);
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
    isFlipping: () => flipController.isFlipping(),
    getRigParts: () => corpseRigParts,
    getDebugStats: () => ({
      rendererType,
      fps: measuredFps,
      isFlipping: flipController.isFlipping(),
      activeFlipRenderTextures: flipController.getActiveRenderTextureCount(),
      hasBakedArt: Boolean(bakedArt),
    }),
    renderThumbnailCanvas,
    captureFullPreview,
    destroy() {
      document.removeEventListener("visibilitychange", handleVisibility);
      app.canvas.removeEventListener("webglcontextlost", handleWebglLost);
      flipController.destroy();
      cutoutUv.destroy();
      dofLayer.destroy();
      bakedArt?.destroy?.();
      wallWashTex.destroy(true);
      paperOverlay.destroy();
      uvGlowRig.destroy();
      app.destroy(true, { children: true, texture: true });
    },
  };
}
