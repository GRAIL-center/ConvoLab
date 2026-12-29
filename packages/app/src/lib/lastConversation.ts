/**
 * The practice conversation this device was last in, so the start page can
 * offer a way back (B53). Guests have no "Your sessions" page: before this,
 * Back from a conversation left them on the start page with the conversation
 * unreachable.
 *
 * Only the session id and the partner's display name are kept, on this device.
 * Whether the person may still open the session is the server's decision; a
 * session it refuses is forgotten here (see Conversation.tsx).
 */

const STORAGE_KEY = 'convolab.lastConversation';

export interface LastConversation {
  sessionId: string;
  partnerName: string;
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): KeyValueStorage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function rememberLastConversation(
  conversation: LastConversation,
  storage: KeyValueStorage | undefined = defaultStorage()
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(conversation));
  } catch {
    // Storage full or blocked: there is simply no way back offered.
  }
}

export function readLastConversation(
  storage: KeyValueStorage | undefined = defaultStorage()
): LastConversation | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { sessionId, partnerName } = parsed as Record<string, unknown>;
    if (typeof sessionId !== 'string' || !sessionId) return null;
    return { sessionId, partnerName: typeof partnerName === 'string' ? partnerName : '' };
  } catch {
    return null;
  }
}

export function forgetLastConversation(
  storage: KeyValueStorage | undefined = defaultStorage()
): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to forget.
  }
}
