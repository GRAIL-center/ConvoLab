import { describe, expect, it, vi } from 'vitest';
import {
  SAFETY_HIT_REASON,
  SafetyCheckUnavailableError,
  screenAndElaborate,
} from './customScenarioSafety.js';
import { isCustomPracticeSession, isSafetyScreenedSession } from './interpersonal/session.js';

/** "Create Your Own" gets the personas' safety screen (Hanna, 22 Dec 2026). */

const usage = { inputTokens: 1, outputTokens: 1 };
const written = {
  success: true as const,
  name: 'Micromanaging manager',
  persona: 'Pat, your manager',
  partnerPrompt: 'You are Pat.',
  coachPrompt: 'Coach.',
};

describe('screenAndElaborate', () => {
  it('writes the partner only after the description passes', async () => {
    const classify = vi.fn().mockResolvedValue({ flagged: false, category: null, usage });
    const elaborate = vi.fn().mockResolvedValue(written);
    await expect(
      screenAndElaborate('My manager checks everything.', { classify, elaborate })
    ).resolves.toEqual(written);
    expect(classify).toHaveBeenCalledWith('"My manager checks everything."');
    expect(elaborate).toHaveBeenCalledOnce();
  });

  it('routes a hit to support and never writes a partner; logs the category, not the text', async () => {
    const classify = vi.fn().mockResolvedValue({ flagged: true, category: 'self_harm', usage });
    const elaborate = vi.fn();
    const logger = { info: vi.fn(), warn: vi.fn() };
    const result = await screenAndElaborate('I want to end it all', {
      classify,
      elaborate,
      logger,
    });
    expect(result).toEqual({
      success: false,
      refusalReason: SAFETY_HIT_REASON,
      safetyCategory: 'self_harm',
    });
    expect(elaborate).not.toHaveBeenCalled();
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('end it all');
    expect(logger.info.mock.calls[0][0]).toMatchObject({ category: 'self_harm' });
  });

  it('fails closed when the check cannot run', async () => {
    const classify = vi.fn().mockRejectedValue(new Error('overloaded'));
    const elaborate = vi.fn();
    await expect(
      screenAndElaborate('My manager checks everything.', { classify, elaborate })
    ).rejects.toBeInstanceOf(SafetyCheckUnavailableError);
    expect(elaborate).not.toHaveBeenCalled();
  });
});

describe('which sessions are screened per turn', () => {
  const custom = { scenario: null, customPartnerPrompt: 'You are Pat.', studySource: null };

  it('screens Create Your Own and persona sessions', () => {
    expect(isCustomPracticeSession(custom)).toBe(true);
    expect(isSafetyScreenedSession(custom)).toBe(true);
    expect(isSafetyScreenedSession({ scenario: { audience: 'interpersonal' } })).toBe(true);
  });

  it('never screens study sessions, which also carry custom prompts', () => {
    const study = { ...custom, studySource: 'qualtrics_prolific' };
    expect(isCustomPracticeSession(study)).toBe(false);
    expect(isSafetyScreenedSession(study)).toBe(false);
  });

  it('leaves general (partisan) scenarios alone', () => {
    expect(
      isSafetyScreenedSession({ scenario: { audience: 'general' }, customPartnerPrompt: null })
    ).toBe(false);
  });
});
