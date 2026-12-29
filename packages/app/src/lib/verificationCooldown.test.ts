import { describe, expect, it } from 'vitest';
import { EMAIL_RESEND_COOLDOWN_MS, getResendSecondsRemaining } from './verificationCooldown';

describe('email resend cooldown', () => {
  it('counts down from 30 seconds and reaches zero at the deadline', () => {
    const startedAt = 1_000_000;
    const deadline = startedAt + EMAIL_RESEND_COOLDOWN_MS;

    expect(getResendSecondsRemaining(deadline, startedAt)).toBe(30);
    expect(getResendSecondsRemaining(deadline, startedAt + 29_001)).toBe(1);
    expect(getResendSecondsRemaining(deadline, deadline)).toBe(0);
    expect(getResendSecondsRemaining(deadline, deadline + 5_000)).toBe(0);
  });
});
