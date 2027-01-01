import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ZOOM_PRESETS,
  applyFacingSwitch,
  canvasNormalizedToViewfinderPercent,
  clampPan,
  clientPointToCanvasNormalized,
  createDefaultCameraState,
  evaluateHotspot,
  focusPointToWorld,
  getPanLimits,
} from "../src/engine/camera-math.js";
import {
  GameStore,
  MAX_PHOTOS,
  SAVE_VERSION,
  SHUTTER_COOLDOWN_MS,
  StorageAdapter,
  createInitialState,
  createMemoryStorage,
  sanitizeState,
} from "../src/engine/state.js";

import {
  computeParallaxOffset,
  createFlipGuard,
} from "../src/engine/fx/paper-25d.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const CASE_PATH = path.join(ROOT_DIR, "src", "cases", "phase1-sandbox.json");
const SFX_PATH = path.join(ROOT_DIR, "src", "cases", "sfx-cues.json");
const caseData = JSON.parse(fs.readFileSync(CASE_PATH, "utf8"));
const sfxData = JSON.parse(fs.readFileSync(SFX_PATH, "utf8"));

function replyTextOf(entry) {
  if (typeof entry === "string") return entry.trim();
  if (entry && typeof entry === "object" && typeof entry.text === "string") return entry.text.trim();
  return "";
}

test("State Schema v1 uses toolReadings.thermometer and sanitizes corrupt saves", () => {
  const init = createInitialState();
  assert.equal(init.saveVersion, SAVE_VERSION);
  assert.deepEqual(init.toolReadings, { thermometer: null });
  assert.equal("corpseTemp" in init, false);

  const mem = createMemoryStorage();
  mem.setItem("tape3_save_v1", "{bad json!!!");
  const adapter = new StorageAdapter(mem);
  const recovered = adapter.load();
  assert.equal(recovered.saveVersion, 1);
  assert.equal(recovered.toolReadings.thermometer, null);

  const dirty = sanitizeState({
    saveVersion: 0,
    distortion: Number.NaN,
    viewMode: "invalid_mode",
    toolReadings: { thermometer: "NaN" },
    photos: Array.from({ length: 85 }, (_, i) => ({
      id: `p_${i}`,
      mode: "UV",
      zoom: "2x",
      facing: "back",
      pan: { x: 99999, y: -99999 },
    })),
  });
  assert.equal(dirty.saveVersion, 1);
  assert.equal(dirty.distortion, 0);
  assert.equal(dirty.viewMode, "autopsy");
  assert.equal(dirty.toolReadings.thermometer, null);
  assert.equal(dirty.photos.length, MAX_PHOTOS);
  assert.ok(Number.isFinite(dirty.photos[0].pan.x));
});

test("Camera math clamps pan and enforces UV, corpseFlipped, and front-cam edge cases", () => {
  assert.equal(ZOOM_PRESETS["0.5x"], 0.72);
  assert.equal(ZOOM_PRESETS["1x"], 1.0);
  assert.equal(ZOOM_PRESETS["2x"], 2.1);

  const limits2x = getPanLimits("2x");
  const clamped = clampPan({ x: 999, y: -999 }, "2x");
  assert.equal(clamped.x, limits2x.maxX);
  assert.equal(clamped.y, -limits2x.maxY);

  // Compute focusPoint that lands directly on neck_bruise (195, 318) at 2x zoom with pan (0, 120)
  // At pan y = +120, screen center maps to world y = 422 - 120/2.1 = 364.86
  // To hit y=318: screenDy = (318 - 422)*2.1 + 120 = -98.4 -> fy = 0.5 + (-98.4/844) = 0.3834
  const neckFocus = { x: 0.5, y: 0.383 };
  const neckPan = { x: 0, y: 120 };
  const worldCheck = focusPointToWorld({ focusPoint: neckFocus, pan: neckPan, zoom: "2x" });
  assert.ok(Math.abs(worldCheck.y - 318) < 5);

  // 1) UV-only hotspot MUST NOT match in PHOTO mode
  const inPhotoMode = evaluateHotspot({
    hotspots: caseData.hotspots,
    focusPoint: neckFocus,
    pan: neckPan,
    zoom: "2x",
    mode: "PHOTO",
    facing: "back",
    corpseFlipped: false,
  });
  assert.equal(inPhotoMode, null);

  // 2) UV-only hotspot MUST match in UV mode at 2x
  const inUvMode = evaluateHotspot({
    hotspots: caseData.hotspots,
    focusPoint: neckFocus,
    pan: neckPan,
    zoom: "2x",
    mode: "UV",
    facing: "back",
    corpseFlipped: false,
  });
  assert.equal(inUvMode, "neck_bruise");

  // 2b) minZoom enforcement: UV at 1x (scale 1.0 < minZoom 1.5) and 0.5x MUST NOT match neck_bruise
  const neckFocus1x = { x: 0.5, y: 318 / 844 }; // lands directly on (195, 318) at 1x, pan (0, 0)
  const worldCheck1x = focusPointToWorld({ focusPoint: neckFocus1x, pan: { x: 0, y: 0 }, zoom: "1x" });
  assert.ok(Math.abs(worldCheck1x.y - 318) < 2);

  const uvAt1x = evaluateHotspot({
    hotspots: caseData.hotspots,
    focusPoint: neckFocus1x,
    pan: { x: 0, y: 0 },
    zoom: "1x",
    mode: "UV",
    facing: "back",
    corpseFlipped: false,
  });
  assert.equal(uvAt1x, null);

  const uvAtHalfX = evaluateHotspot({
    hotspots: caseData.hotspots,
    focusPoint: neckFocus1x,
    pan: { x: 0, y: 0 },
    zoom: "0.5x",
    mode: "UV",
    facing: "back",
    corpseFlipped: false,
  });
  assert.equal(uvAtHalfX, null);

  // 3) Back-side hotspot MUST NOT match when corpseFlipped === false
  const backFocus = { x: 0.5, y: 0.488 }; // lands near (195, 412) at 1x, pan (0,0)
  const backWhenNotFlipped = evaluateHotspot({
    hotspots: caseData.hotspots,
    focusPoint: backFocus,
    pan: { x: 0, y: 0 },
    zoom: "1x",
    mode: "PHOTO",
    facing: "back",
    corpseFlipped: false,
  });
  assert.equal(backWhenNotFlipped, null);

  const backWhenFlipped = evaluateHotspot({
    hotspots: caseData.hotspots,
    focusPoint: backFocus,
    pan: { x: 0, y: 0 },
    zoom: "1x",
    mode: "PHOTO",
    facing: "back",
    corpseFlipped: true,
  });
  assert.equal(backWhenFlipped, "back_mark");

  // 4) Switching to front camera resets focus, forces mode = PHOTO, flash = false, and hotspotId = null
  const switched = applyFacingSwitch(
    { facing: "back", mode: "UV", flash: true, focusPoint: neckFocus, pan: neckPan, lockedHotspotId: "neck_bruise" },
    "front"
  );
  assert.equal(switched.facing, "front");
  assert.equal(switched.mode, "PHOTO");
  assert.equal(switched.flash, false);
  assert.equal(switched.savedBackMode, "UV");
  assert.deepEqual(switched.focusPoint, { x: 0.5, y: 0.5 });
  assert.deepEqual(switched.pan, { x: 0, y: 0 });
  assert.equal(switched.lockedHotspotId, null);

  // Switching back to back camera restores savedBackMode cleanly
  const switchedBack = applyFacingSwitch(switched, "back");
  assert.equal(switchedBack.facing, "back");
  assert.equal(switchedBack.mode, "UV");
  assert.equal(switchedBack.savedBackMode, null);
  assert.equal(switchedBack.lockedHotspotId, null);

  const frontResult = evaluateHotspot({
    hotspots: caseData.hotspots,
    focusPoint: neckFocus,
    pan: neckPan,
    zoom: "2x",
    mode: "UV",
    facing: "front",
    corpseFlipped: false,
  });
  assert.equal(frontResult, null);
});

test("Shutter blocks VIDEO stub, enforces 250ms cooldown, and caps MAX_PHOTOS at 60", () => {
  const store = new GameStore({
    adapter: new StorageAdapter(createMemoryStorage()),
    caseData,
  });

  // VIDEO stub rejected
  const videoRes = store.capturePhoto({ mode: "VIDEO", now: 1000 });
  assert.equal(videoRes.ok, false);
  assert.equal(videoRes.reason, "video_stub");
  assert.equal(store.state.photos.length, 0);

  // First photo ok
  const p1 = store.capturePhoto({ mode: "PHOTO", zoom: "1x", now: 2000 });
  assert.equal(p1.ok, true);
  assert.ok("pan" in p1.photo);
  assert.ok("focusPoint" in p1.photo);
  assert.equal(typeof p1.photo.corpseFlipped, "boolean");

  // Rapid tap within 250ms blocked
  const pSpam = store.capturePhoto({ mode: "PHOTO", zoom: "1x", now: 2000 + SHUTTER_COOLDOWN_MS - 10 });
  assert.equal(pSpam.ok, false);
  assert.equal(pSpam.reason, "cooldown");

  // Fill beyond MAX_PHOTOS = 60
  let t = 3000;
  for (let i = 0; i < 70; i++) {
    t += SHUTTER_COOLDOWN_MS + 10;
    const r = store.capturePhoto({ mode: "PHOTO", zoom: "1x", now: t });
    assert.equal(r.ok, true);
  }
  assert.equal(store.state.photos.length, MAX_PHOTOS);
});

test("End-to-End Phase 1 Loop: thermometer -> UV 2x neck_bruise -> chat_test -> reload persistence", () => {
  const sharedMem = createMemoryStorage();
  const store1 = new GameStore({
    adapter: new StorageAdapter(sharedMem),
    caseData,
  });

  // 1. Measure thermometer
  store1.measureThermometer(caseData.corpse.thermometerC);
  assert.equal(store1.state.toolReadings.thermometer, 26.4);

  // 2. Capture UV 2x photo on neck_bruise
  const cap = store1.capturePhoto({
    mode: "UV",
    zoom: "2x",
    facing: "back",
    isLive: true,
    pan: { x: 0, y: 120 },
    focusPoint: { x: 0.5, y: 0.383 },
    now: 5000,
  });
  assert.equal(cap.ok, true);
  assert.equal(cap.photo.hotspotId, "neck_bruise");
  assert.equal(cap.photo.isLive, true);
  assert.ok(store1.state.inspectedHotspots.includes("neck_bruise"));

  // 3. Send photo to chat_test -> bot verifies neck_bruise (supports string or { text, juice })
  const chatTest = caseData.chats.find((c) => c.id === "chat_test");
  const expectedNeckReply = replyTextOf(chatTest.replies.byHotspot.neck_bruise);
  const sent = store1.sendPhotoToChat("chat_test", cap.photo.id, caseData);
  assert.equal(sent.ok, true);
  assert.equal(sent.botMessage.text, expectedNeckReply);
  assert.ok(sent.botMessage.text.length > 0);
  assert.deepEqual(store1.state.sentPhotosByChat.chat_test, [cap.photo.id]);

  // 4. Simulate page reload with fresh GameStore on same StorageAdapter
  const store2 = new GameStore({
    adapter: new StorageAdapter(sharedMem),
    caseData,
  });
  assert.equal(store2.state.toolReadings.thermometer, 26.4);
  assert.equal(store2.state.photos.length, 1);
  assert.equal(store2.state.photos[0].hotspotId, "neck_bruise");
  assert.equal(store2.state.sentPhotosByChat.chat_test.length, 1);
  assert.equal(store2.state.chatMessages.chat_test.length, 2);
});

test("Hygiene scan: zero OS Emoji, zero backdrop-filter, zero DropShadowFilter/BlurFilter", () => {
  const filesToScan = [path.join(ROOT_DIR, "index.html")];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|mjs|json|css|html)$/.test(entry.name)) filesToScan.push(full);
    }
  };
  walk(path.join(ROOT_DIR, "src"));

  const emojiRegex = /\p{Extended_Pictographic}/u;

  for (const file of filesToScan) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT_DIR, file);

    assert.equal(emojiRegex.test(content), false, `OS Emoji detected in ${rel}`);

    if (file.endsWith(".css")) {
      assert.equal(/backdrop-filter\s*:/i.test(content), false, `backdrop-filter detected in ${rel}`);
    }
    if (file.endsWith(".js") && rel.includes("engine")) {
      assert.equal(/new\s+(DropShadowFilter|BlurFilter)/.test(content), false, `Heavy filter instantiated in ${rel}`);
    }
  }
});

test("Pure coordinate mapping aligns viewfinder taps with full canvas on 390x844 and 360x780", () => {
  const viewports = [
    {
      name: "390x844",
      canvasRect: { left: 0, top: 0, width: 390, height: 844 },
      viewfinderRect: { left: 0, top: 62, width: 390, height: 636 },
      tap: { x: 195, y: 318 },
    },
    {
      name: "360x780",
      canvasRect: { left: 0, top: 0, width: 360, height: 780 },
      viewfinderRect: { left: 0, top: 56, width: 360, height: 586 },
      tap: { x: 180, y: 294 },
    },
  ];

  for (const vp of viewports) {
    const norm = clientPointToCanvasNormalized(vp.tap.x, vp.tap.y, vp.canvasRect);
    assert.ok(Math.abs(norm.x - vp.tap.x / vp.canvasRect.width) < 0.002, `${vp.name} norm.x mismatch`);
    assert.ok(Math.abs(norm.y - vp.tap.y / vp.canvasRect.height) < 0.002, `${vp.name} norm.y mismatch`);

    const pct = canvasNormalizedToViewfinderPercent(norm, vp.canvasRect, vp.viewfinderRect);
    const placedClientX = vp.viewfinderRect.left + (pct.leftPct / 100) * vp.viewfinderRect.width;
    const placedClientY = vp.viewfinderRect.top + (pct.topPct / 100) * vp.viewfinderRect.height;

    assert.ok(Math.abs(placedClientX - vp.tap.x) < 1.0, `${vp.name} focus box X drift`);
    assert.ok(Math.abs(placedClientY - vp.tap.y) < 1.0, `${vp.name} focus box Y drift`);
  }
});

test("PhotoRecord.id stays unique past MAX_PHOTOS/deletion and store.reset() resets camState", () => {
  const sharedMem = createMemoryStorage();
  const store = new GameStore({
    adapter: new StorageAdapter(sharedMem),
    caseData,
  });

  const seenIds = new Set();
  let t = 10000;
  for (let i = 0; i < MAX_PHOTOS + 15; i++) {
    t += SHUTTER_COOLDOWN_MS + 1;
    const r = store.capturePhoto({ mode: "PHOTO", zoom: "1x", now: t });
    assert.equal(r.ok, true);
    assert.equal(seenIds.has(r.photo.id), false, `Duplicate PhotoRecord.id: ${r.photo.id}`);
    seenIds.add(r.photo.id);
  }
  assert.equal(store.state.photos.length, MAX_PHOTOS);
  assert.equal(store.state.nextPhotoSeq, MAX_PHOTOS + 16);

  // Simulate deleting photos (trimming array) and reloading, then capturing again with same timestamp mod 10000
  store.setState((s) => ({ ...s, photos: s.photos.slice(10) }));
  const reloaded = new GameStore({
    adapter: new StorageAdapter(sharedMem),
    caseData,
  });
  const afterDelete = reloaded.capturePhoto({ mode: "PHOTO", zoom: "1x", now: 10000 + SHUTTER_COOLDOWN_MS + 1 });
  assert.equal(afterDelete.ok, true);
  assert.equal(seenIds.has(afterDelete.photo.id), false, `ID collided after delete/reload: ${afterDelete.photo.id}`);

  // Verify store.onReset() resets camState to defaults
  let camState = {
    mode: "UV",
    zoom: "2x",
    facing: "front",
    flash: true,
    isLive: true,
    pan: { x: 40, y: -30 },
    focusPoint: { x: 0.3, y: 0.7 },
    lockedHotspotId: "neck_bruise",
  };
  let resetCalls = 0;
  reloaded.onReset(() => {
    resetCalls += 1;
    camState = createDefaultCameraState();
  });

  reloaded.reset();
  assert.equal(resetCalls, 1);
  assert.deepEqual(camState, createDefaultCameraState());
  assert.equal(reloaded.state.nextPhotoSeq, 1);
  assert.equal(reloaded.state.photos.length, 0);
});

test("Chat bot covers all reply branches (back_mark, frontCam, noHotspot) and phase1-sandbox.json schema is valid", () => {
  // 1) Schema consistency check for phase1-sandbox.json
  assert.equal(typeof caseData.id, "string");
  assert.equal(typeof caseData.clock, "string");
  assert.ok(Number.isFinite(caseData.corpse?.thermometerC));
  assert.ok(Array.isArray(caseData.corpse?.trayItems) && caseData.corpse.trayItems.length > 0);
  for (const item of caseData.corpse.trayItems) {
    assert.ok(typeof item.id === "string" && item.id.trim());
    assert.ok(typeof item.label === "string" && item.label.trim());
    assert.ok(typeof item.note === "string" && item.note.trim());
  }

  const chatTest = caseData.chats?.find((c) => c.id === "chat_test");
  assert.ok(chatTest, "chat_test thread missing in phase1-sandbox.json");
  assert.ok(replyTextOf(chatTest.replies?.frontCam).length > 0, "frontCam reply missing");
  assert.ok(replyTextOf(chatTest.replies?.noHotspot).length > 0, "noHotspot reply missing");

  assert.ok(Array.isArray(caseData.hotspots) && caseData.hotspots.length >= 2);
  for (const hs of caseData.hotspots) {
    assert.ok(typeof hs.id === "string" && hs.id.trim());
    assert.ok(["front", "back", "both"].includes(hs.side || "front"));
    assert.ok(Number.isFinite(hs.x) && Number.isFinite(hs.y));
    assert.ok(Number.isFinite(hs.radius) && hs.radius > 0);
    assert.ok(
      replyTextOf(chatTest.replies?.byHotspot?.[hs.id]).length > 0,
      `Missing chat_test reply for hotspot ${hs.id}`
    );
  }

  // 2) Exercise back_mark, frontCam, and noHotspot reply branches
  const store = new GameStore({
    adapter: new StorageAdapter(createMemoryStorage()),
    caseData,
  });

  // back_mark (corpse flipped + PHOTO 1x on back_mark)
  store.toggleCorpseFlip();
  const capBack = store.capturePhoto({
    mode: "PHOTO",
    zoom: "1x",
    facing: "back",
    pan: { x: 0, y: 0 },
    focusPoint: { x: 0.5, y: 0.488 },
    now: 20000,
  });
  assert.equal(capBack.ok, true);
  assert.equal(capBack.photo.hotspotId, "back_mark");
  const resBack = store.sendPhotoToChat("chat_test", capBack.photo.id, caseData);
  assert.equal(resBack.ok, true);
  assert.equal(resBack.botMessage.text, replyTextOf(chatTest.replies.byHotspot.back_mark));

  // frontCam
  const capFront = store.capturePhoto({
    mode: "PHOTO",
    zoom: "1x",
    facing: "front",
    now: 20500,
  });
  assert.equal(capFront.ok, true);
  assert.equal(capFront.photo.hotspotId, null);
  const resFront = store.sendPhotoToChat("chat_test", capFront.photo.id, caseData);
  assert.equal(resFront.ok, true);
  assert.equal(resFront.botMessage.text, replyTextOf(chatTest.replies.frontCam));

  // noHotspot (empty corner of autopsy room)
  const capEmpty = store.capturePhoto({
    mode: "PHOTO",
    zoom: "1x",
    facing: "back",
    pan: { x: 0, y: 0 },
    focusPoint: { x: 0.12, y: 0.88 },
    now: 21000,
  });
  assert.equal(capEmpty.ok, true);
  assert.equal(capEmpty.photo.hotspotId, null);
  const resEmpty = store.sendPhotoToChat("chat_test", capEmpty.photo.id, caseData);
  assert.equal(resEmpty.ok, true);
  assert.equal(resEmpty.botMessage.text, replyTextOf(chatTest.replies.noHotspot));
});

test("Cross-check: every juice.sfx in phase1-sandbox.json exists in sfx-cues.json", () => {
  assert.ok(sfxData && typeof sfxData.cues === "object" && !Array.isArray(sfxData.cues));
  const validCues = new Set(Object.keys(sfxData.cues));
  assert.ok(validCues.size >= 10, "sfx-cues.json should define core foley/ui/ambient cues");

  const foundJuiceSfx = [];
  const walkObj = (node, trail) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((item, i) => walkObj(item, `${trail}[${i}]`));
      return;
    }
    if (node.juice && typeof node.juice === "object" && node.juice.sfx !== undefined) {
      assert.equal(typeof node.juice.sfx, "string", `Invalid juice.sfx type at ${trail}`);
      assert.ok(
        validCues.has(node.juice.sfx),
        `Unknown juice.sfx "${node.juice.sfx}" at ${trail} — not found in src/cases/sfx-cues.json`
      );
      foundJuiceSfx.push(node.juice.sfx);
    }
    for (const [k, v] of Object.entries(node)) {
      walkObj(v, trail ? `${trail}.${k}` : k);
    }
  };

  walkObj(caseData, "phase1-sandbox");
  assert.ok(foundJuiceSfx.length >= 4, "Expected juice.sfx cues on chat_test replies");
});

test("Paper 2.5D flip guard blocks rapid re-entrant flips and parallax stays bounded", () => {
  const guard = createFlipGuard(false);
  assert.equal(guard.isFlipping(), false);
  assert.equal(guard.isFlipped(), false);

  // Unchanged target is rejected
  const noop = guard.requestFlip(false);
  assert.equal(noop.accepted, false);
  assert.equal(noop.reason, "unchanged");

  // First flip accepted
  const first = guard.requestFlip(true);
  assert.equal(first.accepted, true);
  assert.equal(guard.isFlipping(), true);

  // Rapid spam while flipping MUST be rejected as busy
  const spam1 = guard.requestFlip(false);
  assert.equal(spam1.accepted, false);
  assert.equal(spam1.reason, "busy");
  const spam2 = guard.requestFlip(true);
  assert.equal(spam2.accepted, false);
  assert.equal(spam2.reason, "busy");

  // Complete flip releases guard and updates state
  const after = guard.completeFlip();
  assert.equal(after, true);
  assert.equal(guard.isFlipping(), false);
  assert.equal(guard.isFlipped(), true);

  // Next flip works and forceReset clears cleanly
  const backFlip = guard.requestFlip(false);
  assert.equal(backFlip.accepted, true);
  guard.forceReset(false);
  assert.equal(guard.isFlipping(), false);
  assert.equal(guard.isFlipped(), false);

  // Parallax math produces finite bounded offsets
  const off = computeParallaxOffset({
    focusPoint: { x: 0.9, y: 0.1 },
    pan: { x: 120, y: -100 },
    zoomScale: 2.1,
    depth: -0.6,
  });
  assert.ok(Number.isFinite(off.x) && Number.isFinite(off.y));
  assert.ok(Math.abs(off.x) <= 30 && Math.abs(off.y) <= 25);
});
