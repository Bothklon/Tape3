/**
 * Reusable Cold-Press Watercolor Paper Grain Overlay (PixiJS v8 ES Module).
 * Generates a tileable procedural paper texture once and scales inversely with zoom
 * so grain stays crisp and never looks blocky at 2x zoom.
 */

export function createPaperGrainCanvas(size = 128) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // Warm off-white cold-press base (#EFEBE0)
  ctx.fillStyle = "#efebe0";
  ctx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random grain for repeatable texture
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rand() - 0.5) * 26;
    data[i] = Math.min(255, Math.max(0, data[i] + n));
    data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + n));
    data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + n * 0.9));
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // Subtle horizontal/vertical cotton fibers
  ctx.strokeStyle = "rgba(80, 92, 96, 0.08)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 36; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * 14;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * len, y + (rand() - 0.5) * len);
    ctx.stroke();
  }

  return canvas;
}

export function createPaperOverlay(PIXI, width, height, alpha = 0.16) {
  const canvas = createPaperGrainCanvas(128);
  const texture = PIXI.Texture.from(canvas);
  const sprite = new PIXI.TilingSprite({
    texture,
    width,
    height,
  });
  sprite.blendMode = "multiply";
  sprite.alpha = alpha;
  sprite.eventMode = "none";

  return {
    sprite,
    resize(w, h) {
      sprite.width = w;
      sprite.height = h;
    },
    setZoomCompensation(scale) {
      // Keep paper grain subtle and fine even when camera zooms to 2x
      const inv = 1 / Math.max(0.75, Math.min(scale, 1.5));
      sprite.tileScale.set(inv, inv);
    },
    destroy() {
      sprite.destroy({ texture: true, textureSource: true });
    },
  };
}
