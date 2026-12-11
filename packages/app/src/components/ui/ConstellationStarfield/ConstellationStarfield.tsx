import { Canvas } from '@react-three/fiber';
import { Component, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useTheme } from '../../../contexts/ThemeContext';
import { collectOutlines, type OutlineState } from './outlineDom';
import { type PointerBridge, StarfieldScene, type WordBox } from './StarfieldScene';

export type ConstellationStarfieldProps = {
  /**
   * Kept so Hero can keep passing scroll position. Ignored: the word stays
   * formed; the cursor can still nudge stars apart locally.
   */
  scrollProgress?: number;
};

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('a, button, input, textarea, select, label, [role="button"]'));
}

/** The fixed nav overlaps the top of the hero by this much. */
const NAV_HEIGHT = 73;
const WORD_GAP = 12;

/**
 * The word sits in the gap between the nav and whatever leads the hero's
 * headline column, spanning that column so it never runs into the phone.
 */
function measureWordBox(root: HTMLElement): WordBox | null {
  const headline = root.parentElement?.querySelector('h1');
  const column = headline?.parentElement;
  if (!headline || !column) return null;
  const lead = headline.previousElementSibling ?? headline;
  const rootRect = root.getBoundingClientRect();
  const columnRect = column.getBoundingClientRect();
  const top = NAV_HEIGHT + WORD_GAP;
  const bottom = lead.getBoundingClientRect().top - rootRect.top - WORD_GAP;
  if (bottom - top < 16 || columnRect.width < 1) return null;
  return {
    left: columnRect.left - rootRect.left,
    top,
    width: columnRect.width,
    height: bottom - top,
    align: getComputedStyle(column).textAlign === 'center' ? 'center' : 'start',
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

type BoundaryState = { failed: boolean };

class StarfieldErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * Full-hero starfield that stays spelling "ConvoLab". No release toggle or
 * drag-tilt — the cursor softly parts stars near it, then they settle back.
 */
export function ConstellationStarfield({
  scrollProgress: _scrollProgress,
}: ConstellationStarfieldProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();
  const reduced = usePrefersReducedMotion();

  const morphTargetRef = useRef(1);
  morphTargetRef.current = 1;
  const reducedMotionRef = useRef(reduced);
  reducedMotionRef.current = reduced;
  const pointerRef = useRef<PointerBridge>({
    clientX: 0,
    clientY: 0,
    overHero: false,
    dragging: false,
    lastX: 0,
    lastY: 0,
    yaw: 0,
    pitch: 0,
  });
  const wordBoxRef = useRef<WordBox | null>(null);
  const outlinesRef = useRef<OutlineState | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const column = root.parentElement?.querySelector('h1')?.parentElement;
    const measure = () => {
      wordBoxRef.current = measureWordBox(root);
      const scope = root.parentElement;
      if (scope) {
        outlinesRef.current = {
          targets: collectOutlines(scope),
          version: (outlinesRef.current?.version ?? 0) + 1,
        };
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    if (column) observer.observe(column);
    column?.addEventListener('transitionend', measure);
    document.fonts?.ready.then(measure);
    return () => {
      observer.disconnect();
      column?.removeEventListener('transitionend', measure);
    };
  }, []);

  useEffect(() => {
    const pointer = pointerRef.current;

    const overHero = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return false;
      const rect = root.getBoundingClientRect();
      return (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
    };

    const onMove = (event: PointerEvent) => {
      pointer.clientX = event.clientX;
      pointer.clientY = event.clientY;
      pointer.overHero = overHero(event) && !isInteractiveTarget(event.target);
      // Keep yaw/pitch at 0 — cursor only parts stars locally, no whole-field tilt.
      pointer.yaw = 0;
      pointer.pitch = 0;
      pointer.dragging = false;
    };

    const onLeave = () => {
      pointer.overHero = false;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, []);

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0" aria-hidden="true">
      <div className="absolute inset-0 [mask-image:linear-gradient(to_bottom,black_80%,transparent)]">
        <StarfieldErrorBoundary>
          <StarfieldCanvas
            morphTargetRef={morphTargetRef}
            pointerRef={pointerRef}
            reducedMotionRef={reducedMotionRef}
            wordBoxRef={wordBoxRef}
            outlinesRef={outlinesRef}
            dark={theme === 'dark'}
          />
        </StarfieldErrorBoundary>
      </div>
    </div>
  );
}

function StarfieldCanvas({
  morphTargetRef,
  pointerRef,
  reducedMotionRef,
  wordBoxRef,
  outlinesRef,
  dark,
}: {
  morphTargetRef: RefObject<number>;
  pointerRef: RefObject<PointerBridge>;
  reducedMotionRef: RefObject<boolean>;
  wordBoxRef: RefObject<WordBox | null>;
  outlinesRef: RefObject<OutlineState | null>;
  dark: boolean;
}) {
  return (
    <Canvas
      className="h-full w-full"
      dpr={[1, 1.75]}
      gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
      camera={{ position: [0, 0, 12], fov: 42, near: 0.1, far: 80 }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
      }}
    >
      <StarfieldScene
        morphTargetRef={morphTargetRef}
        pointerRef={pointerRef}
        reducedMotionRef={reducedMotionRef}
        wordBoxRef={wordBoxRef}
        outlinesRef={outlinesRef}
        dark={dark}
      />
    </Canvas>
  );
}
