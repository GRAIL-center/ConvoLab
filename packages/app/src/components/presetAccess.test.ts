import { describe, expect, it } from 'vitest';
import { presetAccess } from './presetAccess';

describe('presetAccess', () => {
  it('waits while the role is still loading', () => {
    expect(presetAccess(undefined, true)).toBe('unknown');
  });

  it('lets staff and admins pick a preset', () => {
    expect(presetAccess('STAFF', false)).toBe('staff');
    expect(presetAccess('ADMIN', false)).toBe('staff');
  });

  it('gives everyone else the default, including a failed lookup', () => {
    expect(presetAccess('USER', false)).toBe('default');
    expect(presetAccess('GUEST', false)).toBe('default');
    expect(presetAccess(undefined, false)).toBe('default');
  });
});
