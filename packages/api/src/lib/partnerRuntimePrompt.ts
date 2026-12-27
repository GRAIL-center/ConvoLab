/**
 * Runtime instructions appended to every partner system prompt, after the
 * persona (and, for a study session, after buildStudyPrompt's study block).
 *
 * Moved out of ws/conversation.ts so the appended text can be tested without
 * loading the WebSocket handler (the policy text verbatim; the fact context now
 * carries the real date). conversation.ts is the only caller.
 */

/**
 * Runtime factual context, dated with the day the reply is generated. It said
 * "Today is August 6, 2026" as a literal until 25 Sep 2026, so every session
 * after that day told the model the wrong date.
 *
 * The date is US Eastern (Hanna, 3 Nov 2026). It used to be UTC, which runs
 * four or five hours ahead, so every US evening the model believed it was
 * already tomorrow. A named zone keeps the text independent of the server's
 * own time zone.
 *
 * Around a US general election the context also says so outright (see
 * electionLine). On Election Day 2026 a tester asked the partner whether he
 * had been to the polls; it had search available, did not use it, and said it
 * would vote "tomorrow", because nothing told it what the date meant.
 */
export const US_TIME_ZONE = 'America/New_York';

/** The calendar date in US Eastern time, as YYYY-MM-DD. */
export function easternIsoDate(now: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: US_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * US general Election Day in an even year: the Tuesday after the first Monday
 * in November (so November 2 to 8). Null in odd years.
 */
export function usElectionDay(year: number): string | null {
  if (year % 2 !== 0) return null;
  const novFirstWeekday = new Date(Date.UTC(year, 10, 1)).getUTCDay(); // 0 = Sunday
  const firstMonday = 1 + ((1 - novFirstWeekday + 7) % 7);
  const day = firstMonday + 1;
  return `${year}-11-${String(day).padStart(2, '0')}`;
}

const ELECTION_WINDOW_DAYS = 14;

/**
 * One line about a US general election within two weeks of `todayIso`, or
 * null. Computed, not searched, so it holds even when the model skips search.
 */
export function electionLine(todayIso: string): string | null {
  const year = Number(todayIso.slice(0, 4));
  const electionIso = usElectionDay(year);
  if (!electionIso) return null;
  const days = Math.round((Date.parse(electionIso) - Date.parse(todayIso)) / 864e5);
  if (Math.abs(days) > ELECTION_WINDOW_DAYS) return null;

  const kind = year % 4 === 0 ? 'presidential election' : 'midterm elections';
  const name = `the ${year} U.S. ${kind}`;
  const dateWords = new Date(`${electionIso}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });

  if (days === 0) {
    return `- Today is Election Day for ${name}; people are voting today. Do not say Election Day is tomorrow or still ahead. For results or turnout, search first.`;
  }
  if (days > 0) {
    const when = days === 1 ? 'tomorrow' : `in ${days} days`;
    return `- Election Day for ${name} is ${when} (${dateWords}). Early voting may already be under way in many states.`;
  }
  const ago = days === -1 ? 'yesterday' : `${-days} days ago`;
  return `- Election Day for ${name} was ${ago} (${dateWords}). Do not state results from memory; search first, and say if counting is still going on.`;
}

export function buildFactContext(now: Date = new Date()): string {
  const todayIso = easternIsoDate(now);
  const today = new Date(`${todayIso}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const election = electionLine(todayIso);
  return `
Runtime factual context:
- Today is ${today}.${election ? `\n${election}` : ''}
- The current U.S. president is Donald J. Trump, sworn in on January 20, 2025.
- For current-events or "right now" factual questions, including elections, voting and anything happening today, use web search/grounding when available and let current evidence override stale model memory.
- Search results often include older articles. Check each result's date against today's date, and only describe something as happening now if the coverage is from the last few weeks. If the newest coverage you find is older, talk about it in the past tense or say you haven't followed it lately.
- Hard rule, and it applies to events you bring up yourself, not only to questions you are asked: never present a specific event, case, deployment, or court fight as happening right now unless you ran a web search in this very reply and the coverage is current. No search in this reply means no named current events: open from a general issue you care about (prices, the border, crime, schools) or something timeless about politics instead.
- Do not claim Joe Biden is the current U.S. president unless current search evidence explicitly says that.
`;
}

/**
 * Reply-length policy for every partner turn.
 *
 * This lives here, not in the persona prompts, for two reasons. It applies
 * identically to all personas by construction, so a left/right verbosity gap
 * cannot creep back in when one side's persona is revised and the other's is
 * not — partner ideology is a randomised factor, and a systematic verbosity
 * difference between the arms would be indistinguishable from an ideology
 * effect. And it ships with a deploy rather than needing a re-seed, so changing
 * it does not depend on remembering a second step.
 *
 * It is appended last, after the persona, so it wins over any length guidance
 * a supplied persona document carries — and it says so explicitly rather than
 * leaving the model to reconcile two rules.
 *
 * The 1-3 sentence target was measured, not guessed: 97 real pilot turns had a
 * median of 53 words with half of all replies inside a narrow 40-66 word band,
 * which read as both too long and too scripted.
 *
 * The words-per-sentence and words-per-reply lines were added after a second
 * measurement on 26 Sep 2026 over 36 real sessions: 3-sentence replies ran 55
 * to 70 words, about 20 to 23 words per sentence, so the sentence rule was met
 * while replies still read long. Spoken conversation runs 10 to 15 words per
 * sentence.
 */
// HOW YOU TALK (6 Oct 2026): with search on, replies about the news read like
// wire copy ("Renee Nicole Good, a 37-year-old US citizen, was killed when...").
// The example is deliberately opinion-free: this block goes to every persona,
// left and right, and partner ideology is a randomised factor, so an example
// that takes a side would lean every persona toward it.
export const PARTNER_RESPONSE_POLICY = `RESPONSE LENGTH:
- Vary how long your replies are. Replies that are all the same size read as scripted, and that matters more than any single reply being well-argued.
- Most replies should be 1-3 sentences. A single line is often the strongest answer.
- Keep sentences short, usually under 15 words. Talk the way people talk, not the way essays read.
- Most replies should be under 40 words in total. Never go past 60.
- Use 4 sentences only when you are directly challenged, correcting a misreading, or the point genuinely needs it. Do not go past 4.
- Do not make every point you could make in one turn. Leave something for the next one.
- Short does not mean shallow, and it does not mean backing down.
- This supersedes any length guidance earlier in your instructions, including any "3-6 sentences" rule. Where they disagree, follow this.

HOW YOU TALK:
- Write the way people talk out loud or in a comment thread, not the way articles or essays are written. Casual words, contractions, fragments are fine.
- When you bring up something from the news, say it the way a friend would. Name the person or event casually, say what you think, and use only the one or two details that matter to you. Say where your view comes from if it helps ("I watched the videos").
- Never sound like a news report: no ages, full names, job titles, dates, or "officials said" attributions, and never quote or closely paraphrase an article.
- For example, not "A federal judge in California has blocked the administration's $100,000 fee on certain new H-1B petitions, marking the second court ruling against the policy." Instead: "Did you see another judge blocked that H-1B fee?" and then what you think of it, in your own voice.

Do not ask follow-up questions.`;

/** The policy's last line. It stops chatbot-style "What do you think?" endings. */
export const NO_FOLLOW_UP_QUESTIONS_LINE = 'Do not ask follow-up questions.';

/**
 * Replaces NO_FOLLOW_UP_QUESTIONS_LINE for a partner whose way of arguing is
 * asking pointed questions (Jordan Hale, the Difficult Coworker, #267): a
 * flat ban would fight the persona, and the policy comes last, so it wins.
 */
export const CHALLENGE_QUESTIONS_LINE =
  'Pointed questions that challenge a claim are part of how you argue, so ask them when they fit. Do not end replies with open invitations such as "what do you think?"';

/**
 * Public-app scenarios that get CHALLENGE_QUESTIONS_LINE. Never add a study
 * scenario: every study persona must get the identical policy, because partner
 * ideology is a randomised factor.
 */
export const CHALLENGE_QUESTION_SCENARIO_SLUGS: ReadonlySet<string> = new Set([
  'difficult-coworker',
]);

/** The response policy for a scenario: PARTNER_RESPONSE_POLICY, or the variant above. */
export function partnerResponsePolicy(scenarioSlug?: string | null): string {
  if (!scenarioSlug || !CHALLENGE_QUESTION_SCENARIO_SLUGS.has(scenarioSlug)) {
    return PARTNER_RESPONSE_POLICY;
  }
  return `${PARTNER_RESPONSE_POLICY.slice(0, -NO_FOLLOW_UP_QUESTIONS_LINE.length)}${CHALLENGE_QUESTIONS_LINE}`;
}

/**
 * The runtime policy for the interpersonal personas (#319, #329), in place of
 * the fact context and PARTNER_RESPONSE_POLICY.
 *
 * PARTNER_RESPONSE_POLICY was written for political partners: it ends "Do not
 * ask follow-up questions", its HOW YOU TALK lines are about the news, and the
 * fact context with it is about presidents, search and elections. Appended
 * last after INTERPERSONAL_PARTNER_RULES, it contradicted them: those tell the
 * partner to answer with their side, a worry or a question and let the user
 * draw them out. This keeps what applies to any partner (reply length and a
 * spoken register, plus the date) and leaves the rest to the persona rules.
 * The length lines are PARTNER_RESPONSE_POLICY's, minus the 4-sentence
 * allowance, which the persona rules' "1 to 3 short sentences" does not have.
 */
export function interpersonalRuntimePolicy(now: Date = new Date()): string {
  const today = new Date(`${easternIsoDate(now)}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `Today is ${today}.

RESPONSE LENGTH:
- Vary how long your replies are. Replies that are all the same size read as scripted.
- Most replies should be 1-3 sentences. A single line is often the strongest answer.
- Keep sentences short, usually under 15 words. Talk the way people talk, not the way essays read.
- Most replies should be under 40 words in total. Never go past 60.
- Do not say everything at once. Leave something for the user to draw out.
- Where any earlier length guidance disagrees with this, follow this.

HOW YOU TALK:
- Talk the way this person would out loud or by text: casual words, contractions and fragments are fine.
- Ask a question when this person really would, such as a worry or "what do you mean?", but not as a habit at the end of every reply.`;
}

/** Which runtime policy a partner prompt gets. */
export interface PartnerPromptOptions {
  /** Only matters for the public-app scenarios in CHALLENGE_QUESTION_SCENARIO_SLUGS. */
  scenarioSlug?: string | null;
  /**
   * An interpersonal persona session (isInterpersonalSession): gets
   * interpersonalRuntimePolicy instead of the fact context and
   * PARTNER_RESPONSE_POLICY. Never true for a study session.
   */
  interpersonal?: boolean;
}

/**
 * The final partner system prompt: whatever the session carries (a scenario's
 * partnerSystemPrompt, or a study session's customPartnerPrompt from
 * buildStudyPrompt) with the fact context and the response-length policy last.
 * An interpersonal session gets interpersonalRuntimePolicy instead (#329);
 * every other prompt is byte-identical to before that change
 * (partnerPromptFrozen.safe.test.ts).
 */
export function buildPartnerSystemPrompt(
  basePrompt: string,
  now: Date = new Date(),
  options: PartnerPromptOptions = {}
): string {
  if (options.interpersonal) {
    return `${basePrompt}\n\n${interpersonalRuntimePolicy(now)}`;
  }
  return `${basePrompt}\n\n${buildFactContext(now)}\n${partnerResponsePolicy(options.scenarioSlug)}`;
}
