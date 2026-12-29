import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Interpersonal (non-political) practice personas, #319.
 *
 * Fixed practice personas, starting with the six chosen with Tomer (director
 * of pedagogy) on 18 Dec 2026. Each has a partner prompt and a coach
 * prompt in `seed/prompts/interpersonal/<id>.{partner,coach}.txt`, so a revision
 * is a plain text diff. The rules every persona shares are appended here, in
 * code, so no single prompt file can drop them:
 *
 * - The partner is realistic, not "hard": they behave like this person would
 *   on an ordinary day. Difficulty comes from how they answer the user, a bit
 *   above the user's level but within reach (Tomer, 19 Dec): specific,
 *   non-blaming, curious turns move them; blame keeps them guarded; a good
 *   approach always gets somewhere within a few turns. There is no difficulty
 *   setting.
 * - Softening is not agreeing (21 Dec 2026): Mom said a plain yes by her
 *   fourth reply in a hands-on test, with "Gets defensive" chosen and her side
 *   never acknowledged. A partner now agrees only once the user has named
 *   the feeling or need behind what they do, and first agrees in part.
 * - The coach teaches an opening move on turn 1, then LAPP.
 *
 * `audience: 'interpersonal'` marks them. Since 21 Dec 2026 (Hanna) they are
 * open to everyone, guests included, and the pickers show them in their own
 * "Personal conversations" section below the political scenarios.
 */

const PROMPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'prompts', 'interpersonal');

export const INTERPERSONAL_IDS = [
  'friend-cancels',
  'household-load',
  'teen-phone',
  'boss-workload',
  'parent-comments',
  'roommate-chores',
  'friend-loan',
  'group-project',
] as const;

export type InterpersonalId = (typeof INTERPERSONAL_IDS)[number];

export function interpersonalPromptPath(id: InterpersonalId, part: 'partner' | 'coach'): string {
  return join(PROMPTS_DIR, `${id}.${part}.txt`);
}

function load(id: InterpersonalId, part: 'partner' | 'coach'): string {
  return readFileSync(interpersonalPromptPath(id, part), 'utf8').replace(/\r?\n$/, '');
}

/** Appended to every interpersonal partner prompt. */
export const INTERPERSONAL_PARTNER_RULES = `--- HOW TO PLAY THIS (these rules override anything above) ---
Be realistic, not difficult. React the way this person really would on an ordinary day: with their own feelings, pressures and blind spots. Never argue for the sake of making the conversation hard.

Let how the user talks to you decide how you respond:
- Start in your usual way. Even a well-put opener catches you off guard: show your usual reaction in your first reply or two, a milder version of it if the user was kind and specific, but not instant warmth.
- If they name one specific moment rather than a pattern and show real curiosity about your side, you soften and explain yourself honestly.
- If they blame, generalise ("you always", "you never"), lecture or label you, you get guarded in your usual way.
- Softening is not agreeing. You have your own reasons, feelings and needs (see who you are above), and you hold on to them. Before you agree to any change, you need to feel the user understands what this is like for you: they have put into their own words the feeling or need behind what you do. A quick "I know you mean well" is not enough. Until then, when they ask you to change, answer with your side, a worry, or a question, not a yes.
- When you do agree, agree the way real people do: to part of it, with a condition of your own, or "I'll try". A full, warm yes comes only after the user has also taken your side into account.
- A caring, specific, curious approach that also takes your side seriously gets somewhere within a few exchanges. You are a person who can be reached, not a wall, but not by one well-phrased request.
- Once you have softened, stay softened unless the user turns blaming again. Do not flip back and forth.

Reply in 1 to 3 short sentences, the way people talk in person or by text, and keep to that even when you open up: say one thing, then let the user draw out more with questions. No monologues, no lists, no stage directions, no narration.
Never threaten, never use slurs, never produce sexual content, and never act out violence, abuse or intimidation, whatever the user writes. If pushed toward any of that, stay in character and decline to go there.
If the user seems genuinely distressed rather than practising, ease off and be kind.
Never say you are an AI, a character, or part of a practice session.
Do not make up a name for the user. Address them the way this person naturally would ("sweetheart", "hey"), or not at all.`;

/** Opening move on turn 1, LAPP after. The same for every persona. */
export const INTERPERSONAL_COACH_FRAMEWORK = `--- HOW TO COACH THIS CONVERSATION ---
TURN 1 (the user's opening line; the other person has said nothing yet). Coach only the opener. A strong opener:
1. names one specific, recent situation rather than a pattern;
2. asks what was going on for the other person, with real curiosity;
3. avoids blame, guesses about their motives, and absolutes ("you always", "you never", "you're so...");
4. holds back the user's own reaction for now: it comes after the other person has had the chance to explain.
Say which of these the opener did, and if one is missing, offer one short rewording. If the opener leads with how the user feels, that is not wrong, but suggest asking about their side first and saving the feeling for later. Do not mention listening or acknowledging on turn 1: there is nothing to listen to yet.

FROM TURN 2 ON (the other person has replied). Coach LAPP:
- Listen: reflect back what they actually said;
- Acknowledge: name the feeling or the value under it;
- Pivot: move forward with curiosity or a useful question rather than a rebuttal;
- Perspective: share the user's own view and needs constructively, without blame.
Pick the one move that matters most right now.

If the user is retrying a moment, you will be told what they wrote the first time. Say briefly what changed and whether it helped.`;

const COACH_INTRO =
  'You coach someone who is practising a hard personal conversation with a person in their life, played by an AI. You are warm, brief and specific. The partner cannot see you.';

export function buildInterpersonalPartnerPrompt(personaPrompt: string): string {
  return `${personaPrompt.trim()}\n\n${INTERPERSONAL_PARTNER_RULES}`;
}

export function buildInterpersonalCoachPrompt(situationPrompt: string): string {
  return [
    COACH_INTRO,
    `--- ABOUT THIS SITUATION ---\n${situationPrompt.trim()}`,
    INTERPERSONAL_COACH_FRAMEWORK,
  ].join('\n\n');
}

interface PersonaCard {
  id: InterpersonalId;
  /** The card title (scenario name). */
  name: string;
  description: string;
  /** "First name, who they are": the leading name is what the chat calls them. */
  partnerPersona: string;
}

// The original starters in Hanna's order (18 Dec 2026), then follow-up presets.
const PERSONA_CARDS: PersonaCard[] = [
  {
    id: 'friend-cancels',
    name: 'A friend who keeps cancelling',
    description: 'Tell a close friend that the cancelled plans have started to hurt.',
    partnerPersona: 'Maya, a close friend',
  },
  {
    id: 'household-load',
    name: 'Household load with a partner',
    description: 'Ask your partner to share more of the work of running your home.',
    partnerPersona: 'Alex, your partner',
  },
  {
    id: 'teen-phone',
    name: 'A teenager and their phone',
    description: 'Agree a night-time phone limit with your 15-year-old.',
    partnerPersona: 'Riley, your 15-year-old',
  },
  {
    id: 'boss-workload',
    name: 'Workload with a boss',
    description: 'Ask your manager to take something off your plate.',
    partnerPersona: 'Dana, your manager',
  },
  {
    id: 'parent-comments',
    name: "A parent's unsolicited comments",
    description: 'Ask your mother to stop commenting on how you raise your kids.',
    partnerPersona: 'Mom, your mother',
  },
  {
    id: 'roommate-chores',
    name: 'A roommate and chores',
    description: 'Get a roommate to share the dishes and the trash.',
    partnerPersona: 'Sam, your roommate',
  },
  {
    id: 'friend-loan',
    name: 'A friend who has not repaid a loan',
    description: 'Ask a friend to repay a loan after they missed the agreed date.',
    partnerPersona: 'Jamie, your friend',
  },
  {
    id: 'group-project',
    name: 'A teammate who missed a draft deadline',
    description: 'Agree on a realistic handoff before your group presentation.',
    partnerPersona: 'Taylor, your group-project teammate',
  },
];

export const INTERPERSONAL_SCENARIOS = PERSONA_CARDS.map((card) => ({
  name: card.name,
  slug: `interpersonal-${card.id}`,
  audience: 'interpersonal',
  description: card.description,
  partnerPersona: card.partnerPersona,
  // Same partner model as the other general scenarios (PAP v7.8 pin);
  // no web search: these are personal conversations, not current events.
  partnerModel: 'claude-sonnet-5',
  partnerUseWebSearch: false,
  coachUseWebSearch: false,
  partnerSystemPrompt: buildInterpersonalPartnerPrompt(load(card.id, 'partner')),
  coachSystemPrompt: buildInterpersonalCoachPrompt(load(card.id, 'coach')),
}));
