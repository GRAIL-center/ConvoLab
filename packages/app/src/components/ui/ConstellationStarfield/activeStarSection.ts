/**
 * Picks the starfield section whose top has most recently crossed the focus
 * line. Sections should be listed in document order.
 */
export function pickActiveStarSection(
  sections: readonly { id: string; top: number }[],
  focusY: number
): string {
  let active = sections[0]?.id ?? 'hero';
  for (const section of sections) {
    if (section.top <= focusY) active = section.id;
  }
  return active;
}

/** Focus line below the fixed nav, as a fraction of the viewport height. */
export const STAR_FOCUS_RATIO = 0.32;
