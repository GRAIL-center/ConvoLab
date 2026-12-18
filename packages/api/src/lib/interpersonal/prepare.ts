import { streamCompletion } from '../../llm/registry.js';
import type { TokenUsage } from '../../llm/types.js';
import { signDraft } from './draft.js';
import { type Intake, renderIntakeBrief } from './intake.js';
import { buildSessionPrompts, INTERPERSONAL_ELABORATION_PROMPT } from './prompts.js';
import { classifyIntake, type SafetyCategory } from './safety.js';

/**
 * Intake to a ready-to-start interpersonal scenario: safety screen first, then
 * elaboration, then the fixed guardrails and coach framework, then a signed
 * draft the client hands back to start the session.
 */

const DEFAULT_ELABORATION_MODEL = 'claude-sonnet-5';
const ELABORATION_TIMEOUT_MS = 45_000;

export function elaborationModel(env: NodeJS.ProcessEnv = process.env): string {
  return env.ELABORATION_MODEL || DEFAULT_ELABORATION_MODEL;
}

export type PrepareResult =
  | {
      status: 'ready';
      name: string;
      persona: string;
      draft: string;
      usage: { safety: TokenUsage; elaboration: TokenUsage };
    }
  /** The safety screen matched: no role-play, show the support screen. */
  | { status: 'support'; category: SafetyCategory }
  /** The elaboration model declined; the user can revise. */
  | { status: 'refused'; refusalReason: string }
  /** The safety screen could not run. Fails closed: ask the user to try again. */
  | { status: 'retry' };

export interface PrepareDeps {
  safetyModel?: string;
  elaborationModel?: string;
  /** Called once per screened intake, with the category only. Never the text. */
  onSafetyTrigger?: (category: SafetyCategory) => void;
  onSafetyError?: (error: unknown) => void;
}

interface ElaborationJson {
  approved?: boolean;
  name?: string;
  persona?: string;
  partnerPrompt?: string;
  coachPrompt?: string;
  refusalReason?: string;
}

export function parseElaboration(text: string): ElaborationJson {
  let json = text.trim();
  if (json.startsWith('```'))
    json = json.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  const match = json.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Elaboration returned no JSON');
  return JSON.parse(match[0]) as ElaborationJson;
}

async function elaborate(
  intake: Intake,
  model: string
): Promise<{ result: ElaborationJson; usage: TokenUsage }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ELABORATION_TIMEOUT_MS);
  let text = '';
  let usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  try {
    for await (const chunk of streamCompletion(model, {
      systemPrompt: INTERPERSONAL_ELABORATION_PROMPT,
      messages: [{ role: 'user', content: `INTAKE FORM\n\n${renderIntakeBrief(intake)}` }],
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
  return { result: parseElaboration(text), usage };
}

export async function prepareInterpersonalScenario(
  intake: Intake,
  deps: PrepareDeps = {}
): Promise<PrepareResult> {
  let screen: Awaited<ReturnType<typeof classifyIntake>>;
  try {
    screen = await classifyIntake(intake, deps.safetyModel);
  } catch (error) {
    deps.onSafetyError?.(error);
    return { status: 'retry' };
  }
  if (screen.flagged && screen.category) {
    deps.onSafetyTrigger?.(screen.category);
    return { status: 'support', category: screen.category };
  }

  const { result, usage } = await elaborate(intake, deps.elaborationModel ?? elaborationModel());
  if (!result.approved) {
    return {
      status: 'refused',
      refusalReason: result.refusalReason ?? 'This scenario cannot be created.',
    };
  }
  if (!result.name || !result.persona || !result.partnerPrompt || !result.coachPrompt) {
    throw new Error('Elaboration returned incomplete data');
  }

  const prompts = buildSessionPrompts(intake, {
    partnerPrompt: result.partnerPrompt,
    coachPrompt: result.coachPrompt,
  });
  return {
    status: 'ready',
    name: result.name,
    persona: result.persona,
    draft: signDraft({ intake, name: result.name, persona: result.persona, ...prompts }),
    usage: { safety: screen.usage, elaboration: usage },
  };
}
