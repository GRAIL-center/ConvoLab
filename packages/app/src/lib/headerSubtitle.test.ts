import { describe, expect, it } from 'vitest';
import { headerSubtitle } from './headerSubtitle';

describe('headerSubtitle', () => {
  it('labels the topic in a study session', () => {
    expect(headerSubtitle('Megan Johnson: iran war', 'Megan Johnson', true)).toBe(
      'Topic: iran war'
    );
    expect(headerSubtitle('Mark Johnson: Housing', 'Mark Johnson', true)).toBe('Topic: Housing');
  });

  it('drops the separator outside the study too', () => {
    expect(headerSubtitle('Taylor - Shared chores', 'Taylor', false)).toBe('Shared chores');
    expect(headerSubtitle('Taylor · Shared chores', 'Taylor', false)).toBe('Shared chores');
    expect(headerSubtitle('Taylor: Shared chores', 'Taylor', false)).toBe('Shared chores');
  });

  it('keeps a name that does not contain the partner', () => {
    expect(headerSubtitle('Thanksgiving dinner', 'Uncle Bob', false)).toBe('Thanksgiving dinner');
  });

  it('is empty when nothing is left', () => {
    expect(headerSubtitle('Megan Johnson', 'Megan Johnson', true)).toBe('');
    expect(headerSubtitle(null, 'Megan Johnson', true)).toBe('');
  });
});
