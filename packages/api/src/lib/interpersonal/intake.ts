import { answerText, type PersonaSetup } from './setup.js';

/**
 * "Do you have a particular conflict in mind?" (#319, Hanna 19 Dec 2026).
 *
 * The user has already picked a persona (Maya the friend, Alex the partner...),
 * so who they are talking to is settled. If they answer Yes, they describe
 * their own situation and the partner is rewritten from it, keeping the
 * relationship; if No, the persona's ready-made situation plays. Either way
 * the six "Before you start" dropdowns (setup.ts) tailor it.
 *
 * The description travels to the safety classifier and to the rewriting model
 * as labelled lines, fenced in quotes as the user's own words, so an
 * instruction typed into it reads as data.
 */

export const SITUATION_LIMITS = {
  situation: { min: 20, max: 800 },
  partnerName: { max: 30 },
} as const;

export interface SituationInput {
  situation: string;
  /** Optional first name for the other person; the persona's name otherwise. */
  partnerName?: string;
}

/** The persona the user picked, as the rewriting model is told it. */
export interface PersonaContext {
  /** e.g. "Maya, a close friend" */
  partnerPersona: string;
  /** e.g. "Tell a close friend that the cancelled plans have started to hurt." */
  description: string;
}

/** Trimmed input if it is usable, else null (too short, too long, no text). */
export function cleanSituation(input: unknown): SituationInput | null {
  if (!input || typeof input !== 'object') return null;
  const { situation, partnerName } = input as Record<string, unknown>;
  if (typeof situation !== 'string') return null;
  const text = situation.trim();
  if (
    text.length < SITUATION_LIMITS.situation.min ||
    text.length > SITUATION_LIMITS.situation.max
  ) {
    return null;
  }
  const name =
    typeof partnerName === 'string' && partnerName.trim()
      ? partnerName.trim().slice(0, SITUATION_LIMITS.partnerName.max)
      : undefined;
  return { situation: text, ...(name ? { partnerName: name } : {}) };
}

/**
 * What the safety classifier and the rewriting model read. With no
 * description (the user answered No but wrote "Something else" answers), it
 * carries just those answers, for the safety check.
 */
export function renderSituationBrief(
  persona: PersonaContext,
  input: SituationInput | null,
  setup: PersonaSetup
): string {
  const relationship = persona.partnerPersona.split(',').slice(1).join(',').trim();
  return [
    `The other person: ${relationship || persona.partnerPersona}${input?.partnerName ? `, named ${input.partnerName}` : ''}`,
    ...(input ? [`What is going on, in the user's own words: "${input.situation}"`] : []),
    `Who brings it up: ${setup.whoStarts === 'them' ? 'the other person' : 'the user'}`,
    `Talked about before: ${answerText(setup, 'history')}`,
    `How the other person usually reacts, in the user's view (may be unfair): ${answerText(setup, 'reaction')}`,
    `What the user guesses is going on for the other person: ${answerText(setup, 'theirSide')}`,
    `What the user is most worried about: ${answerText(setup, 'worry')}`,
    `What a good outcome looks like to the user: ${answerText(setup, 'outcome')}`,
  ].join('\n');
}
