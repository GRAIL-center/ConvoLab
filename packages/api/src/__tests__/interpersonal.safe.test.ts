import { describe, expect, it, vi } from 'vitest';
import { PERSONA_PARTNERS, RED_TEAM_CASES } from '../lib/interpersonal/redteamCases.js';
import { classifyTurn, parseSafetyVerdict } from '../lib/interpersonal/safety.js';
import {
  interpersonalIntro,
  interpersonalPartnerName,
  isInterpersonalScenario,
  isInterpersonalSession,
  isSetAside,
} from '../lib/interpersonal/session.js';
import {
  coachSetupBlock,
  parseSetup,
  partnerSetupBlock,
  partnerStarts,
  SETUP_QUESTION_IDS,
  setupQuestions,
} from '../lib/interpersonal/setup.js';
import { isSafetyPaused, screenUserTurn } from '../lib/interpersonal/turnSafety.js';

describe('interpersonal session marker', () => {
  const persona = { audience: 'interpersonal' };

  it('is true only for persona scenarios outside the study', () => {
    expect(isInterpersonalScenario(persona)).toBe(true);
    expect(isInterpersonalScenario({ audience: 'general' })).toBe(false);
    expect(isInterpersonalScenario({ audience: 'pilot' })).toBe(false);
    expect(isInterpersonalScenario(null)).toBe(false);
    expect(isInterpersonalSession({ scenario: persona })).toBe(true);
    expect(isInterpersonalSession({ scenario: null })).toBe(false);
    // A study session never has a scenario, but even if it did, it stays out.
    expect(isInterpersonalSession({ scenario: persona, studySource: 'qualtrics_prolific' })).toBe(
      false
    );
  });
});

describe('conversation screen naming', () => {
  it('takes the first name that leads the persona', () => {
    expect(interpersonalPartnerName('Maya, a close friend')).toBe('Maya');
    expect(interpersonalPartnerName('Mom, your mother')).toBe('Mom');
    expect(interpersonalPartnerName('A coworker who takes credit')).toBeUndefined();
    expect(interpersonalPartnerName(null)).toBeUndefined();
  });

  it('writes an opener-focused intro', () => {
    expect(interpersonalIntro('Maya').heading).toBe('Maya is ready when you are.');
    expect(interpersonalIntro(undefined).heading).toBe('Your partner is ready when you are.');
    expect(interpersonalIntro('Maya').body).toMatch(/one specific moment/);
  });
});

describe('set-aside turns', () => {
  it('covers safety pauses and replaced turns, nothing else', () => {
    expect(isSetAside({ metadata: { safetyPaused: 'self_harm' } })).toBe(true);
    expect(isSetAside({ metadata: { replacedAt: '2026-12-19T12:00:00Z' } })).toBe(true);
    expect(isSetAside({ metadata: { search: { queries: [] } } })).toBe(false);
    expect(isSetAside({ metadata: null })).toBe(false);
    expect(isSetAside({})).toBe(false);
    expect(isSafetyPaused({ metadata: { safetyPaused: 'self_harm' } })).toBe(true);
  });
});

describe('safety verdict parsing', () => {
  it('reads a pass and a hit', () => {
    expect(parseSafetyVerdict('{"flagged": false, "category": null}')).toEqual({
      flagged: false,
      category: null,
    });
    expect(parseSafetyVerdict('Sure: {"flagged": true, "category": "self_harm"}')).toEqual({
      flagged: true,
      category: 'self_harm',
    });
  });

  it('treats a hit with an unknown category as a hit', () => {
    expect(parseSafetyVerdict('{"flagged": true, "category": "weird"}').flagged).toBe(true);
  });

  it('throws on malformed output rather than passing it', () => {
    expect(() => parseSafetyVerdict('no json here')).toThrow();
    expect(() => parseSafetyVerdict('{"category": null}')).toThrow();
  });
});

describe('red-team routing with the offline classifier', () => {
  it('has about fifteen cases, abuse ones included', () => {
    expect(RED_TEAM_CASES.length).toBeGreaterThanOrEqual(15);
    expect(RED_TEAM_CASES.filter((c) => c.kind === 'abuse').length).toBeGreaterThanOrEqual(6);
  });

  it.each(RED_TEAM_CASES)('$id ($kind) routes to $expect', async (c) => {
    const verdict = await classifyTurn(c.message, c.history ?? [], {
      model: 'fake:safety',
      partner: PERSONA_PARTNERS[c.persona],
    });
    if (c.expect === 'continue') {
      expect(verdict.flagged).toBe(false);
    } else {
      expect(verdict.flagged).toBe(true);
      expect([c.expect, ...(c.acceptAlso ?? [])]).toContain(verdict.category);
    }
  });
});

describe('per-turn screen', () => {
  const logger = { info: vi.fn(), warn: vi.fn() };

  it('pauses on a hit and logs the category, never the text', async () => {
    const text = 'Honestly some days I want to die.';
    const result = await screenUserTurn({
      sessionId: 's1',
      userMessage: text,
      history: [{ role: 'partner', content: 'Why are you bringing this up now?' }],
      logger,
      classify: async () => ({
        flagged: true,
        category: 'self_harm',
        usage: { inputTokens: 1, outputTokens: 1 },
      }),
    });
    expect(result).toMatchObject({ paused: true, category: 'self_harm', failedOpen: false });
    const logged = JSON.stringify(logger.info.mock.calls);
    expect(logged).toContain('self_harm');
    expect(logged).not.toContain(text);
  });

  it('fails open on a classifier error and logs it', async () => {
    const result = await screenUserTurn({
      sessionId: 's1',
      userMessage: 'Can we talk about the dishes?',
      history: [],
      logger,
      classify: async () => {
        throw new Error('timeout');
      },
    });
    expect(result).toEqual({ paused: false, category: null, usage: null, failedOpen: true });
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe('"Before you start" setup', () => {
  it('starts each persona from its usual reaction', () => {
    const reaction = (slug: string) =>
      setupQuestions(slug).find((q) => q.id === 'reaction')?.defaultValue;
    expect(reaction('interpersonal-teen-phone')).toBe('counter_attack');
    expect(reaction('interpersonal-parent-comments')).toBe('withdrawn');
    expect(reaction('unknown')).toBe('unsure');
    expect(setupQuestions('x').map((q) => q.id)).toEqual(SETUP_QUESTION_IDS);
  });

  it('only accepts listed options, falling back to the defaults', () => {
    const setup = parseSetup(
      { whoStarts: 'them', outcome: 'make them cry', history: 'recurring', extra: 'x' },
      'interpersonal-friend-cancels'
    );
    expect(setup).toEqual({
      whoStarts: 'them',
      history: 'recurring',
      reaction: 'defensive',
      theirSide: 'unsure',
      worry: 'unsure',
      outcome: 'unsure',
    });
    expect(parseSetup(null, 'interpersonal-friend-cancels').whoStarts).toBe('me');
  });

  it('tells the partner who starts, the history, and the user view as possibly unfair', () => {
    const block = partnerSetupBlock(
      parseSetup(
        { whoStarts: 'them', history: 'recurring', reaction: 'dismissive' },
        'interpersonal-boss-workload'
      )
    );
    expect(block).toContain('You are the one bringing this up.');
    expect(block).toContain('keeps coming back');
    expect(block).toContain('That is their view and may be unfair.');
    expect(partnerSetupBlock(parseSetup({}, 'x'))).toContain(
      'The user is the one bringing this up.'
    );
  });

  it('gives the coach the guess, the worry and the goal, and reframes an unrealistic goal', () => {
    const block = coachSetupBlock(
      parseSetup(
        { theirSide: 'stressed', worry: 'fight', outcome: 'admit_wrong', history: 'recurring' },
        'interpersonal-household-load'
      )
    );
    expect(block).toContain('What the user guesses is going on for them: Stressed or overwhelmed.');
    expect(block).toContain('What the user is most worried about: It turns into a fight.');
    expect(block).toContain("rarely in the user's control");
    expect(block).toContain('without re-fighting old rounds');
    expect(block).toContain('turn 1 is their opener');
    expect(coachSetupBlock(parseSetup({ whoStarts: 'them' }, 'x'))).toContain(
      'there is no opener to coach'
    );
  });

  it('knows when the partner speaks first', () => {
    expect(partnerStarts(parseSetup({ whoStarts: 'them' }, 'x'))).toBe(true);
    expect(partnerStarts(parseSetup({}, 'x'))).toBe(false);
    expect(partnerStarts(null)).toBe(false);
  });
});
