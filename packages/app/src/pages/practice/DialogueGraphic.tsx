/**
 * Abstract dialogue art for the hero: a wavering horizon behind the content.
 * Colors come from currentColor so both themes work.
 */
export function DialogueGraphic({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 1200 720"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M-20 420 C240 360, 420 480, 600 420 C780 360, 960 480, 1220 420"
        stroke="currentColor"
        strokeOpacity="0.1"
        strokeWidth="1.5"
      />
      <path
        d="M-20 450 C240 390, 420 510, 600 450 C780 390, 960 510, 1220 450"
        stroke="currentColor"
        strokeOpacity="0.05"
        strokeWidth="1"
      />
    </svg>
  );
}

type BubbleProps = { className?: string; tail: 'left' | 'right'; dots?: string };

/**
 * One outlined speech bubble with typing dots, sized by its container's width.
 * The hero starfield traces this path; its copy lives in outlineTargets.ts.
 */
function SpeechBubble({ className = '', tail, dots = '#86c7c2' }: BubbleProps) {
  return (
    <svg
      className={`pointer-events-none absolute h-auto ${className}`}
      viewBox="30 60 370 310"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-star-outline="bubble"
      data-star-mirrored={tail === 'right' ? '' : undefined}
    >
      <g transform={tail === 'right' ? 'translate(430 0) scale(-1 1)' : undefined}>
        <path
          d="M40 150 C40 100, 90 70, 160 70 H270 C340 70, 390 120, 390 180 C390 240, 340 290, 270 290 H150 L80 360 L96 290 C60 272, 40 230, 40 180 Z"
          fill="currentColor"
          fillOpacity="0.05"
          stroke="currentColor"
          strokeOpacity="0.2"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </g>
      <circle cx="180" cy="180" r="9" fill={dots} fillOpacity="0.55" />
      <circle cx="215" cy="180" r="9" fill={dots} fillOpacity="0.36" />
      <circle cx="250" cy="180" r="9" fill={dots} fillOpacity="0.2" />
    </svg>
  );
}

/**
 * Two bubbles placed in the hero's open space at each breakpoint: the outer
 * edges on phones and tablets, and the gap between the headline and the phone
 * mockup on wide screens.
 */
export function HeroBubbles() {
  return (
    <div className="pointer-events-none absolute inset-0 text-[#1a1916] dark:text-[#f2efe7]">
      <div className="absolute inset-0 motion-safe:animate-[practiceDrift_12s_ease-in-out_infinite]">
        <SpeechBubble
          tail="left"
          className="-left-8 bottom-[3%] w-24 sm:-left-6 sm:bottom-[9%] sm:w-44 lg:bottom-auto lg:left-[51%] lg:top-[34%] lg:w-32 xl:left-[49%] xl:top-[27%] xl:w-48"
        />
      </div>
      <div className="absolute inset-0 motion-safe:animate-[practiceDrift_14s_ease-in-out_infinite_reverse]">
        <SpeechBubble
          tail="right"
          dots="#8fb5ae"
          className="-right-8 top-[43%] w-24 sm:top-[46%] sm:w-44 lg:right-auto lg:left-[54%] lg:top-[60%] lg:w-28 xl:left-[52%] xl:top-[57%] xl:w-40"
        />
      </div>
    </div>
  );
}
