import { describe, expect, it } from 'vitest';
import {
  buildOutlineRelease,
  MAX_OUTLINES,
  type OutlineShape,
  outlineLength,
  STARS_PER_PX,
} from './outlineTargets';

const button: OutlineShape = { kind: 'rect', width: 160, height: 48, radius: 24, pad: 5 };
const phone: OutlineShape = { kind: 'rect', width: 300, height: 620, radius: 46, pad: 7 };
const bubble: OutlineShape = { kind: 'bubble', width: 180, height: 151, mirrored: false };

function slots(release: Float32Array) {
  const counts = new Map<number, number>();
  for (let i = 2; i < release.length; i += 3) {
    const slot = release[i] ?? -1;
    counts.set(slot, (counts.get(slot) ?? 0) + 1);
  }
  return counts;
}

describe('outlineLength', () => {
  it('measures a pill as two straights and a circle', () => {
    const pill: OutlineShape = { kind: 'rect', width: 100, height: 40, radius: 20, pad: 0 };
    expect(outlineLength(pill)).toBeCloseTo(2 * 60 + Math.PI * 40, 3);
  });

  it('scales the bubble path with its width', () => {
    const small = outlineLength(bubble);
    const big = outlineLength({ ...bubble, width: 360, height: 302 });
    expect(big).toBeCloseTo(small * 2, 3);
  });
});

describe('buildOutlineRelease', () => {
  it('parks every star when nothing is outlined', () => {
    const release = buildOutlineRelease(10, 8, []);
    expect(slots(release).get(-1)).toBe(10);
  });

  it('shares word stars by edge length and parks the rest', () => {
    const release = buildOutlineRelease(12000, 12000, [phone, button]);
    const counts = slots(release);
    const phoneStars = counts.get(0) ?? 0;
    const buttonStars = counts.get(1) ?? 0;
    const parked = counts.get(-1) ?? 0;
    expect(phoneStars + buttonStars + parked).toBe(12000);
    expect(phoneStars + buttonStars).toBeLessThanOrEqual(12000);
    const ratio = phoneStars / buttonStars;
    expect(ratio).toBeCloseTo(outlineLength(phone) / outlineLength(button), 0);
  });

  it('caps the density so small outlines stay crisp lines', () => {
    const release = buildOutlineRelease(12000, 12000, [button]);
    const traced = slots(release).get(0) ?? 0;
    expect(traced).toBe(Math.floor(outlineLength(button) * STARS_PER_PX));
  });

  it('keeps rect stars on the padded edge of the box', () => {
    const release = buildOutlineRelease(4000, 4000, [button]);
    const padU = (button.pad + 4) / button.width;
    const padV = (button.pad + 4) / button.height;
    for (let i = 0; i < 4000; i += 1) {
      if (release[i * 3 + 2] !== 0) continue;
      const u = release[i * 3] ?? 0;
      const v = release[i * 3 + 1] ?? 0;
      expect(u).toBeGreaterThan(-padU);
      expect(u).toBeLessThan(1 + padU);
      expect(v).toBeGreaterThan(-padV);
      expect(v).toBeLessThan(1 + padV);
      const inside = u > 0.2 && u < 0.8 && v > 0.2 && v < 0.8;
      expect(inside).toBe(false);
    }
  });

  it('mirrors the bubble so its tail points the other way', () => {
    const left = buildOutlineRelease(3000, 3000, [bubble]);
    const right = buildOutlineRelease(3000, 3000, [{ ...bubble, mirrored: true }]);
    const tailU = (release: Float32Array) => {
      let lowest = -Infinity;
      let u = 0;
      for (let i = 0; i < 3000; i += 1) {
        const v = release[i * 3 + 1] ?? 0;
        if (v > lowest) {
          lowest = v;
          u = release[i * 3] ?? 0;
        }
      }
      return u;
    };
    expect(tailU(left)).toBeLessThan(0.5);
    expect(tailU(right)).toBeGreaterThan(0.5);
  });

  it('uses at most the shader limit of outlines and is deterministic', () => {
    const many = Array.from({ length: MAX_OUTLINES + 2 }, () => button);
    const release = buildOutlineRelease(12000, 12000, many);
    expect(Math.max(...slots(release).keys())).toBe(MAX_OUTLINES - 1);
    expect(Array.from(buildOutlineRelease(12000, 12000, many))).toEqual(Array.from(release));
  });
});
