// Document corner detection (scanic: classical edges + DocCornerNet model)
// and geometry. Corners are always ordered [top-left, top-right, bottom-right,
// bottom-left].

import { Scanner } from 'scanic';
import { createCanvas } from './canvas.js';

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function orderCorners(pts) {
  const c = { x: pts.reduce((s, p) => s + p.x, 0) / 4, y: pts.reduce((s, p) => s + p.y, 0) / 4 };
  // Angle order on screen (y down) is clockwise: TL → TR → BR → BL
  const sorted = [...pts].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  let start = 0;
  sorted.forEach((p, i) => {
    if (p.x + p.y < sorted[start].x + sorted[start].y) start = i;
  });
  return [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]);
}

/** The corners of the whole w×h image. */
export const frameCorners = (w, h) => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
];

/** True for a convex quadrilateral (the only shape the corner editor accepts). */
export function isConvexQuad(p) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [p[i], p[(i + 1) % 4], p[(i + 2) % 4]];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6 || (sign && Math.sign(cross) !== sign)) return false;
    sign = Math.sign(cross);
  }
  return true;
}

/** Maps corners through a 90° clockwise rotation of a w×h image. */
export function rotateCornersCW(corners, h) {
  const r = corners.map((p) => ({ x: h - p.y, y: p.x }));
  return orderCorners(r);
}

const KEYS = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];

/** scanic's { topLeft, … } corners → our ordered list. */
export const fromCornerPoints = (c) => KEYS.map((k) => ({ x: c[k].x, y: c[k].y }));

/** Our ordered list → scanic's { topLeft, … } corners. */
export const toCornerPoints = (list) => Object.fromEntries(KEYS.map((k, i) => [k, { x: list[i].x, y: list[i].y }]));

// Confidence below which a detector's quad is not proposed. Kept low: the
// corners are editable, so an imperfect outline beats none (documents score
// about 0.57–0.98, scenes without paper below 0.35).
const MIN_CONFIDENCE = 0.25;

// One Scanner per detector, kept for the session (warm WASM / model). Both
// get the full photo: scanic downscales it before reading any pixels.
// Classical: 1200 px instead of the default 800 sharpens the corners of still photos.
const classical = new Scanner({ maxProcessingDimension: 1200, minDetectionConfidence: MIN_CONFIDENCE });
// DocCornerNet model, self-hosted for offline use (vite.config.js); its
// confidence is P(document)
const learned = new Scanner({
  detector: 'ml',
  ml: {
    assetBaseUrl: new URL(`${import.meta.env.BASE_URL}vendor/scanic-ml/`, location.href).href,
    minScore: MIN_CONFIDENCE,
  },
});

let modelReady = false;

/**
 * Compiles the classical detector and loads the model in the background. The
 * model is used only once a first run has worked: until then (or if it cannot
 * load) the classical detector works alone. Resolves once that is settled.
 */
export function warmUpDetection() {
  classical.initialize();
  return learned.scan(createCanvas(32, 32), { mode: 'detect' }).then(
    () => (modelReady = true),
    (e) => console.warn('Document model unavailable', e),
  );
}

async function scan(scanner, image) {
  try {
    const r = await scanner.scan(image, { mode: 'detect' });
    return r.success && r.corners ? fromCornerPoints(r.corners) : null;
  } catch (e) {
    console.warn('Document detection failed', e);
    return null;
  }
}

/**
 * Finds the document outline: the model first, once loaded (robust to
 * cluttered backgrounds, low contrast, strong perspective); the classical
 * detector when the model is not ready, fails or is not confident enough.
 * @returns {Promise<{corners: {x,y}[], detected: boolean}>}
 */
export async function detectCorners(canvas) {
  const { width: w, height: h } = canvas;
  const found = (modelReady && (await scan(learned, canvas))) || (await scan(classical, canvas));
  // Not found (e.g. white receipt on white, or an already cropped scan): the whole
  // image loses nothing, while an inset would cut the edges of the text
  if (!found) return { corners: frameCorners(w, h), detected: false };
  const corners = found.map((p) => ({ x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) }));
  return { corners: orderCorners(corners), detected: true };
}
