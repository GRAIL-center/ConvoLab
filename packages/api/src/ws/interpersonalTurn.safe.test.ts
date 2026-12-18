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
    scenario: null,
    invitation: null,
    invitationId: null,
    userId: 'user-1',
    customKind: 'interpersonal_v1',
    customScenarioName: 'Cancelled Plans',
    customDescription: 'Bring up an issue with friend: ...',
    customPartnerPersona: 'Maya, a friend',
    customPartnerPrompt: 'You are Maya.',
    customCoachPrompt: 'Coach the opener on turn 1.',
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

describe('study sessions are unchanged', () => {
  it('runs no safety check and no coach on a user-opened first turn', async () => {
    const { manager, sent, usageLog } = makeManager({
      customKind: undefined,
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

  it('a stray customKind on a study session does not switch interpersonal on', async () => {
    const { manager, sent } = makeManager({
      studySource: 'qualtrics_prolific',
      studyCondition: 1,
      studyCoachEnabled: true,
    });
    await manager.handleUserMessage('I am scared of him, honestly.');
    await settle();
    expect(types(sent)).not.toContain('safety:pause');
  });
});
