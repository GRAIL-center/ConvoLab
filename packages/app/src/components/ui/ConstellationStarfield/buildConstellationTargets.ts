/**
 * How many stars the hero draws. Every star belongs to the word (and then to
 * an outline when released); there is no free-floating dust.
 */
export const STAR_COUNT = 12000;

/** Stars that spell the word. Matches STAR_COUNT so nothing is left as dust. */
export const GLYPH_COUNT = 12000;

/** Written the way the brand is everywhere else on the site. */
export const CONSTELLATION_TEXT = 'ConvoLab';

/**
 * Returns `count` points inside the word, x in about [-1, 1] and y scaled by
 * the same factor so the word keeps its proportions.
 */
export type GlyphSampler = (count: number, random: () => number) => Float32Array;

export type ConstellationTargets = {
  count: number;
  glyphCount: number;
  /** Ambient xyz in [-1, 1], scaled to the viewport in the shader. */
  ambient: Float32Array;
  /** Glyph xyz in word space; zero when glyph is 0. */
  target: Float32Array;
  seed: Float32Array;
  /** 1 when this star belongs to the word. */
  glyph: Float32Array;
  /** Half the word's height in the same units as x; the word is centred on y = 0. */
  halfHeight: number;
};

type BuildOptions = {
  count?: number;
  glyphCount?: number;
  seed?: number;
  text?: string;
  sampleGlyphs?: GlyphSampler;
};

const COLS = 5;
const ROWS = 7;
const LETTER_ADVANCE = 6;
const SPACE_ADVANCE = 3;

/** Fallback point-grid letters, used where no 2D canvas is available. */
const FONT: Record<string, readonly string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['#####', '#....', '#....', '#....', '#....', '#....', '#####'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['#####', '#...#', '#...#', '#...#', '#...#', '#...#', '#####'],
  V: ['#...#', '#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..'],
  a: ['.....', '.....', '.###.', '....#', '.####', '#...#', '.####'],
  b: ['#....', '#....', '####.', '#...#', '#...#', '#...#', '####.'],
  n: ['.....', '.....', '####.', '#...#', '#...#', '#...#', '#...#'],
  o: ['.....', '.....', '.###.', '#...#', '#...#', '#...#', '.###.'],
  v: ['.....', '.....', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
};

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Samples the 5×7 bitmap font. Deterministic and works without a DOM. */
export function bitmapGlyphSampler(text: string = CONSTELLATION_TEXT): GlyphSampler {
  const cells: Array<{ x: number; y: number }> = [];
  let cursor = 0;
  for (const char of text) {
    if (char === ' ') {
      cursor += SPACE_ADVANCE;
      continue;
    }
    const rows = FONT[char];
    if (!rows || rows.length !== ROWS || rows.some((row) => row.length !== COLS)) {
      throw new Error(`No constellation glyph for "${char}"`);
    }
    for (let y = 0; y < ROWS; y += 1) {
      const row = rows[y] ?? '';
      for (let x = 0; x < COLS; x += 1) {
        if (row[x] === '#') cells.push({ x: cursor + x, y });
      }
    }
    cursor += LETTER_ADVANCE;
  }
  if (cells.length === 0) throw new Error('Constellation text produced no points');
  const halfWidth = Math.max(cursor - 1, 1) / 2;
  const halfHeight = ROWS / 2;

  return (count, random) => {
    const out = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      const cell = cells[Math.floor(random() * cells.length)] ?? cells[0]!;
      out[i * 2] = (cell.x + random() - halfWidth) / halfWidth;
      out[i * 2 + 1] = (halfHeight - (cell.y + random())) / halfWidth;
    }
    return out;
  };
}

/** Matches the hero headline: Newsreader at medium weight, tracked in. */
export const HEADLINE_FONT = '500 220px Newsreader, Georgia, serif';
/** The headline's -0.03em at the 220px sampling size. */
const HEADLINE_TRACKING = '-6.6px';

/**
 * Draws the text with a real font on an offscreen canvas and samples filled
 * pixels. Returns null when no 2D canvas is available or nothing was drawn.
 */
export function canvasGlyphSampler(
  text: string = CONSTELLATION_TEXT,
  font = HEADLINE_FONT
): GlyphSampler | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const applyFont = () => {
    ctx.font = font;
    // Older canvases ignore letter spacing; the word is then a touch wider.
    if ('letterSpacing' in ctx) ctx.letterSpacing = HEADLINE_TRACKING;
  };
  applyFont();
  const metrics = ctx.measureText(text);
  const ascent = Math.ceil(metrics.actualBoundingBoxAscent || 180);
  const descent = Math.ceil(metrics.actualBoundingBoxDescent || 10);
  const width = Math.ceil(metrics.width) + 8;
  const height = ascent + descent + 8;
  canvas.width = width;
  canvas.height = height;

  applyFont();
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, 4, ascent + 4);

  const { data } = ctx.getImageData(0, 0, width, height);
  const filled: number[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((data[(y * width + x) * 4 + 3] ?? 0) > 140) filled.push(x, y);
    }
  }
  if (filled.length === 0) return null;

  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const pixels = filled.length / 2;

  return (count, random) => {
    const out = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      const p = Math.floor(random() * pixels) * 2;
      const px = (filled[p] ?? 0) + random();
      const py = (filled[p + 1] ?? 0) + random();
      out[i * 2] = (px - halfWidth) / halfWidth;
      out[i * 2 + 1] = (halfHeight - py) / halfWidth;
    }
    return out;
  };
}

/**
 * Builds ambient dust and the constellation targets for one starfield.
 * The same seed and sampler always return the same buffers.
 */
export function buildConstellationTargets(options: BuildOptions = {}): ConstellationTargets {
  const count = options.count ?? STAR_COUNT;
  const glyphCount = options.glyphCount ?? GLYPH_COUNT;
  if (count < 1 || glyphCount < 1 || glyphCount > count) {
    throw new Error('glyphCount must be between 1 and count');
  }

  const sample = options.sampleGlyphs ?? bitmapGlyphSampler(options.text);
  const random = mulberry32(options.seed ?? 1);

  const ambient = new Float32Array(count * 3);
  const target = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const glyph = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const o = i * 3;
    ambient[o] = random() * 2 - 1;
    ambient[o + 1] = random() * 2 - 1;
    ambient[o + 2] = random() * 2 - 1;
    seed[i] = random();
  }

  const glyphPoints = sample(glyphCount, random);
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < glyphCount; i += 1) {
    const y = glyphPoints[i * 2 + 1] ?? 0;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const midY = (minY + maxY) / 2;
  const halfHeight = (maxY - minY) / 2;

  for (let i = 0; i < glyphCount; i += 1) {
    const o = i * 3;
    target[o] = glyphPoints[i * 2] ?? 0;
    target[o + 1] = (glyphPoints[i * 2 + 1] ?? 0) - midY;
    target[o + 2] = (random() - 0.5) * 0.06;
    glyph[i] = 1;
  }

  return { count, glyphCount, ambient, target, seed, glyph, halfHeight };
}
