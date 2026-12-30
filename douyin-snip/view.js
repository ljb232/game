import {
  ACESFilmicToneMapping,
  CanvasTexture,
  Color,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PCFSoftShadowMap,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { clamp, easeOutBack, lerp, noise1D, smoothstep } from './shared/game-core.js';
import { StudioStage } from './shared/studio.js';
import { pointerToCanvasUV } from './pointer-coordinates.js';
import {
  centeredBand,
  drawFittedText,
  isPointInteractive,
  placeCenteredHitbox,
  resolveSafeRegions,
} from './safe-layout.js';

const DEFAULT_FONT = '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
const NUM_FONT = '"Arial Rounded MT Bold", "PingFang SC", system-ui, sans-serif';
const INK = '#0a3f43';
const CREAM = '#fff4dc';
const YELLOW = '#ffcf3a';
const YELLOW_LIP = '#b47a08';
const RED = '#ff4f3a';
const TITLE_BANG = '#ff5a3c';
const GREEN = '#8dffb4';
const BTN_INK = '#0b3a40';

function viewportRect(width, height) {
  return { left: 0, top: 0, right: width, bottom: height };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function hitRect(rect, x, y, pad = 0) {
  return Boolean(
    rect &&
      x >= rect.x - pad &&
      x <= rect.x + rect.width + pad &&
      y >= rect.y - pad &&
      y <= rect.y + rect.height + pad,
  );
}

// Exact port of @keyframes againShakePop (2.55s loop) from src/index.css
function againShakePopTransform(timeSec) {
  const p = ((timeSec % 2.55) + 2.55) % 2.55 / 2.55;
  if (p >= 0.22) return { scale: 1, deg: 0 };
  const stops = [
    [0.0, 1.0, 0.0],
    [0.04, 1.1, -3.5],
    [0.08, 1.13, 3.5],
    [0.12, 1.11, -2.5],
    [0.16, 1.07, 2.0],
    [0.22, 1.0, 0.0],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (p <= b[0]) {
      const t = (p - a[0]) / Math.max(0.0001, b[0] - a[0]);
      // smooth ease-in-out
      const e = t * t * (3 - 2 * t);
      return { scale: lerp(a[1], b[1], e), deg: lerp(a[2], b[2], e) };
    }
  }
  return { scale: 1, deg: 0 };
}

function detectSoftwareGl(gl) {
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const info = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      if (/swiftshader|llvmpipe|software|mesa offscreen/i.test(info)) return true;
    }
  } catch {
    // ignore
  }
  return false;
}

function drawPillShadowText(ctx, text, x, y, inkOffset = 0.07, fontSize = 16) {
  ctx.fillStyle = INK;
  ctx.fillText(text, x, y + fontSize * inkOffset);
  ctx.fillStyle = CREAM;
  ctx.fillText(text, x, y);
}

function drawHeart(ctx, cx, cy, size, off, cracking, ct) {
  const s = size / 24;
  ctx.save();
  ctx.translate(cx, cy);
  const sc = cracking ? 1 + 0.9 * Math.sin(clamp(ct / 0.3) * Math.PI) : 1;
  const rot = cracking ? (Math.sin(ct * 60) * 14 * (1 - ct)) * Math.PI / 180 : 0;
  ctx.scale(sc, sc);
  ctx.rotate(rot);
  ctx.translate(-12 * s, -11 * s);

  // Drop shadow
  ctx.save();
  ctx.translate(0, 1.5 * s);
  ctx.beginPath();
  ctx.moveTo(12 * s, 20.6 * s);
  ctx.bezierCurveTo(5.8 * s, 16 * s, 2 * s, 12.3 * s, 2 * s, 7.7 * s);
  ctx.bezierCurveTo(2 * s, 4.4 * s, 4.5 * s, 2 * s, 7.5 * s, 2 * s);
  ctx.bezierCurveTo(9.4 * s, 2 * s, 11 * s, 2.9 * s, 12 * s, 4.5 * s);
  ctx.bezierCurveTo(13 * s, 2.9 * s, 14.6 * s, 2 * s, 16.5 * s, 2 * s);
  ctx.bezierCurveTo(19.5 * s, 2 * s, 22 * s, 4.4 * s, 22 * s, 7.7 * s);
  ctx.bezierCurveTo(22 * s, 12.3 * s, 18.2 * s, 16 * s, 12 * s, 20.6 * s);
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(12 * s, 20.6 * s);
  ctx.bezierCurveTo(5.8 * s, 16 * s, 2 * s, 12.3 * s, 2 * s, 7.7 * s);
  ctx.bezierCurveTo(2 * s, 4.4 * s, 4.5 * s, 2 * s, 7.5 * s, 2 * s);
  ctx.bezierCurveTo(9.4 * s, 2 * s, 11 * s, 2.9 * s, 12 * s, 4.5 * s);
  ctx.bezierCurveTo(13 * s, 2.9 * s, 14.6 * s, 2 * s, 16.5 * s, 2 * s);
  ctx.bezierCurveTo(19.5 * s, 2 * s, 22 * s, 4.4 * s, 22 * s, 7.7 * s);
  ctx.bezierCurveTo(22 * s, 12.3 * s, 18.2 * s, 16 * s, 12 * s, 20.6 * s);
  ctx.closePath();
  if (off && !(cracking && ct < 0.42)) {
    ctx.fillStyle = 'rgba(10, 63, 67, 0.55)';
    ctx.strokeStyle = 'rgba(255, 244, 220, 0.5)';
  } else {
    ctx.fillStyle = RED;
    ctx.strokeStyle = CREAM;
  }
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, 1.7 * s);
  ctx.stroke();

  if (cracking && ct > 0.08) {
    const a = 1 - smoothstep(0.6, 0.9, ct);
    if (a > 0.02) {
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.moveTo(12.5 * s, 4.2 * s);
      ctx.lineTo(10 * s, 8.6 * s);
      ctx.lineTo(13.8 * s, 11.2 * s);
      ctx.lineTo(10.8 * s, 16.4 * s);
      ctx.strokeStyle = CREAM;
      ctx.lineWidth = Math.max(1.2, 1.8 * s);
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawFlameIcon(ctx, cx, cy, h, color) {
  const s = h / 26;
  ctx.save();
  ctx.translate(cx - 10 * s, cy - 13 * s);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(10 * s, 0.8 * s);
  ctx.bezierCurveTo(10.6 * s, 5.1 * s, 17.8 * s, 8 * s, 17.8 * s, 16.1 * s);
  ctx.bezierCurveTo(17.8 * s, 21.1 * s, 14.3 * s, 24.8 * s, 10 * s, 24.8 * s);
  ctx.bezierCurveTo(5.7 * s, 24.8 * s, 2.2 * s, 21.3 * s, 2.2 * s, 16.6 * s);
  ctx.bezierCurveTo(2.2 * s, 12.9 * s, 4.4 * s, 10.6 * s, 5.5 * s, 8 * s);
  ctx.bezierCurveTo(6.4 * s, 9.1 * s, 7 * s, 10.1 * s, 7.4 * s, 11.5 * s);
  ctx.bezierCurveTo(9.7 * s, 9 * s, 10.5 * s, 5 * s, 10 * s, 0.8 * s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMuteIcon(ctx, cx, cy, size, muted) {
  const s = size / 24;
  ctx.save();
  ctx.translate(cx - 12 * s, cy - 12 * s);
  // Drop shadow
  ctx.save();
  ctx.translate(0, 2 * s);
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.8, 2.4 * s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(4 * s, 9.5 * s);
  ctx.lineTo(4 * s, 14.5 * s);
  ctx.lineTo(7.5 * s, 14.5 * s);
  ctx.lineTo(12 * s, 18.5 * s);
  ctx.lineTo(12 * s, 5.5 * s);
  ctx.lineTo(7.5 * s, 9.5 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = CREAM;
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = Math.max(1.6, 2.2 * s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(4 * s, 9.5 * s);
  ctx.lineTo(4 * s, 14.5 * s);
  ctx.lineTo(7.5 * s, 14.5 * s);
  ctx.lineTo(12 * s, 18.5 * s);
  ctx.lineTo(12 * s, 5.5 * s);
  ctx.lineTo(7.5 * s, 9.5 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (muted) {
    ctx.beginPath();
    ctx.moveTo(16 * s, 9.5 * s);
    ctx.lineTo(21 * s, 14.5 * s);
    ctx.moveTo(21 * s, 9.5 * s);
    ctx.lineTo(16 * s, 14.5 * s);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(12.8 * s, 12 * s, 3.8 * s, -0.75, 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12.8 * s, 12 * s, 7.6 * s, -0.78, 0.78);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTouchCue(ctx, cx, cy, size, press, glow, alpha) {
  const s = size / 56;
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.translate(cx - 28 * s, cy - 28 * s);
  ctx.scale(s, s);

  // Halo
  ctx.save();
  ctx.globalAlpha *= 0.14 + 0.78 * glow;
  ctx.translate(24, 17);
  const hs = 0.84 + 0.24 * glow;
  ctx.scale(hs, hs);
  ctx.translate(-24, -17);
  ctx.beginPath();
  ctx.arc(24, 17, 14.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 207, 58, 0.24)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(24, 17, 11.2, 0, Math.PI * 2);
  ctx.strokeStyle = YELLOW;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  // Pad
  ctx.save();
  ctx.translate(24, 16.5);
  const ps = 1 - 0.06 * press;
  ctx.scale(ps, ps);
  ctx.translate(-24, -16.5);
  ctx.beginPath();
  ctx.arc(24, 17.8, 7.4, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(24, 16.5, 7.2, 0, Math.PI * 2);
  ctx.fillStyle = '#23a397';
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  if (press > 0.02) {
    ctx.save();
    ctx.globalAlpha *= clamp(press * 0.92);
    ctx.beginPath();
    ctx.arc(24, 16.5, 6.2, 0, Math.PI * 2);
    ctx.fillStyle = YELLOW;
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Finger
  ctx.save();
  ctx.translate(2.6 * (1 - press), 4.6 * (1 - press));
  const fs = 1.03 - 0.07 * press;
  ctx.scale(fs, fs);
  ctx.beginPath();
  ctx.moveTo(20.2, 33.2);
  ctx.lineTo(20.2, 17.4);
  ctx.bezierCurveTo(20.2, 14.3, 22, 12.6, 24.3, 12.6);
  ctx.bezierCurveTo(26.7, 12.6, 28.4, 14.3, 28.4, 17.4);
  ctx.lineTo(28.4, 25.6);
  ctx.bezierCurveTo(29.9, 24.4, 32.3, 24.5, 33.6, 26.2);
  ctx.bezierCurveTo(35.2, 25.2, 37.6, 25.7, 38.7, 27.6);
  ctx.bezierCurveTo(40.5, 27.1, 42.6, 28.4, 42.8, 30.8);
  ctx.lineTo(43.2, 37.6);
  ctx.bezierCurveTo(43.5, 43.2, 39.2, 48.2, 32.6, 48.5);
  ctx.lineTo(26.8, 48.7);
  ctx.bezierCurveTo(21.5, 48.9, 17.4, 45.2, 16, 40.2);
  ctx.lineTo(13.7, 32.7);
  ctx.bezierCurveTo(12.9, 30.2, 14.2, 28.1, 16.4, 27.8);
  ctx.bezierCurveTo(18.2, 27.5, 19.6, 28.9, 20.2, 31.1);
  ctx.closePath();
  ctx.fillStyle = '#fff1d6';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(20.2, 34.4);
  ctx.bezierCurveTo(20.4, 37.8, 22.8, 40.4, 26.6, 40.8);
  ctx.strokeStyle = '#e4c29a';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(24.3, 16.2, 2.3, 2.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawYellowButton(ctx, rect, label, fontFamily, { pressed = false, time = 0, pulse = false, fontSize = 18 } = {}) {
  const { x, y, width, height } = rect;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const anim = pulse && !pressed ? againShakePopTransform(time) : { scale: 1, deg: 0 };
  const pressOffset = pressed ? 4 : 0;
  const rad = Math.min(16, height * 0.31);

  ctx.save();
  ctx.translate(cx, cy + pressOffset);
  ctx.scale(anim.scale, anim.scale);
  ctx.rotate((anim.deg * Math.PI) / 180);

  // Soft outer drop shadow
  ctx.save();
  ctx.fillStyle = 'rgba(4, 30, 34, 0.35)';
  roundRectPath(ctx, -width / 2, -height / 2 + (pressed ? 3 : 9), width, height, rad);
  ctx.fill();
  ctx.restore();

  // 3D bottom lip
  ctx.fillStyle = pressed ? '#7c6a4a' : YELLOW_LIP;
  roundRectPath(ctx, -width / 2, -height / 2 + (pressed ? 1 : 5), width, height, rad);
  ctx.fill();

  // Main button body
  ctx.fillStyle = YELLOW;
  roundRectPath(ctx, -width / 2, -height / 2, width, height, rad);
  ctx.fill();

  // Subtle top highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  roundRectPath(ctx, -width / 2 + 4, -height / 2 + 3, width - 8, height * 0.26, rad * 0.65);
  ctx.fill();

  // Text (never squished)
  ctx.fillStyle = BTN_INK;
  drawFittedText(ctx, label, 0, 1, Math.max(24, width - 20), Math.max(16, height - 10), {
    fontSize: Math.round(fontSize),
    minFontSize: 12,
    fontWeight: '700',
    fontFamily,
    maxLines: 1,
    lineHeight: 1.05,
  });

  ctx.restore();
}

export function createView(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  const isSoftwareGl = detectSoftwareGl(renderer.getContext());
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  scene.background = new Color('#0b4a4e');
  const stage = new StudioStage(renderer, scene, { isSoftwareGl });

  function createHudTexture(source) {
    const next = new CanvasTexture(source);
    next.colorSpace = SRGBColorSpace;
    next.minFilter = LinearFilter;
    next.generateMipmaps = false;
    return next;
  }

  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = 1;
  hudCanvas.height = 1;
  const hud = hudCanvas.getContext('2d');
  let texture = createHudTexture(hudCanvas);
  const overlay = new Scene();
  const overlayCamera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
  overlayCamera.position.z = 1;
  const overlayMesh = new Mesh(
    new PlaneGeometry(2, 2),
    new MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  overlay.add(overlayMesh);

  function syncHudSurfaceSize(targetW, targetH) {
    const nextW = Math.min(2048, Math.max(1, Math.round(targetW)));
    const nextH = Math.min(2048, Math.max(1, Math.round(targetH)));
    if (hudCanvas.width === nextW && hudCanvas.height === nextH) return;
    texture.dispose();
    hudCanvas.width = nextW;
    hudCanvas.height = nextH;
    texture = createHudTexture(hudCanvas);
    overlayMesh.material.map = texture;
    overlayMesh.material.needsUpdate = true;
  }

  // Initialize to 0 so the first layout() always resizes hudCanvas to actual simulator size
  let width = 0;
  let height = 0;
  let pixelRatio = 0;
  let col = 390;
  let u = 3.9;
  let edge = 0;
  let wide = false;
  let low = false;
  let activeScene = 'feed';
  let lastRegions = null;
  let lastSnapshot = null;
  let layoutRev = 0;
  let font = DEFAULT_FONT;
  let numFont = NUM_FONT;
  let contextLost = false;
  let lastHudDrawAt = 0;
  let lastHudSig = '';

  // Cached interactive hitboxes in CSS pixels
  let entryRect = null;
  let againRect = null;
  let muteRect = null;

  const onContextLost = (event) => {
    event?.preventDefault?.();
    contextLost = true;
  };
  const onContextRestored = () => {
    contextLost = false;
    texture.needsUpdate = true;
    renderer.clear();
    renderer.render(scene, stage.camera);
    renderer.clearDepth();
    renderer.render(overlay, overlayCamera);
  };
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  function computeMetrics() {
    col = Math.min(width, height * 0.62);
    u = Math.min(col, Math.max(height * 0.5, 242)) / 100;
    edge = col < 340 ? (width - col) / 2 : 0;
    wide = col < 340 && width > height * 1.3;
    low = height < 480 && width > height * 1.2;
  }

  function safe() {
    if (lastRegions?.safe) return lastRegions.safe;
    return { left: 0, top: 0, right: width, bottom: height };
  }

  function computeFeedEntryRect() {
    const sf = safe();
    const btnH = Math.max(50, Math.min(62, Math.round(u * 14.2)));
    const btnW = Math.min(Math.max(176, Math.round(u * 48)), Math.max(120, sf.right - sf.left - 24));
    const margin = Math.max(16, Math.round(u * 4.5));
    const preferredY = sf.bottom - btnH / 2 - margin;
    if (lastRegions) {
      const placed = placeCenteredHitbox(
        {
          width: btnW,
          height: btnH,
          preferredY,
          hardMinWidth: Math.min(btnW, 112),
          minHeight: btnH,
          bottomGap: Math.min(margin, Math.max(8, sf.bottom * 0.04)),
        },
        lastRegions,
      );
      return { x: placed.x, y: placed.y, width: placed.width, height: placed.height };
    }
    return { x: (width - btnW) / 2, y: preferredY - btnH / 2, width: btnW, height: btnH };
  }

  function computeMuteRect() {
    const sf = safe();
    const size = 44;
    const colLeft = (width - col) / 2;
    const rawRight = colLeft + col - Math.max(0, u * 1.5 - edge);
    let x = Math.min(sf.right - size - 2, rawRight - size);
    x = Math.max(sf.left + 2, x);
    let y = Math.max(sf.top + 2, sf.top + 2);
    // Shift left if an avoid area (e.g. Douyin close/menu pill) sits directly on top-right
    if (lastRegions?.avoids?.length) {
      for (const a of lastRegions.avoids) {
        const overlapY = y < a.bottom + 4 && y + size > a.top - 4;
        const overlapX = x < a.right + 4 && x + size > a.left - 4;
        if (overlapX && overlapY) {
          if (a.left - size - 6 >= sf.left) x = a.left - size - 6;
          else y = Math.min(sf.bottom - size, a.bottom + 6);
        }
      }
    }
    return { x, y, width: size, height: size };
  }

  function computeAgainRect() {
    const sf = safe();
    const btnH = low ? 46 : Math.max(52, Math.round(u * 15));
    const btnW = Math.min(Math.max(156, Math.round(u * 42)), Math.max(124, sf.right - sf.left - 32));
    const bottomGap = low ? 12 : Math.max(16, Math.round(u * 5));
    if (low) {
      const x = sf.left + 20;
      const y = sf.bottom - btnH - bottomGap;
      return { x, y, width: btnW, height: btnH };
    }
    if (lastRegions) {
      const placed = placeCenteredHitbox(
        {
          width: btnW,
          height: btnH,
          preferredY: sf.bottom - btnH / 2 - bottomGap,
          hardMinWidth: Math.min(btnW, 120),
          minHeight: btnH,
          bottomGap: 8,
        },
        lastRegions,
      );
      return { x: placed.x, y: placed.y, width: placed.width, height: placed.height };
    }
    return { x: (width - btnW) / 2, y: sf.bottom - btnH - bottomGap, width: btnW, height: btnH };
  }

  function endBandMetrics() {
    const sf = safe();
    if (low) {
      return { y: height * 0.56, h: height * 0.62, w: width * 0.5, x: 0.25 };
    }
    // Sum block height estimate matches CSS layout
    const sumTop = sf.top + Math.max(12, u * 4.5);
    const sumHeight = u * 9.5 * 1.1 + u * 4.2 * 1.25 + u * 3.4 + u * 4 + u * 30 * 1.02 + u * 1.6 + u * 4.6 * 1.2 + u * 3 + u * 7.4 * 1.08 + u * 3.7 * 1.2 + u * 2 + u * 3.5 * 1.2;
    const sumBottom = sumTop + Math.min(sumHeight, (sf.bottom - sf.top) * 0.52);
    const actTop = (againRect ? againRect.y : sf.bottom - 72) - 12;
    const bh = Math.max(82, actTop - sumBottom);
    return { y: sumBottom + bh / 2, h: bh, w: Math.min(width, height * 0.72), x: 0 };
  }

  function drawTitleStack(chars, alpha, simTime, leftX, topY, maxFontScale = 18) {
    if (alpha < 0.05) return;
    const len = chars.length;
    const sz = Math.min(maxFontScale, (maxFontScale * 4.1) / Math.max(1, len)) * u;
    ctxSaveText(hud, sz, leftX, topY, alpha, chars, simTime, true);
  }

  function ctxSaveText(ctx, fontSize, leftX, topY, alpha, chars, simTime, isTitle) {
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.font = `700 ${fontSize}px ${font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lineH = fontSize * 1.02;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const ty = alpha;
      const dx = (1 - ty) * -40 * (1 + i * 0.25);
      const dy = noise1D(simTime * 0.6, i + 70) * 1.5;
      const rot = (noise1D(simTime * 0.5, i + 80) * 1.6 * Math.PI) / 180;
      ctx.save();
      ctx.translate(leftX + dx, topY + i * lineH + dy);
      ctx.rotate(rot);
      ctx.fillStyle = INK;
      ctx.fillText(ch, 0, fontSize * 0.06);
      ctx.fillText(ch, 0, fontSize * 0.03);
      ctx.fillStyle = isTitle && i === chars.length - 1 ? TITLE_BANG : CREAM;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function paintFeedHud(data) {
    entryRect = computeFeedEntryRect();
    muteRect = null;
    againRect = null;

    const sf = safe();
    const colLeft = (width - col) / 2;
    const topBand = lastRegions
      ? centeredBand(sf.top, sf.top + u * 22, lastRegions)
      : { left: sf.left, right: sf.right, cx: width / 2, width: sf.right - sf.left };

    // Subtle top gradient for crisp contrast over teal studio backdrop
    const grad = hud.createLinearGradient(0, 0, 0, height * 0.22);
    grad.addColorStop(0, 'rgba(6, 44, 50, 0.28)');
    grad.addColorStop(1, 'rgba(6, 44, 50, 0)');
    hud.fillStyle = grad;
    hud.fillRect(0, 0, width, height * 0.22);

    // Original vertical title stack: 先 / 别 / 剪 / ！
    const titleChars = data.titleChars || ['先', '别', '剪', '！'];
    const titleLeft = Math.max(sf.left + 8, colLeft + u * 6);
    const titleTop = Math.max(sf.top + 8, sf.top * 0.48 + height * 0.11);
    const sz = Math.min(18, 74 / Math.max(1, titleChars.length)) * u;
    const fitSz = Math.min(sz, Math.max(24, (entryRect.y - titleTop - 40) / (titleChars.length * 1.15)));
    ctxSaveText(hud, fitSz, titleLeft, titleTop, 1, titleChars, data.simTime || 0, true);

    // Compact tagline cleanly below bomb shadow, just above the yellow button
    if (data.message) {
      const tagY = entryRect.y - Math.max(16, u * 4.4);
      hud.save();
      hud.font = `700 ${Math.max(13, Math.round(u * 4.4))}px ${font}`;
      hud.textAlign = 'center';
      hud.textBaseline = 'middle';
      const maxTagW = Math.max(120, Math.min(topBand.width - 12, sf.right - sf.left - 24));
      hud.fillStyle = INK;
      drawFittedText(hud, data.message, width / 2, tagY + 1.8, maxTagW, 30, {
        fontSize: Math.max(13, Math.round(u * 4.6)),
        minFontSize: 11,
        fontWeight: '700',
        fontFamily: font,
        maxLines: 1,
      });
      hud.fillStyle = CREAM;
      drawFittedText(hud, data.message, width / 2, tagY, maxTagW, 30, {
        fontSize: Math.max(13, Math.round(u * 4.6)),
        minFontSize: 11,
        fontWeight: '700',
        fontFamily: font,
        maxLines: 1,
      });
      hud.restore();
    }

    drawYellowButton(hud, entryRect, data.entryLabel || '开始挑战', font, {
      pressed: Boolean(data.entryPressed),
      time: data.simTime || 0,
      pulse: true,
      fontSize: Math.max(17, Math.round(u * 5.2)),
    });
  }

  function paintDetailHud(data) {
    entryRect = null;
    muteRect = computeMuteRect();
    againRect = data.over ? computeAgainRect() : null;

    const sf = safe();
    const colLeft = (width - col) / 2;
    const simTime = data.simTime || 0;

    // 1) Screen explosion flash (#flash)
    if (data.flashAlpha > 0.004) {
      hud.save();
      hud.globalAlpha = clamp(data.flashAlpha);
      hud.fillStyle = '#fff0cf';
      hud.fillRect(0, 0, width, height);
      hud.restore();
    }

    // 2) Wrong red X mark (#mark)
    if (!data.over && data.mark && data.mark.opacity > 0.01) {
      const m = data.mark;
      const half = (u * 17) / 2;
      const s = (u * 17) / 60;
      hud.save();
      hud.globalAlpha = clamp(m.opacity);
      hud.translate(m.x, m.y);
      hud.scale(m.scale, m.scale);
      hud.rotate((m.deg * Math.PI) / 180);
      hud.translate(-half, -half);
      hud.lineCap = 'round';
      const drawX = (colHex, lw) => {
        hud.strokeStyle = colHex;
        hud.lineWidth = lw * s;
        hud.beginPath();
        hud.moveTo(15 * s, 14.5 * s);
        hud.lineTo(46 * s, 45.5 * s);
        hud.moveTo(45.5 * s, 14 * s);
        hud.lineTo(14.5 * s, 46 * s);
        hud.stroke();
      };
      drawX(INK, 17);
      drawX(CREAM, 13.5);
      drawX('#f5361d', 8.5);
      hud.restore();
    }

    // 3) Floating score gain (#gain)
    if (!data.over && data.gain && data.gain.alpha > 0.01) {
      const g = data.gain;
      hud.save();
      hud.globalAlpha = clamp(g.alpha);
      hud.translate(g.x, g.y);
      hud.scale(g.scale, g.scale);
      hud.textAlign = 'center';
      hud.textBaseline = 'middle';
      const fs1 = u * 8.5;
      hud.font = `700 ${fs1}px ${numFont}`;
      hud.fillStyle = INK;
      hud.fillText(g.g1, 0, fs1 * 0.07);
      hud.fillStyle = YELLOW;
      hud.fillText(g.g1, 0, 0);
      if (g.g2 && g.g2Alpha > 0.01) {
        hud.globalAlpha = clamp(g.alpha * g.g2Alpha);
        const fs2 = u * 5.2;
        hud.font = `700 ${fs2}px ${numFont}`;
        hud.fillStyle = INK;
        hud.fillText(g.g2, 0, fs1 * 0.68 + fs2 * 0.07);
        hud.fillStyle = CREAM;
        hud.fillText(g.g2, 0, fs1 * 0.68);
      }
      hud.restore();
    }

    // 4) Hold halo (#holdHalo)
    if (!data.over && data.holdHalo && data.holdHalo.alpha > 0.01) {
      const hh = data.holdHalo;
      hud.save();
      hud.globalAlpha = clamp(hh.alpha);
      hud.translate(hh.x, hh.y);
      hud.scale(hh.scale, hh.scale);
      hud.beginPath();
      hud.arc(0, 0, 34, 0, Math.PI * 2);
      hud.fillStyle = 'rgba(255, 207, 58, 0.16)';
      hud.fill();
      hud.beginPath();
      hud.arc(0, 0, 27, 0, Math.PI * 2);
      hud.strokeStyle = 'rgba(10, 63, 67, 0.42)';
      hud.lineWidth = 6.5;
      hud.stroke();
      ctxCircleStroke(hud, 0, 0, 27, 'rgba(255, 207, 58, 0.88)', 3.2);
      hud.beginPath();
      hud.arc(0, 0, 12.5, 0, Math.PI * 2);
      hud.fillStyle = 'rgba(255, 244, 220, 0.32)';
      hud.fill();
      hud.restore();
    }

    // 5) Retry wait ring (#ring)
    if (!data.over && data.ring && data.ring.alpha > 0.01) {
      const rg = data.ring;
      hud.save();
      hud.globalAlpha = clamp(rg.alpha);
      hud.translate(rg.x, rg.y);
      hud.scale(rg.scale, rg.scale);
      ctxCircleStroke(hud, 0, 0, 44, 'rgba(10, 63, 67, 0.6)', 10);
      hud.beginPath();
      hud.arc(0, 0, 44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(rg.progress));
      hud.strokeStyle = YELLOW;
      hud.lineWidth = 7;
      hud.lineCap = 'round';
      hud.stroke();
      hud.restore();
    }

    // 6) Active gameplay HUD (hidden when .over)
    if (!data.over) {
      // Top-left score / level / hearts (#score)
      const scFs = Math.max(12, u * 4.3);
      const scLeft = Math.max(sf.left + 8, colLeft + u * 5 - edge);
      const scTop = sf.top + Math.max(6, u * 3);

      hud.save();
      hud.textAlign = 'left';
      hud.textBaseline = 'middle';
      const row1Y = scTop + scFs * 0.9;
      let cx = scLeft;

      // "第"
      hud.font = `700 ${scFs}px ${font}`;
      drawPillShadowText(hud, data.lvPre || '第', cx, row1Y, 0.09, scFs);
      cx += hud.measureText(data.lvPre || '第').width + scFs * 0.25;

      // Level number (#ln)
      const lnFs = scFs * 1.75;
      hud.save();
      hud.font = `700 ${lnFs}px ${numFont}`;
      const lnStr = String(data.level || 1);
      const lnW = hud.measureText(lnStr).width;
      hud.translate(cx + lnW / 2, row1Y - scFs * 0.05);
      hud.scale(data.lnScale || 1, data.lnScale || 1);
      hud.textAlign = 'center';
      hud.fillStyle = INK;
      hud.fillText(lnStr, 0, lnFs * 0.07);
      hud.fillStyle = YELLOW;
      hud.fillText(lnStr, 0, 0);
      hud.restore();
      cx += lnW + scFs * 0.25;

      // "关"
      if (data.lvPost) {
        hud.font = `700 ${scFs}px ${font}`;
        drawPillShadowText(hud, data.lvPost, cx, row1Y, 0.09, scFs);
        cx += hud.measureText(data.lvPost).width + scFs * 0.3;
      }

      // Pips (#pips)
      const need = Math.max(1, data.need || 1);
      const cuts = data.cuts || 0;
      const pipR = scFs * 0.31;
      for (let i = 0; i < need; i++) {
        const px = cx + pipR + i * (scFs * 0.86);
        const py = row1Y + scFs * 0.04;
        const pScale = i === cuts - 1 && data.pipScale > 1.01 ? data.pipScale : 1;
        hud.save();
        hud.translate(px, py);
        hud.scale(pScale, pScale);
        hud.beginPath();
        hud.arc(0, scFs * 0.08, pipR, 0, Math.PI * 2);
        hud.fillStyle = INK;
        hud.fill();
        hud.beginPath();
        hud.arc(0, 0, pipR, 0, Math.PI * 2);
        if (i < cuts) {
          hud.fillStyle = YELLOW;
          hud.fill();
        } else {
          hud.strokeStyle = CREAM;
          hud.lineWidth = Math.max(1.3, scFs * 0.13);
          hud.stroke();
        }
        hud.restore();
      }
      cx += need * scFs * 0.86 + scFs * 0.25;

      // Fuse pace badge (#pace)
      if (data.paceText && data.paceAlpha > 0.03) {
        hud.save();
        hud.globalAlpha = clamp(data.paceAlpha);
        hud.translate(cx, row1Y);
        hud.scale(data.paceScale || 1, data.paceScale || 1);
        drawFlameIcon(hud, scFs * 0.35, 0, scFs * 0.95, YELLOW);
        hud.font = `700 ${scFs}px ${numFont}`;
        hud.fillStyle = INK;
        hud.fillText(data.paceText, scFs * 0.92, scFs * 0.08);
        hud.fillStyle = YELLOW;
        hud.fillText(data.paceText, scFs * 0.92, 0);
        hud.restore();
      }

      // Row 2: Hearts + score + streak (#tally)
      const row2Y = scTop + scFs * 2.55;
      let tx = scLeft;
      const heartSz = scFs * 1.32;
      for (let i = 0; i < 3; i++) {
        const cracking = data.crackIdx === i && data.crackT < 0.9;
        drawHeart(
          hud,
          tx + heartSz * 0.5,
          row2Y,
          heartSz,
          i >= (data.lives ?? 3),
          cracking,
          data.crackT || 0,
        );
        tx += heartSz + scFs * 0.12;
      }
      tx += scFs * 0.3;

      const ptsFs = scFs * 1.55;
      const ptsStr = data.scoreText || '0';
      hud.save();
      hud.font = `700 ${ptsFs}px ${numFont}`;
      const ptsW = hud.measureText(ptsStr).width;
      hud.translate(tx, row2Y);
      hud.scale(data.ptsScale || 1, data.ptsScale || 1);
      hud.fillStyle = INK;
      hud.fillText(ptsStr, 0, ptsFs * 0.06);
      hud.fillStyle = YELLOW;
      hud.fillText(ptsStr, 0, 0);
      hud.restore();
      tx += ptsW + scFs * 0.35;

      if ((data.streak || 0) >= 2) {
        const chFs = scFs * 0.94;
        hud.font = `700 ${chFs}px ${font}`;
        const ks = data.streakLabel || '连剪';
        drawPillShadowText(hud, ks, tx, row2Y + scFs * 0.06, 0.09, chFs);
        tx += hud.measureText(ks).width + chFs * 0.25;
        hud.save();
        hud.font = `700 ${chFs}px ${numFont}`;
        const knStr = String(data.streak);
        hud.translate(tx, row2Y + scFs * 0.06);
        hud.scale(data.knScale || 1, data.knScale || 1);
        hud.fillStyle = INK;
        hud.fillText(knStr, 0, chFs * 0.08);
        hud.fillStyle = YELLOW;
        hud.fillText(knStr, 0, 0);
        hud.restore();
      }
      hud.restore();

      // Top-right best record (#rec) — shown during idle
      if (data.recAlpha > 0.03 && (data.high || data.best)) {
        const recFs = Math.max(12, u * 3.9);
        const recParts = [];
        if (data.high) recParts.push({ t: data.bestLabel || '最高', v: data.highText });
        if (data.best) recParts.push({ t: data.streakLabel || '连剪', v: String(data.best) });
        const recY = muteRect.y + muteRect.height + 8;
        let rx = Math.min(sf.right - 8, colLeft + col - Math.max(0, u * 4 - edge));
        hud.save();
        hud.globalAlpha = clamp(data.recAlpha * 0.86);
        hud.textAlign = 'right';
        hud.textBaseline = 'middle';
        for (let i = recParts.length - 1; i >= 0; i--) {
          const p = recParts[i];
          hud.font = `700 ${recFs}px ${numFont}`;
          hud.fillStyle = INK;
          hud.fillText(p.v, rx, recY + recFs * 0.08);
          hud.fillStyle = YELLOW;
          hud.fillText(p.v, rx, recY);
          rx -= hud.measureText(p.v).width + recFs * 0.28;
          hud.font = `700 ${recFs}px ${font}`;
          drawPillShadowText(hud, p.t, rx, recY, 0.09, recFs);
          rx -= hud.measureText(p.t).width + recFs * 0.55;
        }
        hud.restore();
      }

      // Vertical Title (#title) when on level 1 idle — clear gap below hearts & above scissors
      if (data.titleAlpha > 0.05) {
        const titleChars = data.titleChars || ['先', '别', '剪', '！'];
        const titleLeft = wide ? colLeft - edge * 0.62 : Math.max(sf.left + 8, colLeft + u * 6);
        const titleTop = wide ? height * 0.27 : Math.max(sf.top + u * 20, sf.top * 0.5 + height * 0.135);
        drawTitleStack(titleChars, data.titleAlpha, simTime, titleLeft, titleTop, 14.5);
      }

      // Verdict (#verdict)
      if (data.verdict && data.verdictAlpha > 0.01) {
        paintVerdict(data.verdict, data.verdictTime || 0, Boolean(data.two), sf, colLeft);
      }

      // 2/3-lane aim slider (#aim)
      if (data.aim && data.aim.alpha > 0.01) {
        paintAimSlider(data.aim, data.bombs === 3, simTime, sf);
      }

      // Prompt: hold cue icon + hint pill (#prompt)
      paintPrompt(data, simTime, sf);
    }

    // 7) Live 3D Game Over overlay (#end — NO share buttons, NO URLs)
    if (data.over && data.endWords) {
      paintGameOver(data, sf, colLeft);
    }

    // 8) Top-right Mute button (#mute)
    if (muteRect) {
      drawMuteIcon(
        hud,
        muteRect.x + muteRect.width / 2,
        muteRect.y + muteRect.height / 2,
        24,
        Boolean(data.muted),
      );
    }
  }

  function ctxCircleStroke(ctx, x, y, r, color, lw) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  function paintVerdict(v, vt, isTwo, sf, colLeft) {
    const parts = v.whole && !isTwo ? v.big : [...v.big.join('')];
    const totalLen = Math.max(1, v.big.join('').length);
    const szU = isTwo ? Math.min(15.5, 84 / totalLen) : Math.min(23, 46 / totalLen);
    let fs = szU * u;
    const maxW = isTwo ? col * 0.88 : u * 38.5;

    hud.save();
    hud.font = `700 ${fs}px ${font}`;
    if (isTwo) {
      const fullW = hud.measureText(v.big.join('')).width;
      if (fullW > maxW) fs *= maxW / fullW;
    } else {
      let maxLineW = 0;
      for (const ch of parts) maxLineW = Math.max(maxLineW, hud.measureText(ch).width);
      if (maxLineW > maxW) fs *= maxW / maxLineW;
    }

    hud.font = `700 ${fs}px ${font}`;
    const lineH = fs * 1.02;

    if (isTwo && !wide) {
      // Centered top verdict in 2/3-bomb mode
      const centerX = width / 2;
      const topY = sf.top + Math.max(46 + u * 5, u * 19.5);
      let curX = centerX - hud.measureText(v.big.join('')).width / 2;
      hud.textAlign = 'left';
      hud.textBaseline = 'middle';
      for (let i = 0; i < parts.length; i++) {
        const ch = parts[i];
        const cw = hud.measureText(ch).width;
        const p = clamp((vt - i * 0.07) / 0.2);
        if (p > 0) {
          const sc = lerp(1.75, 1, easeOutBack(p, 2));
          const rot = (lerp(i ? 9 : -9, i ? 2 : -3, p) * Math.PI) / 180;
          hud.save();
          hud.translate(curX + cw / 2, topY + fs * 0.5);
          hud.scale(sc, sc);
          hud.rotate(rot);
          hud.textAlign = 'center';
          hud.fillStyle = INK;
          hud.fillText(ch, 0, fs * 0.06);
          hud.fillText(ch, 0, fs * 0.03);
          hud.fillStyle = CREAM;
          hud.fillText(ch, 0, 0);
          hud.restore();
        }
        curX += cw;
      }

      const subP = clamp((vt - 0.2) / 0.16);
      if (subP > 0.01) {
        let nextY = topY + lineH + u * 1.4;
        hud.globalAlpha = subP;
        hud.textAlign = 'center';
        hud.textBaseline = 'middle';
        if (v.num !== null && v.num !== undefined) {
          const labFs = Math.max(12, u * 4.9);
          const numFs = u * 8;
          const unitFs = Math.max(11, u * 4.9);
          hud.font = `700 ${labFs}px ${font}`;
          const labW = v.label ? hud.measureText(v.label).width : 0;
          hud.font = `700 ${numFs}px ${numFont}`;
          const numStr = String(Math.max(1, Math.round(v.num)));
          const numW = hud.measureText(numStr).width;
          hud.font = `700 ${unitFs}px ${font}`;
          const unitW = v.unit ? hud.measureText(v.unit).width : 0;
          const gap = u * 1.3;
          const total = labW + (labW ? gap : 0) + numW + (unitW ? gap : 0) + unitW;
          let rx = centerX - total / 2 + (1 - subP) * -14;
          hud.textAlign = 'left';
          if (v.label) {
            hud.font = `700 ${labFs}px ${font}`;
            drawPillShadowText(hud, v.label, rx, nextY + numFs * 0.45, 0.08, labFs);
            rx += labW + gap;
          }
          hud.font = `700 ${numFs}px ${numFont}`;
          hud.fillStyle = INK;
          hud.fillText(numStr, rx, nextY + numFs * 0.42 + numFs * 0.07);
          hud.fillStyle = YELLOW;
          hud.fillText(numStr, rx, nextY + numFs * 0.42);
          rx += numW + gap;
          if (v.unit) {
            hud.font = `700 ${unitFs}px ${font}`;
            drawPillShadowText(hud, v.unit, rx, nextY + numFs * 0.45, 0.08, unitFs);
          }
          nextY += numFs * 0.92;
        }
        if (v.sub) {
          const subFs = Math.max(13, u * 4.8);
          hud.textAlign = 'center';
          hud.font = `700 ${subFs}px ${font}`;
          hud.fillStyle = INK;
          hud.fillText(v.sub, centerX, nextY + subFs * 0.5 + subFs * 0.08);
          hud.fillStyle = CREAM;
          hud.fillText(v.sub, centerX, nextY + subFs * 0.5);
        }
      }
    } else {
      // Left-column verdict in solo mode (exact original .col positioning, kept clear of hearts row)
      const leftX = wide ? colLeft - edge * 0.62 : Math.max(sf.left + 8, colLeft + u * 6);
      const topY = wide ? height * 0.27 : Math.max(sf.top + u * 20, sf.top * 0.5 + height * 0.135);
      hud.textAlign = 'left';
      hud.textBaseline = 'middle';
      for (let i = 0; i < parts.length; i++) {
        const ch = parts[i];
        const p = clamp((vt - i * 0.07) / 0.2);
        if (p > 0) {
          const sc = lerp(1.75, 1, easeOutBack(p, 2));
          const rot = (lerp(i ? 9 : -9, i ? 2 : -3, p) * Math.PI) / 180;
          hud.save();
          hud.translate(leftX, topY + i * lineH + fs * 0.5);
          hud.scale(sc, sc);
          hud.rotate(rot);
          hud.fillStyle = INK;
          hud.fillText(ch, 0, fs * 0.06);
          hud.fillText(ch, 0, fs * 0.03);
          hud.fillStyle = CREAM;
          hud.fillText(ch, 0, 0);
          hud.restore();
        }
      }

      const subP = clamp((vt - 0.2) / 0.16);
      if (subP > 0.01) {
        let nextY = topY + parts.length * lineH + u * 2.2;
        hud.globalAlpha = subP;
        const slideX = (1 - subP) * -14;
        if (v.num !== null && v.num !== undefined) {
          const go = v.isGo;
          const labFs = Math.max(12, u * 4.9);
          const numFs = (go ? 8 : 13) * u;
          const unitFs = Math.max(11, u * 4.9);
          const numStr = String(Math.max(1, Math.round(v.num)));
          if (go) {
            let rx = leftX + slideX;
            if (v.label) {
              hud.font = `700 ${labFs}px ${font}`;
              drawPillShadowText(hud, v.label, rx, nextY + numFs * 0.45, 0.08, labFs);
              rx += hud.measureText(v.label).width + u * 1.4;
            }
            hud.font = `700 ${numFs}px ${numFont}`;
            hud.fillStyle = INK;
            hud.fillText(numStr, rx, nextY + numFs * 0.42 + numFs * 0.07);
            hud.fillStyle = YELLOW;
            hud.fillText(numStr, rx, nextY + numFs * 0.42);
            rx += hud.measureText(numStr).width + u * 1.2;
            if (v.unit) {
              hud.font = `700 ${unitFs}px ${font}`;
              drawPillShadowText(hud, v.unit, rx, nextY + numFs * 0.45, 0.08, unitFs);
            }
            nextY += numFs * 0.95;
          } else {
            if (v.label) {
              hud.font = `700 ${labFs}px ${font}`;
              drawPillShadowText(hud, v.label, leftX + slideX, nextY + labFs * 0.4, 0.08, labFs);
              nextY += labFs * 1.15;
            }
            let rx = leftX + slideX;
            hud.font = `700 ${numFs}px ${numFont}`;
            hud.fillStyle = INK;
            hud.fillText(numStr, rx, nextY + numFs * 0.4 + numFs * 0.07);
            hud.fillStyle = YELLOW;
            hud.fillText(numStr, rx, nextY + numFs * 0.4);
            rx += hud.measureText(numStr).width + u * 1;
            if (v.unit) {
              hud.font = `700 ${unitFs}px ${font}`;
              drawPillShadowText(hud, v.unit, rx, nextY + numFs * 0.52, 0.08, unitFs);
            }
            nextY += numFs * 0.92;
          }
        }
        if (v.sub) {
          const subFs = Math.max(12, u * 4.5);
          hud.font = `700 ${subFs}px ${font}`;
          hud.fillStyle = INK;
          hud.fillText(v.sub, leftX, nextY + subFs * 0.55 + subFs * 0.08);
          hud.fillStyle = CREAM;
          hud.fillText(v.sub, leftX, nextY + subFs * 0.55);
        }
      }
    }
    hud.restore();
  }

  function paintAimSlider(aim, isTrio, simTime, sf) {
    const s = (u * 46) / 138;
    const bottomGap = isTrio ? u * 9.6 : u * 13;
    const topY = sf.bottom - bottomGap - 24 * s;
    const leftX = width / 2 - (138 * s) / 2;
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 5);
    const x = aim.x || 0;

    hud.save();
    hud.globalAlpha = clamp(aim.alpha);
    hud.translate(leftX, topY);
    hud.scale(s, s);

    // Track
    hud.beginPath();
    hud.moveTo(27, 12);
    hud.lineTo(111, 12);
    hud.strokeStyle = 'rgba(10, 63, 67, 0.55)';
    hud.lineWidth = 9;
    hud.lineCap = 'round';
    hud.stroke();

    // 3 stops in trio mode
    if (isTrio) {
      for (let i = 0; i < 3; i++) {
        if (Math.abs(x - (i - 1)) < 0.35) continue;
        hud.beginPath();
        hud.arc(36 + i * 33, 12, 2.6, 0, Math.PI * 2);
        hud.fillStyle = 'rgba(255, 244, 220, 0.8)';
        hud.fill();
      }
    }

    // Left / right arrows
    for (const dir of [-1, 1]) {
      const g = clamp(x * dir * 1.6 - 0.35);
      hud.save();
      hud.globalAlpha *= 0.55 + 0.45 * Math.max(g, aim.mode === 'ask' ? pulse : 0);
      hud.translate(dir * g * 4, 0);
      hud.strokeStyle = g > 0.5 ? YELLOW : CREAM;
      hud.lineWidth = 5;
      hud.lineCap = 'round';
      hud.lineJoin = 'round';
      hud.beginPath();
      if (dir < 0) {
        hud.moveTo(12, 4.5);
        hud.lineTo(4.5, 12);
        hud.lineTo(12, 19.5);
      } else {
        hud.moveTo(126, 4.5);
        hud.lineTo(133.5, 12);
        hud.lineTo(126, 19.5);
      }
      hud.stroke();
      hud.restore();
    }

    // Ripple + knob
    const kx = 69 + x * 33;
    hud.save();
    hud.globalAlpha *= aim.mode === 'live' ? 0.35 : 0.8 * (1 - pulse);
    ctxCircleStroke(hud, kx, 12, 10 + (aim.mode === 'live' ? 2 : 6 * pulse), CREAM, 2);
    hud.restore();
    hud.beginPath();
    hud.arc(kx, 12, 9.5, 0, Math.PI * 2);
    hud.fillStyle = CREAM;
    hud.strokeStyle = INK;
    hud.lineWidth = 2;
    hud.fill();
    hud.stroke();

    hud.restore();
  }

  function paintPrompt(data, simTime, sf) {
    const text = data.hintText || '';
    const hintAlpha = data.hintAlpha || 0;
    if (!text || hintAlpha < 0.02) return;
    const goNow = data.hintKey === 'releaseNow';
    const isLead = data.hintKey === 'firstHoldTouch' || data.hintKey === 'firstHoldMouse';
    const cueAlpha = !goNow && data.cueAlpha > 0.02 ? data.cueAlpha : 0;
    const cueSz = cueAlpha ? Math.max(34, u * 10.8) : 0;
    const gap = cueAlpha ? u * 2.2 : 0;
    const baseBottom = data.bombs === 3 ? Math.max(6, u * 2.4) : Math.max(10, u * 3.4);
    const cy = sf.bottom - baseBottom - (goNow ? u * 5.2 : Math.max(18, u * 5));
    const maxW = Math.max(120, sf.right - sf.left - 20);

    hud.save();
    if (goNow) {
      const fs = Math.max(19, Math.round(u * 7.2));
      hud.font = `700 ${fs}px ${font}`;
      const tw = hud.measureText(text).width;
      const pw = Math.min(maxW, tw + fs * 1.44);
      const ph = fs * 1.42;
      hud.globalAlpha = clamp(hintAlpha);
      hud.translate(width / 2, cy + (1 - hintAlpha) * 10);
      hud.scale(data.hintScale || 1, data.hintScale || 1);
      // Lip shadow
      hud.fillStyle = '#073832';
      roundRectPath(hud, -pw / 2, -ph / 2 + fs * 0.14, pw, ph, ph * 0.45);
      hud.fill();
      // Gradient pill
      const grad = hud.createLinearGradient(0, -ph / 2, 0, ph / 2);
      grad.addColorStop(0, '#20a86d');
      grad.addColorStop(1, '#12784e');
      hud.fillStyle = grad;
      hud.strokeStyle = GREEN;
      hud.lineWidth = 2.5;
      roundRectPath(hud, -pw / 2, -ph / 2, pw, ph, ph * 0.45);
      hud.fill();
      hud.stroke();
      hud.textAlign = 'center';
      hud.textBaseline = 'middle';
      hud.fillStyle = '#073832';
      hud.fillText(text, 0, fs * 0.08);
      hud.fillStyle = '#d2ffdf';
      hud.fillText(text, 0, 1);
    } else {
      let fs = Math.max(isLead ? 15 : 13, Math.round(u * (isLead ? 5.7 : 5.2)));
      hud.font = `700 ${fs}px ${font}`;
      let tw = hud.measureText(text).width;
      const availText = Math.max(80, maxW - cueSz - gap);
      if (tw > availText) {
        fs = Math.max(11, fs * (availText / tw));
        hud.font = `700 ${fs}px ${font}`;
        tw = hud.measureText(text).width;
      }
      const totalW = cueSz + gap + tw;
      const startX = width / 2 - totalW / 2;
      if (cueAlpha) {
        drawTouchCue(
          hud,
          startX + cueSz / 2,
          cy + (1 - cueAlpha) * 8,
          cueSz,
          data.cuePress || 0,
          data.cueGlow || 0,
          cueAlpha,
        );
      }
      hud.globalAlpha = clamp(data.hintDisplayAlpha ?? hintAlpha);
      hud.translate(startX + cueSz + gap + tw / 2, cy + (1 - hintAlpha) * 10);
      hud.scale(data.hintScale || 1, data.hintScale || 1);
      hud.textAlign = 'center';
      hud.textBaseline = 'middle';
      hud.fillStyle = INK;
      hud.fillText(text, 0, fs * 0.09);
      hud.fillStyle = isLead ? '#fff8e4' : CREAM;
      hud.fillText(text, 0, 0);
    }
    hud.restore();
  }

  function paintGameOver(data, sf, colLeft) {
    const w = data.endWords;
    const opacity = clamp(data.endOpacity ?? 1);

    hud.save();
    hud.globalAlpha = opacity;

    // #shade radial + linear gradient
    const rg = hud.createRadialGradient(
      width * 0.5,
      height * 0.36,
      0,
      width * 0.5,
      height * 0.36,
      Math.max(width, height) * 0.58,
    );
    rg.addColorStop(0, 'rgba(6, 44, 50, 0.38)');
    rg.addColorStop(0.74, 'rgba(6, 44, 50, 0.02)');
    rg.addColorStop(1, 'rgba(6, 44, 50, 0)');
    hud.fillStyle = rg;
    hud.fillRect(0, 0, width, height);

    const lg = hud.createLinearGradient(0, 0, 0, height);
    lg.addColorStop(0, 'rgba(6, 44, 50, 0.44)');
    lg.addColorStop(0.48, 'rgba(6, 44, 50, 0.1)');
    lg.addColorStop(0.62, 'rgba(6, 44, 50, 0)');
    lg.addColorStop(1, 'rgba(6, 44, 50, 0.36)');
    hud.fillStyle = lg;
    hud.fillRect(0, 0, width, height);

    // #sum text block
    const eu = low ? Math.min(3.3, height * 0.0086) : u;
    const cx = low ? sf.left + 20 : width / 2;
    const maxW = low ? width * 0.46 : col * 0.94;
    let curY = low ? sf.top + 8 : sf.top + Math.max(40, u * 11.5);
    hud.textAlign = low ? 'left' : 'center';
    hud.textBaseline = 'top';

    const drawLine = (text, size, color, fam = font, shadow = 0.07) => {
      let fsz = size;
      hud.font = `700 ${fsz}px ${fam}`;
      const tw = hud.measureText(text).width;
      if (tw > maxW && maxW > 0) {
        fsz = Math.max(10, fsz * (maxW / tw));
        hud.font = `700 ${fsz}px ${fam}`;
      }
      if (shadow) {
        hud.fillStyle = INK;
        hud.fillText(text, cx, curY + fsz * shadow);
      }
      hud.fillStyle = color;
      hud.fillText(text, cx, curY);
      return fsz;
    };

    // #et title
    const etFs = drawLine(w.title, eu * 9.5, CREAM);
    curY += etFs * 1.12;
    // #es story
    hud.globalAlpha = opacity * 0.95;
    const esFs = drawLine(w.story, Math.max(12.5, eu * 4.2), CREAM);
    curY += esFs * 1.25 + eu * 3.0;
    // #el score label
    hud.globalAlpha = opacity * 0.9;
    const elFs = drawLine(w.label, Math.max(12, eu * 4.0), CREAM);
    curY += elFs * 1.05;
    // #ep huge yellow score with pop animation
    hud.globalAlpha = opacity;
    const epTarget = low ? eu * 25 : eu * 30;
    const epFit = (() => {
      hud.font = `700 ${epTarget}px ${numFont}`;
      const tw = hud.measureText(w.score).width;
      return tw > maxW && maxW > 0 ? epTarget * (maxW / tw) : epTarget;
    })();
    const epScale = data.epScale || 1;
    hud.save();
    hud.font = `700 ${epFit}px ${numFont}`;
    hud.textAlign = low ? 'left' : 'center';
    hud.textBaseline = 'middle';
    hud.translate(cx, curY + epFit * 0.48);
    hud.scale(epScale, epScale);
    hud.fillStyle = INK;
    hud.fillText(w.score, 0, epFit * 0.05);
    hud.fillText(w.score, 0, epFit * 0.02);
    hud.fillStyle = YELLOW;
    hud.fillText(w.score, 0, 0);
    hud.restore();
    curY += epFit * 1.02 + eu * 1.6;

    // #er record (red tilted badge if new high)
    const erFs = Math.max(13, eu * 4.6);
    if (w.hit) {
      hud.save();
      hud.font = `700 ${erFs}px ${font}`;
      const tw = hud.measureText(w.record).width;
      const bw = Math.min(maxW, tw + erFs * 1.6);
      const bh = erFs * 1.54;
      hud.translate(low ? cx + bw / 2 : cx, curY + bh / 2);
      hud.rotate((-3 * Math.PI) / 180);
      hud.fillStyle = INK;
      roundRectPath(hud, -bw / 2, -bh / 2 + erFs * 0.16, bw, bh, erFs * 0.55);
      hud.fill();
      hud.fillStyle = RED;
      roundRectPath(hud, -bw / 2, -bh / 2, bw, bh, erFs * 0.55);
      hud.fill();
      hud.textAlign = 'center';
      hud.textBaseline = 'middle';
      hud.fillStyle = '#fff8e8';
      hud.fillText(w.record, 0, 1);
      hud.restore();
      curY += bh + eu * 2.2;
    } else {
      const f = drawLine(w.record, erFs, CREAM);
      curY += f * 1.25 + eu * 1.4;
    }

    // #ek two main stats
    const kFs = eu * 7.4;
    const tFs = Math.max(12, eu * 3.7);
    const statGap = eu * 7;
    const stats = w.stats || [];
    if (stats.length >= 2) {
      hud.save();
      hud.textAlign = low ? 'left' : 'center';
      hud.textBaseline = 'top';
      hud.font = `700 ${kFs}px ${numFont}`;
      const w1 = Math.max(hud.measureText(stats[0][1]).width, tFs * stats[0][0].length);
      const w2 = Math.max(hud.measureText(stats[1][1]).width, tFs * stats[1][0].length);
      const sx1 = low ? cx + w1 * 0 : cx - statGap / 2 - w1 / 2;
      const sx2 = low ? cx + w1 + statGap : cx + statGap / 2 + w2 / 2;
      for (const [sx, item] of [[sx1, stats[0]], [sx2, stats[1]]]) {
        hud.globalAlpha = opacity;
        hud.font = `700 ${kFs}px ${numFont}`;
        hud.fillStyle = INK;
        hud.fillText(item[1], sx, curY + kFs * 0.06);
        hud.fillStyle = CREAM;
        hud.fillText(item[1], sx, curY);
        hud.globalAlpha = opacity * 0.86;
        hud.font = `700 ${tFs}px ${font}`;
        hud.fillStyle = INK;
        hud.fillText(item[0], sx, curY + kFs * 1.08 + tFs * 0.07);
        hud.fillStyle = CREAM;
        hud.fillText(item[0], sx, curY + kFs * 1.08);
      }
      hud.restore();
      curY += kFs * 1.08 + tFs * 1.25 + eu * 1.8;
    }

    // #em three minor stats
    const mFs = Math.max(11.5, eu * 3.5);
    const more = w.more || [];
    if (more.length) {
      hud.save();
      hud.globalAlpha = opacity * 0.9;
      hud.textBaseline = 'top';
      const chunks = more.map(([lbl, val]) => `${lbl} ${val}`);
      const line = chunks.join('   ');
      let fm = mFs;
      hud.font = `700 ${fm}px ${font}`;
      const lw = hud.measureText(line).width;
      if (lw > maxW && maxW > 0) {
        fm = Math.max(10, fm * (maxW / lw));
        hud.font = `700 ${fm}px ${font}`;
      }
      hud.textAlign = low ? 'left' : 'center';
      hud.fillStyle = INK;
      hud.fillText(line, cx, curY + fm * 0.07);
      hud.fillStyle = CREAM;
      hud.fillText(line, cx, curY);
      hud.restore();
    }

    // #again centered shaking-pop yellow button (NO share sheet, NO URLs)
    if (againRect) {
      drawYellowButton(hud, againRect, data.againLabel || '再来一次', font, {
        pressed: Boolean(data.againPressed),
        time: data.endLiveTime ?? data.simTime ?? 0,
        pulse: Boolean(data.endLive),
        fontSize: low ? 16 : Math.max(16, Math.round(u * 5.2)),
      });
    }

    hud.restore();
  }

  return {
    scene,
    stage,
    renderer,
    get isSoftwareGl() { return isSoftwareGl; },
    get width() { return width; },
    get height() { return height; },
    get col() { return col; },
    get u() { return u; },
    get low() { return low; },
    get wide() { return wide; },
    setFont(value) {
      font = value ? `${DEFAULT_FONT}, ${value}` : DEFAULT_FONT;
    },
    getFont() { return font; },
    layout(snapshot, nextScene = 'feed') {
      activeScene = nextScene;
      lastSnapshot = snapshot || lastSnapshot;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      if (width !== w || height !== h || pixelRatio !== ratio) {
        width = w;
        height = h;
        pixelRatio = ratio;
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
        syncHudSurfaceSize(width * pixelRatio, height * pixelRatio);
      }
      computeMetrics();
      const vp = viewportRect(width, height);
      lastRegions = resolveSafeRegions(vp, lastSnapshot, activeScene);
      stage.resize(width, height);
      layoutRev += 1;
      lastHudSig = '';
      if (activeScene === 'feed') {
        entryRect = computeFeedEntryRect();
        againRect = null;
        muteRect = null;
      } else {
        entryRect = null;
        muteRect = computeMuteRect();
      }
      return { width, height, col, u, low, wide, regions: lastRegions };
    },
    endBand() {
      return endBandMetrics();
    },
    drawHud(mode, data = {}, { immediate = false } = {}) {
      if (!width || !height) return;
      const now = performance.now();
      const minGap = mode === 'detail' && data.activeMotion ? 32 : 48;
      const sig = data.sig || '';
      if (!immediate && sig && sig === lastHudSig) return;
      if (!immediate && lastHudDrawAt > 0 && now - lastHudDrawAt < minGap) return;

      hud.setTransform(hudCanvas.width / width, 0, 0, hudCanvas.height / height, 0, 0);
      hud.clearRect(0, 0, width, height);
      if (mode === 'loading') {
        entryRect = null;
        againRect = null;
        muteRect = null;
        const pct = Math.round(clamp(data.progress || 0) * 100);
        hud.save();
        hud.textAlign = 'center';
        hud.textBaseline = 'middle';
        hud.fillStyle = CREAM;
        hud.font = `700 ${Math.max(15, Math.round(u * 4.6))}px ${font}`;
        const label = data.message || `正在加载 · ${pct}%`;
        hud.fillText(label, width / 2, height / 2 - 14);
        const bw = Math.min(220, width * 0.62);
        const bx = width / 2 - bw / 2;
        const by = height / 2 + 16;
        hud.fillStyle = 'rgba(255, 244, 220, 0.24)';
        roundRectPath(hud, bx, by, bw, 8, 4);
        hud.fill();
        hud.fillStyle = YELLOW;
        roundRectPath(hud, bx, by, Math.max(8, bw * clamp(data.progress || 0)), 8, 4);
        hud.fill();
        hud.restore();
      } else if (mode === 'feed') {
        paintFeedHud(data);
      } else {
        paintDetailHud(data);
      }
      texture.needsUpdate = true;
      lastHudDrawAt = now;
      lastHudSig = sig;
    },
    input(event) {
      const uv = pointerToCanvasUV(event, canvas);
      if (!uv || !width || !height) {
        return { x: width / 2, y: height / 2, inside: false, entryHit: false, againHit: false, muteHit: false };
      }
      const x = uv.x * width;
      const y = uv.y * height;
      const inside = lastRegions ? isPointInteractive({ x, y }, lastRegions) : true;
      const entryHit = hitRect(entryRect, x, y, 4);
      const againHit = hitRect(againRect, x, y, 6);
      const muteHit = hitRect(muteRect, x, y, 6);
      return { x, y, inside, entryHit, againHit, muteHit };
    },
    render() {
      if (contextLost) return;
      renderer.clear();
      renderer.render(scene, stage.camera);
      renderer.clearDepth();
      renderer.render(overlay, overlayCamera);
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      canvas.removeEventListener('webglcontextrestored', onContextRestored, false);
      stage.dispose();
      texture.dispose();
      overlayMesh.geometry.dispose();
      overlayMesh.material.dispose();
      renderer.dispose();
    },
  };
}
