import { useMutation } from '@tanstack/react-query';
import {
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTRPC } from '../api/trpc';
import { CoachPanel } from '../components/conversation/CoachPanel';
import { focusOpenedDialog } from '../components/conversation/dialogFocus';
import { IntroFocusCallout } from '../components/conversation/IntroFocusCallout';
import {
  dismissIntroFocus,
  isIntroFocusDismissed,
  shouldHoldForPartnerOpener,
  shouldShowIntroFocus,
} from '../components/conversation/introFocus';
import { keepFocusOnPress } from '../components/conversation/keepFocusOnPress';
import { LappMetricsPanel } from '../components/conversation/LappMetricsPanel';
import { MessageList } from '../components/conversation/MessageList';
import { MobileMessageInput } from '../components/conversation/MobileMessageInput';
import { MobileSheet } from '../components/conversation/MobileSheet';
import { mainThreadScrollKey, scrollPaneToEnd } from '../components/conversation/messagePaneScroll';
import { ConversationTour } from '../components/conversation/tour/ConversationTour';
import { FeedbackButton } from '../components/FeedbackButton';
import { PersonaSetup } from '../components/interpersonal/PersonaSetup';
import { type SafetyCategory, SupportScreen } from '../components/interpersonal/SupportScreen';
import { ThemeToggle } from '../components/ThemeToggle';
import { useConversationSocket } from '../hooks/useConversationSocket';
import { useKeyboardViewportHeight } from '../hooks/useKeyboardViewportHeight';
import { headerSubtitle } from '../lib/headerSubtitle';
import { forgetLastConversation, rememberLastConversation } from '../lib/lastConversation';
import { getShortName } from './partnerShortName';
import { placeholderCopy } from './practice/placeholderCopy';

// Inline SVG Icons
const ArrowLeftIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={1.5}
    stroke="currentColor"
    className="w-5 h-5"
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
  </svg>
);

const SendIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={1.5}
    stroke="currentColor"
    className="w-5 h-5"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5"
    />
  </svg>
);

const MetricsIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-5 h-5"
    aria-hidden="true"
  >
    <path d="M4 20V10" />
    <path d="M10 20V4" />
    <path d="M16 20v-6" />
    <path d="M22 20H2" />
  </svg>
);

function FullScreenMessage({
  title,
  titleColor = 'text-[#1A1A1A] dark:text-[#EBEBEB]',
  message,
  action,
}: {
  title?: string;
  titleColor?: string;
  message?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex h-dvh items-center justify-center bg-[#F8F8F8] dark:bg-[#1A1A1A]">
      <div className="text-center">
        {title && <h1 className={`text-2xl font-bold ${titleColor}`}>{title}</h1>}
        {message && <div className="mt-2 text-[#6B6B6B] dark:text-[#A0A0A0]">{message}</div>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}

// Opening suggestions for the non-study practice app. Deliberately NOT shown in
// study sessions: an experimenter-supplied opener would shape the participant's
// first turn, which is a scored turn, and would land in both arms unequally.
// Kept topic-agnostic so they read sensibly for any partisan scenario.
// Regular-app starter chips only (study sessions never show them, see
// the isStudySession guard where they render). They have to OPEN a
// conversation, so each is a question a person could ask in the first ten
// seconds, about any topic. Hanna, 2 Oct 2026.
// One source for Hanna's contact address: the same one the About section shows.
const STUDY_CONTACT_EMAIL = placeholderCopy.contactEmail;

const OPENING_PROMPTS = [
  'What are your thoughts on the current administration?',
  'What political issue worries you most these days?',
  'Has anything in the news lately really gotten under your skin?',
];

export function Conversation() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  if (!sessionId) {
    return (
      <FullScreenMessage
        title="Invalid Session"
        titleColor="text-[#991B1B] dark:text-[#FCA5A5]"
        message="The session ID is not valid."
        action={
          <button
            type="button"
            onClick={() => navigate('/')}
            className="rounded-xl px-5 py-2.5 text-sm font-medium
                       bg-[rgba(212,232,229,0.6)] dark:bg-[rgba(212,232,229,0.15)]
                       text-[#1A1A1A] dark:text-[#EBEBEB]
                       hover:bg-[rgba(212,232,229,0.8)] transition-colors"
          >
            Go Home
          </button>
        }
      />
    );
  }

  return <ConversationContent sessionId={sessionId} />;
}

function ConversationContent({ sessionId }: { sessionId: string }) {
  const navigate = useNavigate();
  const trpc = useTRPC();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const coachInputRef = useRef<HTMLTextAreaElement>(null);
  // The rail panel is still mounted (display:none) at narrow widths, so the
  // coach tab's copy needs its own ref. Sharing one would point the quick-prompt
  // focus at whichever textarea mounted last, which is the invisible one.
  const mobileCoachInputRef = useRef<HTMLTextAreaElement>(null);
  // The message pane is the only thing that scrolls to the newest message:
  // scrollIntoView also panned the iPhone web view and hid the reply box (B36).
  const messagePaneRef = useRef<HTMLDivElement>(null);
  const safetyDialogRef = useRef<HTMLDivElement>(null);
  const [partnerDraft, setPartnerDraft] = useState('');
  const [mobilePrefill, setMobilePrefill] = useState<{ text: string; key: number }>();
  const [coachDraft, setCoachDraft] = useState('');
  const [hasActivatedRails, setHasActivatedRails] = useState(false);
  const [tourKeepsRails, setTourKeepsRails] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [fallbackSurveyUrl, setFallbackSurveyUrl] = useState<string | null>(null);
  const [isPostSurveyMissing, setIsPostSurveyMissing] = useState(false);
  // Below lg the coach rail is gone, so the main pane switches between the
  // partner conversation and the coach via tabs.
  const [mobileView, setMobileView] = useState<'partner' | 'coach'>('partner');
  const [isMetricsSheetOpen, setIsMetricsSheetOpen] = useState(false);
  const [seenCoachCount, setSeenCoachCount] = useState(0);
  const [introFocusDismissed, setIntroFocusDismissed] = useState(() =>
    isIntroFocusDismissed(sessionId)
  );
  const keyboardViewportHeight = useKeyboardViewportHeight();

  const {
    status,
    scenario,
    study,
    historyLoaded,
    messages,
    sendMessage,
    isStreaming,
    quota,
    error,
    lappScores,
    safetyPause,
    dismissSafetyPause,
    replayLastMoment,
    replayedAttempt,
    replayPending,
    bouncedMessage,
    sendSetup,
    isSettingUp,
    setupNotice,
    asideMessages,
    isAsideStreaming,
    startAside,
  } = useConversationSocket(sessionId);

  const finishMutation = useMutation({
    ...trpc.study.finish.mutationOptions(),
    onSuccess: (data) => {
      setIsRedirecting(true);
      if (data.postSurveyUrl) {
        setFallbackSurveyUrl(data.postSurveyUrl);
        window.location.assign(data.postSurveyUrl);
      } else {
        setIsPostSurveyMissing(true);
      }
    },
  });

  // The keyboard opening shrinks the message pane from the bottom, which would
  // hide the latest reply behind it. Keep the end of the thread in view while
  // typing.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const keepEndInView = () => {
      if (document.activeElement instanceof HTMLTextAreaElement) {
        scrollPaneToEnd(messagePaneRef.current);
      }
    };
    vv.addEventListener('resize', keepEndInView);
    return () => vv.removeEventListener('resize', keepEndInView);
  }, []);

  // The conversation clock is anchored server-side (see resolveStudyElapsedSeconds
  // in the API). We resume from the elapsed seconds the server reports and add our
  // own delta since connect, so refreshing the page no longer hands the participant
  // a fresh 8 minutes, and a wrong device clock cannot shift the countdown.
  useEffect(() => {
    if (!study) return;
    const baseSeconds = study.elapsedSecondsAtConnect ?? 0;
    const connectedAt = Date.now();
    const tick = () => {
      setElapsedSeconds(baseSeconds + Math.floor((Date.now() - connectedAt) / 1000));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [study]);

  useEffect(() => {
    if (!study || isRedirecting || finishMutation.isPending) return;
    if (elapsedSeconds >= study.hardStopSeconds && !isStreaming) {
      finishMutation.mutate({ sessionId, endType: 'hard_stop' });
    }
  }, [elapsedSeconds, finishMutation, isRedirecting, isStreaming, sessionId, study]);

  const activateRails = (value: string) => {
    if (!hasActivatedRails && value.trim().length > 0) {
      setHasActivatedRails(true);
    }
  };

  const handlePartnerDraftChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    setPartnerDraft(value);
    activateRails(value);
  };

  const handleSendPartner = () => {
    const content = partnerDraft.trim();
    if (!content || isInputDisabled) return;
    activateRails(content);
    sendMessage(content);
    setPartnerDraft('');
  };

  const handleSendCoach = () => {
    const content = coachDraft.trim();
    if (!content || isAsideStreaming || !coachEnabled) return;
    startAside(content);
    setCoachDraft('');
  };

  // Narrow-screen quick prompts send immediately (mobile audit, issue #135):
  // on a phone the filled input sits below the chips and the extra tap is
  // easy to miss. Desktop keeps fill-then-edit.
  const sendCoachPrompt = (prompt: string) => {
    if (isAsideStreaming || !coachEnabled) return;
    startAside(prompt);
    setCoachDraft('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendPartner();
    }
  };

  const handleCoachKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendCoach();
    }
  };

  const mainMessages = messages.filter((m) => m.role !== 'coach');
  const coachMessages = messages.filter((m) => m.role === 'coach');
  // "The participant has started" is no longer "there are messages": in the
  // partner-opens variant the transcript already holds the partner's opener
  // when the page loads. The rails and the scene-setting card key on the
  // participant's own first message, so a lone opener does not make the page
  // behave as though the conversation is under way.
  const hasParticipantMessage = mainMessages.some((m) => m.role === 'user');
  // Replay a moment (interpersonal personas, #319): once the partner has
  // answered, the user can set that exchange aside and try it again.
  const lastMain = mainMessages.at(-1);
  const canReplay =
    scenario?.interpersonal === true &&
    hasParticipantMessage &&
    !isStreaming &&
    !replayPending &&
    status === 'connected' &&
    lastMain?.role === 'partner' &&
    !lastMain.isStreaming &&
    !!lastMain.content;
  const railsVisible = hasActivatedRails || hasParticipantMessage || tourKeepsRails;
  // The composer floats in the middle of an empty pane and docks to the bottom
  // once there is something to read above it. A partner opener is something to
  // read, so it docks then even though the rails are still closed.
  const composerDocked = railsVisible || mainMessages.length > 0;
  const shortName = scenario?.partnerName || getShortName(scenario);
  const isQuotaExhausted = quota?.exhausted === true;
  const coachEnabled = study?.coachEnabled !== false;
  // Everything the coach has said: unprompted insights plus its answers to
  // asides. The participant's own questions are not news to them.
  const coachItemCount =
    coachMessages.length + asideMessages.filter((m) => m.role === 'coach').length;
  const unreadCoachCount = Math.max(0, coachItemCount - seenCoachCount);
  const isStudySession = study?.source === 'qualtrics_prolific';
  const subtitle = headerSubtitle(scenario?.name, shortName, isStudySession);
  const partnerOpener = mainMessages.find(
    (message) => message.role === 'partner' && message.content.trim().length > 0
  );
  const introFocusState = {
    isStudySession,
    partnerOpens: study?.partnerOpens === true,
    historyLoaded,
    hasParticipantMessage,
    dismissed: introFocusDismissed,
  };
  const awaitingSocket = status === 'connecting' || status === 'connected';
  const holdForPartnerOpener = shouldHoldForPartnerOpener({
    ...introFocusState,
    socketAlive: awaitingSocket,
  });
  const showIntroFocus = shouldShowIntroFocus({
    ...introFocusState,
    hasPartnerOpener: Boolean(partnerOpener),
    hasIntro: Boolean(scenario?.intro),
  });
  const leaveIntroFocus = () => {
    dismissIntroFocus(sessionId);
    setIntroFocusDismissed(true);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  // The start page offers a way back into this conversation (B53). Study
  // sessions are one-off and never return to the start page.
  useEffect(() => {
    if (!sessionId || !scenario || isStudySession) return;
    rememberLastConversation({ sessionId, partnerName: shortName });
  }, [sessionId, scenario, isStudySession, shortName]);
  // The server turned the session away (gone, or not this person's): stop
  // offering it. A dropped connection is not that, and keeps the way back.
  useEffect(() => {
    if (error?.code === 'CONNECTION_CLOSED') forgetLastConversation();
  }, [error]);
  const starterPrompts = scenario?.openingPrompts?.length
    ? scenario.openingPrompts
    : OPENING_PROMPTS;
  const participantTurnCount = mainMessages.filter((m) => m.role === 'user').length;
  const canFinishStudy = !study || participantTurnCount >= study.minParticipantTurns;
  // The soft cap used to be a countdown to the end. It now marks the point where
  // the participant may leave if they want to; the hard stop is the only limit
  // that actually ends the conversation, so that is what we warn ahead of.
  const pastSoftCap = !!study && elapsedSeconds >= study.softCapSeconds;
  const hardStopped = !!study && elapsedSeconds >= study.hardStopSeconds;
  const showWrapSoon =
    !!study && !hardStopped && elapsedSeconds >= Math.max(0, study.hardStopSeconds - 90);
  // Both are required (Hanna, 24 Nov 2026): six replies alone can take under
  // three minutes when the replies are short, and the pilot wants at least
  // eight minutes in the conversation.
  const studyFinishUnlocked = canFinishStudy && pastSoftCap;
  const showCanFinishNotice = studyFinishUnlocked && !showWrapSoon && !hardStopped;

  // isAsideStreaming is part of this: while the coach answers a private
  // question the server holds a single processing lock and rejects a spoken
  // message with a recoverable error the UI does not show, so before this a
  // message sent in that window appeared on screen, got no reply, and was
  // missing from the transcript while still counting toward the unlock
  // (14 Oct audit, finding 3).
  // Interpersonal personas (#319): "Before you start" comes before the first turn.
  const needsSetup = scenario?.interpersonal === true && scenario.setup?.done === false;
  // Two kinds of "can't send" (B38). Locked: the conversation cannot take a
  // reply at all, so the box is disabled. Busy: a reply (or a replay) is on
  // its way, so sending waits, but the box stays enabled and read-only so a
  // phone keeps its focus and keyboard. A replay in flight holds the server's
  // processing lock, so it counts as busy too (B40).
  const isInputLocked = isQuotaExhausted || hardStopped || needsSetup;
  const isInputBusy = isStreaming || isAsideStreaming || replayPending;
  const isInputDisabled = isInputLocked || isInputBusy;

  // Scroll the pane to the newest message when the conversation with the
  // partner changes, not on every coach delta (B36). Coming back from the
  // coach tab counts too: the hidden pane could not scroll.
  const mainScrollKey = mainThreadScrollKey(mainMessages);
  // Whether the reader is at the end of the thread, so content that grows
  // later (tone labels, web fonts, a reloaded history) keeps them there.
  const stickToEndRef = useRef(true);
  const prevScrollKeyRef = useRef('0');
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key and the tab trigger the scroll
  useEffect(() => {
    stickToEndRef.current = true;
    // The first load of a thread jumps; later turns glide.
    const firstLoad = prevScrollKeyRef.current === '0';
    prevScrollKeyRef.current = mainScrollKey;
    scrollPaneToEnd(messagePaneRef.current, isStreaming || firstLoad ? 'auto' : 'smooth');
  }, [mainScrollKey, mobileView]);

  // The thread can grow after it was scrolled to the end: a tone label lands
  // on the last message, fonts finish loading. Those changes are not new
  // turns, so the effect above does not run; without this the newest reply
  // ended up behind the floating reply box on wide screens. Only the pane
  // scrolls, never the page (B36).
  const paneHasThread = !needsSetup && mainMessages.length > 0;
  useEffect(() => {
    const pane = messagePaneRef.current;
    if (!pane || !paneHasThread || typeof ResizeObserver === 'undefined') return;
    const onScroll = () => {
      stickToEndRef.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 120;
    };
    const observer = new ResizeObserver(() => {
      if (stickToEndRef.current) scrollPaneToEnd(pane);
    });
    for (const child of Array.from(pane.children)) observer.observe(child);
    pane.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      pane.removeEventListener('scroll', onScroll);
    };
  }, [paneHasThread]);

  // A message the server refused before storing it comes back to the reply
  // box, with a short notice (B32/B40). Anything typed since stays after it.
  useEffect(() => {
    if (!bouncedMessage) return;
    setPartnerDraft((prev) =>
      prev.trim() ? `${bouncedMessage.text}\n${prev}` : bouncedMessage.text
    );
    setMobilePrefill({ text: bouncedMessage.text, key: bouncedMessage.key });
  }, [bouncedMessage]);

  // The support screen (B43): close the keyboard, move focus into it, and
  // close the progress sheet so nothing else is open behind it.
  useEffect(() => {
    if (!safetyPause) return;
    setIsMetricsSheetOpen(false);
    focusOpenedDialog(safetyDialogRef.current, document.activeElement as HTMLElement | null);
  }, [safetyPause]);
  const behindDialog = !!safetyPause;

  // While the coach tab is showing the participant is looking at the thread,
  // so new coach output arriving is already read.
  useEffect(() => {
    if (mobileView === 'coach') setSeenCoachCount(coachItemCount);
  }, [mobileView, coachItemCount]);

  // The rails come back at lg (coach) and xl (metrics). A coach tab or sheet
  // left open past that point would show the same panel twice on one screen.
  useEffect(() => {
    const coachRail = window.matchMedia('(min-width: 1024px)');
    const metricsRail = window.matchMedia('(min-width: 1280px)');
    const sync = () => {
      if (coachRail.matches) setMobileView('partner');
      if (metricsRail.matches) setIsMetricsSheetOpen(false);
    };
    sync();
    coachRail.addEventListener('change', sync);
    metricsRail.addEventListener('change', sync);
    return () => {
      coachRail.removeEventListener('change', sync);
      metricsRail.removeEventListener('change', sync);
    };
  }, []);

  const handleFinish = (
    endType: 'participant_finish' | 'early_exit' | 'soft_cap' | 'hard_stop'
  ) => {
    if (!isStudySession || finishMutation.isPending || isRedirecting) return;
    finishMutation.mutate({ sessionId, endType });
  };

  if (isRedirecting) {
    return (
      <FullScreenMessage
        title="Taking you to the final survey..."
        message={
          isPostSurveyMissing ? (
            'The final survey link is not configured yet.'
          ) : fallbackSurveyUrl ? (
            <a className="underline" href={fallbackSurveyUrl}>
              Click here if you are not redirected.
            </a>
          ) : (
            'Preparing redirect.'
          )
        }
      />
    );
  }

  // Loading state. The socket is "connected" as soon as it opens, one round
  // trip before the server says who the partner is and whether "Before you
  // start" is still needed; without the scenario the page would show an empty
  // conversation for an instant and then jump (#339). A reconnect keeps the
  // scenario it has, so it never comes back here.
  //
  // A partner-opens study session also waits for the first history frame, so
  // the opener and its Meet card arrive together (never once the socket has
  // failed or dropped: see shouldHoldForPartnerOpener).
  if ((awaitingSocket && !scenario) || holdForPartnerOpener) {
    return (
      <FullScreenMessage
        message={
          <output aria-live="polite">
            <div className="flex flex-col items-center gap-3">
              <div
                className="w-8 h-8 rounded-full border-2
                              border-[rgba(212,232,229,0.6)] border-t-[rgba(212,232,229,0.8)] animate-spin"
              />
              <p>Connecting...</p>
            </div>
          </output>
        }
      />
    );
  }

  // Error state
  if (status === 'error' && error && !error.recoverable) {
    return (
      <FullScreenMessage
        title="Connection Error"
        titleColor="text-[#991B1B] dark:text-[#FCA5A5]"
        message={error.message}
        action={
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl px-5 py-2.5 text-sm font-medium
                       bg-[rgba(212,232,229,0.6)] dark:bg-[rgba(212,232,229,0.15)]
                       text-[#1A1A1A] dark:text-[#EBEBEB]
                       hover:bg-[rgba(212,232,229,0.8)] transition-colors"
          >
            Refresh Page
          </button>
        }
      />
    );
  }

  const lappRailWidth = railsVisible ? 'xl:w-[335px]' : 'xl:w-0';
  const coachRailWidth = railsVisible && coachEnabled ? 'lg:w-[360px] xl:w-[420px]' : 'lg:w-0';
  // Enough turns AND enough time. A participant who has not reached the turn
  // minimum keeps the button locked until they do, or until the hard stop ends
  // the conversation; "End conversation early" stays available throughout.
  const surveyUnlocked = !isStudySession || studyFinishUnlocked;

  return (
    // Side insets keep a landscape iPhone's notch off the page (#248 step 1).
    <div
      className="flex h-dvh flex-col bg-[#f6f5f0] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-[#24221d] dark:bg-[#11110f] dark:text-[#dedbd4]"
      style={keyboardViewportHeight ? { height: keyboardViewportHeight } : undefined}
    >
      {/* Slim on phones so the keyboard leaves room for the conversation.
          The top inset keeps Back clear of the status bar and camera, where
          iOS swallows taps (B37, #248 step 1); it is 0 in a desktop browser. */}
      <header
        inert={behindDialog}
        className={`flex shrink-0 items-center justify-between border-b border-[#ddd8cc] bg-[#fbfaf6]/95 px-3 py-1.5 pt-[calc(0.375rem+env(safe-area-inset-top))] transition-opacity duration-1000 ease-out dark:border-[#2b2925] dark:bg-[#151513]/95 sm:px-6 sm:py-4 sm:pt-[calc(1rem+env(safe-area-inset-top))] ${
          showIntroFocus ? 'pointer-events-none opacity-60' : 'opacity-100'
        }`}
        aria-hidden={showIntroFocus}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-5">
          {!isStudySession && (
            <button
              onClick={() => navigate('/')}
              className="rounded-full p-2 text-[#5f5a51] transition-colors hover:bg-[#ece8dc] dark:text-[#aaa59b] dark:hover:bg-[#24231f]"
              type="button"
              aria-label="Go back"
            >
              <ArrowLeftIcon />
            </button>
          )}
          <div className="flex min-w-0 items-baseline gap-3 sm:gap-4">
            {/* Hidden on phones: with the rail buttons present the wordmark
                squeezed the partner name into "Angry U..." at 375px (mobile
                audit, issue #135); the back arrow already leads home. */}
            <span className="hidden font-semibold text-[#24221d] dark:text-[#f2efe7] sm:inline">
              ConvoLab
            </span>
            <span className="hidden border-l border-[#d6d1c4] pl-4 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#8a857b] dark:border-[#34312c] dark:text-[#77736b] sm:inline">
              Practice
            </span>
            <span className="hidden h-5 border-l border-[#d6d1c4] dark:border-[#34312c] sm:block" />
            <div className="min-w-0">
              <h1 className="truncate font-serif text-lg text-[#24221d] dark:text-[#f2efe7] sm:text-2xl">
                {shortName}
              </h1>
              {subtitle && (
                <p className="hidden truncate text-sm text-[#6f6a61] dark:text-[#9a958c] sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          {/* Hidden at exactly the width where the metrics rail takes over.

              Regular app only. The pilot is registered as desktop-only (PAP
              3.1) and study participants are gated below 1024px before they
              ever reach this page, so a study session must never be offered
              the narrow-screen coach tab or metrics sheet: that would be a
              different treatment surface from the registered one. */}
          {!isStudySession && railsVisible && (
            <button
              type="button"
              onClick={() => setIsMetricsSheetOpen(true)}
              aria-label="Open conversation progress"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[#5f5a51] transition-colors hover:bg-[#ece8dc] dark:text-[#aaa59b] dark:hover:bg-[#24231f] xl:hidden"
            >
              <MetricsIcon />
            </button>
          )}
          {isStudySession && (
            <button
              type="button"
              onClick={() => handleFinish('early_exit')}
              disabled={finishMutation.isPending}
              className="rounded-full px-4 py-2 text-sm font-medium text-[#6a655c] transition-colors hover:bg-[#ece8dc] disabled:opacity-50 dark:text-[#aaa59b] dark:hover:bg-[#24231f]"
            >
              End conversation early
            </button>
          )}
          {/* Regular app only: a study participant must not get a feedback
              dialog mid-conversation (not part of the registered surface). */}
          {!isStudySession && <FeedbackButton variant="header" />}
          <ThemeToggle />
        </div>
      </header>

      {isStudySession && (showCanFinishNotice || showWrapSoon) && (
        <div
          inert={behindDialog}
          className="border-b border-[#ddd8cc] bg-[#fbfaf6] px-4 py-2 text-center text-sm text-[#6a655c] dark:border-[#2b2925] dark:bg-[#151513] dark:text-[#aaa59b]"
        >
          {showWrapSoon
            ? 'Wrapping up soon. Finish your current thought when ready.'
            : 'You can continue as long as you like, or head to the survey whenever you are ready.'}
        </div>
      )}

      <div inert={behindDialog} className="flex flex-1 overflow-hidden">
        <aside
          data-tour="lapp"
          className={`hidden shrink-0 overflow-hidden border-r border-[#ddd8cc] bg-[#fbfaf6] transition-[width,opacity] duration-500 ease-out dark:border-[#2b2925] dark:bg-[#151513] xl:flex ${lappRailWidth} ${
            railsVisible ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden={!railsVisible}
        >
          <LappMetricsPanel
            lappScores={lappScores}
            variant={coachEnabled ? 'full' : 'explanation'}
          />
        </aside>

        <main data-tour="partner" className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Below lg there is no coach rail, so the pane switches between the
              partner and the coach. Partner-side elements are hidden rather
              than unmounted so drafts and scroll position survive a switch. */}
          {!isStudySession && railsVisible && coachEnabled && (
            <div
              role="tablist"
              aria-label="Conversation view"
              className="flex shrink-0 border-b border-[#ddd8cc] bg-[#fbfaf6] pt-2 dark:border-[#2b2925] dark:bg-[#151513] lg:hidden"
            >
              {(['partner', 'coach'] as const).map((view) => {
                const isActive = mobileView === view;
                const showUnread = view === 'coach' && !isActive && unreadCoachCount > 0;
                return (
                  <button
                    key={view}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={showUnread ? `Coach, ${unreadCoachCount} new` : undefined}
                    onClick={() => setMobileView(view)}
                    className={`-mb-px flex min-w-0 flex-1 justify-center border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'border-[#24221d] text-[#24221d] dark:border-[#f2efe7] dark:text-[#f2efe7]'
                        : 'border-transparent text-[#77736b] hover:text-[#24221d] dark:text-[#8f8a82] dark:hover:text-[#f2efe7]'
                    }`}
                  >
                    {/* The dot hangs off the label so it doesn't push the
                        text off-centre in its half. */}
                    <span className="relative min-w-0 truncate">
                      {/* Not the partner's name: the header right above already
                          shows it, and the tab should say what it holds. */}
                      {view === 'partner' ? 'Conversation' : 'Coach'}
                    </span>
                    {showUnread && (
                      <span className="relative ml-2 -mr-[18px] flex h-2.5 w-2.5 shrink-0 self-center">
                        {/* Keyed on the count so the pulse replays for each new reply. */}
                        <span
                          key={unreadCoachCount}
                          className="coach-dot-pulse absolute inset-0 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]"
                        />
                        <span className="absolute inset-0 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {mobileView === 'coach' && (
            <div className="min-h-0 flex-1 lg:hidden">
              <CoachPanel
                coachMessages={coachMessages}
                asideMessages={asideMessages}
                lappScores={lappScores}
                coachDraft={coachDraft}
                setCoachDraft={setCoachDraft}
                onCoachKeyDown={handleCoachKeyDown}
                onSendCoach={handleSendCoach}
                coachInputRef={mobileCoachInputRef}
                disabled={isAsideStreaming}
                partnerName={shortName}
                onQuickPrompt={sendCoachPrompt}
              />
            </div>
          )}

          <div
            ref={messagePaneRef}
            className={`flex-1 overflow-y-auto px-4 py-6 md:px-8 ${
              composerDocked ? 'pb-8 md:pb-56' : 'pb-8'
            } ${mobileView === 'coach' ? 'max-lg:hidden' : ''}`}
          >
            {needsSetup && scenario?.setup ? (
              <PersonaSetup
                questions={scenario.setup.questions}
                partnerName={shortName}
                readyMadeSituation={scenario.description}
                busy={isSettingUp}
                notice={setupNotice}
                onSubmit={sendSetup}
              />
            ) : mainMessages.length === 0 ? (
              <div
                // Stays until the first message is sent. It used to fade on the
                // first keystroke and never return, so people lost the brief
                // for their opening line while still writing it (B52).
                // min-h, not h: with the keyboard open it can be taller than
                // the pane, and a centred box that overflows is cut off at the top.
                className="flex min-h-full items-center justify-center"
              >
                <div className="w-full max-w-3xl text-center md:-translate-y-12 md:pb-52">
                  <h2 className="font-serif text-3xl text-[#2e2b25] md:text-4xl dark:text-[#f2efe7]">
                    {scenario?.intro
                      ? scenario.intro.heading
                      : `${shortName} is ready when you are.`}
                  </h2>
                  <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-[#726d64] dark:text-[#9d9890]">
                    {scenario?.intro
                      ? scenario.intro.body
                      : 'Open with a question. Listen before you push.'}
                  </p>
                  {/* Phone starters; tablet and desktop show them under the composer.
                      Interpersonal sessions (#319) get none: the generic list is partisan. */}
                  {!isStudySession && !scenario?.interpersonal && !railsVisible && (
                    <div className="mt-6 flex flex-col items-center gap-2 md:hidden">
                      {starterPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => {
                            setMobilePrefill({ text: prompt, key: Date.now() });
                            activateRails(prompt);
                          }}
                          className="rounded-2xl border border-[#d8d3c8] px-4 py-2 text-sm text-[#6c675e] transition-colors hover:bg-[#eeeae1] dark:border-[#34312c] dark:text-[#aaa59b] dark:hover:bg-[#22211d]"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-4xl">
                <MessageList
                  messages={mainMessages}
                  partnerName={scenario?.partnerPersona}
                  isStreaming={isStreaming}
                  lappScores={lappScores}
                  showTone={coachEnabled}
                  dimPartnerOpener={showIntroFocus}
                  afterPartnerOpener={
                    !hasParticipantMessage && scenario?.intro ? (
                      <IntroFocusCallout
                        heading={scenario.intro.heading}
                        body={scenario.intro.body}
                        focused={showIntroFocus}
                        onDismiss={leaveIntroFocus}
                      />
                    ) : null
                  }
                />
              </div>
            )}
          </div>

          <div
            className={`absolute left-0 right-0 hidden px-6 transition-all duration-1000 ease-out md:block ${
              needsSetup ? 'md:!hidden' : ''
            } ${
              composerDocked
                ? 'border-t border-[#ddd8cc] bg-[#fbfaf6]/95 py-4 dark:border-[#2b2925] dark:bg-[#151513]/95'
                : 'pointer-events-none bg-transparent py-0'
              // Important, or md:block above wins and on a tablet the reply box
              // sits on top of the Coach tab's own input (B57).
            } ${mobileView === 'coach' ? 'max-lg:!hidden' : ''} ${
              showIntroFocus ? 'pointer-events-none opacity-60' : 'opacity-100'
            }`}
            aria-hidden={showIntroFocus}
            style={{
              // Lifted clear of the iPad home bar; the inset is 0 on desktop.
              top: composerDocked ? 'calc(100% - 196px - env(safe-area-inset-bottom, 0px))' : '58%',
              transform: composerDocked ? 'translateY(0)' : 'translateY(-50%)',
            }}
          >
            <div className="mx-auto max-w-4xl">
              {isQuotaExhausted && (
                <p className="mb-3 rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-2 text-sm text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[rgba(127,29,29,0.25)] dark:text-[#FCA5A5]">
                  This conversation has reached its length limit. Start a new conversation to keep
                  practicing.
                </p>
              )}
              <div
                className={`mb-3 flex items-center justify-between gap-3 text-sm text-[#77736b] transition-opacity duration-300 dark:text-[#8f8a82] ${
                  composerDocked ? 'opacity-100' : 'opacity-0'
                }`}
              >
                {/* No reply countdown: pilot participants found "N replies left" stressful
                    (3 Nov 2026). The locked button says the survey opens later instead. */}
                <span>{surveyUnlocked ? 'Finish whenever you are ready' : ''}</span>
                {canReplay && <ReplayButton onClick={replayLastMoment} partnerName={shortName} />}
                {isStudySession && (
                  <button
                    type="button"
                    // Past the soft cap the button is a free choice, not a cap being
                    // enforced, so it always records participant_finish. hard_stop is
                    // recorded only by the automatic end-of-window effect above.
                    onClick={() => handleFinish('participant_finish')}
                    disabled={!surveyUnlocked || finishMutation.isPending || isStreaming}
                    // Same quiet outline whether locked or unlocked: a button that lights
                    // up when it unlocks pulled participants out of the conversation
                    // (pilot feedback, 3 Nov 2026).
                    className="rounded-xl border border-[#d8d3c8] px-5 py-2 text-sm font-medium text-[#6a655c] transition-colors hover:bg-[#eeeae1] disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#34312c] dark:text-[#9d9890] dark:hover:bg-[#22211d]"
                  >
                    {surveyUnlocked
                      ? 'Keep chatting or continue to final survey'
                      : canFinishStudy
                        ? 'Final survey opens a little later'
                        : 'Final survey opens after a few more replies'}
                  </button>
                )}
              </div>
              {replayedAttempt && <ReplayedAttempt text={replayedAttempt} />}
              <div
                data-tour="composer"
                className="pointer-events-auto flex items-end gap-2 rounded-[22px] border border-[#d8d3c8] bg-[#f6f4ee] p-3 shadow-sm dark:border-[#34312c] dark:bg-[#1b1a17]"
              >
                <textarea
                  ref={inputRef}
                  value={partnerDraft}
                  onChange={handlePartnerDraftChange}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    isQuotaExhausted
                      ? 'Token quota exhausted'
                      : hardStopped
                        ? 'Conversation window ended'
                        : `Reply to ${shortName}...`
                  }
                  rows={1}
                  disabled={isInputLocked}
                  readOnly={isInputBusy}
                  aria-disabled={isInputBusy || undefined}
                  className="min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-base text-[#24221d] outline-none placeholder:text-[#8c877d] disabled:opacity-50 aria-disabled:opacity-50 dark:text-[#efece4] dark:placeholder:text-[#77736b]"
                />
                <button
                  type="button"
                  {...keepFocusOnPress}
                  onClick={handleSendPartner}
                  disabled={isInputDisabled || !partnerDraft.trim()}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#24221d] text-white transition-colors hover:bg-[#3a362f] disabled:bg-[#e0ddd4] disabled:text-[#928d84] dark:bg-[#eeeae1] dark:text-[#151513] dark:hover:bg-white dark:disabled:bg-[#2d2b27] dark:disabled:text-[#77736b]"
                  aria-label={`Send reply to ${shortName}`}
                >
                  <SendIcon />
                </button>
              </div>
              {bouncedMessage && (
                <output className="mt-2 block px-2 text-sm text-[#8a5a3c] dark:text-[#d9a77f]">
                  {bouncedMessage.notice}
                </output>
              )}
              {!isStudySession && !scenario?.interpersonal && (
                <div
                  className={`mt-4 flex flex-wrap justify-center gap-3 transition-opacity duration-300 ${
                    composerDocked ? 'hidden' : 'pointer-events-auto opacity-100'
                  }`}
                >
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => {
                        setPartnerDraft(prompt);
                        activateRails(prompt);
                        inputRef.current?.focus();
                      }}
                      className="rounded-full border border-[#d8d3c8] px-5 py-2 text-sm text-[#6c675e] transition-colors hover:bg-[#eeeae1] dark:border-[#34312c] dark:text-[#aaa59b] dark:hover:bg-[#22211d]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
              <p className="pt-3 text-center text-xs text-[#8c877d] dark:text-[#77736b]">
                Enter to send · goes to {shortName}
              </p>
            </div>
          </div>

          {/* shrink-0: the message pane gives way, never the reply box (B44). */}
          <div
            className={`${mobileView === 'coach' || needsSetup ? 'hidden' : 'shrink-0 md:hidden'} transition-opacity duration-1000 ease-out ${
              showIntroFocus ? 'pointer-events-none opacity-60' : 'opacity-100'
            }`}
            aria-hidden={showIntroFocus}
          >
            {(canReplay || replayedAttempt) && (
              <div className="space-y-2 px-3 pt-2">
                {replayedAttempt && <ReplayedAttempt text={replayedAttempt} />}
                {canReplay && (
                  <div className="flex justify-end">
                    <ReplayButton onClick={replayLastMoment} partnerName={shortName} />
                  </div>
                )}
              </div>
            )}
            <MobileMessageInput
              onSendPartner={(content) => {
                activateRails(content);
                sendMessage(content);
              }}
              partnerName={shortName}
              disabled={isInputLocked}
              busy={isInputBusy}
              keyboardOpen={keyboardViewportHeight !== null}
              onInputChange={activateRails}
              prefill={mobilePrefill}
              notice={bouncedMessage?.notice}
            />
          </div>
        </main>

        {coachEnabled && (
          <aside
            data-tour="coach"
            className={`hidden shrink-0 overflow-hidden border-l border-[#ddd8cc] bg-[#fbfaf6] transition-[width,opacity] duration-500 ease-out dark:border-[#2b2925] dark:bg-[#151513] lg:block ${coachRailWidth} ${
              railsVisible ? 'opacity-100' : 'opacity-0'
            }`}
            aria-hidden={!railsVisible}
          >
            <CoachPanel
              coachMessages={coachMessages}
              asideMessages={asideMessages}
              lappScores={lappScores}
              coachDraft={coachDraft}
              setCoachDraft={setCoachDraft}
              onCoachKeyDown={handleCoachKeyDown}
              onSendCoach={handleSendCoach}
              coachInputRef={coachInputRef}
              disabled={isAsideStreaming}
              partnerName={shortName}
            />
          </aside>
        )}
      </div>
      {/* Study sessions only, identical in both arms: the Harvard IRB
          (IRB26-1439) asked how participants reach the research team, so the
          contact stays on screen for the whole conversation. A slim page
          footer, right-aligned, so it never covers the coach panel's input. */}
      {isStudySession && (
        <footer
          inert={behindDialog}
          className="hidden shrink-0 px-4 pt-0.5 pb-1.5 text-right text-[11px] text-[#9a958b] md:block dark:text-[#6c685f]"
        >
          Questions about the study? Email Hanna Sistek at{' '}
          <a
            href={`mailto:${STUDY_CONTACT_EMAIL}`}
            className="underline underline-offset-2 hover:text-[#5f5a51] dark:hover:text-[#aaa59b]"
          >
            {STUDY_CONTACT_EMAIL}
          </a>
        </footer>
      )}
      {scenario && (
        <ConversationTour
          ready
          isStudySession={isStudySession}
          coachEnabled={coachEnabled}
          onKeepRailsOpen={() => setTourKeepsRails(true)}
        />
      )}

      {/* Regular app only, for the same reason as the header button above:
          the pilot is registered desktop-only, so a study participant must
          never see the metrics in a bottom sheet. */}
      <MobileSheet
        open={!isStudySession && isMetricsSheetOpen}
        onClose={() => setIsMetricsSheetOpen(false)}
        label="Conversation progress"
      >
        <LappMetricsPanel lappScores={lappScores} variant={coachEnabled ? 'full' : 'explanation'} />
      </MobileSheet>

      {/* Interpersonal sessions (#319): the safety layer paused the role-play. */}
      {/* The rest of the page is inert while it is open, so focus stays in it
          (B43). Padded clear of the status bar and home bar (B37). */}
      {safetyPause && (
        <div
          ref={safetyDialogRef}
          tabIndex={-1}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] outline-none sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Support"
        >
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-[rgba(40,40,40,0.98)] sm:p-6">
            <SupportScreen
              category={safetyPause as SafetyCategory}
              actions={
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/')}
                    className="w-full rounded-lg border border-gray-300 px-4 py-3 font-medium text-gray-700 hover:bg-gray-50 dark:border-[rgba(212,232,229,0.2)] dark:text-[#D0D0D0] sm:flex-1"
                  >
                    End practice
                  </button>
                  <button
                    type="button"
                    onClick={dismissSafetyPause}
                    className="w-full rounded-lg bg-[rgba(40,110,100,1)] px-4 py-3 font-medium text-white hover:bg-[rgba(30,90,82,1)] sm:flex-1"
                  >
                    {needsSetup ? 'Back to setup' : 'Back to the conversation'}
                  </button>
                </>
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** Replay a moment (#319): set aside the last exchange and try it again. */
function ReplayButton({ onClick, partnerName }: { onClick: () => void; partnerName: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Take back your last reply and ${partnerName}'s answer, and try that moment again`}
      className="inline-flex items-center gap-1.5 rounded-full border border-[#d8d3c8] px-3 py-1.5 text-sm font-medium text-[#5f5a51] transition-colors hover:bg-[#eeeae1] dark:border-[#34312c] dark:text-[#aaa59b] dark:hover:bg-[#22211d]"
    >
      <span aria-hidden="true">↺</span> Try that again
    </button>
  );
}

/**
 * What the user wrote before replaying, kept in view until they send again.
 * Capped and scrollable: a long first try pushed the phone's reply box off
 * a small screen (B44).
 */
function ReplayedAttempt({ text }: { text: string }) {
  return (
    <div className="mb-3 max-h-[4.75rem] overflow-y-auto rounded-xl border border-dashed border-[#d8d3c8] bg-[#fbfaf6] px-3 py-2 text-sm text-[#6a655c] dark:border-[#34312c] dark:bg-[#1b1a17] dark:text-[#9d9890]">
      <span className="font-medium">Your first try:</span> “{text}”{' '}
      <span>Say it differently this time.</span>
    </div>
  );
}
