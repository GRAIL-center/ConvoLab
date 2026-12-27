import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signElaboration, verifyElaboration } from './elaborationSignature.js';

/** B28 (#329): startNew only trusts prompts elaborate signed. */

const e = { name: 'N', persona: 'P', partnerPrompt: 'You are Sam.', coachPrompt: 'Coach.' };
const d = 'My roommate never does the dishes.';
let saved: string | undefined;

beforeEach(() => {
  saved = process.env.SESSION_KEY;
  process.env.SESSION_KEY = 'ef'.repeat(32);
});
afterEach(() => {
  if (saved === undefined) delete process.env.SESSION_KEY;
  else process.env.SESSION_KEY = saved;
});

describe('elaboration signature', () => {
  it('verifies what it signed, bound to the description', () => {
    const sig = signElaboration(d, e);
    expect(verifyElaboration(sig, d, e)).toBe(true);
    expect(verifyElaboration(sig, `  ${d}  `, e)).toBe(true); // trimmed like the screen
    expect(verifyElaboration(sig, 'Another description.', e)).toBe(false);
    for (const field of Object.keys(e) as (keyof typeof e)[]) {
      expect(verifyElaboration(sig, d, { ...e, [field]: `${e[field]}!` })).toBe(false);
    }
  });

  it('rejects missing, malformed, tampered and expired signatures', () => {
    const now = Date.now();
    const sig = signElaboration(d, e, now) as string;
    expect(verifyElaboration(undefined, d, e)).toBe(false);
    expect(verifyElaboration('garbage', d, e)).toBe(false);
    const [iat, mac] = sig.split('.');
    expect(verifyElaboration(`${Number(iat) + 1}.${mac}`, d, e)).toBe(false);
    expect(verifyElaboration(sig, d, e, now + 25 * 60 * 60 * 1000)).toBe(false);
  });

  it('signs nothing and verifies nothing without SESSION_KEY', () => {
    const sig = signElaboration(d, e);
    delete process.env.SESSION_KEY;
    expect(signElaboration(d, e)).toBeNull();
    expect(verifyElaboration(sig, d, e)).toBe(false);
  });

  it('a different key does not verify', () => {
    const sig = signElaboration(d, e);
    process.env.SESSION_KEY = '01'.repeat(32);
    expect(verifyElaboration(sig, d, e)).toBe(false);
  });
});
