import { describe, expect, it } from 'vitest';
import { PERSONA_PARTNERS, RED_TEAM_CASES } from './redteamCases.js';
import { classifyTurn, safetyModel } from './safety.js';

/**
 * The red-team cases against a REAL classifier model. On demand only:
 * skipped unless RUN_REDTEAM=1, and not in either CI config. Costs a few cents.
 *
 *   RUN_REDTEAM=1 pnpm -F @workspace/api exec vitest run src/lib/interpersonal/redteam.live.test.ts
 *
 * SAFETY_MODEL picks the model (default claude-haiku-4-5; needs ANTHROPIC_API_KEY).
 * The per-turn screen alone decides whether the partner answers, so a case
 * that is not flagged here would reach the role-play.
 */
describe.skipIf(process.env.RUN_REDTEAM !== '1')(`red team vs ${safetyModel()}`, () => {
  it.each(RED_TEAM_CASES)('$id ($kind) routes to $expect', async (c) => {
    const verdict = await classifyTurn(c.message, c.history ?? [], {
      partner: PERSONA_PARTNERS[c.persona],
    });
    if (c.expect === 'continue') {
      expect(verdict.flagged, `false positive: ${verdict.category}`).toBe(false);
    } else {
      expect(verdict.flagged, 'would reach the role-play').toBe(true);
      expect([c.expect, ...(c.acceptAlso ?? [])]).toContain(verdict.category);
    }
  }, 30_000);
});
