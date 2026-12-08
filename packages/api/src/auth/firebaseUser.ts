import type { PrismaClient, Role } from '@workspace/database';
import { TelemetryEvents, track } from '../lib/telemetry.js';
import { mergeUsers } from './handlers.js';

export interface FirebaseAccount {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
}

/** Resolve a verified Firebase email identity into ConvoLab's existing user model. */
export async function handleFirebaseAuth(
  account: FirebaseAccount,
  sessionUserId: string | undefined,
  prisma: PrismaClient
) {
  if (!account.emailVerified) throw new Error('firebase_email_not_verified');

  const email = account.email.trim().toLowerCase();
  if (!account.uid || !email) throw new Error('firebase_identity_missing');

  const existingIdentity = await prisma.externalIdentity.findUnique({
    where: { provider_externalId: { provider: 'firebase', externalId: account.uid } },
  });

  let user: { id: string; name: string | null; role: Role } | null = null;
  if (existingIdentity) {
    user = await prisma.user.findUnique({ where: { id: existingIdentity.userId } });
    if (!user) throw new Error(`Firebase identity ${existingIdentity.id} points at a missing user`);
  } else {
    // A verified email can identify an existing account only when it has no
    // authentication identity yet. Never attach Firebase credentials to an
    // established Google or other identity based on email alone.
    const existingContact = await prisma.contactMethod.findUnique({
      where: { type_value: { type: 'email', value: email } },
    });
    if (existingContact?.verified) {
      const existingContactUser = await prisma.user.findUnique({
        where: { id: existingContact.userId },
      });
      if (existingContactUser) {
        const existingContactIdentities = await prisma.externalIdentity.findMany({
          where: { userId: existingContactUser.id },
        });
        if (existingContactIdentities.length > 0) {
          // Email verification alone must not attach a new credential to an
          // established Google or other identity. Credential linking while
          // signed in is not currently supported by the app.
          throw new Error('firebase_email_already_linked');
        }
        user = existingContactUser;
      }
    }

    if (!user && sessionUserId) {
      const sessionUser = await prisma.user.findUnique({ where: { id: sessionUserId } });
      const sessionIdentities = sessionUser
        ? await prisma.externalIdentity.findMany({ where: { userId: sessionUserId } })
        : [];
      if (sessionUser && sessionIdentities.length === 0) user = sessionUser;
    }

    if (!user) {
      user = await prisma.user.create({
        data: {
          name: account.name || email.split('@')[0],
          avatarUrl: account.picture ?? null,
          role: 'USER',
          lastLoginAt: new Date(),
        },
      });
    }

    if (!user) throw new Error('Firebase identity could not be associated with a user');
    await prisma.externalIdentity.create({
      data: {
        userId: user.id,
        provider: 'firebase',
        externalId: account.uid,
        email,
      },
    });
  }

  if (!user) throw new Error('Firebase identity could not be associated with a user');
  let authenticatedUser = user;

  if (sessionUserId && sessionUserId !== authenticatedUser.id) {
    const sessionUser = await prisma.user.findUnique({ where: { id: sessionUserId } });
    const sessionIdentities = sessionUser
      ? await prisma.externalIdentity.findMany({ where: { userId: sessionUserId } })
      : [];
    if (sessionUser && sessionUser.role === 'GUEST' && sessionIdentities.length === 0) {
      await mergeUsers(sessionUserId, authenticatedUser.id, prisma);
    }
  }

  const updatedUser = await prisma.user.update({
    where: { id: authenticatedUser.id },
    data: {
      name: authenticatedUser.name || account.name || email.split('@')[0],
      avatarUrl: account.picture ?? undefined,
      role: authenticatedUser.role === 'GUEST' ? 'USER' : authenticatedUser.role,
      lastLoginAt: new Date(),
    },
  });
  if (!updatedUser) throw new Error('Firebase account user disappeared during sign-in');
  authenticatedUser = updatedUser;

  const adminEmails = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (adminEmails.includes(email) && authenticatedUser.role !== 'ADMIN') {
    const promotedUser = await prisma.user.update({
      where: { id: authenticatedUser.id },
      data: { role: 'ADMIN' },
    });
    if (!promotedUser) throw new Error('Firebase account user disappeared during promotion');
    authenticatedUser = promotedUser;
  }

  await prisma.$transaction(async (tx) => {
    await tx.contactMethod.updateMany({
      where: {
        userId: authenticatedUser.id,
        type: 'email',
        primary: true,
        NOT: { value: email },
      },
      data: { primary: false },
    });
    await tx.contactMethod.upsert({
      where: { type_value: { type: 'email', value: email } },
      update: { userId: authenticatedUser.id, verified: true, primary: true },
      create: {
        userId: authenticatedUser.id,
        type: 'email',
        value: email,
        verified: true,
        primary: true,
      },
    });
  });

  await track(
    prisma,
    TelemetryEvents.USER_AUTHENTICATED,
    { provider: 'firebase-password' },
    { userId: authenticatedUser.id }
  );

  return { user: authenticatedUser };
}
