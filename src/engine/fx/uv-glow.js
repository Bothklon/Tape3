/**
 * Reusable Quarter-Resolution UV Glow & Wash FX (PixiJS v8 ES Module).
 * Uses radial gradient canvas texture + 'add'/'screen' blendMode.
 * Zero BlurFilter / DropShadowFilter for steady 30 FPS on mobile GPUs.
 */

export function createUvGlowCanvas(size = 128) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
  grad.addColorStop(0.0, "rgba(185, 128, 255, 0.72)"); // #B980FF
  grad.addColorStop(0.45, "rgba(123, 63, 228, 0.42)"); // #7B3FE4
  grad.addColorStop(0.8, "rgba(76, 30, 148, 0.14)");
  grad.addColorStop(1.0, "rgba(20, 10, 40, 0.0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export function createUvGlowRig(PIXI, width, height) {
  const container = new PIXI.Container();
  container.visible = false;
  container.eventMode = "none";

  // Quarter-res ambient purple wash (flat Graphics, no filter)
  const wash = new PIXI.Graphics();
  wash.rect(0, 0, width, height).fill({ color: 0x26124a, alpha: 0.44 });
  container.addChild(wash);

  // Quarter-res radial spotlight texture scaled up smoothly
  const glowCanvas = createUvGlowCanvas(128);
  const glowTex = PIXI.Texture.from(glowCanvas);
  const spot = new PIXI.Sprite(glowTex);
  spot.anchor.set(0.5);
  spot.width = Math.round(width * 0.78);
  spot.height = Math.round(width * 0.78);
  spot.position.set(width * 0.5, height * 0.44);
  spot.blendMode = "screen";
  spot.alpha = 0.92;
  container.addChild(spot);

  return {
    container,
    spot,
    setActive(active) {
      container.visible = Boolean(active);
    },
    setSpotPosition(x, y) {
      spot.position.set(x, y);
    },
    resize(w, h) {
      wash.clear().rect(0, 0, w, h).fill({ color: 0x26124a, alpha: 0.44 });
      spot.width = Math.round(w * 0.78);
      spot.height = Math.round(w * 0.78);
    },
    destroy() {
      spot.destroy({ texture: true, textureSource: true });
      wash.destroy();
      container.destroy({ children: true });
    },
  };
}
