import { createHmac, timingSafeEqual } from 'node:crypto';
import { type Intake, intakeSchema } from './intake.js';

/**
 * A prepared interpersonal scenario, signed by the server.
 *
 * The old custom flow sends the elaborated prompts to the browser and takes
 * them back on confirm, so a client could start a session with any prompt it
 * liked and skip every check. Here the client only ever holds a signed draft:
 * session creation verifies the signature, so a session exists only if this
 * server ran the safety screen and the elaboration on exactly this intake and
 * these prompts. Key derived from SESSION_KEY with its own label, like
 * lib/authToken.ts.
 */

const KEY_LABEL = 'convolab-interpersonal-draft-v1';
const DRAFT_VERSION = 1;
export const DRAFT_MAX_AGE_S = 6 * 60 * 60;

export interface InterpersonalDraft {
  v: number;
  intake: Intake;
  name: string;
  persona: string;
  partnerPrompt: string;
  coachPrompt: string;
  iat: number;
  exp: number;
}

function key(): Buffer {
  const sessionKey = process.env.SESSION_KEY;
  if (!sessionKey) throw new Error('SESSION_KEY is required to sign scenario drafts');
  return createHmac('sha256', Buffer.from(sessionKey, 'hex')).update(KEY_LABEL).digest();
}

const sign = (payloadB64: string) => createHmac('sha256', key()).update(payloadB64).digest();

export function signDraft(
  draft: Omit<InterpersonalDraft, 'v' | 'iat' | 'exp'>,
  now = Date.now()
): string {
  const iat = Math.floor(now / 1000);
  const payload: InterpersonalDraft = {
    v: DRAFT_VERSION,
    ...draft,
    iat,
    exp: iat + DRAFT_MAX_AGE_S,
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${b64}.${sign(b64).toString('base64url')}`;
}

const DRAFT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/;

/** The draft if the signature is valid and it has not expired, else null. */
export function verifyDraft(token: string, now = Date.now()): InterpersonalDraft | null {
  if (!DRAFT_SHAPE.test(token)) return null;
  const [b64, sig] = token.split('.');
  const expected = sign(b64);
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let payload: InterpersonalDraft;
  try {
    payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as InterpersonalDraft;
  } catch {
    return null;
  }
  if (payload.v !== DRAFT_VERSION || payload.exp < Math.floor(now / 1000)) return null;
  if (!intakeSchema.safeParse(payload.intake).success) return null;
  return payload;
}
