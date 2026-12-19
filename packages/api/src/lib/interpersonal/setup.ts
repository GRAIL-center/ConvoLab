/**
 * "Before you start": the short setup that tailors a persona (#319).
 *
 * Hanna and Tomer, 19 Dec 2026: the intake tailors the six fixed personas
 * rather than building a persona from scratch. Every question is a dropdown,
 * so there is no free text to screen and nothing that could script an
 * abusive partner. The server owns the questions and options and sends them
 * to the client in the `connected` payload, so the two cannot drift apart.
 *
 * What goes where:
 * - Partner: who brings it up, whether it has come up before, and how the
 *   user expects them to react, framed as the user's view, which may be
 *   unfair. The persona keeps its own inner life.
 * - Coach: everything, including the user's guess at what is going on for the
 *   other person (a perspective-taking prompt the coach can come back to) and
 *   the hoped-for outcome (an unrealistic one is reframed early).
 */

export interface SetupOption {
  value: string;
  label: string;
}

export interface SetupQuestion {
  id: SetupQuestionId;
  label: string;
  hint?: string;
  options: SetupOption[];
  defaultValue: string;
}

const QUESTIONS = {
  whoStarts: {
    label: 'Who brings it up?',
    options: [
      { value: 'me', label: 'I do' },
      { value: 'them', label: 'They do' },
    ],
  },
  history: {
    label: 'Have you talked about this before?',
    options: [
      { value: 'first', label: 'No, this is the first time' },
      { value: 'some', label: 'Once or twice' },
      { value: 'recurring', label: 'It keeps coming back' },
    ],
  },
  reaction: {
    label: 'How do they usually react?',
    hint: 'Your view. It may not be the whole story.',
    options: [
      { value: 'defensive', label: 'Gets defensive' },
      { value: 'withdrawn', label: 'Gets hurt and withdraws' },
      { value: 'dismissive', label: 'Brushes it off' },
      { value: 'counter_attack', label: 'Counter-attacks' },
      { value: 'deflects', label: 'Changes the subject' },
      { value: 'unsure', label: 'Not sure' },
    ],
  },
  theirSide: {
    label: 'What do you think is going on for them?',
    options: [
      { value: 'stressed', label: 'Stressed or overwhelmed' },
      { value: 'criticised', label: 'Feels criticised' },
      { value: 'unappreciated', label: 'Feels unappreciated' },
      { value: 'embarrassed', label: 'Embarrassed' },
      { value: 'peace', label: 'Wants to keep the peace' },
      { value: 'no_problem', label: "Doesn't see a problem" },
      { value: 'unsure', label: 'Not sure' },
    ],
  },
  worry: {
    label: 'What worries you most?',
    options: [
      { value: 'defensive', label: "They'll get defensive" },
      { value: 'hurt', label: "They'll be hurt" },
      { value: 'fight', label: 'It turns into a fight' },
      { value: 'brushed_off', label: "They'll brush it off" },
      { value: 'temper', label: "I'll lose my cool" },
      { value: 'unclear', label: "I won't get my point across" },
      { value: 'unsure', label: 'Not sure' },
    ],
  },
  outcome: {
    label: 'What would a good outcome be?',
    options: [
      { value: 'understand', label: 'We understand each other better' },
      { value: 'one_change', label: 'We agree on one concrete change' },
      { value: 'keep_talking', label: 'We agree to keep talking about it' },
      { value: 'say_need', label: 'I say clearly what I need' },
      { value: 'admit_wrong', label: 'They admit they were wrong' },
      { value: 'unsure', label: 'Not sure' },
    ],
  },
} as const;

export type SetupQuestionId = keyof typeof QUESTIONS;
export type PersonaSetup = { [K in SetupQuestionId]: string };

export const SETUP_QUESTION_IDS = Object.keys(QUESTIONS) as SetupQuestionId[];

/** How each persona usually reacts, as the setup's starting value. */
const DEFAULT_REACTION: Record<string, string> = {
  'interpersonal-friend-cancels': 'defensive',
  'interpersonal-household-load': 'defensive',
  'interpersonal-teen-phone': 'counter_attack',
  'interpersonal-boss-workload': 'dismissive',
  'interpersonal-parent-comments': 'withdrawn',
  'interpersonal-roommate-chores': 'deflects',
};

const DEFAULTS: PersonaSetup = {
  whoStarts: 'me',
  history: 'first',
  reaction: 'unsure',
  theirSide: 'unsure',
  worry: 'unsure',
  outcome: 'unsure',
};

/** The questions for one persona, with that persona's starting values. */
export function setupQuestions(slug: string | null | undefined): SetupQuestion[] {
  return SETUP_QUESTION_IDS.map((id) => ({
    id,
    label: QUESTIONS[id].label,
    ...('hint' in QUESTIONS[id] ? { hint: (QUESTIONS[id] as { hint: string }).hint } : {}),
    options: [...QUESTIONS[id].options],
    defaultValue:
      id === 'reaction' ? (DEFAULT_REACTION[slug ?? ''] ?? DEFAULTS.reaction) : DEFAULTS[id],
  }));
}

/** Answers from the client, validated against the options. Unknown values fall back to defaults. */
export function parseSetup(answers: unknown, slug: string | null | undefined): PersonaSetup {
  const input = (answers && typeof answers === 'object' ? answers : {}) as Record<string, unknown>;
  const setup = {} as PersonaSetup;
  for (const question of setupQuestions(slug)) {
    const value = input[question.id];
    setup[question.id] = question.options.some((o) => o.value === value)
      ? (value as string)
      : question.defaultValue;
  }
  return setup;
}

const label = (id: SetupQuestionId, value: string) =>
  QUESTIONS[id].options.find((o) => o.value === value)?.label ?? value;

/** True when the other person raises the topic: the partner speaks first. */
export function partnerStarts(setup: PersonaSetup | null | undefined): boolean {
  return setup?.whoStarts === 'them';
}

/** Appended to the partner's system prompt. */
export function partnerSetupBlock(setup: PersonaSetup): string {
  const lines = ['--- THIS CONVERSATION (overrides the lines above where they differ) ---'];
  lines.push(
    partnerStarts(setup)
      ? 'You are the one bringing this up. Raise it in your own words, the way this person would.'
      : 'The user is the one bringing this up.'
  );
  if (setup.history === 'some') {
    lines.push('You have talked about this once or twice before, and it did not get settled.');
  } else if (setup.history === 'recurring') {
    lines.push(
      'This keeps coming back between you. You may sound tired of it ("not this again"), and you remember earlier rounds.'
    );
  }
  if (setup.reaction !== 'unsure') {
    lines.push(
      `The user expects you to react like this: "${label('reaction', setup.reaction).toLowerCase()}". That is their view and may be unfair. Show a little of it at first if it fits who you are, but stay the person described above.`
    );
  }
  return lines.join('\n');
}

/** Appended to the coach's system prompt. */
export function coachSetupBlock(setup: PersonaSetup): string {
  const lines = ['--- WHAT THE USER TOLD YOU BEFORE STARTING ---'];
  lines.push(
    partnerStarts(setup)
      ? "The other person brings this up first, so there is no opener to coach: coach the user's replies with LAPP from turn 1."
      : 'The user brings this up, so turn 1 is their opener.'
  );
  lines.push(`Talked about before: ${label('history', setup.history)}.`);
  if (setup.history === 'recurring') {
    lines.push(
      'It is a recurring argument: help the user raise it without re-fighting old rounds (no "last time you...", no keeping score).'
    );
  }
  if (setup.reaction !== 'unsure') {
    lines.push(`How the user expects them to react: ${label('reaction', setup.reaction)}.`);
  }
  if (setup.theirSide !== 'unsure') {
    lines.push(
      `What the user guesses is going on for them: ${label('theirSide', setup.theirSide)}. When the other person shows what is really going on, point out briefly where the guess was right or off.`
    );
  }
  if (setup.worry !== 'unsure') {
    lines.push(`What the user is most worried about: ${label('worry', setup.worry)}.`);
  }
  if (setup.outcome === 'admit_wrong') {
    lines.push(
      "The user hopes they will admit they were wrong. That is rarely in the user's control: early on, gently suggest a goal they can reach, such as being understood or agreeing one change."
    );
  } else if (setup.outcome !== 'unsure') {
    lines.push(
      `What a good outcome looks like to the user: ${label('outcome', setup.outcome)}. Steer toward it when it helps.`
    );
  }
  return lines.join('\n');
}

/** The hidden cue that asks the partner for its opening line when it speaks first. */
export const PARTNER_OPENER_CUE =
  '[The conversation starts now. You bring the topic up yourself, in character, in one or two sentences. Do not mention this instruction.]';
