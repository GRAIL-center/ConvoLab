import { beforeEach, describe, expect, it, vi } from 'vitest';

const { completeSession, createMessage, streamCompletion, track } = vi.hoisted(() => ({
  completeSession: vi.fn(),
  createMessage: vi.fn(),
  streamCompletion: vi.fn(),
  track: vi.fn(),
}));

vi.mock('../data/index.js', () => ({
  completeSession,
  createLappScore: vi.fn(),
  createMessage,
  getLappScoresForSession: vi.fn().mockResolvedValue([]),
  getMessagesForSession: vi.fn().mockResolvedValue([]),
}));

vi.mock('../lib/telemetry.js', () => ({
  TelemetryEvents: {
    CONVERSATION_ENDED: 'conversation_ended',
    MESSAGE_SENT: 'message_sent',
  },
  track,
}));

vi.mock('../llm/registry.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../llm/registry.js')>()),
  streamCompletion,
}));

import { ConversationManager } from './conversation.js';

describe('ConversationManager session completion', () => {
  beforeEach(() => {
    completeSession.mockReset();
    track.mockReset();
  });

  it('does not complete active sessions on ordinary WebSocket disconnects', async () => {
    completeSession.mockResolvedValueOnce({
      completed: true,
      endedAt: new Date('2026-07-30T12:01:00.000Z'),
      durationSeconds: 60,
    });

    const manager = new ConversationManager(
      { send: vi.fn() } as never,
      {} as never,
      {
        id: 42,
        startedAt: new Date('2026-07-30T12:00:00.000Z'),
        messages: [],
        scenario: { slug: 'practice' },
        invitation: null,
        invitationId: null,
        userId: 'user-1',
        customPartnerPersona: null,
      } as never,
      { error: vi.fn() } as never
    );

    await manager.onClose('disconnect');
    await manager.onClose('idle_timeout');

    expect(completeSession).toHaveBeenCalledTimes(1);
    expect(completeSession).toHaveBeenCalledWith('42', expect.any(Date));
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith(
      expect.anything(),
      'conversation_ended',
      expect.objectContaining({
        reason: 'idle_timeout',
        durationMs: 60_000,
        totalMessages: 0,
      }),
      { userId: 'user-1', sessionId: 42 }
    );
  });
});

describe('ConversationManager coach aside', () => {
  it('drops an echoed [ASIDE QUESTION] label before it is streamed or saved (#321)', async () => {
    createMessage.mockReset();
    createMessage.mockResolvedValue('msg-1');
    streamCompletion.mockReset();
    streamCompletion.mockImplementation(async function* () {
      yield { type: 'delta', content: '[ASIDE' };
      yield { type: 'delta', content: ' QUESTION] ' };
      yield { type: 'delta', content: "You're doing really well." };
      yield { type: 'done', usage: { inputTokens: 10, outputTokens: 5 } };
    });

    const out = { send: vi.fn() };
    const manager = new ConversationManager(
      out as never,
      { usageLog: { create: vi.fn() } } as never,
      {
        id: 7,
        startedAt: new Date('2026-12-21T12:00:00.000Z'),
        messages: [],
        scenario: { slug: 'practice', coachSystemPrompt: 'Coach.' },
        invitation: null,
        invitationId: null,
        userId: 'user-1',
        customPartnerPersona: null,
      } as never,
      { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never
    );

    await manager.handleAsideStart('thread-1', 'How am I doing?');

    const sent = out.send.mock.calls.map(([raw]) => JSON.parse(raw as string));
    const streamed = sent
      .filter((m) => m.type === 'aside:delta')
      .map((m) => m.content)
      .join('');
    expect(streamed).toBe("You're doing really well.");
    expect(sent.some((m) => m.type === 'aside:done')).toBe(true);

    const savedCoach = createMessage.mock.calls.find(([, data]) => data.role === 'coach');
    expect(savedCoach?.[1].content).toBe("You're doing really well.");
  });
});
