/**
 * Reusable Paper-Cut Shadow Puppetry & 2.5D Sticker Helper (PixiJS v8 ES Module).
 * Enforces PaperCut Core art rules:
 *  - Cutout edge: #EFEBE0 (1.5px)
 *  - Layered offset shadow: #161B33 alpha 0.25-0.38 (NO DropShadowFilter)
 *  - Spring/squash interpolation for paper-doll & pop-up motion
 */

export const PAPER_CUT_EDGE = 0xefebe0;
export const PAPER_SHADOW_COLOR = 0x161b33;

/**
 * Draw a paper-cut rounded shape with layered offset shadow + crisp paper edge.
 */
export function createPaperCutPart(PIXI, {
  drawShape,
  fillColor,
  shadowOffsetX = 4,
  shadowOffsetY = 6,
  shadowAlpha = 0.32,
  edgeWidth = 1.5,
  edgeColor = PAPER_CUT_EDGE,
}) {
  const group = new PIXI.Container();

  const shadow = new PIXI.Graphics();
  drawShape(shadow);
  shadow.fill({ color: PAPER_SHADOW_COLOR, alpha: shadowAlpha });
  shadow.position.set(shadowOffsetX, shadowOffsetY);

  const body = new PIXI.Graphics();
  drawShape(body);
  body.fill({ color: fillColor });
  if (edgeWidth > 0) {
    body.stroke({ color: edgeColor, width: edgeWidth, alpha: 0.92 });
  }

  group.addChild(shadow, body);
  return { group, shadow, body };
}

/**
 * Step a damped spring value (for paper flip, tray pop-up, or subtle breathing).
 */
export function stepSpring(current, target, velocity, stiffness = 180, damping = 18, dt = 1 / 30) {
  const force = (target - current) * stiffness;
  const nextVel = (velocity + force * dt) * Math.max(0, 1 - damping * dt);
  const nextVal = current + nextVel * dt;
  return { value: nextVal, velocity: nextVel };
}
