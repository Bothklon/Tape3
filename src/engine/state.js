/**
 * Tape3 State Management, Save Schema v1, StorageAdapter, and Photo/Chat pure helpers.
 * Zero DOM / PixiJS dependencies — safe to run directly in Node tests.
 */

import {
  VALID_FACINGS,
  VALID_MODES,
  VALID_ZOOMS,
  clampFocusPoint,
  clampPan,
  evaluateHotspot,
} from "./camera-math.js";

export const SAVE_VERSION = 1;
export const STORAGE_KEY = "tape3_save_v1";
export const MAX_PHOTOS = 60;
export const SHUTTER_COOLDOWN_MS = 250;

const VALID_VIEW_MODES = new Set(["autopsy", "phone", "camera"]);
const VALID_APPS = new Set(["home", "camera", "gallery", "chat", "phone", "ereport"]);

export const createInitialState = () => ({
  saveVersion: SAVE_VERSION,
  currentCaseId: "phase1_sandbox",
  viewMode: "autopsy", // "autopsy" | "phone" | "camera"
  activeApp: "home", // "home" | "camera" | "gallery" | "chat" | "phone" | "ereport"
  isRetry: false,
  distortion: 0, // 0..4 (active in Phase 2)
  fakeClock: "02:14",
  corpseFlipped: false,
  trayOpen: false,
  toolReadings: {
    thermometer: null,
  },
  inspectedHotspots: [],
  photos: [],
  nextPhotoSeq: 1,
  sentPhotosByChat: {},
  chatMessages: {}, // { chat_test: [ { id, sender, text, photoId?, clock } ] }
  campaignFlags: {},
  outcomesUnlocked: {},
});

function sanitizeNumber(value, fallback, min = -Infinity, max = Infinity) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function sanitizePhotoRecord(raw, index) {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : `cap_${String(index + 1).padStart(3, "0")}`;
  const mode = VALID_MODES.includes(raw.mode) ? raw.mode : "PHOTO";
  const zoom = VALID_ZOOMS.includes(raw.zoom) ? raw.zoom : "1x";
  const facing = VALID_FACINGS.includes(raw.facing) ? raw.facing : "back";
  const hotspotId = facing === "front" ? null : (typeof raw.hotspotId === "string" && raw.hotspotId ? raw.hotspotId : null);

  return {
    id,
    caseId: typeof raw.caseId === "string" && raw.caseId ? raw.caseId : "phase1_sandbox",
    hotspotId,
    mode,
    zoom,
    facing,
    isLive: Boolean(raw.isLive),
    flash: mode === "PHOTO" ? Boolean(raw.flash) : false,
    pan: clampPan(raw.pan, zoom),
    focusPoint: clampFocusPoint(raw.focusPoint),
    corpseFlipped: Boolean(raw.corpseFlipped),
    capturedAtClock: typeof raw.capturedAtClock === "string" && raw.capturedAtClock ? raw.capturedAtClock : "02:14",
    distortionAtCapture: sanitizeNumber(raw.distortionAtCapture, 0, 0, 4),
  };
}

/**
 * Resolve a chat reply entry supporting both legacy plain string and Phase 1.5+ `{ text, juice }`.
 */
export function resolveReplyEntry(entry, fallbackText) {
  if (typeof entry === "string" && entry.trim()) {
    return { text: entry, juice: null };
  }
  if (entry && typeof entry === "object" && typeof entry.text === "string" && entry.text.trim()) {
    const rawJuice = entry.juice && typeof entry.juice === "object" && !Array.isArray(entry.juice)
      ? {
          ...(typeof entry.juice.anim === "string" ? { anim: entry.juice.anim } : {}),
          ...(typeof entry.juice.fx === "string" ? { fx: entry.juice.fx } : {}),
          ...(typeof entry.juice.sfx === "string" ? { sfx: entry.juice.sfx } : {}),
        }
      : null;
    const juice = rawJuice && Object.keys(rawJuice).length > 0 ? rawJuice : null;
    return { text: entry.text, juice };
  }
  return { text: fallbackText, juice: null };
}

/**
 * Migrate and sanitize loaded state so corrupt JSON, NaN, or missing fields never crash the game.
 */
export function sanitizeState(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== "object") return base;

  // Schema migration hook (v0 -> v1 if ever encountered)
  const migrated = { ...raw };
  if (typeof migrated.saveVersion !== "number" || migrated.saveVersion < SAVE_VERSION) {
    migrated.saveVersion = SAVE_VERSION;
  }

  const thermRaw = migrated.toolReadings?.thermometer;
  const thermometer = thermRaw === null || thermRaw === undefined
    ? null
    : (Number.isFinite(Number(thermRaw)) ? Math.round(Number(thermRaw) * 10) / 10 : null);

  const rawPhotos = Array.isArray(migrated.photos) ? migrated.photos : [];
  const photos = rawPhotos
    .map((p, idx) => sanitizePhotoRecord(p, idx))
    .filter(Boolean)
    .slice(-MAX_PHOTOS);

  const inspectedHotspots = Array.isArray(migrated.inspectedHotspots)
    ? [...new Set(migrated.inspectedHotspots.filter((x) => typeof x === "string" && x.trim()))]
    : [];

  const sentPhotosByChat = {};
  if (migrated.sentPhotosByChat && typeof migrated.sentPhotosByChat === "object" && !Array.isArray(migrated.sentPhotosByChat)) {
    for (const [chatId, list] of Object.entries(migrated.sentPhotosByChat)) {
      if (Array.isArray(list)) {
        sentPhotosByChat[chatId] = list.filter((id) => typeof id === "string" && id.trim());
      }
    }
  }

  const chatMessages = {};
  if (migrated.chatMessages && typeof migrated.chatMessages === "object" && !Array.isArray(migrated.chatMessages)) {
    for (const [chatId, msgs] of Object.entries(migrated.chatMessages)) {
      if (Array.isArray(msgs)) {
        chatMessages[chatId] = msgs
          .filter((m) => m && typeof m === "object" && typeof m.text === "string")
          .map((m, i) => ({
            id: typeof m.id === "string" ? m.id : `msg_${i}`,
            sender: m.sender === "player" ? "player" : "bot",
            text: m.text,
            photoId: typeof m.photoId === "string" ? m.photoId : null,
            clock: typeof m.clock === "string" ? m.clock : "02:14",
            ...(m.juice && typeof m.juice === "object" && !Array.isArray(m.juice) ? { juice: { ...m.juice } } : {}),
          }));
      }
    }
  }

  return {
    saveVersion: SAVE_VERSION,
    currentCaseId: typeof migrated.currentCaseId === "string" && migrated.currentCaseId ? migrated.currentCaseId : base.currentCaseId,
    viewMode: VALID_VIEW_MODES.has(migrated.viewMode) ? migrated.viewMode : base.viewMode,
    activeApp: VALID_APPS.has(migrated.activeApp) ? migrated.activeApp : base.activeApp,
    isRetry: Boolean(migrated.isRetry),
    distortion: sanitizeNumber(migrated.distortion, 0, 0, 4),
    fakeClock: typeof migrated.fakeClock === "string" && migrated.fakeClock ? migrated.fakeClock : base.fakeClock,
    corpseFlipped: Boolean(migrated.corpseFlipped),
    trayOpen: Boolean(migrated.trayOpen),
    toolReadings: {
      thermometer,
    },
    inspectedHotspots,
    photos,
    nextPhotoSeq: Math.max(
      photos.length + 1,
      Math.floor(sanitizeNumber(migrated.nextPhotoSeq, photos.length + 1, 1, 1e9))
    ),
    sentPhotosByChat,
    chatMessages,
    campaignFlags: migrated.campaignFlags && typeof migrated.campaignFlags === "object" && !Array.isArray(migrated.campaignFlags)
      ? { ...migrated.campaignFlags }
      : {},
    outcomesUnlocked: migrated.outcomesUnlocked && typeof migrated.outcomesUnlocked === "object" && !Array.isArray(migrated.outcomesUnlocked)
      ? { ...migrated.outcomesUnlocked }
      : {},
  };
}

/**
 * StorageAdapter abstracting persistence (default: localStorage, injectable memory storage for Node tests).
 */
export class StorageAdapter {
  constructor(backend = null, key = STORAGE_KEY) {
    this.key = key;
    this.backend = backend || (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : createMemoryStorage());
  }

  load() {
    try {
      const raw = this.backend.getItem(this.key);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      return sanitizeState(parsed);
    } catch {
      return createInitialState();
    }
  }

  save(state) {
    try {
      const clean = sanitizeState(state);
      this.backend.setItem(this.key, JSON.stringify(clean));
      return true;
    } catch {
      return false;
    }
  }

  reset() {
    try {
      this.backend.removeItem(this.key);
    } catch {
      // ignore
    }
    return createInitialState();
  }
}

export function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

/**
 * Store manager with auto-save, shutter cooldown, MAX_PHOTOS cap, and case chat response helper.
 */
export class GameStore {
  constructor({ adapter = new StorageAdapter(), caseData = null } = {}) {
    this.adapter = adapter;
    this.caseData = caseData;
    this.state = this.adapter.load();
    this.listeners = new Set();
    this.resetListeners = new Set();
    this._lastShutterAt = -Infinity;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onReset(fn) {
    this.resetListeners.add(fn);
    return () => this.resetListeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) {
      fn(this.state);
    }
  }

  persist() {
    this.adapter.save(this.state);
    this.notify();
  }

  setState(updater) {
    const next = typeof updater === "function" ? updater(this.state) : { ...this.state, ...updater };
    this.state = sanitizeState(next);
    this.persist();
    return this.state;
  }

  reset() {
    this.state = this.adapter.reset();
    this._lastShutterAt = -Infinity;
    for (const fn of this.resetListeners) {
      fn(this.state);
    }
    this.notify();
    return this.state;
  }

  measureThermometer(tempC) {
    const reading = sanitizeNumber(tempC, 26.4, -10, 50);
    return this.setState((s) => ({
      ...s,
      toolReadings: {
        ...s.toolReadings,
        thermometer: Math.round(reading * 10) / 10,
      },
    }));
  }

  toggleCorpseFlip() {
    return this.setState((s) => ({
      ...s,
      corpseFlipped: !s.corpseFlipped,
    }));
  }

  toggleTray() {
    return this.setState((s) => ({
      ...s,
      trayOpen: !s.trayOpen,
    }));
  }

  /**
   * Capture a PhotoRecord, enforcing:
   * - 250ms shutter cooldown
   * - VIDEO mode rejected (returns { ok: false, reason: "video_stub" })
   * - Re-evaluates hotspotId from live camera state
   * - Enforces MAX_PHOTOS = 60 cap
   */
  capturePhoto({
    mode = "PHOTO",
    zoom = "1x",
    facing = "back",
    isLive = false,
    flash = false,
    pan = { x: 0, y: 0 },
    focusPoint = { x: 0.5, y: 0.5 },
    hotspots = this.caseData?.hotspots || [],
    now = Date.now(),
  } = {}) {
    if (mode === "VIDEO") {
      return { ok: false, reason: "video_stub" };
    }
    if (now - this._lastShutterAt < SHUTTER_COOLDOWN_MS) {
      return { ok: false, reason: "cooldown" };
    }
    this._lastShutterAt = now;

    const safeMode = VALID_MODES.includes(mode) ? mode : "PHOTO";
    const safeZoom = VALID_ZOOMS.includes(zoom) ? zoom : "1x";
    const safeFacing = VALID_FACINGS.includes(facing) ? facing : "back";
    const safePan = safeFacing === "front" ? { x: 0, y: 0 } : clampPan(pan, safeZoom);
    const safeFocus = safeFacing === "front" ? { x: 0.5, y: 0.5 } : clampFocusPoint(focusPoint);

    const hotspotId = evaluateHotspot({
      hotspots,
      focusPoint: safeFocus,
      pan: safePan,
      zoom: safeZoom,
      mode: safeMode,
      facing: safeFacing,
      corpseFlipped: this.state.corpseFlipped,
    });

    const seq = Math.max(1, Math.floor(Number(this.state.nextPhotoSeq || this.state.photos.length + 1)));
    const stamp = Math.abs(Math.floor(now)).toString(36);
    const id = `cap_${String(seq).padStart(4, "0")}_${stamp}`;

    const record = {
      id,
      caseId: this.state.currentCaseId,
      hotspotId,
      mode: safeMode,
      zoom: safeZoom,
      facing: safeFacing,
      isLive: Boolean(isLive),
      flash: safeMode === "PHOTO" ? Boolean(flash) : false,
      pan: safePan,
      focusPoint: safeFocus,
      corpseFlipped: Boolean(this.state.corpseFlipped),
      capturedAtClock: this.state.fakeClock,
      distortionAtCapture: this.state.distortion,
    };

    const nextPhotos = [...this.state.photos, record].slice(-MAX_PHOTOS);
    const nextInspected = hotspotId && !this.state.inspectedHotspots.includes(hotspotId)
      ? [...this.state.inspectedHotspots, hotspotId]
      : this.state.inspectedHotspots;

    this.setState((s) => ({
      ...s,
      photos: nextPhotos,
      nextPhotoSeq: seq + 1,
      inspectedHotspots: nextInspected,
    }));

    return { ok: true, photo: record };
  }

  /**
   * Send an existing photo from Gallery into a chat thread and generate sandbox bot verification reply.
   */
  sendPhotoToChat(chatId, photoId, caseData = this.caseData) {
    const photo = this.state.photos.find((p) => p.id === photoId);
    if (!photo) {
      return { ok: false, reason: "photo_not_found" };
    }

    const threadCfg = caseData?.chats?.find((c) => c.id === chatId);
    const hotspotMeta = caseData?.hotspots?.find((h) => h.id === photo.hotspotId);

    const existingSent = this.state.sentPhotosByChat[chatId] || [];
    const existingMsgs = this.state.chatMessages[chatId] || [];

    const playerMsg = {
      id: `m_p_${existingMsgs.length + 1}`,
      sender: "player",
      text: `แนบภาพ ${photo.mode} ${photo.zoom}${photo.isLive ? " [LIVE]" : ""}`,
      photoId: photo.id,
      clock: this.state.fakeClock,
    };

    let resolved;
    if (photo.facing === "front") {
      resolved = resolveReplyEntry(
        threadCfg?.replies?.frontCam,
        "ได้รับภาพกล้องหน้าแล้ว (ไม่มีจุดตรวจบนศพ)"
      );
    } else if (photo.hotspotId && threadCfg?.replies?.byHotspot?.[photo.hotspotId]) {
      resolved = resolveReplyEntry(
        threadCfg.replies.byHotspot[photo.hotspotId],
        `ยืนยันรับหลักฐาน: ${hotspotMeta?.label || photo.hotspotId} (${photo.hotspotId}) ครบถ้วน`
      );
    } else if (photo.hotspotId) {
      resolved = {
        text: `ยืนยันรับหลักฐาน: ${hotspotMeta?.label || photo.hotspotId} (${photo.hotspotId}) ครบถ้วน`,
        juice: null,
      };
    } else {
      resolved = resolveReplyEntry(
        threadCfg?.replies?.noHotspot,
        "ได้รับรูปแล้ว แต่ยังไม่พบจุดตรวจสำคัญ ลองปรับโหมดหรือซูมใกล้ขึ้น"
      );
    }

    const botMsg = {
      id: `m_b_${existingMsgs.length + 2}`,
      sender: "bot",
      text: resolved.text,
      photoId: null,
      clock: this.state.fakeClock,
      ...(resolved.juice ? { juice: resolved.juice } : {}),
    };

    this.setState((s) => ({
      ...s,
      sentPhotosByChat: {
        ...s.sentPhotosByChat,
        [chatId]: [...existingSent, photo.id],
      },
      chatMessages: {
        ...s.chatMessages,
        [chatId]: [...existingMsgs, playerMsg, botMsg],
      },
    }));

    return { ok: true, photo, botMessage: botMsg, juice: resolved.juice };
  }
}
