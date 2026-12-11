import { describe, expect, it } from 'vitest';
import {
  bitmapGlyphSampler,
  buildConstellationTargets,
  GLYPH_COUNT,
  type GlyphSampler,
  STAR_COUNT,
} from './buildConstellationTargets';

function extent(values: Float32Array, glyph: Float32Array, axis: 0 | 1 | 2) {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < glyph.length; i += 1) {
    if (glyph[i] !== 1) continue;
    const value = values[i * 3 + axis] ?? 0;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return max - min;
}

describe('buildConstellationTargets', () => {
  it('returns 12000 finite stars, every one a glyph target', () => {
    const data = buildConstellationTargets({ seed: 7 });

    expect(data.count).toBe(STAR_COUNT);
    expect(STAR_COUNT).toBe(12000);
    expect(GLYPH_COUNT).toBe(STAR_COUNT);
    expect(data.ambient).toHaveLength(STAR_COUNT * 3);
    expect(data.target).toHaveLength(STAR_COUNT * 3);
    expect(data.seed).toHaveLength(STAR_COUNT);
    expect(data.ambient.every(Number.isFinite)).toBe(true);
    expect(data.target.every(Number.isFinite)).toBe(true);

    const glyphs = data.glyph.reduce((sum, value) => sum + value, 0);
    expect(glyphs).toBe(GLYPH_COUNT);
  });

  it('is stable for a given seed and changes with the seed', () => {
    const first = buildConstellationTargets({ seed: 7 });
    const second = buildConstellationTargets({ seed: 7 });
    const other = buildConstellationTargets({ seed: 8 });

    expect(Array.from(first.ambient)).toEqual(Array.from(second.ambient));
    expect(Array.from(first.target)).toEqual(Array.from(second.target));
    expect(Array.from(first.ambient)).not.toEqual(Array.from(other.ambient));
  });

  it('uses an injected glyph sampler and centres the word on y = 0', () => {
    const sampler: GlyphSampler = (count) => {
      const out = new Float32Array(count * 2);
      for (let i = 0; i < count; i += 1) {
        out[i * 2] = 0.25;
        out[i * 2 + 1] = i % 2 === 0 ? 0.1 : 0.3;
      }
      return out;
    };
    const data = buildConstellationTargets({
      count: 10,
      glyphCount: 4,
      seed: 1,
      sampleGlyphs: sampler,
    });

    for (let i = 0; i < 4; i += 1) {
      expect(data.target[i * 3]).toBeCloseTo(0.25);
      expect(data.target[i * 3 + 1]).toBeCloseTo(i % 2 === 0 ? -0.1 : 0.1);
    }
    expect(data.halfHeight).toBeCloseTo(0.1);
    expect(data.glyph[4]).toBe(0);
    expect(data.target[4 * 3]).toBe(0);
  });

  it('lays the bitmap fallback out as a wide, shallow word', () => {
    const data = buildConstellationTargets({ seed: 7, sampleGlyphs: bitmapGlyphSampler() });
    const width = extent(data.target, data.glyph, 0);
    const height = extent(data.target, data.glyph, 1);
    const depth = extent(data.target, data.glyph, 2);

    expect(width).toBeGreaterThan(height * 3);
    expect(depth).toBeLessThan(height);
    expect(height).toBeGreaterThan(0);
  });

  it('spells the brand in mixed case in the fallback font', () => {
    expect(() => bitmapGlyphSampler('ConvoLab')).not.toThrow();
  });

  it('rejects letters that are not in the fallback font', () => {
    expect(() => bitmapGlyphSampler('NOPE')).toThrow(/No constellation glyph/);
  });
});
