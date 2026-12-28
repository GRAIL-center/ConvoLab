/**
 * Keeping the newest message in view without moving the page (B36).
 *
 * `scrollIntoView` scrolls every scrollable ancestor, and in the iPhone app
 * that includes the web view's own scroll view: with the keyboard open it
 * panned the whole page up by as much as the keyboard's height, and the reply
 * box slid off screen while it still had focus. Only the message pane itself
 * is scrolled now.
 */

interface ThreadMessage {
  id: string | number;
  role: string;
  content: string;
  isStreaming?: boolean;
}

/**
 * Changes when the conversation with the partner changes (a new turn, or more
 * of the partner's reply streaming in), and not when the coach's note streams.
 * The coach's note arrives right after the partner's first reply in persona
 * sessions, and every one of its deltas used to re-run the scroll.
 */
export function mainThreadScrollKey(messages: readonly ThreadMessage[]): string {
  const main = messages.filter((m) => m.role !== 'coach');
  const last = main.at(-1);
  if (!last) return '0';
  return `${main.length}:${String(last.id)}:${last.content.length}:${last.isStreaming ? 1 : 0}`;
}

interface ScrollablePane {
  scrollHeight: number;
  scrollTop: number;
  scrollTo?: (options: ScrollToOptions) => void;
}

/** Scroll the pane, and nothing above it, to its end. */
export function scrollPaneToEnd(
  pane: ScrollablePane | null | undefined,
  behavior: ScrollBehavior = 'auto'
): void {
  if (!pane) return;
  if (typeof pane.scrollTo === 'function') {
    pane.scrollTo({ top: pane.scrollHeight, behavior });
  } else {
    pane.scrollTop = pane.scrollHeight;
  }
}
