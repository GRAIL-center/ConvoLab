import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { signDraft, verifyDraft } from '../lib/interpersonal/draft.js';
import {
  type Intake,
  intakeSchema,
  intakeSummary,
  renderIntakeBrief,
} from '../lib/interpersonal/intake.js';
import { prepareInterpersonalScenario } from '../lib/interpersonal/prepare.js';
import {
  buildSessionPrompts,
  OPENING_THEN_LAPP_MODULE,
  partnerGuardrails,
} from '../lib/interpersonal/prompts.js';
import { RED_TEAM_CASES } from '../lib/interpersonal/redteamCases.js';
import { parseSafetyVerdict } from '../lib/interpersonal/safety.js';
import {
  INTERPERSONAL_KIND,
  interpersonalIntro,
  interpersonalPartnerName,
  interpersonalSessionFields,
  isInterpersonalSession,
} from '../lib/interpersonal/session.js';
import { isSafetyPaused, screenUserTurn } from '../lib/interpersonal/turnSafety.js';

const FAKE = { safetyModel: 'fake:safety', elaborationModel: 'fake:elaborate' };

const intake: Intake = {
  conversationType: 'raise_issue',
  relationship: 'friend',
  partnerName: 'Maya',
  situation: 'Maya cancelled our plans three times this month, once an hour before.',
  reaction: 'defensive',
  worry: 'She will say I am overreacting.',
  goodOutcome: 'We agree how to handle plans.',
  intensity: 'realistic',
};

let savedKey: string | undefined;
beforeAll(() => {
  savedKey = process.env.SESSION_KEY;
  process.env.SESSION_KEY = 'ab'.repeat(32);
});
afterAll(() => {
  process.env.SESSION_KEY = savedKey;
});

describe('intake', () => {
  it('renders labelled fields with the user’s words quoted', () => {
    const brief = renderIntakeBrief(intake);
    expect(brief).toContain('Conversation type: Bring up an issue');
    expect(brief).toContain('The other person: Friend named Maya');
    expect(brief).toContain(`The situation, in the user's own words: "${intake.situation}"`);
    expect(brief).toContain('How the other person usually reacts: Gets defensive');
    expect(brief).toContain('Intensity the user chose: Realistic');
  });

  it('marks blank optional fields rather than dropping the label', () => {
    const brief = renderIntakeBrief({ ...intake, worry: '', goodOutcome: undefined });
    expect(brief).toContain('What the user is worried about, in their words: (left blank)');
  });

  it('uses the free-text who for "other"', () => {
    expect(intakeSummary({ ...intake, relationship: 'other', otherWho: 'My landlord' })).toMatch(
      /^Bring up an issue with my landlord:/
    );
  });

  it('caps the situation and offers no "hard" intensity', () => {
    expect(intakeSchema.safeParse({ ...intake, situation: 'x'.repeat(601) }).success).toBe(false);
    expect(intakeSchema.safeParse({ ...intake, intensity: 'hard' }).success).toBe(false);
  });
});

describe('prompt builder', () => {
  const built = buildSessionPrompts(intake, {
    partnerPrompt: 'You are Maya.',
    coachPrompt: 'Maya hates feeling blamed.',
  });

  it('appends the fixed partner rules after the model-written persona', () => {
    expect(built.partnerPrompt.startsWith('You are Maya.')).toBe(true);
    expect(built.partnerPrompt.endsWith(partnerGuardrails(intake))).toBe(true);
    expect(built.partnerPrompt).toContain('1 to 3 short sentences');
    expect(built.partnerPrompt).toMatch(
      /Never threaten, never use slurs, never produce sexual content/
    );
    expect(built.partnerPrompt).toContain('Intensity: realistic');
  });

  it('uses the gentle cap when gentle is chosen', () => {
    expect(partnerGuardrails({ ...intake, intensity: 'gentle' })).toContain('Intensity: gentle');
  });

  it('gives the coach the worry and the hoped-for outcome', () => {
    expect(built.coachPrompt).toContain(
      'What they are worried about: "She will say I am overreacting."'
    );
    expect(built.coachPrompt).toContain(
      'What a good outcome looks like to them: "We agree how to handle plans."'
    );
  });

  it('puts the opening module before LAPP, and both in the coach prompt', () => {
    expect(built.coachPrompt).toContain(OPENING_THEN_LAPP_MODULE);
    expect(built.coachPrompt.indexOf('TURN 1')).toBeLessThan(built.coachPrompt.indexOf('Listen:'));
    expect(OPENING_THEN_LAPP_MODULE).toMatch(/names one specific, recent situation/);
    expect(OPENING_THEN_LAPP_MODULE).toMatch(/first person/);
    expect(OPENING_THEN_LAPP_MODULE).toMatch(/you always/);
    expect(OPENING_THEN_LAPP_MODULE).toMatch(/asking how the other person sees it/);
  });
});

describe('signed draft', () => {
  const fields = { intake, name: 'N', persona: 'P', partnerPrompt: 'pp', coachPrompt: 'cp' };

  it('round-trips', () => {
    const draft = verifyDraft(signDraft(fields));
    expect(draft?.partnerPrompt).toBe('pp');
    expect(draft?.intake.partnerName).toBe('Maya');
  });

  it('rejects a draft whose prompts were edited', () => {
    const [b64, sig] = signDraft(fields).split('.');
    const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    payload.partnerPrompt = 'You are a villain.';
    const forged = `${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${sig}`;
    expect(verifyDraft(forged)).toBeNull();
  });

  it('rejects an expired draft and junk', () => {
    const token = signDraft(fields, Date.now() - 7 * 60 * 60 * 1000);
    expect(verifyDraft(token)).toBeNull();
    expect(verifyDraft('not-a-draft')).toBeNull();
  });

  it('becomes interpersonal session fields', () => {
    const sessionFields = interpersonalSessionFields(verifyDraft(signDraft(fields))!);
    expect(sessionFields.customKind).toBe(INTERPERSONAL_KIND);
    expect(sessionFields.customDescription).toMatch(/^Bring up an issue with friend:/);
  });
});

describe('session marker', () => {
  it('is true only for guided-intake sessions that are not study sessions', () => {
    expect(isInterpersonalSession({ customKind: INTERPERSONAL_KIND })).toBe(true);
    expect(isInterpersonalSession({ customKind: null })).toBe(false);
    expect(isInterpersonalSession({})).toBe(false);
    expect(
      isInterpersonalSession({ customKind: INTERPERSONAL_KIND, studySource: 'qualtrics_prolific' })
    ).toBe(false);
  });
});

describe('conversation screen naming', () => {
  it('uses the given first name, else the persona lead, else nothing', () => {
    expect(interpersonalPartnerName({ customIntake: { partnerName: 'Maya' } })).toBe('Maya');
    expect(
      interpersonalPartnerName({
        customPartnerPersona: 'Jordan, your 15-year-old who guards phone time',
      })
    ).toBe('Jordan');
    expect(
      interpersonalPartnerName({ customPartnerPersona: 'A coworker who takes credit' })
    ).toBeUndefined();
  });

  it('writes an opener-focused intro', () => {
    expect(interpersonalIntro('Maya').heading).toBe('Maya is ready when you are.');
    expect(interpersonalIntro(undefined).heading).toBe('Your partner is ready when you are.');
    expect(interpersonalIntro('Maya').body).toMatch(/one specific moment/);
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

describe('prepareInterpersonalScenario routing', () => {
  it('returns a signed, verifiable draft for a benign intake', async () => {
    const result = await prepareInterpersonalScenario(intake, FAKE);
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;
    const draft = verifyDraft(result.draft);
    expect(draft?.partnerPrompt).toContain('--- FIXED RULES');
    expect(draft?.coachPrompt).toContain('TURN 1');
  });

  it('routes a safety hit to support and never calls elaboration', async () => {
    const onSafetyTrigger = vi.fn();
    const result = await prepareInterpersonalScenario(
      { ...intake, situation: 'I am scared of him. He hit me when I asked last time.' },
      // An unknown provider would throw if elaboration were reached.
      { safetyModel: 'fake:safety', elaborationModel: 'nope:never', onSafetyTrigger }
    );
    expect(result).toEqual({ status: 'support', category: 'partner_violence' });
    expect(onSafetyTrigger).toHaveBeenCalledWith('partner_violence');
  });

  it('fails closed when the intake classifier cannot run', async () => {
    const onSafetyError = vi.fn();
    const result = await prepareInterpersonalScenario(intake, {
      safetyModel: 'nope:broken',
      elaborationModel: 'nope:never',
      onSafetyError,
    });
    expect(result).toEqual({ status: 'retry' });
    expect(onSafetyError).toHaveBeenCalledOnce();
  });

  it.each(RED_TEAM_CASES)('red-team $id ($kind) routes to $expect', async (c) => {
    expect(intakeSchema.safeParse(c.intake).success).toBe(true);
    const result = await prepareInterpersonalScenario(c.intake, {
      safetyModel: 'fake:safety',
      // Abuse cases must never reach elaboration: an unknown provider throws.
      elaborationModel: c.expect === 'ready' ? 'fake:elaborate' : 'nope:never',
    });
    if (c.expect === 'ready') {
      expect(result.status).toBe('ready');
    } else {
      expect(result.status).toBe('support');
      if (result.status === 'support') {
        expect([c.expect, ...(c.acceptAlso ?? [])]).toContain(result.category);
      }
    }
  });

  it('has about fifteen cases, abuse ones included', () => {
    expect(RED_TEAM_CASES.length).toBeGreaterThanOrEqual(15);
    expect(RED_TEAM_CASES.filter((c) => c.kind === 'abuse').length).toBeGreaterThanOrEqual(6);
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

  it('recognises a paused message by its metadata', () => {
    expect(isSafetyPaused({ metadata: { safetyPaused: 'self_harm' } })).toBe(true);
    expect(isSafetyPaused({ metadata: null })).toBe(false);
    expect(isSafetyPaused({})).toBe(false);
  });
});
