/**
 * The exchange as the coach and the live LAPP scorer are shown it.
 *
 * Both judge whether the participant listened to and acknowledged their
 * partner, so the partner turn being answered has to be in front of them. When
 * that line was missing the only partner utterance in context was the reply
 * that came afterwards, and an acknowledgement there was read as the
 * participant's own (3 Oct 2026: the participant raised grocery prices, the
 * partner answered "Yeah I feel that", and the coach praised the participant
 * for acknowledging the partner's point about prices).
 *
 * The two builders share these lines on purpose. The failure was positional, so
 * if the coach and the scorer ever labelled the same exchange differently, one
 * of them would be judging a different conversation from the other.
 */

/**
 * One exchange: the turn being judged and what it answered.
 *
 * The partner's reply is not part of it. Both jobs start as soon as the
 * participant sends (6 Oct 2026), so that the coach's note appears while the
 * partner is still answering rather than after; the reply does not exist yet.
 */
export interface ExchangeInput {
  turnNumber: number;
  /** The participant message being judged. */
  userMessage: string;
  /** The partner turn the participant was replying to, when it is known. */
  partnerTurnAnswered?: string;
  /**
   * The conversation before that, labelled by speaker, so the coach and the
   * scorer can tell who raised what (turnsBeforeExchange).
   */
  earlier?: readonly AsideTurn[];
}

/**
 * Every line says both who spoke and where it sits relative to the message
 * being judged, because position alone is what the model got wrong.
 *
 * When the answered turn is unknown the line is omitted rather than replaced
 * with a claim that the participant opened: a missing turn is not evidence of
 * one, and a wrong assertion there is the failure being fixed.
 */
/**
 * The scorer rates one message, so the earlier turns are background for it. The
 * coach has to know where the user is in the conversation before it can say
 * what to try next, so for the coach they are not background (#353).
 */
const EARLIER_HEADING = {
  coach:
    'THE CONVERSATION BEFORE THIS EXCHANGE (read all of it to see where the user is in the conversation; your note is about the user message marked below):',
  score: 'EARLIER IN THE CONVERSATION (context only):',
} as const;

function exchangeLines(input: ExchangeInput, verb: 'coach' | 'score'): string[] {
  const answered = input.partnerTurnAnswered?.trim();
  const earlier = input.earlier ? renderAsideTranscript(input.earlier) : '';
  return [
    ...(earlier ? [EARLIER_HEADING[verb], earlier, '', 'THIS EXCHANGE:'] : []),
    `Turn: ${input.turnNumber}`,
    ...(answered ? [`Partner said this first, and the user is replying to it: ${answered}`] : []),
    `User message (${verb} this one): ${input.userMessage}`,
  ];
}

/** The single user message handed to the coach model. */
export function buildCoachTranscript(input: ExchangeInput): string {
  return [...exchangeLines(input, 'coach'), 'Return only the coaching insight text.'].join('\n');
}

/** The single user message handed to the live LAPP scorer, plus its rubric. */
export function buildLappTranscript(input: ExchangeInput, rubric: readonly string[]): string {
  return [...exchangeLines(input, 'score'), ...rubric].join('\n');
}

/** A persisted main-thread turn, as the aside transcript needs to read it. */
export interface AsideTurn {
  role?: string | null;
  content?: string | null;
  messageType?: string | null;
  asideThreadId?: string | null;
}

/**
 * The conversation as the coach sees it when the participant asks an aside.
 *
 * The aside context used to be sent as chat messages mapped
 * `role === 'user' ? 'user' : 'assistant'`. That is wrong twice over. Coach
 * insights persist with messageType 'main', so the coach's own earlier notes
 * and the partner's turns both arrived as `assistant`: asked "what did she mean
 * by that?", the coach could not tell its own words from the partner's. And the
 * participant's turns and the aside question both arrived as `user`, so what
 * was said to the partner looked the same as what was being asked of the coach.
 *
 * A coach is a third party to this dialogue, not one of its two speakers, so
 * the transcript goes in as one labelled block instead of being forced into
 * two chat roles.
 */
export function renderAsideTranscript(
  messages: readonly AsideTurn[],
  options: { excludeThreadId?: string } = {}
): string {
  const lines: string[] = [];
  let participantTurn = 0;
  for (const message of messages) {
    const isAside = (message.messageType ?? 'main') === 'aside';
    if (isAside && options.excludeThreadId && message.asideThreadId === options.excludeThreadId) {
      continue;
    }
    const content = typeof message.content === 'string' ? message.content.trim() : '';
    if (!content) continue;
    if (isAside) {
      // Earlier private exchanges stay in sequence rather than in a block of
      // their own, because an aside usually points at the moment it was asked
      // ("what did she mean by that?"). They never advance the turn counter:
      // a private question is not something the partner heard.
      if (message.role === 'user') {
        lines.push(`Participant asked you privately: ${content}`);
      } else if (message.role === 'coach') {
        lines.push(`You answered privately: ${content}`);
      }
      continue;
    }
    if (message.role === 'user') {
      participantTurn += 1;
      lines.push(`Participant (turn ${participantTurn}): ${content}`);
    } else if (message.role === 'partner') {
      lines.push(`Partner: ${content}`);
    } else if (message.role === 'coach') {
      lines.push(`You, the coach, told the participant: ${content}`);
    }
  }
  return lines.join('\n\n');
}

/**
 * The single user message handed to the coach for an aside question.
 *
 * `currentThreadId` drops the question now being asked: it is persisted and
 * pushed onto the session before the context is built, so without this it would
 * appear once in the transcript and again as the question below it.
 */
export function buildAsideTranscript(
  messages: readonly AsideTurn[],
  question: string,
  currentThreadId?: string
): string {
  const transcript = renderAsideTranscript(messages, { excludeThreadId: currentThreadId });
  return [
    'The participant is practising a conversation with the partner below. You are their coach: you are not a speaker in it, and the partner cannot see you.',
    'Lines marked privately are between you and the participant alone. Everything else was said out loud in the conversation.',
    '',
    transcript
      ? `CONVERSATION SO FAR:\n\n${transcript}`
      : 'CONVERSATION SO FAR: the conversation has not started yet.',
    '',
    `[ASIDE QUESTION] The participant is asking you privately: ${question}`,
  ].join('\n');
}

/**
 * The big picture, for both the unprompted insight and an aside answer (#353).
 *
 * The coach used to pick the next missing step of its framework from the latest
 * message alone. 29 Dec 2026: a participant had listened, acknowledged, asked
 * to share and shared her view; the partner agreed and built on her point. The
 * coach told her to use I-statements, giving her own sentence back as the
 * example, and then, asked what to try next, sent her back to acknowledging.
 *
 * Worded without naming LAPP steps so it holds for the interpersonal personas,
 * whose coach prompts use their own wording.
 */
export const COACH_ARC_INSTRUCTIONS: readonly string[] = [
  'Before you choose what to say, read the whole conversation so far and work out where the user is in it: what they have already done (listened, acknowledged, asked to share, shared their own view), and whether the partner is now pushing back, opening up, or agreeing with the user.',
  "Coach the next move from that point. Do not send the user back to a step they have just completed. If they have already acknowledged the partner and shared their own view, and the partner is now responding to the user's point, do not tell them to acknowledge again as if they had not. Suggest a way to take the conversation further instead: for instance asking what experience is behind the partner's view, asking where the two of them see it differently, saying the common ground out loud, or adding a personal story of their own.",
  'If the partner is agreeing with the user or building on the user\'s own point, the acknowledging is already done: do not suggest that the user acknowledge, reflect back, validate or echo what the partner said, and do not offer a sentence that begins "I hear you" or "It sounds like". Say in a few words that the two of them agree here, then suggest one concrete next move that adds something new: a question about what the partner would want to see happen, about what experience is behind the partner\'s view, or about where the partner thinks the two of them might see it differently; or a personal story of the user\'s own. Suggest a fresh acknowledgement only when the partner has raised something new that the user has not yet responded to, or when the partner has become defensive or is repeating their point.',
  'Before you suggest something, check whether the user message already does it. A message that says "I feel", "I think", "I worry", "I wonder" or "I see it" is already an I-statement: do not tell the user to use I-statements, do not call it a truth claim or an opinion stated as fact, and do not warn that naming the thing they feel strongly about is a risk. Never offer as an example something the user has already said or done. If they have already done what you were about to suggest, name it as a strength in a few words and suggest a different next move. Do not repeat a suggestion you have already given them.',
];

/**
 * The system prompt for the unprompted coaching insight: the scenario's coach
 * prompt, today's facts, then the rules that hold for every coach.
 */
export function buildCoachInsightSystemPrompt(input: {
  basePrompt: string;
  factContext: string;
  /** Interpersonal sessions: the attempt this turn replaces (replay a moment, #319). */
  retryOf?: string;
}): string {
  return [
    input.basePrompt,
    input.factContext,
    'You are the coach only. You are not the partner character.',
    'Give one short, complete coaching insight to the user about the message labelled "User message" below.',
    'The partner lines are context only. Never credit the user with something the partner said, and never describe the partner reply as the user listening or acknowledging.',
    'Base any suggestion only on what the partner has actually said so far. Do not attribute to the partner a concern or view they have not voiced: check the earlier conversation for who raised a topic first.',
    'Moving to a new topic or asking a direct question is fine on its own. Flag it as a risk only when something specific in the wording is likely to put the partner on the defensive.',
    ...COACH_ARC_INSTRUCTIONS,
    'Do not role-play the partner. Do not answer as the partner. Do not continue the partner conversation.',
    'If the user asked a factual aside, coach how that affected dialogue instead of answering as the partner.',
    'Use one or two complete sentences. Always finish the final sentence.',
    ...(input.retryOf
      ? [
          `The user is retrying this moment. What they wrote the first time, which the partner never heard, was: "${input.retryOf}". Say briefly what changed and whether it helped.`,
        ]
      : []),
  ].join('\n\n');
}
