/**
 * A message the server did not keep (B32/B40, B41).
 *
 * The user's text is shown at once, before the server confirms it. When the
 * server then refuses it (it was still finishing the last reply, so it answered
 * RATE_LIMITED) or the safety layer pauses it, the server stores nothing, so
 * the bubble must go too: otherwise the text sits on screen unanswered and is
 * missing from the transcript.
 */

interface ChatMessage {
  id: string | number;
  role: string;
  isOptimistic?: boolean;
}

/**
 * Drop the unconfirmed user message with this id, or, without a match, the
 * last unconfirmed user message.
 */
export function removeOptimisticUserMessage<T extends ChatMessage>(
  messages: readonly T[],
  id?: string | number | null
): T[] {
  const isCandidate = (m: T) => m.role === 'user' && m.isOptimistic === true;
  let index = -1;
  if (id !== undefined && id !== null) {
    index = messages.findIndex((m) => isCandidate(m) && String(m.id) === String(id));
  }
  if (index === -1) {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (isCandidate(messages[i])) {
        index = i;
        break;
      }
    }
  }
  if (index === -1) return [...messages];
  return [...messages.slice(0, index), ...messages.slice(index + 1)];
}

/**
 * The short notice shown under the reply box when the server refused a
 * message, or null when the error is not that kind of refusal.
 */
export function bounceNotice(code: string, message: string): string | null {
  if (code !== 'RATE_LIMITED') return null;
  if (/too long/i.test(message)) return 'That message is too long. Please shorten it.';
  return 'Still finishing the last reply — try again in a moment.';
}
