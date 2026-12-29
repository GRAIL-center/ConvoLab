import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeFirestore } from '../../../../database/src/__tests__/fakeFirestore';
import type { Context } from '../context.js';

const { deleteUser } = vi.hoisted(() => ({ deleteUser: vi.fn() }));
vi.mock('../../lib/firebaseAdmin.js', () => ({
  getFirebaseAdminAuth: () => ({ deleteUser }),
}));

const fakeDb = new FakeFirestore();
vi.mock('../../../../database/src/firestoreClient', () => ({
  getFirestoreClient: () => fakeDb,
}));

const { prisma } = await import('../../../../database/index');
const { authRouter } = await import('../routers/auth.js');

let sessionDeleted: boolean;
let loggedErrors: unknown[];

function makeCaller() {
  const ctx = {
    userId: 'u1',
    prisma,
    firestore: fakeDb as never,
    req: {
      session: {
        get: () => undefined,
        set: () => undefined,
        delete: () => {
          sessionDeleted = true;
        },
      },
      log: {
        info: () => undefined,
        error: (entry: unknown) => loggedErrors.push(entry),
      },
    },
    res: {},
  } as unknown as Context;
  return authRouter.createCaller(ctx);
}

async function seedUser() {
  await prisma.user.create({ data: { id: 'u1', role: 'USER', name: 'Ada' } });
  await prisma.externalIdentity.create({
    data: {
      id: 'identity1',
      userId: 'u1',
      provider: 'firebase',
      externalId: 'firebase-uid-1',
      email: 'ada@example.com',
    },
  });
}

async function seedGoogleOnlyUser() {
  await prisma.user.create({ data: { id: 'u1', role: 'USER', name: 'Ada' } });
  await prisma.externalIdentity.create({
    data: {
      id: 'identity1',
      userId: 'u1',
      provider: 'google',
      externalId: 'google-sub-1',
      email: 'ada@example.com',
    },
  });
}

beforeEach(async () => {
  (fakeDb as unknown as { collections: Map<string, unknown> }).collections = new Map();
  await prisma.externalIdentity.deleteMany();
  await prisma.contactMethod.deleteMany();
  await prisma.user.deleteMany();
  deleteUser.mockReset().mockResolvedValue(undefined);
  sessionDeleted = false;
  loggedErrors = [];
});

describe('auth.deleteAccount', () => {
  it('deletes the Firebase Auth account, ConvoLab data, and active session', async () => {
    await seedUser();

    await expect(makeCaller().deleteAccount()).resolves.toEqual({ deleted: true });

    expect(deleteUser).toHaveBeenCalledWith('firebase-uid-1');
    expect(await prisma.user.findUnique({ where: { id: 'u1' } })).toBeNull();
    expect(sessionDeleted).toBe(true);
  });

  it('treats an already-deleted Firebase user as a retry and completes cleanup', async () => {
    await seedUser();
    deleteUser.mockRejectedValueOnce(
      Object.assign(new Error('missing'), { code: 'auth/user-not-found' })
    );

    await expect(makeCaller().deleteAccount()).resolves.toEqual({ deleted: true });

    expect(await prisma.user.findUnique({ where: { id: 'u1' } })).toBeNull();
    expect(sessionDeleted).toBe(true);
  });

  it('does not call Firebase Auth for accounts using the system-browser Google identity', async () => {
    await seedGoogleOnlyUser();

    await expect(makeCaller().deleteAccount()).resolves.toEqual({ deleted: true });

    expect(deleteUser).not.toHaveBeenCalled();
    expect(await prisma.user.findUnique({ where: { id: 'u1' } })).toBeNull();
    expect(sessionDeleted).toBe(true);
  });

  it('keeps the ConvoLab account and session if Firebase Auth deletion fails', async () => {
    await seedUser();
    deleteUser.mockRejectedValueOnce(new Error('Firebase Auth unavailable'));

    await expect(makeCaller().deleteAccount()).rejects.toMatchObject({
      code: 'INTERNAL_SERVER_ERROR',
      message: expect.stringContaining('Your ConvoLab data is still intact'),
    });

    expect(await prisma.user.findUnique({ where: { id: 'u1' } })).not.toBeNull();
    expect(sessionDeleted).toBe(false);
    expect(loggedErrors).toHaveLength(1);
  });
});
