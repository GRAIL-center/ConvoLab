// Safe by construction: runs only via `vitest.safe.config.ts` against the
// in-memory FakeFirestore (same pattern as data/__tests__/users.safe.test.ts).
//
// #324: on /home only STAFF and ADMIN choose a quota preset. Everyone else
// starts on the public practice quota whatever presetName they send, and the
// preset list itself is staff-only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeFirestore } from '../../../../database/src/__tests__/fakeFirestore';

const fakeDb = new FakeFirestore();

vi.mock('../../../../database/src/firestoreClient', () => ({
  getFirestoreClient: () => fakeDb,
}));
// data/sessions.ts imports the built package; point it at the same source
// module (and so the same fake) the routers get through ctx.prisma.
vi.mock('@workspace/database', () => import('../../../../database/index'));

// Create Your Own prompts are stored only with scenario.elaborate's signature
// (B28, #329); sign the fixture below the way elaborate would.
process.env.SESSION_KEY ||= 'ab'.repeat(32);

const { prisma } = await import('../../../../database/index');
const { signElaboration } = await import('../../lib/elaborationSignature');
const { sessionRouter, PUBLIC_PRESET_NAME } = await import('../routers/session');
const { invitationRouter } = await import('../routers/invitation');

function makeContext(userId: string) {
  const log = { info() {}, warn() {}, error() {} };
  return {
    userId,
    prisma,
    firestore: fakeDb as never,
    req: { log, headers: {}, session: { set() {} } } as never,
    res: {} as never,
  };
}

const PUBLIC_TOKENS = 600_000;
const BIG_TOKENS = 2_000_000;

async function seed() {
  await prisma.quotaPreset.create({
    data: {
      id: 'p-public',
      name: PUBLIC_PRESET_NAME,
      label: 'Public practice',
      quota: { tokens: PUBLIC_TOKENS },
      sortOrder: 1,
    },
  });
  await prisma.quotaPreset.create({
    data: {
      id: 'p-big',
      name: 'therapy-session',
      label: 'Therapy session',
      quota: { tokens: BIG_TOKENS },
      sortOrder: 2,
    },
  });
  await prisma.scenario.create({
    data: { id: 'sc1', name: 'Angry uncle', slug: 'angry-uncle', isActive: true },
  });
  for (const role of ['GUEST', 'USER', 'STAFF', 'ADMIN'] as const) {
    await prisma.user.create({ data: { id: role.toLowerCase(), role } });
  }
}

async function quotaOf(sessionId: string) {
  const session = await prisma.conversationSession.findUnique({ where: { id: sessionId } });
  const invitation = await prisma.invitation.findUnique({
    where: { id: session?.invitationId as string },
  });
  return invitation?.quota as { tokens: number; label: string };
}

const elaborated = {
  name: 'Roommate',
  persona: 'Sam, a roommate',
  partnerPrompt: 'You are Sam.',
  coachPrompt: 'Coach the user.',
};
const custom = {
  customDescription: 'My roommate never does the dishes',
  elaborated,
  signature: signElaboration('My roommate never does the dishes', elaborated) ?? undefined,
};

beforeEach(async () => {
  (fakeDb as unknown as { collections: Map<string, unknown> }).collections = new Map();
  await seed();
});

describe('session.startNew quota preset (#324)', () => {
  it('a USER cannot pick a preset: the one they send is ignored', async () => {
    const caller = sessionRouter.createCaller(makeContext('user'));
    const { sessionId } = await caller.startNew({
      scenarioId: 'sc1',
      presetName: 'therapy-session',
    });
    expect(await quotaOf(sessionId)).toEqual({ tokens: PUBLIC_TOKENS, label: 'Public practice' });
  });

  it('a GUEST gets the public preset, with or without a presetName', async () => {
    const caller = sessionRouter.createCaller(makeContext('guest'));
    const a = await caller.startNew({ scenarioId: 'sc1' });
    const b = await caller.startNew({ ...custom, presetName: 'therapy-session' });
    expect((await quotaOf(a.sessionId)).tokens).toBe(PUBLIC_TOKENS);
    expect((await quotaOf(b.sessionId)).tokens).toBe(PUBLIC_TOKENS);
  });

  it('STAFF can pick a preset, for a scenario and for Create Your Own', async () => {
    const caller = sessionRouter.createCaller(makeContext('staff'));
    const a = await caller.startNew({ scenarioId: 'sc1', presetName: 'therapy-session' });
    const b = await caller.startNew({ ...custom, presetName: 'therapy-session' });
    expect(await quotaOf(a.sessionId)).toEqual({ tokens: BIG_TOKENS, label: 'Therapy session' });
    expect((await quotaOf(b.sessionId)).tokens).toBe(BIG_TOKENS);
  });

  it('ADMIN can pick a preset; STAFF with none falls back to the public preset', async () => {
    const admin = sessionRouter.createCaller(makeContext('admin'));
    const a = await admin.startNew({ scenarioId: 'sc1', presetName: 'therapy-session' });
    expect((await quotaOf(a.sessionId)).tokens).toBe(BIG_TOKENS);

    const staff = sessionRouter.createCaller(makeContext('staff'));
    const b = await staff.startNew({ scenarioId: 'sc1' });
    expect((await quotaOf(b.sessionId)).tokens).toBe(PUBLIC_TOKENS);
  });

  it('STAFF picking an unknown preset still gets NOT_FOUND', async () => {
    const caller = sessionRouter.createCaller(makeContext('staff'));
    await expect(
      caller.startNew({ scenarioId: 'sc1', presetName: 'no-such-preset' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('invitation.getPresets is staff-only (#324)', () => {
  it('refuses GUEST and USER', async () => {
    for (const id of ['guest', 'user']) {
      const caller = invitationRouter.createCaller(makeContext(id));
      await expect(caller.getPresets()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
  });

  it('lists presets for STAFF', async () => {
    const caller = invitationRouter.createCaller(makeContext('staff'));
    const presets = await caller.getPresets();
    expect(presets.map((p) => p.name)).toEqual([PUBLIC_PRESET_NAME, 'therapy-session']);
  });
});
