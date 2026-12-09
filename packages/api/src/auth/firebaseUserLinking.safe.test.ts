import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeFirestore } from '../../../database/src/__tests__/fakeFirestore';

const fakeDb = new FakeFirestore();
vi.mock('../../../database/src/firestoreClient', () => ({
  getFirestoreClient: () => fakeDb,
}));

const { prisma } = await import('../../../database/index');
const { handleFirebaseAuth } = await import('./firebaseUser.js');
const { handleGoogleAuth } = await import('./handlers.js');

beforeEach(() => {
  (fakeDb as unknown as { collections: Map<string, unknown> }).collections = new Map();
});

describe('Firebase email account linking', () => {
  it('links to a verified email contact only when that user has no identities', async () => {
    const existingUser = await prisma.user.create({
      data: { name: 'Existing Guest', role: 'GUEST' },
    });
    await prisma.contactMethod.create({
      data: {
        userId: existingUser.id,
        type: 'email',
        value: 'guest@example.com',
        verified: true,
      },
    });

    const result = await handleFirebaseAuth(
      {
        uid: 'firebase-guest-uid',
        email: 'guest@example.com',
        emailVerified: true,
      },
      undefined,
      prisma
    );

    expect(result.user.id).toBe(existingUser.id);
    expect(result.user.role).toBe('USER');
    expect(await prisma.user.count()).toBe(1);
  });

  it("doesn't sign a Firebase user into a Google user's account", async () => {
    const googleUser = await handleGoogleAuth(
      {
        sub: 'google-victim',
        email: 'victim@example.com',
        name: 'Google User',
        picture: 'https://example.com/avatar.png',
      },
      undefined,
      prisma
    );

    await expect(
      handleFirebaseAuth(
        {
          uid: 'attacker-firebase-uid',
          email: 'victim@example.com',
          emailVerified: true,
          name: 'Firebase User',
        },
        undefined,
        prisma
      )
    ).rejects.toThrow('firebase_email_already_linked');

    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.user.findUnique({ where: { id: googleUser.user.id } })).not.toBeNull();
    expect(
      await prisma.externalIdentity.findMany({ where: { userId: googleUser.user.id } })
    ).toMatchObject([{ provider: 'google', externalId: 'google-victim' }]);
    expect(await prisma.externalIdentity.count({ where: { provider: 'firebase' } })).toBe(0);
    expect(
      await prisma.contactMethod.findUnique({
        where: { type_value: { type: 'email', value: 'victim@example.com' } },
      })
    ).toMatchObject({ userId: googleUser.user.id, verified: true });
  });
});
