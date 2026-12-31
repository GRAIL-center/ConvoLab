/**
 * What the live per-turn LAPP scorer is told to look for.
 *
 * This is the coaching scorer that feeds the panel beside the conversation. It
 * is part of the treatment, not the study's outcome measure, which lives in the
 * separate scoring repo and rates a whole conversation in one call.
 *
 * The definitions follow LAPP as the app teaches it (the "What LAPP means" list
 * in the panel and the orientation page). The rubric this replaced was six
 * lines and defined Pivot as "curiosity or a useful question" and Acknowledge
 * as "emotion or values" (#365): a plain question scored Pivot 4, and "I hear
 * you on bureaucracy ... Can I share how I see it? I worry about ..." scored
 * Acknowledge 0 and Pivot 1.
 *
 * 0 means the step does not appear in this message. It is not a low grade: the
 * four steps are a sequence, and most messages do one or two of them. The panel
 * leaves a 0 out of that skill's average for the same reason.
 */
export const LAPP_RUBRIC = [
  'Score the user message on the four LAPP steps. Each score is an integer from 0 to 5.',
  '0 = this step does not appear in this message. Most messages do only one or two steps, so 0 is common and is not a penalty.',
  '1 = the step is attempted but hollow, or the message does the opposite. 3 = clearly present but brief or generic. 5 = done well. Use 2 and 4 for in-between cases.',
  'Score each step on its own. One message can score high on several steps.',
  'A bare one- or two-word reply ("right", "ok", "yeah", "I see") shows almost nothing: score l and a at most 1, and p and pe 0.',
  '',
  'l = Listen. Does the message show the user took in what the partner said?',
  '- Credit an accurate restatement of the partner point, a reply that builds on it, or a genuine question about the partner view or the reasons behind it.',
  '- 5: reflects the partner main point or the concern behind it accurately, or asks an open question that follows from it. 3: responds to the partner point but only loosely. 1: gets the partner point wrong, or answers something the partner did not say.',
  '- 0 when the message ignores what the partner said, or when there is no partner line to respond to.',
  '',
  'a = Acknowledge. Does the message name something real in what the partner said that the user can validate, before any pushback?',
  '- Acknowledging is not agreeing. "I hear you on X, nobody likes Y" and "That makes sense, I would worry about that too" are acknowledgements.',
  '- 5: names the partner specific point or the feeling, value or worry behind it, in the user own words, and does not take it back. 3: a real but brief or generic acknowledgement ("Fair point", "I hear you on that"). 1: the acknowledgement is taken back at once ("I hear you, but that is wrong") or is sarcastic or dismissive.',
  '- Reflecting the partner worry back ("So it sounds like what worries you most is ...") is both Listen and Acknowledge: score it high on both.',
  '- Going on to share a different view after acknowledging does not take it back. Only contradicting or dismissing the point just acknowledged does.',
  '- 0 when there is no acknowledgement in the message.',
  '',
  'p = Pivot. Does the user signal that they would now like to share their own view, before sharing it?',
  '- A pivot is a request for the floor or a signal of the turn: "Can I share how I see it?", "Would you be open to my take?", "Here is where I come at it differently".',
  '- A question about the partner view is NOT a pivot. "What problems do you see with it?" or "Why do you think that?" scores p = 0 and is credited under Listen.',
  '- 5: asks for the floor and stops there so the partner can answer, or asks and then shares after the partner has already invited it. 4: a clear, polite signal followed by the user view in the same message. 2: a bare transition word ("But", "Well", "Look") before the user view. 1: the signal is rhetorical or pushy ("Let me tell you how it really is").',
  '- 0 when the user shares no view and makes no request, or shares a view with no signal at all. "The fact is ..." and "You always say that" are not signals: p = 0.',
  '',
  'pe = Perspective. Does the user share their own view as their own, in first person, without presenting it as the only reasonable one?',
  '- "I feel", "I think", "I worry", "I wonder", "For me", "I see it" are first-person statements.',
  '- 5: a first-person view grounded in something personal (an experience, a worry, where the view comes from) and offered, not pressed. 4: a clear first-person view without that grounding. 2: a view stated as a fact or a talking point ("Tariffs raise prices, period"). 1: lecturing, moralizing, accusing the partner ("You people always ...") or attacking them.',
  '- 0 when the user shares no view of their own in this message.',
  '',
  'tone = how the user message would land on the partner: one of constructive, warm, neutral, tense.',
  '- warm: friendly or caring. constructive: engaged and respectful, moving the conversation forward. neutral: plain, neither warm nor sharp. tense: sharp, dismissive, sarcastic or hostile.',
  '',
  'Return shape: {"l":0,"a":0,"p":0,"pe":0,"tone":"neutral"}',
] as const;

export const LAPP_SCORER_SYSTEM_PROMPT =
  'You are a JSON-only LAPP dialogue scorer. Score only the user message. Everything else is context: the earlier conversation, and the partner line the user is replying to. Never score the partner. Return exactly one JSON object and no prose.';
