import {
  buildInterpersonalCoachPrompt,
  buildInterpersonalPartnerPrompt,
} from '@workspace/database';
import { streamCompletion } from '../../llm/registry.js';
import type { TokenUsage } from '../../llm/types.js';
import { type PersonaContext, renderSituationBrief, type SituationInput } from './intake.js';
import { SITUATION_REWRITE_PROMPT } from './prompts.js';
import { classifyIntake, type SafetyCategory } from './safety.js';
import { type PersonaSetup, setupOwnWords } from './setup.js';

/**
 * "Yes, I have a conflict in mind" (#319): safety screen on the user's text
 * first, then the persona is rewritten from it. Fails closed: if the screen
 * cannot run, nothing is rewritten and the user is asked to try again.
 */

const DEFAULT_REWRITE_MODEL = 'claude-sonnet-5';
const REWRITE_TIMEOUT_MS = 45_000;

/** `||` because compose passes unset variables through as empty strings. */
export function rewriteModel(env: NodeJS.ProcessEnv = process.env): string {
  return env.ELABORATION_MODEL || DEFAULT_REWRITE_MODEL;
}

export type RewriteResult =
  | {
      status: 'ready';
      partnerPrompt: string;
      coachPrompt: string;
      usage: { safety: TokenUsage; rewrite: TokenUsage };
    }
  /** The safety screen matched: no role-play, show the support screen. */
  | { status: 'support'; category: SafetyCategory; usage: TokenUsage }
  /** The rewriting model declined; the user can revise or answer No. */
  | {
      status: 'refused';
      refusalReason: string;
      usage: { safety: TokenUsage; rewrite: TokenUsage };
    }
  /** The safety screen could not run. Fails closed: ask the user to try again. */
  | { status: 'retry' };

/**
 * The rewrite failed after the safety screen ran (stream error, timeout,
 * unusable output). Carries the tokens already spent so the caller can count
 * them against the quota (B29, #329).
 */
export class RewriteFailedError extends Error {
  constructor(
    readonly usage: { safety: TokenUsage; rewrite: TokenUsage },
    cause: unknown
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'RewriteFailedError';
  }
}

export interface RewriteDeps {
  safetyModel?: string;
  rewriteModel?: string;
  onSafetyError?: (error: unknown) => void;
}

interface RewriteJson {
  approved?: boolean;
  partnerPrompt?: string;
  coachPrompt?: string;
  refusalReason?: string;
}

export function parseRewrite(text: string): RewriteJson {
  let json = text.trim();
  if (json.startsWith('```')) {
    json = json.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }
  const match = json.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Rewrite returned no JSON');
  return JSON.parse(match[0]) as RewriteJson;
}

export async function rewritePersonaFromSituation(
  persona: PersonaContext,
  input: SituationInput,
  setup: PersonaSetup,
  deps: RewriteDeps = {}
): Promise<RewriteResult> {
  const brief = renderSituationBrief(persona, input, setup);

  let screen: Awaited<ReturnType<typeof classifyIntake>>;
  try {
    screen = await classifyIntake(brief, {
      model: deps.safetyModel,
      partner: persona.partnerPersona,
    });
  } catch (error) {
    deps.onSafetyError?.(error);
    return { status: 'retry' };
  }
  if (screen.flagged && screen.category) {
    return { status: 'support', category: screen.category, usage: screen.usage };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REWRITE_TIMEOUT_MS);
  let text = '';
  let usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  let result: RewriteJson;
  try {
    try {
      for await (const chunk of streamCompletion(deps.rewriteModel ?? rewriteModel(), {
        systemPrompt: SITUATION_REWRITE_PROMPT,
        messages: [
          {
            role: 'user',
            content: `The persona the user picked: ${persona.partnerPersona}. Its ready-made situation (replace it with the user's): ${persona.description}\n\nINTAKE\n\n${brief}`,
          },
        ],
        maxTokens: 2048,
        signal: controller.signal,
      })) {
        if (chunk.type === 'delta' && chunk.content) text += chunk.content;
        else if (chunk.type === 'done' && chunk.usage) usage = chunk.usage;
        else if (chunk.type === 'error' && chunk.error) throw new Error(chunk.error.message);
      }
    } finally {
      clearTimeout(timeout);
    }
    result = parseRewrite(text);
    if (result.approved && (!result.partnerPrompt || !result.coachPrompt)) {
      throw new Error('Rewrite returned incomplete data');
    }
  } catch (error) {
    throw new RewriteFailedError({ safety: screen.usage, rewrite: usage }, error);
  }

  if (!result.approved || !result.partnerPrompt || !result.coachPrompt) {
    return {
      status: 'refused',
      refusalReason: result.refusalReason ?? 'We could not set this one up.',
      usage: { safety: screen.usage, rewrite: usage },
    };
  }
  return {
    status: 'ready',
    partnerPrompt: buildInterpersonalPartnerPrompt(result.partnerPrompt),
    coachPrompt: buildInterpersonalCoachPrompt(result.coachPrompt),
    usage: { safety: screen.usage, rewrite: usage },
  };
}

export type WordsCheck =
  | { status: 'ok'; usage: TokenUsage | null }
  | { status: 'support'; category: SafetyCategory; usage: TokenUsage }
  | { status: 'retry' };

/**
 * "No, use the ready-made situation", but with "Something else" answers in the
 * user's own words: those words get the same safety check as a description
 * (fails closed). Nothing to check means nothing is called.
 */
export async function checkSetupWords(
  persona: PersonaContext,
  setup: PersonaSetup,
  deps: RewriteDeps = {}
): Promise<WordsCheck> {
  if (setupOwnWords(setup).length === 0) return { status: 'ok', usage: null };
  try {
    const screen = await classifyIntake(renderSituationBrief(persona, null, setup), {
      model: deps.safetyModel,
      partner: persona.partnerPersona,
    });
    if (screen.flagged && screen.category) {
      return { status: 'support', category: screen.category, usage: screen.usage };
    }
    return { status: 'ok', usage: screen.usage };
  } catch (error) {
    deps.onSafetyError?.(error);
    return { status: 'retry' };
  }
}
