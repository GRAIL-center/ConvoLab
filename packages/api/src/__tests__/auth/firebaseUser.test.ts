import { describe, expect, it } from 'vitest';
import { handleFirebaseAuth } from '../../auth/firebaseUser.js';
import { handleGoogleAuth } from '../../auth/handlers.js';
import { createGoogleUserInfo } from '../fixtures/google-user.js';
import { testPrisma } from '../setup.js';

describe('handleFirebaseAuth', () => {
  it('creates a ConvoLab user and verified Firebase identity', async () => {
    const result = await handleFirebaseAuth(
      {
        uid: 'firebase-uid-1',
        email: 'Person@Example.com',
        emailVerified: true,
        name: 'Email Person',
      },
      undefined,
      testPrisma
    );

    expect(result.user.role).toBe('USER');
    const identities = await testPrisma.externalIdentity.findMany({
      where: { userId: result.user.id },
    });
    const contact = await testPrisma.contactMethod.findUnique({
      where: { type_value: { type: 'email', value: 'person@example.com' } },
    });
    expect(identities).toHaveLength(1);
    expect(identities[0]).toMatchObject({
      provider: 'firebase',
      externalId: 'firebase-uid-1',
      email: 'person@example.com',
    });
    expect(contact).toMatchObject({ userId: result.user.id, verified: true, primary: true });
  });

  it('does not link a verified Firebase email to an existing Google account', async () => {
    const google = createGoogleUserInfo({ email: 'person@example.com' });
    const existing = await handleGoogleAuth(google, undefined, testPrisma);

    await expect(
      handleFirebaseAuth(
        {
          uid: 'firebase-uid-linked',
          email: 'person@example.com',
          emailVerified: true,
          name: 'Email Person',
        },
        undefined,
        testPrisma
      )
    ).rejects.toThrow('firebase_email_already_linked');

    expect(await testPrisma.user.count()).toBe(1);
    const identities = await testPrisma.externalIdentity.findMany({
      where: { userId: existing.user.id },
    });
    expect(identities.map((identity) => identity.provider)).toEqual(['google']);
    expect(
      await testPrisma.externalIdentity.findUnique({
        where: {
          provider_externalId: { provider: 'firebase', externalId: 'firebase-uid-linked' },
        },
      })
    ).toBeNull();
    expect(
      await testPrisma.contactMethod.findUnique({
        where: { type_value: { type: 'email', value: 'person@example.com' } },
      })
    ).toMatchObject({ userId: existing.user.id, verified: true });
  });

  it('does not link to an account through an unverified contact email', async () => {
    const unrelatedUser = await testPrisma.user.create({
      data: { name: 'Unrelated', role: 'USER' },
    });
    await testPrisma.contactMethod.create({
      data: {
        userId: unrelatedUser.id,
        type: 'email',
        value: 'person@example.com',
        verified: false,
      },
    });

    const result = await handleFirebaseAuth(
      {
        uid: 'firebase-uid-verified',
        email: 'person@example.com',
        emailVerified: true,
      },
      undefined,
      testPrisma
    );

    expect(result.user.id).not.toBe(unrelatedUser.id);
    expect(
      await testPrisma.externalIdentity.findUnique({
        where: {
          provider_externalId: { provider: 'firebase', externalId: 'firebase-uid-verified' },
        },
      })
    ).toMatchObject({ userId: result.user.id });
  });

  it('does not merge a signed-in guest into an existing Google account by email', async () => {
    const google = createGoogleUserInfo({ email: 'person@example.com' });
    const existing = await handleGoogleAuth(google, undefined, testPrisma);
    const guest = await testPrisma.user.create({ data: { role: 'GUEST' } });

    await expect(
      handleFirebaseAuth(
        {
          uid: 'firebase-uid-linked',
          email: 'person@example.com',
          emailVerified: true,
        },
        guest.id,
        testPrisma
      )
    ).rejects.toThrow('firebase_email_already_linked');

    expect(await testPrisma.user.findUnique({ where: { id: guest.id } })).not.toBeNull();
    expect(await testPrisma.user.findUnique({ where: { id: existing.user.id } })).not.toBeNull();
  });

  it('rejects unverified email before creating a ConvoLab user', async () => {
    await expect(
      handleFirebaseAuth(
        {
          uid: 'firebase-unverified',
          email: 'person@example.com',
          emailVerified: false,
        },
        undefined,
        testPrisma
      )
    ).rejects.toThrow('firebase_email_not_verified');
    expect(await testPrisma.user.count()).toBe(0);
  });
});
