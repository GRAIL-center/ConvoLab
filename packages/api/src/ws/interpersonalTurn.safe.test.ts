import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The conversation-side behaviour of interpersonal practice (#319), driven
 * through ConversationManager with the offline fake provider:
 * - a flagged turn pauses the role-play: no partner reply, safety:pause sent;
 * - the coach answers the user-opened first turn, the scorer does not;
 * - study sessions are untouched: no safety call, no coach on turn 1.
 */

const { createMessage, updateMessage, createLappScore } = vi.hoisted(() => ({
  createMessage: vi.fn(),
  updateMessage: vi.fn(),
  createLappScore: vi.fn(),
}));

vi.mock('../data/index.js', () => ({
  completeSession: vi.fn(),
  createLappScore,
  createMessage,
  updateMessage,
  updateSession: vi.fn(),
  getLappScoresForSession: vi.fn().mockResolvedValue([]),
  getMessagesForSession: vi.fn().mockResolvedValue([]),
}));

vi.mock('../lib/telemetry.js', () => ({
  TelemetryEvents: { MESSAGE_SENT: 'message_sent', CONVERSATION_ENDED: 'conversation_ended' },
  track: vi.fn(),
}));

import { ConversationManager } from './conversation.js';

type Sent = { type: string; [k: string]: unknown };

function makeManager(overrides: Record<string, unknown> = {}) {
  const sent: Sent[] = [];
  const ws = { readyState: 1, send: (d: string) => sent.push(JSON.parse(d)) };
  const usageLog = { create: vi.fn(), createMany: vi.fn() };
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
    { usageLog } as never,
    session as never,
    logger as never
  );
  return { manager, sent, usageLog, session };
}

const types = (sent: Sent[]) => sent.map((m) => m.type);
const settle = () => new Promise((r) => setTimeout(r, 50));

let counter = 0;
let savedSafetyModel: string | undefined;
beforeEach(() => {
  counter = 0;
  createMessage.mockReset().mockImplementation(async () => `m${++counter}`);
  updateMessage.mockReset();
  createLappScore.mockReset();
  savedSafetyModel = process.env.SAFETY_MODEL;
  process.env.SAFETY_MODEL = 'fake:safety';
});
afterEach(() => {
  process.env.SAFETY_MODEL = savedSafetyModel;
});

describe('interpersonal conversation turns', () => {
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
    // The user turn and the partner reply are marked, not deleted.
    for (const id of done?.removedIds ?? []) {
      expect(updateMessage).toHaveBeenCalledWith(id, {
        metadata: expect.objectContaining({ replacedAt: expect.any(String) }),
      });
    }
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
    expect(updateMessage).not.toHaveBeenCalled();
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
    expect(updateMessage).not.toHaveBeenCalled();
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
