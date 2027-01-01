/**
 * Reusable Procedural Foley Engine (Web Audio API, zero external audio assets).
 * Unlocks cleanly on first user gesture (Audio Unlock screen).
 */

export function createFoleyEngine() {
  let ctx = null;
  let unlocked = false;

  function ensureContext() {
    if (!ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
      }
    }
    return ctx;
  }

  async function unlock() {
    const c = ensureContext();
    if (!c) {
      unlocked = true;
      return true;
    }
    if (c.state === "suspended") {
      try {
        await c.resume();
      } catch {
        // ignore if blocked
      }
    }
    unlocked = true;
    return true;
  }

  function playTone({ freq = 600, endFreq = 320, duration = 0.06, type = "triangle", gain = 0.08 } = {}) {
    if (!unlocked) return;
    const c = ensureContext();
    if (!c || c.state !== "running") return;

    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  return {
    unlock,
    isUnlocked: () => unlocked,
    play(cue) {
      switch (cue) {
        case "shutter":
          playTone({ freq: 1100, endFreq: 240, duration: 0.045, type: "square", gain: 0.06 });
          setTimeout(() => playTone({ freq: 720, endFreq: 180, duration: 0.04, type: "triangle", gain: 0.05 }), 48);
          break;
        case "uv":
          playTone({ freq: 440, endFreq: 660, duration: 0.09, type: "sine", gain: 0.06 });
          break;
        case "thermometer":
          playTone({ freq: 1480, endFreq: 1480, duration: 0.08, type: "sine", gain: 0.06 });
          setTimeout(() => playTone({ freq: 1760, endFreq: 1760, duration: 0.1, type: "sine", gain: 0.06 }), 110);
          break;
        case "flip":
          playTone({ freq: 210, endFreq: 120, duration: 0.12, type: "triangle", gain: 0.08 });
          break;
        case "tray":
          playTone({ freq: 520, endFreq: 380, duration: 0.07, type: "sine", gain: 0.05 });
          break;
        case "tap":
        default:
          playTone({ freq: 560, endFreq: 420, duration: 0.03, type: "sine", gain: 0.035 });
          break;
      }
    },
  };
}
