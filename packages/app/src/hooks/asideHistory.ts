/**
 * Merge coach side messages from the server's history into the ones on screen.
 *
 * After a reconnect the server resends everything after the last message id
 * the app reported. A side answer does not move that id, so the question and
 * answer the user has already read come back, and appending them showed the
 * coach's answer twice (B50, #345). A stored message is skipped when it is
 * already on screen: same id, or same thread, speaker and text (the question
 * carries a client-made id until a reload, so ids alone cannot match it).
 */
interface AsideLike {
  id: string | number;
  role: string;
  content: string;
  threadId: string;
  isStreaming?: boolean;
}

export function mergeAsideHistory<T extends AsideLike>(
  onScreen: readonly T[],
  fromServer: readonly T[]
): T[] {
  if (fromServer.length === 0) return [...onScreen];
  // A stored coach answer replaces a half-streamed one for the same thread:
  // the connection that was streaming it is gone.
  const answeredThreads = new Set(
    fromServer.filter((m) => m.role === 'coach' && m.threadId).map((m) => m.threadId)
  );
  const merged = onScreen.filter(
    (m) => !(m.isStreaming && m.role === 'coach' && answeredThreads.has(m.threadId))
  );
  const sameText = (a: AsideLike, b: AsideLike) =>
    a.role === b.role && a.threadId === b.threadId && a.content.trim() === b.content.trim();
  for (const incoming of fromServer) {
    const shown = merged.some(
      (m) =>
        String(m.id) === String(incoming.id) || (incoming.threadId !== '' && sameText(m, incoming))
    );
    if (!shown) merged.push(incoming);
  }
  return merged;
}
