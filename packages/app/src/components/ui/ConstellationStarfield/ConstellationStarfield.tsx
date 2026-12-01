import { Canvas } from '@react-three/fiber';
import { Component, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useTheme } from '../../../contexts/ThemeContext';
import { collectOutlines, type OutlineState } from './outlineDom';
import { type PointerBridge, StarfieldScene, type WordBox } from './StarfieldScene';

export type ConstellationStarfieldProps = {
  /** 0 at the top of the hero, 1 once the hero has scrolled away. */
  scrollProgress: number;
};

const TILT_LIMIT = 0.35;
const TILT_PER_PIXEL = 0.004;
/** Matches Tailwind's `lg`, where the hero switches to its two-column layout. */
const WIDE_LAYOUT = '(min-width: 1024px)';
const TOGGLE_GAP = 14;
const TOGGLE_SIZE = 36;

type TogglePosition = { left: number; top: number };

/**
 * In the two-column layout the hero is taller than most laptop screens, so a
 * corner toggle falls below the fold. There it sits beside the primary button.
 */
function measureTogglePosition(root: HTMLElement): TogglePosition | null {
  const column = root.parentElement?.querySelector('h1')?.parentElement;
  const cta = column?.querySelector('button');
  if (!cta) return null;
  const rootRect = root.getBoundingClientRect();
  const ctaRect = cta.getBoundingClientRect();
  return {
    left: Math.round(ctaRect.right - rootRect.left + TOGGLE_GAP),
    top: Math.round(ctaRect.top - rootRect.top + (ctaRect.height - TOGGLE_SIZE) / 2),
  };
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

/** Pixels of scrolling over which the word releases onto the page's outlines. */
const RELEASE_SCROLL_PX = 280;

/** The word is formed on the first screen and releases as the visitor starts to scroll. */
function morphFromScroll(scrolledPx: number): number {
  return 1 - Math.min(1, Math.max(0, (scrolledPx - 4) / RELEASE_SCROLL_PX));
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('a, button, input, textarea, select, label, [role="button"]'));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
 * Full-hero starfield. It opens spelling "ConvoLab"; scrolling releases the
 * word's stars to trace the hero's own shapes (the phone, the speech bubbles,
 * the main button) until the button pins a state. Each press pins the other
 * state so the label does what it says even when the page is scrolled.
 */
export function ConstellationStarfield({ scrollProgress }: ConstellationStarfieldProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();
  const reduced = usePrefersReducedMotion();
  const [pinned, setPinned] = useState<'ambient' | 'constellation' | null>(null);

  const [heroHeight, setHeroHeight] = useState(0);
  const scrollMorph = morphFromScroll(scrollProgress * heroHeight);
  const morphTarget = pinned === 'constellation' ? 1 : pinned === 'ambient' ? 0 : scrollMorph;
  const formed = morphTarget >= 0.5;

  const morphTargetRef = useRef(morphTarget);
  morphTargetRef.current = morphTarget;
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
  const [togglePosition, setTogglePosition] = useState<TogglePosition | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const column = root.parentElement?.querySelector('h1')?.parentElement;
    const wide = window.matchMedia(WIDE_LAYOUT);
    const measure = () => {
      wordBoxRef.current = measureWordBox(root);
      setHeroHeight(root.offsetHeight);
      const scope = root.parentElement;
      if (scope) {
        outlinesRef.current = {
          targets: collectOutlines(scope),
          version: (outlinesRef.current?.version ?? 0) + 1,
        };
      }
      const next = wide.matches ? measureTogglePosition(root) : null;
      setTogglePosition((current) =>
        current?.left === next?.left && current?.top === next?.top ? current : next
      );
    };
    wide.addEventListener('change', measure);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    if (column) observer.observe(column);
    column?.addEventListener('transitionend', measure);
    document.fonts?.ready.then(measure);
    return () => {
      observer.disconnect();
      wide.removeEventListener('change', measure);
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
      const interactive = isInteractiveTarget(event.target);
      pointer.clientX = event.clientX;
      pointer.clientY = event.clientY;
      pointer.overHero = overHero(event) && !interactive;
      if (!pointer.dragging || reducedMotionRef.current) return;
      const dx = event.clientX - pointer.lastX;
      const dy = event.clientY - pointer.lastY;
      pointer.lastX = event.clientX;
      pointer.lastY = event.clientY;
      pointer.yaw = clamp(pointer.yaw + dx * TILT_PER_PIXEL, -TILT_LIMIT, TILT_LIMIT);
      pointer.pitch = clamp(pointer.pitch + dy * TILT_PER_PIXEL, -TILT_LIMIT, TILT_LIMIT);
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || isInteractiveTarget(event.target) || !overHero(event)) return;
      pointer.dragging = true;
      pointer.lastX = event.clientX;
      pointer.lastY = event.clientY;
    };

    const onUp = () => {
      pointer.dragging = false;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0">
      <div
        className="absolute inset-0 [mask-image:linear-gradient(to_bottom,black_80%,transparent)]"
        aria-hidden="true"
      >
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
      <button
        type="button"
        aria-label={formed ? 'Release stars' : 'Form ConvoLab'}
        title={formed ? 'Release stars' : 'Form ConvoLab'}
        onClick={() => setPinned(formed ? 'ambient' : 'constellation')}
        style={
          togglePosition
            ? { left: togglePosition.left, top: togglePosition.top, right: 'auto', bottom: 'auto' }
            : undefined
        }
        className="pointer-events-auto absolute bottom-6 right-4 z-20 flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 bg-white/70 text-[#2f5a53] backdrop-blur-sm transition hover:border-black/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#171614] sm:bottom-7 sm:right-6 dark:border-white/10 dark:bg-white/[0.05] dark:text-[#ceb888] dark:hover:border-white/25 dark:focus-visible:ring-[#eeeae1]"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
          <path
            d="M12 2.5l2.6 6.2 6.7.6-5.1 4.4 1.5 6.6L12 16.8l-5.7 3.5 1.5-6.6-5.1-4.4 6.7-.6z"
            fill={formed ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      </button>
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
