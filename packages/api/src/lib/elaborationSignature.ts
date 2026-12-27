import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Proof that the server itself wrote a Create Your Own partner (B28, #329).
 *
 * `scenario.elaborate` screens the description and writes the prompts; the
 * client shows a preview and then sends the prompts back to `session.startNew`.
 * Without a check, a client can send any prompts it likes and skip the safety
 * screen. So elaborate signs what it returned, bound to the description, and
 * startNew only stores client-sent prompts that carry a valid signature.
 *
 * Signature: `<issued-at seconds>.<base64url HMAC-SHA256>`, keyed from
 * SESSION_KEY under its own label (as lib/authToken.ts does), valid for
 * MAX_AGE_S. No SESSION_KEY means nothing is signed and nothing verifies, so
 * startNew falls back to writing the prompts itself.
 */

const KEY_DERIVATION_LABEL = 'convolab-elaboration-v1';
const MAX_AGE_S = 24 * 60 * 60;

export interface ElaboratedPrompts {
  name: string;
  persona: string;
  partnerPrompt: string;
  coachPrompt: string;
}

function signingKey(): Buffer | null {
  const sessionKey = process.env.SESSION_KEY;
  if (!sessionKey) return null;
  return createHmac('sha256', Buffer.from(sessionKey, 'hex')).update(KEY_DERIVATION_LABEL).digest();
}

function mac(key: Buffer, iat: number, description: string, e: ElaboratedPrompts): Buffer {
  // JSON array: unambiguous field boundaries, whatever the fields contain.
  const payload = JSON.stringify([
    1,
    iat,
    description.trim(),
    e.name,
    e.persona,
    e.partnerPrompt,
    e.coachPrompt,
  ]);
  return createHmac('sha256', key).update(payload).digest();
}

/** Returns null when SESSION_KEY is not configured. */
export function signElaboration(
  description: string,
  elaborated: ElaboratedPrompts,
  now = Date.now()
): string | null {
  const key = signingKey();
  if (!key) return null;
  const iat = Math.floor(now / 1000);
  return `${iat}.${mac(key, iat, description, elaborated).toString('base64url')}`;
}

export function verifyElaboration(
  signature: string | null | undefined,
  description: string,
  elaborated: ElaboratedPrompts,
  now = Date.now()
): boolean {
  const key = signingKey();
  if (!key || typeof signature !== 'string') return false;
  const match = signature.match(/^(\d{1,12})\.([A-Za-z0-9_-]{43})$/);
  if (!match) return false;
  const iat = Number(match[1]);
  const age = Math.floor(now / 1000) - iat;
  // A few minutes of clock skew between instances is tolerated.
  if (age < -300 || age > MAX_AGE_S) return false;
  const given = Buffer.from(match[2], 'base64url');
  const expected = mac(key, iat, description, elaborated);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
