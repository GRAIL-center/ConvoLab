import { describe, expect, it } from 'vitest';
import { bounceNotice, removeOptimisticUserMessage } from './sendBounce';

const confirmedUser = { id: 'abc', role: 'user' };
const partner = { id: 'def', role: 'partner' };
const coach = { id: 'ghi', role: 'coach' };

describe('removeOptimisticUserMessage', () => {
  it('removes the unconfirmed message with the given id', () => {
    const first = { id: 111, role: 'user', isOptimistic: true };
    const second = { id: 222, role: 'user', isOptimistic: true };
    expect(removeOptimisticUserMessage([confirmedUser, first, partner, second], 111)).toEqual([
      confirmedUser,
      partner,
      second,
    ]);
  });

  it('falls back to the last unconfirmed user message', () => {
    const pending = { id: 333, role: 'user', isOptimistic: true };
    expect(removeOptimisticUserMessage([confirmedUser, partner, pending, coach], 'x')).toEqual([
      confirmedUser,
      partner,
      coach,
    ]);
    expect(removeOptimisticUserMessage([confirmedUser, pending])).toEqual([confirmedUser]);
  });

  it('never removes a message the server confirmed', () => {
    expect(removeOptimisticUserMessage([confirmedUser, partner], 'abc')).toEqual([
      confirmedUser,
      partner,
    ]);
  });
});

describe('bounceNotice', () => {
  it('explains a message refused while the last reply finishes', () => {
    expect(bounceNotice('RATE_LIMITED', 'Please wait for the current response to complete')).toBe(
      'Still finishing the last reply — try again in a moment.'
    );
  });

  it('explains a message that was too long', () => {
    expect(bounceNotice('RATE_LIMITED', 'Message too long (max 10000 characters)')).toMatch(
      /too long/
    );
  });

  it('ignores other errors', () => {
    expect(bounceNotice('INTERNAL_ERROR', 'boom')).toBeNull();
    expect(bounceNotice('PROVIDER_ERROR', 'Please wait')).toBeNull();
  });
});
