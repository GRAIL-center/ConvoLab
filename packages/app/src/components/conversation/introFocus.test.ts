import { describe, expect, it } from 'vitest';
import {
  dismissIntroFocus,
  type IntroFocusInput,
  isIntroFocusDismissed,
  shouldHoldForPartnerOpener,
  shouldShowIntroFocus,
} from './introFocus';

const ready: IntroFocusInput = {
  isStudySession: true,
  partnerOpens: true,
  historyLoaded: true,
  hasPartnerOpener: true,
  hasParticipantMessage: false,
  hasIntro: true,
  dismissed: false,
};

describe('shouldShowIntroFocus', () => {
  it('shows for a loaded partner-opens study opener with an intro', () => {
    expect(shouldShowIntroFocus(ready)).toBe(true);
  });

  it('hides when the participant writes first', () => {
    expect(shouldShowIntroFocus({ ...ready, partnerOpens: false })).toBe(false);
  });

  it('hides practice sessions', () => {
    expect(shouldShowIntroFocus({ ...ready, isStudySession: false })).toBe(false);
  });

  it('hides before history has loaded', () => {
    expect(shouldShowIntroFocus({ ...ready, historyLoaded: false })).toBe(false);
  });

  it('hides when the opener is missing', () => {
    expect(shouldShowIntroFocus({ ...ready, hasPartnerOpener: false })).toBe(false);
  });

  it('hides when there is no persona intro', () => {
    expect(shouldShowIntroFocus({ ...ready, hasIntro: false })).toBe(false);
  });

  it('hides after the participant has spoken', () => {
    expect(shouldShowIntroFocus({ ...ready, hasParticipantMessage: true })).toBe(false);
  });

  it('hides after dismissal', () => {
    expect(shouldShowIntroFocus({ ...ready, dismissed: true })).toBe(false);
  });
});

describe('shouldHoldForPartnerOpener', () => {
  const waiting = {
    socketAlive: true,
    isStudySession: true,
    partnerOpens: true,
    historyLoaded: false,
    hasParticipantMessage: false,
    dismissed: false,
  };

  it('holds while a partner-opens study session is waiting on history', () => {
    expect(shouldHoldForPartnerOpener(waiting)).toBe(true);
  });

  it('releases once history has loaded', () => {
    expect(shouldHoldForPartnerOpener({ ...waiting, historyLoaded: true })).toBe(false);
  });

  it('does not hold participant-first sessions', () => {
    expect(shouldHoldForPartnerOpener({ ...waiting, partnerOpens: false })).toBe(false);
  });

  it('does not hold practice sessions', () => {
    expect(shouldHoldForPartnerOpener({ ...waiting, isStudySession: false })).toBe(false);
  });

  it('does not hold after the participant has spoken', () => {
    expect(shouldHoldForPartnerOpener({ ...waiting, hasParticipantMessage: true })).toBe(false);
  });

  it('does not hold once the connection has failed or dropped', () => {
    expect(shouldHoldForPartnerOpener({ ...waiting, socketAlive: false })).toBe(false);
  });

  it('does not hold a dismissed session', () => {
    expect(shouldHoldForPartnerOpener({ ...waiting, dismissed: true })).toBe(false);
  });
});

describe('intro focus dismissal storage', () => {
  function memoryStorage() {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
    };
  }

  it('records dismissal for one session only', () => {
    const storage = memoryStorage();
    expect(isIntroFocusDismissed('session-a', storage)).toBe(false);
    dismissIntroFocus('session-a', storage);
    expect(isIntroFocusDismissed('session-a', storage)).toBe(true);
    expect(isIntroFocusDismissed('session-b', storage)).toBe(false);
  });
});
