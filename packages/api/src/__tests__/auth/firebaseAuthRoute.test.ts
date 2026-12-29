import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleGoogleAuth } from '../../auth/handlers.js';
import { verifyAuthToken } from '../../lib/authToken.js';
import { testPrisma } from '../setup.js';

const { verifyIdToken } = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));
vi.mock('../../lib/firebaseAdmin.js', () => ({
  verifyFirebaseIdToken: verifyIdToken,
}));

const firebaseAuthRoutes = (await import('../../routes/firebaseAuth.js')).default;
let app: FastifyInstance;

beforeEach(async () => {
  process.env.SESSION_KEY = process.env.SESSION_KEY || 'ab'.repeat(32);
  verifyIdToken.mockReset();
  app = Fastify({ logger: false });
  await app.register(firebaseAuthRoutes);
  await app.ready();
});

afterEach(async () => app.close());

describe('POST /api/auth/firebase/session', () => {
  it('verifies password-provider tokens and returns the existing native session token', async () => {
    verifyIdToken.mockResolvedValue({
      uid: 'firebase-uid-native',
      email: 'native@example.com',
      email_verified: true,
      name: 'Native Person',
      firebase: { sign_in_provider: 'password' },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/firebase/session',
      headers: { 'x-convolab-client': 'native' },
      payload: { idToken: 'firebase-id-token' },
    });

    expect(response.statusCode).toBe(200);
    expect(verifyIdToken).toHaveBeenCalledWith('firebase-id-token');
    expect(verifyAuthToken(response.json().authToken)).toBeTruthy();
    expect(await testPrisma.externalIdentity.count()).toBe(1);
  });

  it('rejects unverified or non-password Firebase identities', async () => {
    verifyIdToken.mockResolvedValue({
      uid: 'firebase-uid-unverified',
      email: 'native@example.com',
      email_verified: false,
      firebase: { sign_in_provider: 'password' },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/firebase/session',
      headers: { 'x-convolab-client': 'native' },
      payload: { idToken: 'firebase-id-token' },
    });

    expect(response.statusCode).toBe(403);
    expect(await testPrisma.user.count()).toBe(0);
  });

  it('returns 409 when the verified email already belongs to another sign-in identity', async () => {
    await handleGoogleAuth(
      {
        sub: 'google-existing-account',
        email: 'existing@example.com',
        name: 'Existing Google User',
      },
      undefined,
      testPrisma
    );
    verifyIdToken.mockResolvedValue({
      uid: 'firebase-new-email-account',
      email: 'existing@example.com',
      email_verified: true,
      firebase: { sign_in_provider: 'password' },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/firebase/session',
      headers: { 'x-convolab-client': 'native' },
      payload: { idToken: 'firebase-id-token' },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'email_uses_other_sign_in' });
    expect(await testPrisma.externalIdentity.count({ where: { provider: 'firebase' } })).toBe(0);
  });

  it('returns unauthorized for invalid Firebase tokens and unavailable for Admin credentials', async () => {
    verifyIdToken.mockRejectedValueOnce(
      Object.assign(new Error('expired'), { code: 'auth/id-token-expired' })
    );
    const invalidToken = await app.inject({
      method: 'POST',
      url: '/api/auth/firebase/session',
      headers: { 'x-convolab-client': 'native' },
      payload: { idToken: 'expired-token' },
    });
    expect(invalidToken.statusCode).toBe(401);

    verifyIdToken.mockRejectedValueOnce(new Error('ADC not found'));
    const unavailable = await app.inject({
      method: 'POST',
      url: '/api/auth/firebase/session',
      headers: { 'x-convolab-client': 'native' },
      payload: { idToken: 'firebase-id-token' },
    });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json().error).toBe('firebase_auth_unavailable');
  });
});
