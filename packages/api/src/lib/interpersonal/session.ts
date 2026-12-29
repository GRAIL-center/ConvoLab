/**
 * Interpersonal practice personas (#319): seeded scenarios with
 * `audience: 'interpersonal'` (packages/database/seed/interpersonalScenarios.ts).
 *
 * Everything that behaves differently for them (the per-turn safety check, the
 * coach on the opening turn, replay a moment, the empty-chat intro) keys on
 * this audience and nothing else. Study sessions carry no scenario (they
 * snapshot prompts into custom fields) and always have studySource, so they
 * can never match; partisan and other general scenarios have another audience.
 */
export const INTERPERSONAL_AUDIENCE = 'interpersonal';

export function isInterpersonalScenario(
  scenario: { audience?: string | null } | null | undefined
): boolean {
  return scenario?.audience === INTERPERSONAL_AUDIENCE;
}

export function isInterpersonalSession(session: {
  scenario?: { audience?: string | null } | null;
  studySource?: string | null;
}): boolean {
  return isInterpersonalScenario(session.scenario) && !session.studySource;
}

/**
 * A "Create Your Own" session: a partner written from the user's free text,
 * no scenario, outside the study. Study sessions also snapshot their prompts
 * into the custom fields, but always carry studySource, so they never match.
 */
export function isCustomPracticeSession(session: {
  scenario?: unknown;
  customPartnerPrompt?: string | null;
  studySource?: string | null;
}): boolean {
  return !session.scenario && !!session.customPartnerPrompt && !session.studySource;
}

/**
 * Sessions whose user turns go through the per-turn safety screen: the
 * personas (#319) and, since 22 Dec 2026 (Hanna), Create Your Own. A turn that
 * paused the role-play is left out of what the partner, coach and scorer see.
 */
export function isSafetyScreenedSession(session: {
  scenario?: { audience?: string | null } | null;
  customPartnerPrompt?: string | null;
  studySource?: string | null;
}): boolean {
  return isInterpersonalSession(session) || isCustomPracticeSession(session);
}

/**
 * The partner's first name for the conversation screen: the leading name of
 * the persona ("Maya, a close friend who keeps cancelling" -> "Maya").
 */
export function interpersonalPartnerName(
  partnerPersona: string | null | undefined
): string | undefined {
  const lead = partnerPersona?.split(',')[0]?.trim();
  return lead && /^\p{Lu}[\p{L}'’-]{0,29}$/u.test(lead) ? lead : undefined;
}

/** The generic opener hint, for a user's own situation and personas without their own. */
const OPENER_HINT =
  "You go first. Name one specific moment and ask what was going on for them. Your side can wait until they've explained.";

/**
 * Opener hints written for each persona (Hanna, 28 Dec 2026): the generic
 * hint did not tell a parent to raise the late-night phone use. All follow
 * Hanna's opener (28 Dec): name the specific thing and ask for their side
 * first; the user's own reaction waits until the other person has explained
 * (LAPP's Perspective, later). INTERPERSONAL_COACH_FRAMEWORK coaches the
 * same opener.
 */
const PERSONA_OPENER_HINTS: Record<string, string> = {
  'interpersonal-friend-cancels':
    "You go first. Name one evening that fell through and ask what's been going on for her. Your side can wait until she's explained.",
  'interpersonal-household-load':
    "You go first. Name one task that keeps landing on you and ask how they see the split. Your side can wait until they've explained.",
  'interpersonal-teen-phone':
    "You go first. Bring up the late-night phone use and ask what it's like for them at night. Your worries can wait until they've explained.",
  'interpersonal-boss-workload':
    "You go first. Name what's on your plate and ask how she sees the priorities. Your side can wait until she's explained.",
  'interpersonal-parent-comments':
    "You go first. Name one recent comment about the kids and ask what was behind it for her. Your side can wait until she's explained.",
  'interpersonal-roommate-chores':
    "You go first. Name the dishes or the trash and ask how they see it. Your side can wait until they've explained.",
  'interpersonal-friend-loan':
    "You go first. Bring up the $120 and the missed date and ask what's been going on. Your side can wait until they've explained.",
  'interpersonal-group-project':
    "You go first. Name the missing draft and ask where things stand for them. Your side can wait until they've explained.",
};

/**
 * Empty-conversation text for an interpersonal session (replaces the partisan
 * intro). When the other person brought it up (setup, #319), it is about
 * responding rather than opening. `slug` picks the persona's own opener hint;
 * leave it out when the user described their own situation, which the
 * persona's hint would not fit.
 */
export function interpersonalIntro(
  partnerName: string | undefined,
  partnerSpokeFirst = false,
  slug?: string | null
) {
  const who = partnerName ?? 'Your partner';
  if (partnerSpokeFirst) {
    return {
      heading: `${who} brought it up.`,
      body: 'How do you respond? Show you heard what they said before you make your own point.',
    };
  }
  return {
    heading: `${who} is ready when you are.`,
    body: PERSONA_OPENER_HINTS[slug ?? ''] ?? OPENER_HINT,
  };
}

/** Message metadata marking a turn that is no longer part of the conversation. */
export function isSetAside(message: { metadata?: unknown }): boolean {
  const meta = message.metadata as { safetyPaused?: unknown; replacedAt?: unknown } | null;
  return !!meta && typeof meta === 'object' && (!!meta.safetyPaused || !!meta.replacedAt);
}
