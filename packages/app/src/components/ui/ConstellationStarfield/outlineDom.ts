import { MAX_OUTLINES, type OutlineShape } from './outlineTargets';

/**
 * Elements opt in with `data-star-outline`:
 * - `rect`: an axis-aligned box, traced along its border radius.
 * - `bubble`: a hero speech-bubble svg; add `data-star-mirrored` for a right-hand tail.
 * - `frame`: a transformed box with four `data-star-corner` children at its
 *   corners, whose on-screen positions carry the 3D tilt.
 */
export type OutlineTarget = {
  el: HTMLElement | SVGElement;
  shape: OutlineShape;
  corners: Element[] | null;
};

/** The outlines currently on screen; `version` bumps whenever they are re-collected. */
export type OutlineState = { targets: OutlineTarget[]; version: number };

const RECT_PAD = 5;
const FRAME_PAD = 7;
const CORNER_ORDER = ['tl', 'tr', 'br', 'bl'] as const;

function isShown(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return el.getClientRects().length > 0 && rect.width > 1 && rect.height > 1;
}

function radiusOf(el: Element, width: number, height: number): number {
  const radius = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  return Math.min(radius, width / 2, height / 2);
}

export function collectOutlines(scope: Element): OutlineTarget[] {
  const targets: OutlineTarget[] = [];
  for (const el of scope.querySelectorAll<HTMLElement | SVGElement>('[data-star-outline]')) {
    if (targets.length >= MAX_OUTLINES || !isShown(el)) continue;
    const kind = el.dataset.starOutline;
    if (kind === 'frame' && el instanceof HTMLElement) {
      const corners = CORNER_ORDER.map((name) => el.querySelector(`[data-star-corner="${name}"]`));
      if (corners.some((corner) => !corner)) continue;
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      targets.push({
        el,
        corners: corners as Element[],
        shape: { kind: 'rect', width, height, radius: radiusOf(el, width, height), pad: FRAME_PAD },
      });
    } else if (kind === 'bubble') {
      const rect = el.getBoundingClientRect();
      targets.push({
        el,
        corners: null,
        shape: {
          kind: 'bubble',
          width: rect.width,
          height: rect.height,
          mirrored: el.hasAttribute('data-star-mirrored'),
        },
      });
    } else if (kind === 'rect') {
      const rect = el.getBoundingClientRect();
      targets.push({
        el,
        corners: null,
        shape: {
          kind: 'rect',
          width: rect.width,
          height: rect.height,
          radius: radiusOf(el, rect.width, rect.height),
          pad: RECT_PAD,
        },
      });
    }
  }
  return targets;
}

/**
 * Writes each target's corners (top-left, top-right, bottom-right,
 * bottom-left) into `out` as pixel pairs relative to `origin`.
 */
export function measureCorners(
  targets: readonly OutlineTarget[],
  origin: DOMRect,
  out: Float32Array
) {
  targets.forEach((target, slot) => {
    const o = slot * 8;
    if (target.corners) {
      target.corners.forEach((corner, k) => {
        const rect = corner.getBoundingClientRect();
        out[o + k * 2] = rect.left + rect.width / 2 - origin.left;
        out[o + k * 2 + 1] = rect.top + rect.height / 2 - origin.top;
      });
      return;
    }
    const rect = target.el.getBoundingClientRect();
    const left = rect.left - origin.left;
    const top = rect.top - origin.top;
    out.set(
      [
        left,
        top,
        left + rect.width,
        top,
        left + rect.width,
        top + rect.height,
        left,
        top + rect.height,
      ],
      o
    );
  });
}
