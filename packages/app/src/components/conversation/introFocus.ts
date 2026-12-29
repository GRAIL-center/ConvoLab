export interface IntroFocusInput {
  isStudySession: boolean;
  partnerOpens: boolean;
  historyLoaded: boolean;
  hasPartnerOpener: boolean;
  hasParticipantMessage: boolean;
  hasIntro: boolean;
  dismissed: boolean;
}

export type IntroFocusHoldInput = Pick<
  IntroFocusInput,
  'isStudySession' | 'partnerOpens' | 'historyLoaded' | 'hasParticipantMessage' | 'dismissed'
> & {
  /** The socket is connecting or open. False once it has failed or dropped. */
  socketAlive: boolean;
};

/** Partner-opens study sessions, once the fixed opener and persona intro are both on screen. */
export function shouldShowIntroFocus(input: IntroFocusInput): boolean {
  return (
    input.isStudySession &&
    input.partnerOpens &&
    input.historyLoaded &&
    input.hasPartnerOpener &&
    input.hasIntro &&
    !input.hasParticipantMessage &&
    !input.dismissed
  );
}

/**
 * The opener arrives in a later socket frame than the scenario. Hold the
 * connecting screen through that gap so the unfocused intro does not flash.
 * Never once the socket has failed or dropped: the page must then reach its
 * error and reconnect screens, not sit on "Connecting..." forever.
 */
export function shouldHoldForPartnerOpener(input: IntroFocusHoldInput): boolean {
  return (
    input.socketAlive &&
    input.isStudySession &&
    input.partnerOpens &&
    !input.historyLoaded &&
    !input.hasParticipantMessage &&
    !input.dismissed
  );
}

const STORAGE_PREFIX = 'convolab.introFocus.dismissed.';

export function introFocusStorageKey(sessionId: string): string {
  return `${STORAGE_PREFIX}${sessionId}`;
}

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

function canUseStorage(storage: ReadableStorage | WritableStorage | undefined): boolean {
  return typeof storage !== 'undefined' && storage !== null;
}

export function isIntroFocusDismissed(sessionId: string, storage?: ReadableStorage): boolean {
  const store = storage ?? (typeof sessionStorage === 'undefined' ? undefined : sessionStorage);
  if (!canUseStorage(store)) return false;
  try {
    return store?.getItem(introFocusStorageKey(sessionId)) === '1';
  } catch {
    return false;
  }
}

export function dismissIntroFocus(sessionId: string, storage?: WritableStorage): void {
  const store = storage ?? (typeof sessionStorage === 'undefined' ? undefined : sessionStorage);
  if (!canUseStorage(store)) return;
  try {
    store?.setItem(introFocusStorageKey(sessionId), '1');
  } catch {
    // Private mode / quota — treat as dismissed in-session only.
  }
}
