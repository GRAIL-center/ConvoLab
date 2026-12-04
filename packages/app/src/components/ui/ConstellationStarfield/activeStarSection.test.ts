import { describe, expect, it } from 'vitest';
import { pickActiveStarSection } from './activeStarSection';

describe('pickActiveStarSection', () => {
  const sections = [
    { id: 'hero', top: 0 },
    { id: 'how', top: 800 },
    { id: 'why', top: 1400 },
    { id: 'meet', top: 2000 },
  ];

  it('keeps the hero while the next heading is still below the focus line', () => {
    expect(pickActiveStarSection(sections, 400)).toBe('hero');
  });

  it('switches to each heading once its top crosses the focus line', () => {
    expect(pickActiveStarSection(sections, 800)).toBe('how');
    expect(pickActiveStarSection(sections, 1500)).toBe('why');
    expect(pickActiveStarSection(sections, 2500)).toBe('meet');
  });

  it('falls back to hero when nothing is registered', () => {
    expect(pickActiveStarSection([], 100)).toBe('hero');
  });
});
