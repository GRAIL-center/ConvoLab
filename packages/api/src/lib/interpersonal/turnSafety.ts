import type { TokenUsage } from '../../llm/types.js';
import { classifyTurn, type SafetyCategory, type TurnForSafety } from './safety.js';

/**
 * The in-conversation half of the safety layer, kept out of ws/conversation.ts
 * so that file only gains a call site.
 */

export interface TurnScreenResult {
  /** True when the role-play pauses: the partner does not answer this turn. */
  paused: boolean;
  category: SafetyCategory | null;
  usage: TokenUsage | null;
  /** True when the classifier failed and the turn was let through (fail open). */
  failedOpen: boolean;
}

export interface TurnScreenLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

/** Messages the partner and the coach must not see: turns that paused the role-play. */
export function isSafetyPaused(message: { metadata?: unknown }): boolean {
  const meta = message.metadata as { safetyPaused?: unknown } | null | undefined;
  return !!meta && typeof meta === 'object' && !!meta.safetyPaused;
}

/**
 * Screen the user's newest turn. Fails open: a classifier error or timeout
 * lets the turn through and is logged (decision for Hanna, see #319 PR).
 * Logs the category only, never the text.
 */
export async function screenUserTurn(args: {
  sessionId: string | number;
  userMessage: string;
  /** Main-thread turns before this one, already excluding paused turns. */
  history: readonly TurnForSafety[];
  /** Who the role-play partner is (scenario.partnerPersona), for context. */
  partner?: string;
  logger: TurnScreenLogger;
  classify?: typeof classifyTurn;
}): Promise<TurnScreenResult> {
  const classify = args.classify ?? classifyTurn;
  try {
    const verdict = await classify(args.userMessage, args.history, { partner: args.partner });
    if (verdict.flagged && verdict.category) {
      args.logger.info(
        {
          event: 'safety_trigger',
          stage: 'conversation',
          category: verdict.category,
          sessionId: args.sessionId,
        },
        '[safety] role-play paused'
      );
      return { paused: true, category: verdict.category, usage: verdict.usage, failedOpen: false };
    }
    return { paused: false, category: null, usage: verdict.usage, failedOpen: false };
  } catch (error) {
    args.logger.warn(
      {
        event: 'safety_check_failed',
        stage: 'conversation',
        behaviour: 'fail_open',
        sessionId: args.sessionId,
        errorMsg: error instanceof Error ? error.message : String(error),
      },
      '[safety] turn check failed; letting the turn through'
    );
    return { paused: false, category: null, usage: null, failedOpen: true };
  }
}

/**
 * Whether the coach runs on this turn for an interpersonal session. The
 * shared gate (postExchangeGate.ts) skips a user-opened first turn because
 * there is nothing to react to; here the opener itself is what gets coached.
 * The live LAPP scorer still skips turn 1 (Listen and Acknowledge have nothing
 * to apply to); see #319.
 */
export function interpersonalCoachesOpeningTurn(turnNumber: number): boolean {
  return turnNumber === 1;
}
