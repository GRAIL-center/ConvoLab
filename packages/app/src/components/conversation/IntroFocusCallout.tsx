import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface IntroFocusCalloutProps {
  heading: string;
  body: string;
  focused: boolean;
  onDismiss: () => void;
}

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const MOVE_MS = 1400;

/**
 * One Meet-line for the partner's opening message. The words stay one size
 * and one width the whole time; only the card slides (transform) and the
 * bubble chrome fades. Resizing the text each frame is what made the move
 * look choppy.
 */
export function IntroFocusCallout({ heading, body, focused, onDismiss }: IntroFocusCalloutProps) {
  const continueRef = useRef<HTMLButtonElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const [travel, setTravel] = useState(false);
  const [seenFocused, setSeenFocused] = useState(focused);
  const titleId = 'intro-focus-title';

  if (focused !== seenFocused) {
    setSeenFocused(focused);
    if (seenFocused && !focused) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduce) setTravel(true);
      setShift({ x: 0, y: 0 });
    }
  }

  useLayoutEffect(() => {
    if (!focused) return;

    const measure = () => {
      const anchor = anchorRef.current;
      const card = cardRef.current;
      if (!anchor || !card) return { x: 0, y: 0 };
      const previous = card.style.transform;
      card.style.transform = 'translate3d(0, 0, 0)';
      const anchorBox = anchor.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      card.style.transform = previous;
      return {
        x: Math.round(anchorBox.left - cardBox.left),
        y: Math.round(anchorBox.top - cardBox.top),
      };
    };

    const apply = () => {
      const next = measure();
      setShift((prev) => (prev.x === next.x && prev.y === next.y ? prev : next));
    };
    apply();
    const observer = new ResizeObserver(apply);
    const wrapper = cardRef.current?.parentElement;
    if (wrapper) observer.observe(wrapper);
    return () => observer.disconnect();
  }, [focused]);

  useEffect(() => {
    if (focused) continueRef.current?.focus();
  }, [focused]);

  useEffect(() => {
    if (!focused) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDismiss, focused]);

  const fade = travel ? `opacity ${MOVE_MS}ms ${EASE}` : 'none';

  return (
    <div className="relative flow-root [--intro-card:#f7f4ee] [--intro-card-line:#d8d3c8] [--intro-rule:#e6e2d8] dark:[--intro-card:#221f1b] dark:[--intro-card-line:#3a362f] dark:[--intro-rule:#2b2925]">
      <div
        ref={anchorRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-10 top-0 h-px w-px sm:left-[3.25rem]"
      />
      <div
        ref={cardRef}
        // Side margins at least as wide as the anchor's offset, so the card
        // never has to slide right and off a narrow screen to reach it.
        className="relative mx-auto mt-10 w-full max-w-[calc(100%-5rem)] border-t px-6 pt-6 text-center sm:max-w-[min(36rem,calc(100%-6.5rem))]"
        style={{
          borderTopColor: focused ? 'transparent' : 'var(--intro-rule)',
          transform: `translate3d(${shift.x}px, ${shift.y}px, 0)`,
          transformOrigin: 'top left',
          transition: travel
            ? `transform ${MOVE_MS}ms ${EASE}, border-color ${MOVE_MS}ms ${EASE}`
            : 'none',
          willChange: focused || travel ? 'transform' : 'auto',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-2xl border border-[var(--intro-card-line)] bg-[var(--intro-card)]"
          style={{ opacity: focused ? 1 : 0, transition: fade }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-[7px] left-8 h-3.5 w-3.5 rotate-45 border-l border-t border-[var(--intro-card-line)] bg-[var(--intro-card)]"
          style={{ opacity: focused ? 1 : 0, transition: fade }}
        />
        <h2
          id={titleId}
          className="relative font-serif text-3xl text-[#2e2b25] dark:text-[#f2efe7]"
        >
          {heading}
        </h2>
        <p className="relative mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-[#726d64] dark:text-[#9d9890]">
          {body}
        </p>
        <div
          className="relative"
          style={{
            display: 'grid',
            gridTemplateRows: focused ? '1fr' : '0fr',
            opacity: focused ? 1 : 0,
            marginTop: focused ? '0.5rem' : '0px',
            transition: travel
              ? `grid-template-rows ${MOVE_MS}ms ${EASE}, opacity 800ms ${EASE}, margin ${MOVE_MS}ms ${EASE}`
              : 'none',
          }}
        >
          <div className="flex justify-center overflow-hidden pb-5">
            <button
              ref={continueRef}
              type="button"
              tabIndex={focused ? 0 : -1}
              onClick={onDismiss}
              className={`rounded-full bg-[#24221d] px-3.5 py-1 text-xs font-medium text-[#f6f5f0] transition-colors hover:bg-[#3a362f] dark:bg-[#eeeae1] dark:text-[#151513] dark:hover:bg-white ${
                focused ? '' : 'pointer-events-none'
              }`}
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
