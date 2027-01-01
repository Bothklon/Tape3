/**
 * Reusable 2.5D Shadow-Box Paper-Craft FX Module (PixiJS v8 ES Module).
 * Designed as a game-agnostic 70% core module usable across all PaperCut Core games:
 *  - Pure 2.5D Parallax offset math & RenderGroup depth controller
 *  - Pure Flip Guard (prevents rapid-tap flip spam & RenderTexture leaks)
 *  - PerspectiveMesh 0 -> 180 deg Y-axis diorama flip with immediate destroy(true)
 *  - Graphics.cut() Cut-out spotlight overlay (zero BlurFilter / DropShadowFilter)
 *  - Pre-baked quarter-resolution DoF backdrop fader for macro 2x zoom
 *  - Pendulum spring physics for hanging paper tags/props
 */

/**
 * Pure 2.5D parallax offset calculation (headless-testable).
 * depth < 0 moves slower/opposite (background), depth > 0 moves faster (foreground).
 */
export function computeParallaxOffset({
  focusPoint = { x: 0.5, y: 0.5 },
  pan = { x: 0, y: 0 },
  zoomScale = 1,
  depth = 0,
  maxShiftX = 18,
  maxShiftY = 14,
} = {}) {
  const fx = Number.isFinite(focusPoint?.x) ? focusPoint.x - 0.5 : 0;
  const fy = Number.isFinite(focusPoint?.y) ? focusPoint.y - 0.5 : 0;
  const px = Number.isFinite(pan?.x) ? pan.x : 0;
  const py = Number.isFinite(pan?.y) ? pan.y : 0;
  const scaleBoost = Math.min(1.6, Math.max(0.75, Number.isFinite(zoomScale) ? zoomScale : 1));

  const rawX = (-fx * maxShiftX * 1.4 - px * 0.09) * depth * scaleBoost;
  const rawY = (-fy * maxShiftY * 1.4 - py * 0.09) * depth * scaleBoost;

  const limitX = Math.abs(maxShiftX * depth * 1.6);
  const limitY = Math.abs(maxShiftY * depth * 1.6);

  return {
    x: Math.round(Math.max(-limitX, Math.min(limitX, rawX)) * 100) / 100,
    y: Math.round(Math.max(-limitY, Math.min(limitY, rawY)) * 100) / 100,
  };
}

/**
 * Pure state guard for 180-degree flip animations (headless-testable).
 * Blocks re-entrant / rapid-tap flips while an animation is active.
 */
export function createFlipGuard(initialFlipped = false) {
  let flipped = Boolean(initialFlipped);
  let flipping = false;
  let pendingTarget = flipped;

  return {
    isFlipping: () => flipping,
    isFlipped: () => flipped,
    requestFlip(nextFlipped) {
      const target = Boolean(nextFlipped);
      if (flipping) {
        return { accepted: false, reason: "busy", flipped, target };
      }
      if (target === flipped) {
        return { accepted: false, reason: "unchanged", flipped, target };
      }
      flipping = true;
      pendingTarget = target;
      return { accepted: true, from: flipped, to: target };
    },
    completeFlip() {
      flipped = pendingTarget;
      flipping = false;
      return flipped;
    },
    forceReset(value = false) {
      flipped = Boolean(value);
      pendingTarget = flipped;
      flipping = false;
      return flipped;
    },
  };
}

/**
 * Multi-layer 2.5D Shadow-Box Parallax Rig for PixiJS v8 RenderGroups.
 */
export function createParallaxRig() {
  const layers = [];

  function addLayer(target, { depth = 0, baseX = target.x, baseY = target.y, renderGroup = true } = {}) {
    if (renderGroup && "isRenderGroup" in target) {
      target.isRenderGroup = true;
    }
    layers.push({
      target,
      depth,
      baseX,
      baseY,
      curX: 0,
      curY: 0,
    });
  }

  function update({ focusPoint, pan, zoomScale, dt = 0.033 }) {
    const k = Math.min(1, dt * 8);
    for (const layer of layers) {
      const off = computeParallaxOffset({
        focusPoint,
        pan,
        zoomScale,
        depth: layer.depth,
      });
      layer.curX += (off.x - layer.curX) * k;
      layer.curY += (off.y - layer.curY) * k;
      layer.target.position.set(layer.baseX + layer.curX, layer.baseY + layer.curY);
    }
  }

  function reset() {
    for (const layer of layers) {
      layer.curX = 0;
      layer.curY = 0;
      layer.target.position.set(layer.baseX, layer.baseY);
    }
  }

  return { addLayer, update, reset };
}

/**
 * Pendulum spring helper for top-pivoted paper tags and hanging props.
 */
export function createPendulumSpring({ baseRotation = 0, stiffness = 95, damping = 6.5 } = {}) {
  let angle = baseRotation;
  let velocity = 0;

  return {
    kick(impulse = 0.14) {
      velocity += impulse;
    },
    step(dt = 0.033) {
      const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
      const force = -stiffness * (angle - baseRotation) - damping * velocity;
      velocity += force * safeDt;
      angle += velocity * safeDt;
      return angle;
    },
    getAngle: () => angle,
  };
}

/**
 * PixiJS v8 PerspectiveMesh 0 -> 180 deg Y-axis flip controller.
 * Captures 1x temporary RenderTextures for front/back, animates a single PerspectiveMesh,
 * swaps faces at 90 deg, and immediately calls destroy(true) on all temporary GPU resources.
 */
export function createPerspectiveFlipController(
  PIXI,
  {
    renderer,
    parent,
    frontNode,
    backNode,
    captureWidth = 260,
    captureHeight = 460,
    pivotOffsetX = 130,
    pivotOffsetY = 230,
    durationMs = 360,
    initialFlipped = false,
  }
) {
  const guard = createFlipGuard(initialFlipped);
  let activeAnim = null;
  let activeRenderTextures = 0;

  function cleanupAnim() {
    if (!activeAnim) return;
    const { mesh, fromTex, toTex } = activeAnim;
    activeAnim = null;

    if (mesh) {
      if (mesh.parent) mesh.parent.removeChild(mesh);
      mesh.destroy();
    }
    if (fromTex) {
      fromTex.destroy(true);
      activeRenderTextures = Math.max(0, activeRenderTextures - 1);
    }
    if (toTex) {
      toTex.destroy(true);
      activeRenderTextures = Math.max(0, activeRenderTextures - 1);
    }
  }

  function renderNodeToTempTexture(node) {
    const rt = PIXI.RenderTexture.create({
      width: captureWidth,
      height: captureHeight,
      resolution: 1,
    });
    activeRenderTextures += 1;

    const prevVisible = node.visible;
    const prevParent = node.parent;
    const prevX = node.x;
    const prevY = node.y;

    const tempStage = new PIXI.Container();
    node.visible = true;
    node.position.set(pivotOffsetX, pivotOffsetY);
    tempStage.addChild(node);

    try {
      renderer.render({ container: tempStage, target: rt, clear: true });
    } finally {
      tempStage.removeChild(node);
      if (prevParent) prevParent.addChild(node);
      node.position.set(prevX, prevY);
      node.visible = prevVisible;
      tempStage.destroy();
    }
    return rt;
  }

  function startFlip(nextFlipped, { onComplete } = {}) {
    const req = guard.requestFlip(nextFlipped);
    if (!req.accepted) {
      return req;
    }

    const fromNode = req.from ? backNode : frontNode;
    const toNode = req.to ? backNode : frontNode;

    let fromTex = null;
    let toTex = null;
    let mesh = null;

    try {
      fromTex = renderNodeToTempTexture(fromNode);
      toTex = renderNodeToTempTexture(toNode);

      const hasPerspectiveMesh = typeof PIXI.PerspectiveMesh === "function";
      if (hasPerspectiveMesh) {
        mesh = new PIXI.PerspectiveMesh({
          texture: fromTex,
          verticesX: 8,
          verticesY: 8,
          x0: 0,
          y0: 0,
          x1: captureWidth,
          y1: 0,
          x2: captureWidth,
          y2: captureHeight,
          x3: 0,
          y3: captureHeight,
        });
      } else {
        mesh = new PIXI.Sprite(fromTex);
        mesh.anchor.set(0.5);
      }

      mesh.position.set(-pivotOffsetX + (hasPerspectiveMesh ? 0 : captureWidth / 2), -pivotOffsetY + (hasPerspectiveMesh ? 0 : captureHeight / 2));
      parent.addChild(mesh);

      frontNode.visible = false;
      backNode.visible = false;

      activeAnim = {
        mesh,
        hasPerspectiveMesh,
        fromTex,
        toTex,
        toFlipped: req.to,
        elapsedMs: 0,
        durationMs,
        swapped: false,
        onComplete,
      };
      return { accepted: true, animated: true, to: req.to };
    } catch {
      // Safe fallback: clean any partial textures and swap immediately
      if (mesh) {
        if (mesh.parent) mesh.parent.removeChild(mesh);
        mesh.destroy();
      }
      if (fromTex) {
        fromTex.destroy(true);
        activeRenderTextures = Math.max(0, activeRenderTextures - 1);
      }
      if (toTex) {
        toTex.destroy(true);
        activeRenderTextures = Math.max(0, activeRenderTextures - 1);
      }
      guard.completeFlip();
      frontNode.visible = !req.to;
      backNode.visible = req.to;
      onComplete?.(req.to);
      return { accepted: true, animated: false, to: req.to };
    }
  }

  function update(dtSeconds) {
    if (!activeAnim) return;
    activeAnim.elapsedMs += Math.min(dtSeconds, 0.05) * 1000;
    const rawT = Math.min(1, activeAnim.elapsedMs / activeAnim.durationMs);
    // Smooth cubic ease-in-out
    const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
    const angle = t * Math.PI;

    // Swap texture at 90 degrees
    if (!activeAnim.swapped && angle >= Math.PI / 2) {
      activeAnim.swapped = true;
      activeAnim.mesh.texture = activeAnim.toTex;
    }

    const cosA = Math.abs(Math.cos(angle));
    const sinA = Math.sin(angle);
    const halfW = (captureWidth * Math.max(0.04, cosA)) / 2;
    const cx = captureWidth / 2;
    const keystone = sinA * Math.min(28, captureHeight * 0.065);
    const leftLead = angle < Math.PI / 2 ? keystone : -keystone;

    if (activeAnim.hasPerspectiveMesh && typeof activeAnim.mesh.setCorners === "function") {
      activeAnim.mesh.setCorners(
        cx - halfW,
        leftLead,
        cx + halfW,
        -leftLead,
        cx + halfW,
        captureHeight + leftLead,
        cx - halfW,
        captureHeight - leftLead
      );
    } else {
      activeAnim.mesh.scale.x = Math.max(0.05, cosA);
    }

    if (rawT >= 1) {
      const finalFlipped = guard.completeFlip();
      const cb = activeAnim.onComplete;
      cleanupAnim();
      frontNode.visible = !finalFlipped;
      backNode.visible = finalFlipped;
      cb?.(finalFlipped);
    }
  }

  function setImmediate(flipped) {
    cleanupAnim();
    const state = guard.forceReset(flipped);
    frontNode.visible = !state;
    backNode.visible = state;
    return state;
  }

  return {
    isFlipping: guard.isFlipping,
    isFlipped: guard.isFlipped,
    startFlip,
    update,
    setImmediate,
    getActiveRenderTextureCount: () => activeRenderTextures,
    destroy() {
      cleanupAnim();
      guard.forceReset(false);
    },
  };
}

/**
 * Cut-out UV Spotlight overlay using PixiJS v8 Graphics.cut().
 * Punches a crisp aperture out of the dark UV shroud so the UV glow & clues pop.
 */
export function createCutoutUvOverlay(PIXI, width, height) {
  const g = new PIXI.Graphics();
  g.visible = false;
  g.eventMode = "none";

  let lastX = width * 0.5;
  let lastY = height * 0.44;
  let lastR = 112;

  function redraw(cx, cy, radius) {
    lastX = cx;
    lastY = cy;
    lastR = radius;
    g.clear();
    g.rect(0, 0, width, height).fill({ color: 0x140826, alpha: 0.54 });
    if (typeof g.cut === "function") {
      g.circle(cx, cy, radius).cut();
    }
    // Subtle violet inner rim around the cut aperture
    g.circle(cx, cy, radius).stroke({ color: 0xb980ff, width: 1.5, alpha: 0.28 });
  }

  redraw(lastX, lastY, lastR);

  return {
    graphics: g,
    setActive(active) {
      g.visible = Boolean(active);
    },
    setSpot(cx, cy, radius = 112) {
      if (
        Math.abs(cx - lastX) > 0.75 ||
        Math.abs(cy - lastY) > 0.75 ||
        Math.abs(radius - lastR) > 1
      ) {
        redraw(cx, cy, radius);
      }
    },
    destroy() {
      g.destroy();
    },
  };
}

/**
 * Pre-baked Quarter-Res Depth-of-Field (DoF) backdrop layer.
 * Zero runtime BlurFilter — fades a 1/4-res soft texture smoothly when zooming to 2x.
 */
export function createPrebakedDofLayer(PIXI, { width, height, sourceCanvas = null } = {}) {
  let canvas = sourceCanvas;
  if (!canvas && typeof document !== "undefined") {
    const qW = Math.max(48, Math.round(width / 4));
    const qH = Math.max(96, Math.round(height / 4));
    canvas = document.createElement("canvas");
    canvas.width = qW;
    canvas.height = qH;
    const ctx = canvas.getContext("2d");

    // Soft defocused cold morgue wall bokeh wash (quarter-res, scaled up smoothly by GPU bilinear)
    const grad = ctx.createLinearGradient(0, 0, 0, qH);
    grad.addColorStop(0, "#192a31");
    grad.addColorStop(0.4, "#132026");
    grad.addColorStop(1, "#0a1116");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, qW, qH);

    // Soft out-of-focus cooler silhouettes & overhead fluorescent bloom
    ctx.fillStyle = "rgba(180, 224, 218, 0.14)";
    ctx.beginPath();
    ctx.ellipse(qW * 0.5, qH * 0.08, qW * 0.42, qH * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(38, 56, 62, 0.55)";
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(qW * (0.07 + i * 0.3), qH * 0.1, qW * 0.25, qH * 0.1);
    }
  }

  const texture = PIXI.Texture.from(canvas);
  const sprite = new PIXI.Sprite(texture);
  sprite.width = width;
  sprite.height = height;
  sprite.alpha = 0;
  sprite.visible = false;
  sprite.eventMode = "none";

  let targetAlpha = 0;

  return {
    sprite,
    setZoomScale(scale) {
      // Fade in pre-baked DoF smoothly only above 1.35x (reaches full 0.78 at 2x)
      targetAlpha = scale > 1.35 ? Math.min(0.78, ((scale - 1.35) / 0.75) * 0.78) : 0;
    },
    update(dt = 0.033) {
      const k = Math.min(1, dt * 8);
      sprite.alpha += (targetAlpha - sprite.alpha) * k;
      sprite.visible = sprite.alpha > 0.015;
    },
    destroy() {
      sprite.destroy({ texture: true, textureSource: true });
    },
  };
}
