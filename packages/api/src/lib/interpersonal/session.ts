import type { InterpersonalDraft } from './draft.js';
import { intakeSummary } from './intake.js';

/**
 * Marker stored on sessions created from the guided intake. Everything that
 * behaves differently for interpersonal practice (the per-turn safety check,
 * the coach on the opening turn) keys on this field and nothing else, so study
 * sessions (studySource set, no customKind) and older free-text custom
 * sessions behave exactly as before.
 */
export const INTERPERSONAL_KIND = 'interpersonal_v1';

export function isInterpersonalSession(session: {
  customKind?: string | null;
  studySource?: string | null;
}): boolean {
  return session.customKind === INTERPERSONAL_KIND && !session.studySource;
}

/** Session fields for a verified draft (Firestore is schemaless; see #319). */
export function interpersonalSessionFields(draft: InterpersonalDraft) {
  return {
    customKind: INTERPERSONAL_KIND,
    customIntake: draft.intake,
    customDescription: intakeSummary(draft.intake),
    customScenarioName: draft.name,
    customPartnerPersona: draft.persona,
    customPartnerPrompt: draft.partnerPrompt,
    customCoachPrompt: draft.coachPrompt,
  };
}

/**
 * The partner's first name for the conversation screen: the one the user gave,
 * else the leading name of the persona ("Maya, a close friend who...").
 */
export function interpersonalPartnerName(session: {
  customIntake?: { partnerName?: string } | null;
  customPartnerPersona?: string | null;
}): string | undefined {
  const given = session.customIntake?.partnerName?.trim();
  if (given) return given;
  const lead = session.customPartnerPersona?.split(',')[0]?.trim();
  return lead && /^\p{Lu}[\p{L}'’-]{0,29}$/u.test(lead) ? lead : undefined;
}

/** Empty-conversation text for an interpersonal session (replaces the partisan intro). */
export function interpersonalIntro(partnerName: string | undefined) {
  const who = partnerName ?? 'Your partner';
  return {
    heading: `${who} is ready when you are.`,
    body: 'You go first. Name one specific moment, say how it felt for you, and ask how they see it.',
  };
}
