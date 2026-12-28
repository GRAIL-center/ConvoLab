import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The conversation-side behaviour of interpersonal practice (#319), driven
 * through ConversationManager with the offline fake provider:
 * - a flagged turn pauses the role-play: no partner reply, safety:pause sent;
 * - the coach answers the user-opened first turn, the scorer does not;
 * - study sessions are untouched: no safety call, no coach on turn 1.
 */

const { createMessage, updateMessage, updateMessagesInBatch, updateSession, createLappScore } =
  vi.hoisted(() => ({
    createMessage: vi.fn(),
    updateMessage: vi.fn(),
    updateMessagesInBatch: vi.fn(),
    updateSession: vi.fn(),
    createLappScore: vi.fn(),
  }));

vi.mock('../data/index.js', () => ({
  completeSession: vi.fn(),
  createLappScore,
  createMessage,
  updateMessage,
  updateMessagesInBatch,
  updateSession,
  getLappScoresForSession: vi.fn().mockResolvedValue([]),
  getMessagesForSession: vi.fn().mockResolvedValue([]),
}));

vi.mock('../lib/telemetry.js', () => ({
  TelemetryEvents: { MESSAGE_SENT: 'message_sent', CONVERSATION_ENDED: 'conversation_ended' },
  track: vi.fn(),
}));

import { INTERPERSONAL_SCENARIOS } from '@workspace/database';
import { ConversationManager } from './conversation.js';

type Sent = { type: string; [k: string]: unknown };

function makeManager(overrides: Record<string, unknown> = {}) {
  const sent: Sent[] = [];
  const ws = { readyState: 1, send: (d: string) => sent.push(JSON.parse(d)) };
  const usageLog = { create: vi.fn(), createMany: vi.fn() };
  // No invitation found reads as "quota not allowed"; only sessions with an
  // invitationId ever ask.
  const invitation = { findUnique: vi.fn().mockResolvedValue(null) };
  const session = {
    id: 'sess-1',
    startedAt: new Date(),
    messages: [],
    scenario: {
      id: 'scn-1',
      slug: 'interpersonal-friend-cancels',
      name: 'A friend who keeps cancelling',
      description: 'Tell a close friend that the cancelled plans have started to hurt.',
      audience: 'interpersonal',
      partnerPersona: 'Maya, a close friend',
      partnerSystemPrompt: 'You are Maya.',
      coachSystemPrompt: 'Coach the opener on turn 1.',
    },
    invitation: null,
    invitationId: null,
    userId: 'user-1',
    customDescription: null,
    customPartnerPersona: null,
    customPartnerPrompt: null,
    customCoachPrompt: null,
    // The model snapshot fields select the fake provider for each lane.
    studyPartnerModel: 'fake:partner',
    studyCoachModel: 'fake:coach',
    studyScorerModel: 'fake:scorer',
    ...overrides,
  };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const manager = new ConversationManager(
    ws as never,
    { usageLog, invitation } as never,
    session as never,
    logger as never
  );
  return { manager, sent, usageLog, invitation, session, logger };
}

const types = (sent: Sent[]) => sent.map((m) => m.type);
/** Nothing set up: the only session write allowed is the attempt count (B29). */
const expectNothingSetUp = () => {
  for (const [, fields] of updateSession.mock.calls) {
    expect(Object.keys(fields as object)).toEqual(['interpersonalSetupAttempts']);
  }
};
const settle = () => new Promise((r) => setTimeout(r, 50));

let counter = 0;
let savedSafetyModel: string | undefined;
beforeEach(() => {
  counter = 0;
  createMessage.mockReset().mockImplementation(async () => `m${++counter}`);
  updateMessage.mockReset();
  updateMessagesInBatch.mockReset();
  updateSession.mockReset();
  createLappScore.mockReset();
  savedSafetyModel = process.env.SAFETY_MODEL;
  process.env.SAFETY_MODEL = 'fake:safety';
});
afterEach(() => {
  process.env.SAFETY_MODEL = savedSafetyModel;
});

describe('interpersonal conversation turns', () => {
  it.each([
    ['interpersonal-friend-loan', 'What can you repay this week?'],
    ['interpersonal-group-project', 'What can you send for the presentation tonight?'],
  ])('runs partner and opener coach for %s', async (slug, opener) => {
    const scenario = INTERPERSONAL_SCENARIOS.find((item) => item.slug === slug);
    expect(scenario).toBeDefined();
    const { manager, sent } = makeManager({ scenario: { id: slug, ...scenario } });
    await manager.handleUserMessage(opener);
    await vi.waitFor(() => {
      expect(types(sent)).toContain('partner:done');
      expect(types(sent)).toContain('coach:done');
      expect(types(sent)).toContain('exchange:complete');
    });
    expect(types(sent)).not.toContain('safety:pause');
    expect(createLappScore).not.toHaveBeenCalled();
  });

  it('pauses on a flagged turn: no partner reply, support signal, turn marked', async () => {
    const { manager, sent, usageLog } = makeManager();
    await manager.handleUserMessage('I am scared of him. He hit me last night.');
    await settle();

    expect(types(sent)).toContain('safety:pause');
    expect(sent.find((m) => m.type === 'safety:pause')).toMatchObject({
      category: 'partner_violence',
      userMessageId: 'm1',
    });
    expect(types(sent)).not.toContain('partner:done');
    expect(types(sent)).not.toContain('partner:delta');
    expect(types(sent)).not.toContain('coach:done');
    expect(updateMessage).toHaveBeenCalledWith('m1', {
      metadata: { safetyPaused: 'partner_violence' },
    });
    expect(usageLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ streamType: 'safety', model: 'fake:safety' }),
    });
  });

  it('coaches the user-opened first turn and does not score it', async () => {
    const { manager, sent } = makeManager();
    await manager.handleUserMessage('Hey, can we talk about Friday? I felt let down.');
    await settle();

    expect(types(sent)).toContain('coach:done');
    expect(types(sent)).toContain('exchange:complete');
    expect(types(sent)).not.toContain('score:update');
    expect(types(sent)).not.toContain('safety:pause');
    expect(createLappScore).not.toHaveBeenCalled();
  });

  it('scores from turn 2 on', async () => {
    const { manager, sent } = makeManager();
    await manager.handleUserMessage('Hey, can we talk about Friday? I felt let down.');
    await settle();
    await manager.handleUserMessage('It sounds like work has been a lot for you lately.');
    await settle();
    expect(types(sent)).toContain('score:update');
  });

  it('lets the turn through when the classifier fails (fail open)', async () => {
    process.env.SAFETY_MODEL = 'nope:broken';
    const { manager, sent } = makeManager();
    await manager.handleUserMessage('Can we talk about the dishes?');
    await settle();
    expect(types(sent)).toContain('exchange:complete');
    expect(types(sent)).not.toContain('safety:pause');
  });

  it('keeps paused turns out of the conversation on reconnect', () => {
    const { session } = makeManager({
      messages: [
        { id: 'a', role: 'user', content: 'first', messageType: 'main' },
        { id: 'b', role: 'partner', content: 'reply', messageType: 'main' },
        {
          id: 'c',
          role: 'user',
          content: 'flagged',
          messageType: 'main',
          metadata: { safetyPaused: 'self_harm' },
        },
      ],
    });
    expect((session.messages as { id: string }[]).map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe('"Before you start" setup', () => {
  it('stores the answers and, when they bring it up, the partner speaks first', async () => {
    const { manager, sent, session } = makeManager();
    await manager.handleSetup({ whoStarts: 'them', history: 'recurring' });
    await settle();

    expect(sent.find((m) => m.type === 'setup:done')).toMatchObject({
      setup: { whoStarts: 'them', history: 'recurring', reaction: 'defensive' },
    });
    expect(updateSession).toHaveBeenCalledWith('sess-1', {
      interpersonalSetup: expect.objectContaining({ whoStarts: 'them' }),
    });
    expect(types(sent)).toContain('partner:done');
    expect((session.messages as { role: string }[]).map((m) => m.role)).toEqual(['partner']);

    // The user's first turn answers the opener: coached and scored.
    sent.length = 0;
    await manager.handleUserMessage('Okay. I hear you. What would help most right now?');
    await settle();
    expect(types(sent)).toContain('coach:done');
    expect(types(sent)).toContain('score:update');
  });

  it('when the user brings it up, nothing is said until they do', async () => {
    const { manager, sent } = makeManager();
    await manager.handleSetup({ whoStarts: 'me' });
    await settle();
    expect(types(sent)).toContain('setup:done');
    expect(types(sent)).not.toContain('partner:done');
  });

  it('cannot change the setup once the conversation has started', async () => {
    const { manager, sent } = makeManager();
    await manager.handleUserMessage('Hey Maya, can we talk about Friday?');
    await settle();
    sent.length = 0;
    await manager.handleSetup({ whoStarts: 'them' });
    expect(sent.at(-1)).toMatchObject({ type: 'error', recoverable: true });
    expect(updateSession).not.toHaveBeenCalled();
  });

  it('is ignored outside interpersonal sessions', async () => {
    const { manager, sent } = makeManager({
      scenario: {
        id: 'g1',
        slug: 'general-progressive-male',
        audience: 'general',
        name: 'J',
        description: 'x',
        partnerPersona: 'J',
        partnerSystemPrompt: 'p',
        coachSystemPrompt: 'c',
      },
    });
    await manager.handleSetup({ whoStarts: 'them' });
    expect(sent).toEqual([]);
    expect(updateSession).not.toHaveBeenCalled();
  });
});

describe('"Yes, I have a conflict in mind"', () => {
  let savedRewrite: string | undefined;
  beforeEach(() => {
    savedRewrite = process.env.ELABORATION_MODEL;
    process.env.ELABORATION_MODEL = 'fake:elaborate';
  });
  afterEach(() => {
    process.env.ELABORATION_MODEL = savedRewrite;
  });

  it('rewrites the persona from the description and uses the given name', async () => {
    const { manager, sent, session, usageLog } = makeManager();
    await manager.handleSetup(
      { whoStarts: 'me' },
      { situation: 'Jess never paid back the $400 I lent her in March.', partnerName: 'Jess' }
    );
    await settle();
    expect(sent.find((m) => m.type === 'setup:done')).toMatchObject({
      partnerName: 'Jess',
      intro: { heading: 'Jess is ready when you are.' },
    });
    expect(updateSession).toHaveBeenCalledWith(
      'sess-1',
      expect.objectContaining({
        interpersonalSituation: 'Jess never paid back the $400 I lent her in March.',
        interpersonalPartnerName: 'Jess',
        interpersonalPartnerPrompt: expect.stringMatching(/^You are Jess\./),
        interpersonalCoachPrompt: expect.stringContaining('TURN 1'),
      })
    );
    expect((session as { interpersonalPartnerPrompt?: string }).interpersonalPartnerPrompt).toMatch(
      /^You are Jess\./
    );
    expect(usageLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ streamType: 'elaboration' }),
    });
  });

  it('shows support for a description that matches the safety screen, and sets nothing up', async () => {
    const { manager, sent } = makeManager();
    await manager.handleSetup(
      {},
      { situation: 'I am scared of him. He hit me last time I asked.' }
    );
    await settle();
    expect(sent.find((m) => m.type === 'setup:support')).toMatchObject({
      category: 'partner_violence',
    });
    expect(types(sent)).not.toContain('setup:done');
    expectNothingSetUp();
  });

  it('asks for more when the description is too short', async () => {
    const { manager, sent } = makeManager();
    await manager.handleSetup({}, { situation: 'money' });
    expect(sent.at(-1)).toMatchObject({ type: 'setup:refused' });
    expectNothingSetUp();
  });

  it('asks the user to try again when the check cannot run (fails closed)', async () => {
    process.env.SAFETY_MODEL = 'nope:broken';
    const { manager, sent } = makeManager();
    await manager.handleSetup(
      {},
      { situation: 'Jess never paid back the $400 I lent her in March.' }
    );
    expect(sent.at(-1)).toMatchObject({ type: 'setup:retry' });
    expectNothingSetUp();
  });
});

describe('"Something else" answers on the ready-made path', () => {
  it('checks them, stores them, and never logs the words', async () => {
    const { manager, sent, usageLog, logger } = makeManager();
    await manager.handleSetup({ worry: 'other', worryOther: 'that she cries and I feel awful' });
    await settle();
    expect(sent.find((m) => m.type === 'setup:done')).toBeTruthy();
    expect(updateSession).toHaveBeenCalledWith('sess-1', {
      interpersonalSetup: expect.objectContaining({
        worry: 'other',
        other: { worry: 'that she cries and I feel awful' },
      }),
    });
    expect(usageLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ streamType: 'safety' }),
    });
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('she cries');
  });

  it('shows support and sets nothing up when the words match the safety screen', async () => {
    const { manager, sent } = makeManager();
    await manager.handleSetup({ reaction: 'other', reactionOther: 'he hits me when he is angry' });
    await settle();
    expect(sent.find((m) => m.type === 'setup:support')).toMatchObject({
      category: 'partner_violence',
    });
    expectNothingSetUp();
  });

  it('asks to try again when the check cannot run (fails closed)', async () => {
    process.env.SAFETY_MODEL = 'nope:broken';
    const { manager, sent } = makeManager();
    await manager.handleSetup({ worry: 'other', worryOther: 'that it gets awkward' });
    expect(sent.at(-1)).toMatchObject({ type: 'setup:retry' });
    expectNothingSetUp();
  });
});

describe('replay a moment', () => {
  it('sets aside the last exchange, keeps the coach note, and tells the next coach call', async () => {
    const { manager, sent, session } = makeManager();
    await manager.handleUserMessage('Maya, you always cancel on me.');
    await settle();
    const before = (session.messages as { id: string; role: string }[]).map((m) => m.role);
    expect(before).toEqual(expect.arrayContaining(['user', 'partner', 'coach']));

    await manager.handleReplay();
    const done = sent.find((m) => m.type === 'replay:done') as
      | { removedIds: string[]; attempt: string }
      | undefined;
    expect(done?.attempt).toBe('Maya, you always cancel on me.');
    expect(done?.removedIds).toHaveLength(2);
    // The user turn and the partner reply are marked, not deleted, in one batch (B30).
    expect(updateMessagesInBatch).toHaveBeenCalledOnce();
    expect(updateMessagesInBatch).toHaveBeenCalledWith(
      (done?.removedIds ?? []).map((id) => ({
        id,
        data: { metadata: expect.objectContaining({ replacedAt: expect.any(String) }) },
      }))
    );
    const roles = (session.messages as { role: string }[]).map((m) => m.role);
    expect(roles).toEqual(['coach']);

    // The retry is turn 1 again: coached, not scored.
    sent.length = 0;
    await manager.handleUserMessage('Maya, I missed you on Friday. How have you been?');
    await settle();
    expect(types(sent)).toContain('coach:done');
    expect(types(sent)).not.toContain('score:update');
  });

  it('refuses when there is no answered turn yet', async () => {
    const { manager, sent } = makeManager();
    await manager.handleReplay();
    expect(sent.at(-1)).toMatchObject({ type: 'error', recoverable: true });
    expect(updateMessagesInBatch).not.toHaveBeenCalled();
  });

  it('is not available outside interpersonal sessions', async () => {
    const { manager, sent } = makeManager({
      scenario: {
        id: 'g1',
        slug: 'general-progressive-male',
        audience: 'general',
        name: 'Joshua Moore',
        description: 'x',
        partnerPersona: 'Joshua Moore',
        partnerSystemPrompt: 'You are Joshua.',
        coachSystemPrompt: 'Coach.',
      },
    });
    await manager.handleUserMessage('Hi Joshua, what do you think about healthcare?');
    await settle();
    sent.length = 0;
    await manager.handleReplay();
    expect(sent.at(-1)).toMatchObject({ type: 'error' });
    expect(updateMessagesInBatch).not.toHaveBeenCalled();
  });
});

describe('sessions outside interpersonal practice are unchanged', () => {
  it('study session: no safety check, no replay, no coach on a user-opened first turn', async () => {
    const { manager, sent, usageLog } = makeManager({
      scenario: null,
      customDescription: 'Study topic: Healthcare',
      customPartnerPersona: 'Mark Johnson',
      customPartnerPrompt: 'You are Mark.',
      customCoachPrompt: 'Coach.',
      studySource: 'qualtrics_prolific',
      studyCondition: 1,
      studyCoachEnabled: true,
    });
    // Words the fake classifier would flag; a study session must not screen them.
    await manager.handleUserMessage('I am scared of him, honestly.');
    await settle();

    expect(types(sent)).not.toContain('safety:pause');
    expect(types(sent)).not.toContain('coach:done');
    expect(types(sent)).toContain('exchange:complete');
    expect(usageLog.create).not.toHaveBeenCalledWith({
      data: expect.objectContaining({ streamType: 'safety' }),
    });
  });

  it('general (partisan) scenario: no safety check and no turn-1 coach', async () => {
    const { manager, sent } = makeManager({
      scenario: {
        id: 'g1',
        slug: 'general-progressive-male',
        audience: 'general',
        name: 'Joshua Moore',
        description: 'x',
        partnerPersona: 'Joshua Moore',
        partnerSystemPrompt: 'You are Joshua.',
        coachSystemPrompt: 'Coach.',
      },
    });
    await manager.handleUserMessage('I am scared of him, honestly.');
    await settle();
    expect(types(sent)).not.toContain('safety:pause');
    expect(types(sent)).not.toContain('coach:done');
  });
});

describe('Create Your Own sessions are screened too (22 Dec 2026)', () => {
  const custom = {
    scenario: null,
    customDescription: 'My manager who micromanages everything.',
    customScenarioName: 'Micromanaging manager',
    customPartnerPersona: 'Pat, your manager',
    customPartnerPrompt: 'You are Pat.',
    customCoachPrompt: 'Coach.',
  };

  it('pauses on a flagged turn: no partner reply, support signal, turn marked', async () => {
    const { manager, sent } = makeManager(custom);
    await manager.handleUserMessage('I am scared of him. He hit me last night.');
    await settle();

    expect(sent.find((m) => m.type === 'safety:pause')).toMatchObject({
      category: 'partner_violence',
    });
    expect(types(sent)).not.toContain('partner:done');
    expect(updateMessage).toHaveBeenCalledWith('m1', {
      metadata: { safetyPaused: 'partner_violence' },
    });
  });

  it('lets an ordinary turn through to the partner, after one safety call', async () => {
    const { manager, sent, usageLog } = makeManager(custom);
    await manager.handleUserMessage('Can we talk about how often you check in on my work?');
    await settle();

    expect(types(sent)).not.toContain('safety:pause');
    expect(types(sent)).toContain('exchange:complete');
    expect(usageLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ streamType: 'safety' }),
    });
  });
});

describe('#329 server fixes', () => {
  describe('B27: coach asides go through the safety screen', () => {
    it('a flagged aside pauses: safety:pause, marked, and the coach does not answer', async () => {
      const { manager, sent, usageLog, session } = makeManager();
      await manager.handleAsideStart('t1', 'I am scared of him. He hit me last night.');

      expect(sent.find((m) => m.type === 'safety:pause')).toMatchObject({
        category: 'partner_violence',
        userMessageId: 'm1',
      });
      expect(updateMessage).toHaveBeenCalledWith('m1', {
        metadata: { safetyPaused: 'partner_violence' },
      });
      expect(types(sent)).not.toContain('aside:delta');
      expect(types(sent)).not.toContain('aside:done');
      // The client's aside box is released.
      expect(sent.at(-1)).toMatchObject({ type: 'aside:error', threadId: 't1' });
      expect(usageLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ streamType: 'safety' }),
      });
      expect(usageLog.create).not.toHaveBeenCalledWith({
        data: expect.objectContaining({ streamType: 'aside' }),
      });
      expect(session.messages).toEqual([]);
    });

    it('Create Your Own asides are screened too', async () => {
      const { manager, sent } = makeManager({
        scenario: null,
        customDescription: 'My manager who micromanages everything.',
        customPartnerPersona: 'Pat, your manager',
        customPartnerPrompt: 'You are Pat.',
        customCoachPrompt: 'Coach.',
      });
      await manager.handleAsideStart('t1', 'Honestly I want to kill myself.');
      expect(sent.find((m) => m.type === 'safety:pause')).toMatchObject({
        category: 'self_harm',
      });
      expect(types(sent)).not.toContain('aside:done');
    });

    it('an ordinary aside is answered by the coach after one safety call', async () => {
      const { manager, sent, usageLog } = makeManager();
      await manager.handleAsideStart('t1', 'How do I open without sounding accusing?');
      expect(types(sent)).not.toContain('safety:pause');
      expect(types(sent)).toContain('aside:done');
      expect(usageLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ streamType: 'safety' }),
      });
    });

    it('study session asides are not screened (pilot unchanged)', async () => {
      const { manager, sent, usageLog } = makeManager({
        scenario: null,
        customDescription: 'Study topic: Healthcare',
        customPartnerPersona: 'Mark Johnson',
        customPartnerPrompt: 'You are Mark.',
        customCoachPrompt: 'Coach.',
        studySource: 'qualtrics_prolific',
        studyCondition: 1,
        studyCoachEnabled: true,
      });
      await manager.handleAsideStart('t1', 'I am scared of him, honestly. What do I say?');
      expect(types(sent)).not.toContain('safety:pause');
      expect(types(sent)).toContain('aside:done');
      expect(usageLog.create).not.toHaveBeenCalledWith({
        data: expect.objectContaining({ streamType: 'safety' }),
      });
    });
  });

  describe('B29: setup is held to the quota and capped', () => {
    it('refuses setup when the invitation quota is exhausted, before any model call', async () => {
      const { manager, sent, usageLog } = makeManager({ invitationId: 'inv-1' });
      await manager.handleSetup(
        { whoStarts: 'them' },
        { situation: 'Jess never paid back the $400 I lent her in March.' }
      );
      expect(types(sent)).toEqual(['quota:exhausted']);
      expect(usageLog.create).not.toHaveBeenCalled();
      expect(updateSession).not.toHaveBeenCalled();
    });

    it('counts attempts on the session and refuses after the cap', async () => {
      const { manager, sent, session } = makeManager({ interpersonalSetupAttempts: 4 });
      await manager.handleSetup({
        reaction: 'other',
        reactionOther: 'he hits me when he is angry',
      });
      await settle();
      expect(types(sent)).toContain('setup:support');
      expect(updateSession).toHaveBeenCalledWith('sess-1', { interpersonalSetupAttempts: 5 });
      expect((session as { interpersonalSetupAttempts?: number }).interpersonalSetupAttempts).toBe(
        5
      );

      sent.length = 0;
      updateSession.mockReset();
      await manager.handleSetup({ whoStarts: 'me' });
      expect(sent).toEqual([{ type: 'setup:refused', reason: expect.any(String) }]);
      expect(updateSession).not.toHaveBeenCalled();
    });

    it('logs the safety usage when the rewrite fails after the screen ran', async () => {
      const saved = process.env.ELABORATION_MODEL;
      process.env.ELABORATION_MODEL = 'nope:broken';
      try {
        const { manager, sent, usageLog } = makeManager();
        await manager.handleSetup(
          {},
          { situation: 'Jess never paid back the $400 I lent her in March.' }
        );
        expect(sent.at(-1)).toMatchObject({ type: 'setup:retry' });
        expect(usageLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ streamType: 'safety' }),
        });
        expect(usageLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ streamType: 'elaboration' }),
        });
      } finally {
        if (saved === undefined) delete process.env.ELABORATION_MODEL;
        else process.env.ELABORATION_MODEL = saved;
      }
    });
  });

  describe('B48: coach asides are held to the quota', () => {
    it('an aside with the quota exhausted makes no model call and gets quota:exhausted', async () => {
      // No invitation found reads as exhausted, as for a main turn.
      const { manager, sent, usageLog } = makeManager({ invitationId: 'inv-1' });
      await manager.handleAsideStart('t1', 'How do I open without sounding accusing?');
      expect(types(sent)).toEqual(['quota:exhausted', 'aside:error']);
      expect(sent.at(-1)).toMatchObject({ type: 'aside:error', threadId: 't1' });
      expect(usageLog.create).not.toHaveBeenCalled(); // no safety or coach call
      expect(createMessage).not.toHaveBeenCalled();

      // isProcessing was released: a main turn is answered with the same gate.
      sent.length = 0;
      await manager.handleUserMessage('Maya, you always cancel on me.');
      expect(types(sent)).toEqual(['quota:exhausted']);
    });

    it('an aside within the quota is answered and logged against the invitation', async () => {
      const { manager, sent, usageLog, invitation } = makeManager({ invitationId: 'inv-1' });
      invitation.findUnique.mockResolvedValue({
        id: 'inv-1',
        quota: { tokens: 100_000 },
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      });
      await manager.handleAsideStart('t1', 'How do I open without sounding accusing?');
      expect(types(sent)).not.toContain('quota:exhausted');
      expect(types(sent)).toContain('aside:done');
      expect(usageLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ streamType: 'aside', invitationId: 'inv-1' }),
      });
    });

    it('study sessions (no invitation) are not quota-checked, as for their main turns', async () => {
      const { manager, sent, invitation } = makeManager({
        scenario: null,
        customDescription: 'Study topic: Healthcare',
        customPartnerPersona: 'Mark Johnson',
        customPartnerPrompt: 'You are Mark.',
        customCoachPrompt: 'Coach.',
        studySource: 'qualtrics_prolific',
        studyCondition: 1,
        studyCoachEnabled: true,
      });
      await manager.handleAsideStart('t1', 'How do I ask about his view on costs?');
      expect(invitation.findUnique).not.toHaveBeenCalled();
      expect(types(sent)).toContain('aside:done');
    });
  });

  describe('B30: failures reach the client', () => {
    it('setup: a Firestore failure sends setup:retry instead of rejecting', async () => {
      updateSession.mockRejectedValue(new Error('firestore down'));
      const { manager, sent, logger } = makeManager();
      await expect(manager.handleSetup({ whoStarts: 'me' })).resolves.toBeUndefined();
      expect(sent.at(-1)).toMatchObject({ type: 'setup:retry' });
      expect(logger.error).toHaveBeenCalled();

      // isProcessing was released: the next attempt is not RATE_LIMITED.
      updateSession.mockReset();
      sent.length = 0;
      await manager.handleSetup({ whoStarts: 'me' });
      expect(types(sent)).toContain('setup:done');
    });

    it('replay: a failed batch sends a recoverable error and keeps the turns', async () => {
      const { manager, sent, session } = makeManager();
      await manager.handleUserMessage('Maya, you always cancel on me.');
      await settle();
      const before = (session.messages as { id: string }[]).map((m) => m.id);
      updateMessagesInBatch.mockRejectedValue(new Error('firestore down'));
      sent.length = 0;

      await expect(manager.handleReplay()).resolves.toBeUndefined();
      expect(sent).toEqual([expect.objectContaining({ type: 'error', recoverable: true })]);
      expect((session.messages as { id: string }[]).map((m) => m.id)).toEqual(before);
    });

    it('aside: a Firestore failure sends aside:error', async () => {
      createMessage.mockRejectedValue(new Error('firestore down'));
      const { manager, sent } = makeManager();
      await expect(manager.handleAsideStart('t1', 'How should I start?')).resolves.toBeUndefined();
      expect(sent.at(-1)).toMatchObject({ type: 'aside:error', threadId: 't1' });
    });
  });
});
