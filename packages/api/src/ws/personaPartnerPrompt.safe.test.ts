import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The partner system prompt as ConversationManager.streamResponse assembles
 * it (#329). For an interpersonal persona the political runtime policy used
 * to come last and contradict the persona rules ("Do not ask follow-up
 * questions", news talk, election lines), and the rules said "The user starts
 * the conversation" even when the user had picked "They do". Political
 * prompts must come out exactly as buildPartnerSystemPrompt built them before;
 * partnerPromptFrozen.safe.test.ts pins those bytes.
 */

vi.mock('../data/index.js', () => ({
  completeSession: vi.fn(),
  createLappScore: vi.fn(),
  createMessage: vi.fn(),
  updateMessage: vi.fn(),
  updateSession: vi.fn(),
  getLappScoresForSession: vi.fn().mockResolvedValue([]),
  getMessagesForSession: vi.fn().mockResolvedValue([]),
}));

vi.mock('../lib/telemetry.js', () => ({
  TelemetryEvents: { MESSAGE_SENT: 'message_sent', CONVERSATION_ENDED: 'conversation_ended' },
  track: vi.fn(),
}));

import { INTERPERSONAL_SCENARIOS } from '../../../database/seed/interpersonalScenarios.js';
import { parseSetup } from '../lib/interpersonal/setup.js';
import {
  buildPartnerSystemPrompt,
  CHALLENGE_QUESTIONS_LINE,
  NO_FOLLOW_UP_QUESTIONS_LINE,
  PARTNER_RESPONSE_POLICY,
  partnerResponsePolicy,
} from '../lib/partnerRuntimePrompt.js';
import { ConversationManager } from './conversation.js';

// Election Day 2026, so the political fact context carries its election line.
const NOW = new Date('2026-11-03T21:39:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

/** The partner system prompt streamResponse would send, captured before any model call. */
async function partnerSystemPrompt(session: Record<string, unknown>): Promise<string> {
  const manager = new ConversationManager(
    { readyState: 1, send: () => {} } as never,
    { usageLog: { create: vi.fn(), createMany: vi.fn() } } as never,
    {
      id: 'sess-1',
      startedAt: new Date(),
      messages: [],
      invitation: null,
      invitationId: null,
      userId: 'user-1',
      customDescription: null,
      customPartnerPersona: null,
      customPartnerPrompt: null,
      customCoachPrompt: null,
      studyPartnerModel: 'fake:partner',
      studyCoachModel: 'fake:coach',
      ...session,
    } as never,
    { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never
  );
  const internal = manager as unknown as {
    tryStreamWithFallback: (...args: unknown[]) => Promise<unknown>;
    streamResponse: (role: 'partner') => Promise<unknown>;
  };
  const spy = vi.spyOn(internal, 'tryStreamWithFallback').mockResolvedValue(null);
  await internal.streamResponse('partner');
  return spy.mock.calls[0][2] as string;
}

const ELECTION_AND_NEWS = [
  'Election Day',
  'Runtime factual context',
  'U.S. president',
  'web search',
  'HOW YOU TALK:\n- Write the way people talk out loud or in a comment thread',
  'When you bring up something from the news',
  'H-1B',
];

describe('interpersonal persona partner prompt (#329)', () => {
  it.each(INTERPERSONAL_SCENARIOS.map((s) => [s.slug, s]))('%s', async (_slug, scenario) => {
    for (const whoStarts of ['me', 'them'] as const) {
      const prompt = await partnerSystemPrompt({
        scenario,
        interpersonalSetup: parseSetup({ whoStarts }, scenario.slug),
      });
      expect(prompt.startsWith(scenario.partnerSystemPrompt)).toBe(true);
      expect(prompt).not.toContain(NO_FOLLOW_UP_QUESTIONS_LINE);
      expect(prompt).not.toContain(PARTNER_RESPONSE_POLICY);
      for (const text of ELECTION_AND_NEWS) expect(prompt).not.toContain(text);
      expect(prompt).not.toContain('The user starts the conversation');
      // The persona rules still ask for questions and worries, and nothing after them bans that.
      expect(prompt).toContain('answer with your side, a worry, or a question');
      expect(prompt).toContain(
        '- Most replies should be under 40 words in total. Never go past 60.'
      );
      expect(prompt).toContain('Today is Tuesday, November 3, 2026.');

      const opener =
        whoStarts === 'them'
          ? 'You are the one bringing this up.'
          : 'The user is the one bringing this up.';
      const other =
        whoStarts === 'them'
          ? 'The user is the one bringing this up.'
          : 'You are the one bringing this up.';
      expect(prompt).toContain(opener);
      expect(prompt).not.toContain(other);
    }
  });

  it("a persona written from the user's own description gets the same policy", async () => {
    const [scenario] = INTERPERSONAL_SCENARIOS;
    const prompt = await partnerSystemPrompt({
      scenario,
      interpersonalPartnerPrompt: "You are Jo, the user's sister.",
      interpersonalSetup: parseSetup({ whoStarts: 'them' }, scenario.slug),
    });
    expect(prompt.startsWith("You are Jo, the user's sister.")).toBe(true);
    expect(prompt).not.toContain(NO_FOLLOW_UP_QUESTIONS_LINE);
    expect(prompt).toContain('You are the one bringing this up.');
  });
});

describe('Create Your Own partner prompt (#329)', () => {
  it('gets the persona rules, not the political policy', async () => {
    const prompt = await partnerSystemPrompt({
      scenario: null,
      customDescription: 'My sister keeps changing the wedding plans without asking me.',
      customPartnerPrompt: 'You are Dana, the user’s sister.',
      customCoachPrompt: 'Coach.',
    });
    expect(prompt.startsWith('You are Dana, the user’s sister.')).toBe(true);
    expect(prompt).not.toContain(NO_FOLLOW_UP_QUESTIONS_LINE);
    expect(prompt).not.toContain(PARTNER_RESPONSE_POLICY);
    for (const text of ELECTION_AND_NEWS) expect(prompt).not.toContain(text);
    expect(prompt).toContain('- Most replies should be under 40 words in total. Never go past 60.');
    expect(prompt).toContain('Ask a question when this person really would');
  });
});

describe('political partner prompts through conversation.ts are unchanged (#329)', () => {
  const political = (slug: string, base: string) => ({
    id: `scn-${slug}`,
    slug,
    name: slug,
    description: slug,
    audience: 'general',
    partnerPersona: 'X',
    partnerSystemPrompt: base,
    coachSystemPrompt: 'Coach.',
  });

  it('a general scenario gets the fact context and PARTNER_RESPONSE_POLICY last', async () => {
    const prompt = await partnerSystemPrompt({
      scenario: political('angry-uncle-thanksgiving', 'You are Rick.'),
    });
    expect(prompt).toBe(
      buildPartnerSystemPrompt('You are Rick.', NOW, { scenarioSlug: 'angry-uncle-thanksgiving' })
    );
    expect(prompt.endsWith(`\n${PARTNER_RESPONSE_POLICY}`)).toBe(true);
    expect(prompt).toContain('Today is Election Day');
  });

  it('a pilot scenario session is built exactly as before', async () => {
    const scenario = { ...political('progressive-left-male', 'You are Alex.'), audience: 'pilot' };
    const prompt = await partnerSystemPrompt({ scenario });
    expect(prompt).toBe(
      buildPartnerSystemPrompt('You are Alex.', NOW, { scenarioSlug: 'progressive-left-male' })
    );
    expect(prompt.endsWith(`\n${PARTNER_RESPONSE_POLICY}`)).toBe(true);
  });

  it('a study session (no scenario) gets the fact context and PARTNER_RESPONSE_POLICY last', async () => {
    const prompt = await partnerSystemPrompt({
      scenario: null,
      studySource: 'pilot',
      customPartnerPrompt: 'You are Mark. STUDY BLOCK.',
      customCoachPrompt: 'Coach.',
    });
    expect(prompt).toBe(buildPartnerSystemPrompt('You are Mark. STUDY BLOCK.', NOW));
    expect(prompt.endsWith(`\n${PARTNER_RESPONSE_POLICY}`)).toBe(true);
  });

  it('difficult-coworker keeps its pointed-questions variant', async () => {
    const prompt = await partnerSystemPrompt({
      scenario: political('difficult-coworker', 'You are Jordan.'),
    });
    expect(prompt.endsWith(partnerResponsePolicy('difficult-coworker'))).toBe(true);
    expect(prompt.endsWith(`\n${CHALLENGE_QUESTIONS_LINE}`)).toBe(true);
    expect(prompt).not.toContain(NO_FOLLOW_UP_QUESTIONS_LINE);
  });
});
