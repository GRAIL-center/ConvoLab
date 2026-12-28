import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  INTERPERSONAL_COACH_FRAMEWORK,
  INTERPERSONAL_IDS,
  INTERPERSONAL_PARTNER_RULES,
  INTERPERSONAL_SCENARIOS,
  interpersonalPromptPath,
} from '../../seed/interpersonalScenarios.js';
import { competingLengthRules } from './competingLengthRules.js';

describe('interpersonal persona scenarios (#319)', () => {
  it('seeds all eight presets with the interpersonal audience', () => {
    expect(INTERPERSONAL_SCENARIOS.map((s) => s.slug)).toEqual(
      INTERPERSONAL_IDS.map((id) => `interpersonal-${id}`)
    );
    expect(INTERPERSONAL_SCENARIOS).toHaveLength(8);
    for (const s of INTERPERSONAL_SCENARIOS) {
      expect(s.audience).toBe('interpersonal');
      expect(s.partnerUseWebSearch).toBe(false);
    }
  });

  it.each(INTERPERSONAL_IDS)('%s has non-empty partner and coach prompt files', (id) => {
    for (const part of ['partner', 'coach'] as const) {
      const path = interpersonalPromptPath(id, part);
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(path, 'utf8').trim().length).toBeGreaterThan(300);
    }
  });

  it.each(INTERPERSONAL_SCENARIOS)('$slug ends with the shared partner rules', (s) => {
    expect(s.partnerSystemPrompt.endsWith(INTERPERSONAL_PARTNER_RULES)).toBe(true);
    expect(s.partnerSystemPrompt).toContain('Be realistic, not difficult.');
    expect(s.partnerSystemPrompt).toContain('You are a person who can be reached, not a wall');
    expect(s.partnerSystemPrompt).toContain('Softening is not agreeing.');
    expect(s.partnerSystemPrompt).toContain('Reply in 1 to 3 short sentences');
  });

  it.each(INTERPERSONAL_SCENARIOS)('$slug coaches the opener before LAPP', (s) => {
    expect(s.coachSystemPrompt).toContain(INTERPERSONAL_COACH_FRAMEWORK);
    expect(s.coachSystemPrompt.indexOf('TURN 1')).toBeLessThan(
      s.coachSystemPrompt.indexOf('Listen:')
    );
  });

  it.each(INTERPERSONAL_SCENARIOS)('$slug persona leads with a first name', (s) => {
    expect(s.partnerPersona).toMatch(/^\p{Lu}[\p{L}'’-]*, /u);
  });

  it.each(INTERPERSONAL_IDS)('%s partner file sets no competing length rule', (id) => {
    const text = readFileSync(interpersonalPromptPath(id, 'partner'), 'utf8');
    expect(competingLengthRules(id, text)).toEqual([]);
  });

  it('offers no difficulty setting (realistic only; Tomer, 19 Dec 2026)', () => {
    for (const s of INTERPERSONAL_SCENARIOS) {
      expect(s.partnerSystemPrompt).not.toMatch(/intensity|difficulty level|hard mode/i);
    }
  });

  it("coaches the opener as asking about their side first, the user's reaction later (Hanna, 28 Dec 2026)", () => {
    expect(INTERPERSONAL_COACH_FRAMEWORK).toContain('asks what was going on for the other person');
    expect(INTERPERSONAL_COACH_FRAMEWORK).toContain("holds back the user's own reaction for now");
    expect(INTERPERSONAL_COACH_FRAMEWORK).not.toContain('I felt');
    expect(INTERPERSONAL_PARTNER_RULES).not.toContain('I felt');
  });
});
