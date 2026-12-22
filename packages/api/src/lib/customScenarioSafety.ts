import { type ElaborationResponse, elaborateDescription } from './elaborate.js';
import { classifyIntake, type SafetyCategory } from './interpersonal/safety.js';

/**
 * "Create Your Own" (free-text partner) gets the same safety screen as the
 * personas' "Yes, I have a conflict in mind" description (#319; Hanna,
 * 22 Dec 2026, when Create Your Own opened to everyone). The description is
 * classified before any partner is written. Fails closed: if the check cannot
 * run, nothing is written and the user is asked to try again. Logs the
 * category only, never the text.
 */

export type ScreenedElaboration =
  | ElaborationResponse
  | { success: false; refusalReason: string; safetyCategory: SafetyCategory };

/** The check could not run; the caller asks the user to try again. */
export class SafetyCheckUnavailableError extends Error {
  constructor() {
    super("We couldn't check your description just now. Please try again in a moment.");
    this.name = 'SafetyCheckUnavailableError';
  }
}

interface Logger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

export const SAFETY_HIT_REASON = "We can't set up a practice conversation for this one.";

export async function screenAndElaborate(
  description: string,
  deps: {
    logger?: Logger;
    classify?: typeof classifyIntake;
    elaborate?: typeof elaborateDescription;
  } = {}
): Promise<ScreenedElaboration> {
  const classify = deps.classify ?? classifyIntake;
  const elaborate = deps.elaborate ?? elaborateDescription;
  let verdict: Awaited<ReturnType<typeof classifyIntake>>;
  try {
    verdict = await classify(`"${description.trim()}"`);
  } catch (error) {
    deps.logger?.warn(
      {
        event: 'safety_check_failed',
        stage: 'custom_description',
        behaviour: 'fail_closed',
        errorMsg: error instanceof Error ? error.message : String(error),
      },
      '[safety] custom description check failed; asking the user to try again'
    );
    throw new SafetyCheckUnavailableError();
  }
  if (verdict.flagged && verdict.category) {
    deps.logger?.info(
      { event: 'safety_trigger', stage: 'custom_description', category: verdict.category },
      '[safety] custom partner not written'
    );
    return { success: false, refusalReason: SAFETY_HIT_REASON, safetyCategory: verdict.category };
  }
  return elaborate(description);
}
