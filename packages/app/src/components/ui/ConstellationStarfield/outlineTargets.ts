/** The shader holds this many outline quads. */
export const MAX_OUTLINES = 4;

/**
 * Soft density target for an outline. When the edges can't take every word
 * star at this rate, the leftover stars stay parked on the word (invisible
 * once released) rather than becoming free-floating dust.
 */
export const STARS_PER_PX = 4.5;

/**
 * Something on the page for released stars to trace, in its own unrotated
 * pixel size. `pad` pushes the line outside the element so it stays visible
 * when the element sits above the stars.
 */
export type OutlineShape =
  | { kind: 'rect'; width: number; height: number; radius: number; pad: number }
  | { kind: 'bubble'; width: number; height: number; mirrored: boolean };

/**
 * The hero's speech bubble (see `SpeechBubble` in DialogueGraphic.tsx), in
 * its viewBox units. Keep the two in step.
 */
const BUBBLE_VIEWBOX = { x: 30, y: 60, width: 370, height: 310, mirrorAxis: 430 } as const;
const BUBBLE_SEGMENTS: ReadonlyArray<readonly number[]> = [
  [40, 150, 40, 100, 90, 70, 160, 70],
  [160, 70, 270, 70],
  [270, 70, 340, 70, 390, 120, 390, 180],
  [390, 180, 390, 240, 340, 290, 270, 290],
  [270, 290, 150, 290],
  [150, 290, 80, 360],
  [80, 360, 96, 290],
  [96, 290, 60, 272, 40, 230, 40, 180],
  [40, 180, 40, 150],
];

type Polyline = { points: Float32Array; lengths: Float32Array; total: number };

function cubic(a: number, b: number, c: number, d: number, t: number): number {
  const m = 1 - t;
  return m * m * m * a + 3 * m * m * t * b + 3 * m * t * t * c + t * t * t * d;
}

function buildBubblePolyline(): Polyline {
  const xs: number[] = [BUBBLE_SEGMENTS[0]?.[0] ?? 0];
  const ys: number[] = [BUBBLE_SEGMENTS[0]?.[1] ?? 0];
  for (const s of BUBBLE_SEGMENTS) {
    if (s.length === 4) {
      xs.push(s[2] ?? 0);
      ys.push(s[3] ?? 0);
      continue;
    }
    for (let i = 1; i <= 24; i += 1) {
      const t = i / 24;
      xs.push(cubic(s[0] ?? 0, s[2] ?? 0, s[4] ?? 0, s[6] ?? 0, t));
      ys.push(cubic(s[1] ?? 0, s[3] ?? 0, s[5] ?? 0, s[7] ?? 0, t));
    }
  }
  const points = new Float32Array(xs.length * 2);
  const lengths = new Float32Array(xs.length);
  let total = 0;
  for (let i = 0; i < xs.length; i += 1) {
    if (i > 0)
      total += Math.hypot((xs[i] ?? 0) - (xs[i - 1] ?? 0), (ys[i] ?? 0) - (ys[i - 1] ?? 0));
    points[i * 2] = xs[i] ?? 0;
    points[i * 2 + 1] = ys[i] ?? 0;
    lengths[i] = total;
  }
  return { points, lengths, total };
}

const BUBBLE = buildBubblePolyline();

function pointOnBubble(along: number): [number, number] {
  const target = along * BUBBLE.total;
  let lo = 0;
  let hi = BUBBLE.lengths.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((BUBBLE.lengths[mid] ?? 0) < target) lo = mid;
    else hi = mid;
  }
  const start = BUBBLE.lengths[lo] ?? 0;
  const span = Math.max((BUBBLE.lengths[hi] ?? 0) - start, 1e-6);
  const t = Math.min(1, Math.max(0, (target - start) / span));
  const x0 = BUBBLE.points[lo * 2] ?? 0;
  const y0 = BUBBLE.points[lo * 2 + 1] ?? 0;
  const x1 = BUBBLE.points[hi * 2] ?? 0;
  const y1 = BUBBLE.points[hi * 2 + 1] ?? 0;
  return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
}

/** A point on a rounded rectangle's edge, `along` in [0, 1), origin top-left. */
function pointOnRoundedRect(w: number, h: number, r: number, along: number): [number, number] {
  const straightX = Math.max(w - 2 * r, 0);
  const straightY = Math.max(h - 2 * r, 0);
  const arc = (Math.PI / 2) * r;
  const parts = [straightX, arc, straightY, arc, straightX, arc, straightY, arc];
  const total = parts.reduce((sum, part) => sum + part, 0);
  let d = along * total;
  for (let i = 0; i < parts.length; i += 1) {
    const len = parts[i] ?? 0;
    if (d > len && i < parts.length - 1) {
      d -= len;
      continue;
    }
    const f = len > 0 ? d / len : 0;
    switch (i) {
      case 0:
        return [r + f * straightX, 0];
      case 2:
        return [w, r + f * straightY];
      case 4:
        return [w - r - f * straightX, h];
      case 6:
        return [0, h - r - f * straightY];
      default: {
        // Corners in order: top-right, bottom-right, bottom-left, top-left.
        const corner = (i - 1) / 2;
        const cx = corner === 0 || corner === 1 ? w - r : r;
        const cy = corner === 0 || corner === 3 ? r : h - r;
        const angle = -Math.PI / 2 + (corner + f) * (Math.PI / 2);
        return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
      }
    }
  }
  return [0, 0];
}

/** Edge length in pixels, used to share the stars out. */
export function outlineLength(shape: OutlineShape): number {
  if (shape.kind === 'bubble') return BUBBLE.total * (shape.width / BUBBLE_VIEWBOX.width);
  const w = shape.width + 2 * shape.pad;
  const h = shape.height + 2 * shape.pad;
  const r = Math.min(shape.radius + shape.pad, w / 2, h / 2);
  return 2 * (w + h - 4 * r) + 2 * Math.PI * r;
}

function gaussian(random: () => number): number {
  const u = Math.max(random(), 1e-6);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

/** Where one star sits on a shape, as u and v across the element's box. */
function samplePoint(shape: OutlineShape, random: () => number): [number, number] {
  const jitter = gaussian(random) * 0.9;
  const jitter2 = gaussian(random) * 0.9;
  if (shape.kind === 'bubble') {
    const [bx, by] = pointOnBubble(random());
    const x = shape.mirrored ? BUBBLE_VIEWBOX.mirrorAxis - bx : bx;
    const scale = shape.width / BUBBLE_VIEWBOX.width;
    return [
      (x - BUBBLE_VIEWBOX.x) / BUBBLE_VIEWBOX.width + (jitter / BUBBLE_VIEWBOX.width) * scale,
      (by - BUBBLE_VIEWBOX.y) / BUBBLE_VIEWBOX.height + jitter2 / Math.max(shape.height, 1),
    ];
  }
  const w = shape.width + 2 * shape.pad;
  const h = shape.height + 2 * shape.pad;
  const r = Math.min(shape.radius + shape.pad, w / 2, h / 2);
  const [x, y] = pointOnRoundedRect(w, h, r, random());
  return [
    (x - shape.pad + jitter) / Math.max(shape.width, 1),
    (y - shape.pad + jitter2) / Math.max(shape.height, 1),
  ];
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Release targets for every star: u, v across the outlined element's box and
 * the outline's slot. Word stars are shared out by edge length; stars the
 * outlines can't use get slot -1 and stay parked on the word (never dust).
 */
export function buildOutlineRelease(
  count: number,
  glyphCount: number,
  shapes: readonly OutlineShape[],
  seed = 3
): Float32Array {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) out[i * 3 + 2] = -1;

  const used = shapes.slice(0, MAX_OUTLINES);
  const lengths = used.map(outlineLength);
  const totalLength = lengths.reduce((sum, len) => sum + len, 0);
  if (totalLength <= 0) return out;

  const random = mulberry32(seed);
  const budget = Math.min(glyphCount, Math.floor(totalLength * STARS_PER_PX));
  let i = 0;
  used.forEach((shape, slot) => {
    const share =
      slot === used.length - 1
        ? budget - i
        : Math.round((budget * (lengths[slot] ?? 0)) / totalLength);
    for (let n = 0; n < share && i < budget; n += 1, i += 1) {
      const [u, v] = samplePoint(shape, random);
      out[i * 3] = u;
      out[i * 3 + 1] = v;
      out[i * 3 + 2] = slot;
    }
  });
  return out;
}
