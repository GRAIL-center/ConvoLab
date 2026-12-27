import { describe, expect, it, vi } from 'vitest';
import { mainThreadScrollKey, scrollPaneToEnd } from './messagePaneScroll';

const user = { id: 1, role: 'user', content: 'Hi Dana' };
const partner = { id: 2, role: 'partner', content: 'Oh, hi.' };

describe('mainThreadScrollKey', () => {
  it('ignores the coach note streaming in after the partner reply', () => {
    const before = mainThreadScrollKey([user, partner]);
    const coachStarts = mainThreadScrollKey([
      user,
      partner,
      { id: -1, role: 'coach', content: 'Good', isStreaming: true },
    ]);
    const coachGrows = mainThreadScrollKey([
      user,
      partner,
      { id: -1, role: 'coach', content: 'Good opener, you asked', isStreaming: true },
    ]);
    expect(coachStarts).toBe(before);
    expect(coachGrows).toBe(before);
  });

  it('changes when the partner reply streams or a new turn arrives', () => {
    const streaming = { id: -1, role: 'partner', content: 'Oh', isStreaming: true };
    const a = mainThreadScrollKey([user, streaming]);
    const b = mainThreadScrollKey([user, { ...streaming, content: 'Oh, hi.' }]);
    const done = mainThreadScrollKey([user, partner]);
    const next = mainThreadScrollKey([user, partner, { id: 3, role: 'user', content: 'x' }]);
    expect(new Set([a, b, done, next]).size).toBe(4);
  });

  it('handles an empty thread', () => {
    expect(mainThreadScrollKey([])).toBe('0');
  });
});

describe('scrollPaneToEnd', () => {
  it('scrolls only the pane it is given', () => {
    const scrollTo = vi.fn();
    scrollPaneToEnd({ scrollHeight: 900, scrollTop: 0, scrollTo }, 'smooth');
    expect(scrollTo).toHaveBeenCalledWith({ top: 900, behavior: 'smooth' });
  });

  it('falls back to scrollTop without scrollTo', () => {
    const pane = { scrollHeight: 640, scrollTop: 0 };
    scrollPaneToEnd(pane);
    expect(pane.scrollTop).toBe(640);
  });

  it('does nothing without a pane', () => {
    expect(() => scrollPaneToEnd(null)).not.toThrow();
  });
});
