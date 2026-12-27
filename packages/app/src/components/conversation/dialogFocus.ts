/**
 * Opening a modal dialog over the conversation (B43).
 *
 * The reply box usually has focus when the safety layer pauses a turn, so on
 * a phone the keyboard stayed up over the support screen, and a screen reader
 * or keyboard user was left in the page behind it. Blur the text field (which
 * closes the iOS keyboard) and move focus to the dialog's heading, falling
 * back to its first button and then the dialog itself.
 */

interface Focusable {
  focus: (options?: FocusOptions) => void;
  setAttribute?: (name: string, value: string) => void;
  hasAttribute?: (name: string) => boolean;
}

interface DialogLike extends Focusable {
  querySelector: (selector: string) => Focusable | null;
}

interface ActiveElementLike {
  tagName?: string;
  isContentEditable?: boolean;
  blur?: () => void;
}

const TEXT_ENTRY = new Set(['TEXTAREA', 'INPUT', 'SELECT']);

export function focusOpenedDialog(
  dialog: DialogLike | null,
  active: ActiveElementLike | null
): void {
  if (active && (TEXT_ENTRY.has(active.tagName ?? '') || active.isContentEditable)) {
    active.blur?.();
  }
  if (!dialog) return;
  const heading = dialog.querySelector('h1, h2, h3');
  if (heading) {
    // A heading is not focusable until it has a tabindex.
    if (!heading.hasAttribute?.('tabindex')) heading.setAttribute?.('tabindex', '-1');
    heading.focus({ preventScroll: true });
    return;
  }
  const target = dialog.querySelector('button') ?? dialog;
  target.focus({ preventScroll: true });
}
