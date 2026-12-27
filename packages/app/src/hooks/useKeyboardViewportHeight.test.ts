import { describe, expect, it } from 'vitest';
import { hasDocumentPan, readKeyboardViewport } from './useKeyboardViewportHeight';

describe('readKeyboardViewport', () => {
  it('reports the visible height while the keyboard covers the screen', () => {
    expect(readKeyboardViewport({ innerHeight: 844, viewportHeight: 508, scale: 1 })).toBe(508);
  });

  it('is null when nothing (or only a toolbar) covers the screen', () => {
    expect(readKeyboardViewport({ innerHeight: 844, viewportHeight: 844, scale: 1 })).toBeNull();
    expect(readKeyboardViewport({ innerHeight: 844, viewportHeight: 790, scale: 1 })).toBeNull();
  });

  it('leaves pinch zoom alone', () => {
    expect(
      readKeyboardViewport({ innerHeight: 844, viewportHeight: 400, scale: 2 })
    ).toBeUndefined();
  });
});

describe('hasDocumentPan', () => {
  it('sees a pan of the page or of the visual viewport', () => {
    expect(hasDocumentPan({ scrollY: 0, offsetTop: 0 })).toBe(false);
    expect(hasDocumentPan({ scrollY: 300, offsetTop: 0 })).toBe(true);
    expect(hasDocumentPan({ scrollY: 0, offsetTop: 120 })).toBe(true);
  });
});
