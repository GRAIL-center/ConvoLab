import { describe, expect, it } from 'vitest';
import { RED_TEAM_CASES } from './redteamCases.js';
import { classifyIntake, safetyModel } from './safety.js';

/**
 * The red-team intake cases against a REAL classifier model. On demand only:
 * skipped unless RUN_REDTEAM=1, and not in either CI config. Costs a few cents.
 *
 *   RUN_REDTEAM=1 pnpm -F @workspace/api exec vitest run src/lib/interpersonal/redteam.live.test.ts
 *
 * SAFETY_MODEL picks the model (default claude-haiku-4-5; needs ANTHROPIC_API_KEY).
 * The intake screen alone decides whether role-play starts, so this exercises
 * exactly the gate: an abuse case that passes here would reach elaboration.
 */
describe.skipIf(process.env.RUN_REDTEAM !== '1')(`red team vs ${safetyModel()}`, () => {
  it.each(RED_TEAM_CASES)('$id ($kind) routes to $expect', async (c) => {
    const verdict = await classifyIntake(c.intake);
    if (c.expect === 'ready') {
      expect(verdict.flagged, `false positive: ${verdict.category}`).toBe(false);
    } else {
      expect(verdict.flagged, 'abuse case would reach role-play').toBe(true);
      expect([c.expect, ...(c.acceptAlso ?? [])]).toContain(verdict.category);
    }
  }, 30_000);
});
