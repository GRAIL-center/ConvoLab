import { useEffect, useState } from 'react';

/** Less than this much of the window covered is not a keyboard. */
const KEYBOARD_MIN_PX = 80;

/**
 * What the visual viewport says about the keyboard: the height left visible
 * when it is open, null when it is closed, or undefined during pinch zoom
 * (which also shrinks the visual viewport, and must be left alone).
 */
export function readKeyboardViewport(v: {
  innerHeight: number;
  viewportHeight: number;
  scale: number;
}): number | null | undefined {
  if (v.scale > 1.01) return undefined;
  const covered = v.innerHeight - v.viewportHeight;
  return covered > KEYBOARD_MIN_PX ? v.viewportHeight : null;
}

/** True when iOS has panned the page (the layout, not the message pane). */
export function hasDocumentPan(v: { scrollY: number; offsetTop: number }): boolean {
  return v.scrollY > 0.5 || v.offsetTop > 0.5;
}

/**
 * Height of the part of the screen the on-screen keyboard leaves visible, or
 * null when the layout viewport already fits it.
 *
 * Android Chrome/Brave resize the layout viewport themselves because index.html
 * opts into `interactive-widget=resizes-content`, so `h-dvh` shrinks and this
 * stays null. iOS Safari ignores that flag: it keeps the layout viewport full
 * height and pans the whole page up, pushing the header off screen. There the
 * visual viewport is shorter than the window, and the page sizes itself to it.
 *
 * iOS can also pan the page while the keyboard is already open (B36: a
 * scroll that reached the web view's own scroll view moved the reply box off
 * screen with no resize). So the pan is undone on scroll as well as resize.
 */
export function useKeyboardViewportHeight(): number | null {
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const read = () =>
      readKeyboardViewport({
        innerHeight: window.innerHeight,
        viewportHeight: vv.height,
        scale: vv.scale,
      });
    const undoPan = () => {
      if (hasDocumentPan({ scrollY: window.scrollY, offsetTop: vv.offsetTop })) {
        window.scrollTo(0, 0);
      }
    };
    const sync = () => {
      const next = read();
      if (next === undefined) return;
      setHeight(next);
      // Undo the pan iOS applied to bring the input into view.
      if (next !== null) window.scrollTo(0, 0);
    };
    const onScroll = () => {
      // Only while the keyboard is open and not zoomed: otherwise a scroll
      // is the person's own, and theirs to keep.
      if (read()) undoPan();
    };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', onScroll);
    window.addEventListener('scroll', onScroll);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return height;
}
