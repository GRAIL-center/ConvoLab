import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTRPC } from '../api/trpc';
import Recaptcha from '../components/Recaptcha';
import { ThemeToggle } from '../components/ThemeToggle';
import { isNativeApp, setAuthToken } from '../lib/authToken';
import { readLastConversation } from '../lib/lastConversation';
import { hasAcceptedConsent, recordConsent } from './practice/consentStorage';
import { FirstUseConsent } from './practice/FirstUseConsent';
import { PersonaPicker, type PracticeScenario } from './practice/PersonaPicker';
import { practiceWithName } from './practice/scenarioDisplay';
import { PracticeMarketing } from './practice/PracticeMarketing';
import { useLandingFonts } from './practice/useLandingFonts';

const PREVIEW_SCENARIOS: PracticeScenario[] = [
  {
    id: 'preview-angry-uncle-thanksgiving',
    name: 'Angry Uncle',
    partnerPersona: 'Holiday table politics',
    description: 'Holiday table politics',
  },
  {
    id: 'preview-progressive-left-male',
    name: 'Marcus Johnson',
    partnerPersona: 'Progressive',
    description: 'Progressive',
  },
  {
    id: 'preview-progressive-left-female',
    name: 'Maya Johnson',
    partnerPersona: 'Progressive',
    description: 'Progressive',
  },
  {
    id: 'preview-populist-right-male',
    name: 'Max Briggs',
    partnerPersona: 'Right-populist',
    description: 'Right-populist',
  },
  {
    id: 'preview-populist-right-female',
    name: 'Megan Briggs',
    partnerPersona: 'Right-populist',
    description: 'Right-populist',
  },
  {
    id: 'preview-difficult-coworker',
    name: 'Jordan Hale',
    partnerPersona: 'Contrarian coworker',
    description: 'Contrarian coworker',
  },
];

const PENDING_SCENARIO_KEY = 'practicePendingScenarioId';

function isPreviewScenario(scenario: PracticeScenario | null): boolean {
  return !scenario || String(scenario.id).startsWith('preview-');
}

export function PracticeLanding() {
  useLandingFonts();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const trpc = useTRPC();
  const resumeAttempted = useRef(false);
  // Read once per visit to the start page; the conversation page keeps it current.
  const [lastConversation] = useState(readLastConversation);

  const [selectedScenario, setSelectedScenario] = useState<PracticeScenario | null>(null);
  // The screen lives in the URL (?step=pick, ?step=auth) so the browser's own Back
  // button, and the Android back gesture, step back one screen instead of leaving
  // the site.
  const step = searchParams.get('step');
  const picking = step === 'pick' || step === 'auth';
  const awaitingAuthChoice = step === 'auth' && selectedScenario !== null;
  const recaptchaSiteKey = (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined) ?? '';
  // reCAPTCHA cannot run inside the installed app; there the guest start is
  // vouched for by Firebase App Check instead, added as a request header in
  // lib/appCheck.ts (#243). On the website this is just "is there a site key".
  const nativeApp = isNativeApp();
  const guestNeedsRecaptcha = Boolean(recaptchaSiteKey) && !nativeApp;
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(
    guestNeedsRecaptcha ? null : 'local-dev'
  );

  // First-use screen (#246): shown once, before the partner picker. Starting a
  // conversation is only reachable from the picker, so this blocks it until accepted.
  const [consented, setConsented] = useState(() => hasAcceptedConsent());

  const { data: authData } = useQuery(trpc.auth.me.queryOptions());
  const isSignedIn = Boolean(authData?.user && authData.user.role !== 'GUEST');

  const {
    data: scenarios,
    isError,
    isPending: scenariosLoading,
    refetch: refetchScenarios,
  } = useQuery(trpc.scenario.list.queryOptions());
  const liveScenarios = (scenarios as PracticeScenario[] | undefined) ?? [];
  const usingLiveScenarios = !isError && liveScenarios.length > 0;
  // Stand-in partners are for local development only. In production a slow or
  // failed load shows a loading or error state, never partners nobody can pick.
  const isDev = import.meta.env.DEV;
  const displayScenarios = usingLiveScenarios ? liveScenarios : isDev ? PREVIEW_SCENARIOS : [];
  const showPreviewBadge = isDev && !usingLiveScenarios;
  const listStatus: 'ready' | 'loading' | 'error' = usingLiveScenarios
    ? 'ready'
    : scenariosLoading
      ? 'loading'
      : 'error';
  const canStartLive = usingLiveScenarios && !isPreviewScenario(selectedScenario);

  const startMutation = useMutation({
    ...trpc.practice.start.mutationOptions(),
    onSuccess: (data) => {
      // Only ever present inside the native app (plan 18, step 4).
      if (data.authToken) setAuthToken(data.authToken);
      sessionStorage.removeItem(PENDING_SCENARIO_KEY);
      navigate(`/conversation/${data.sessionId}`, { replace: true });
    },
  });

  const startWithScenario = (scenarioId: string | number, token?: string) => {
    if (startMutation.isPending) return;
    startMutation.mutate({ scenarioId, recaptchaToken: token });
  };

  // Coming back from Google sign-in (?resumePractice=1): start the pending
  // conversation without another click and without a captcha. Signed-in
  // accounts are captcha-exempt server-side. resumeState drives a visible
  // "starting..." screen: on a cold backend this takes long enough (~30 s
  // observed) that the bare hero read as "sign-in dumped me back on the
  // landing page" (Hanna, 14 Oct 2026).
  const [resumeState, setResumeState] = useState<'idle' | 'starting' | 'failed'>(() => {
    if (searchParams.get('resumePractice') !== '1') return 'idle';
    try {
      return sessionStorage.getItem(PENDING_SCENARIO_KEY) ? 'starting' : 'idle';
    } catch {
      return 'idle';
    }
  });

  useEffect(() => {
    if (resumeAttempted.current) return;
    if (searchParams.get('resumePractice') !== '1') return;
    if (!authData || startMutation.isPending) return; // wait for auth to resolve

    const pending = sessionStorage.getItem(PENDING_SCENARIO_KEY);
    resumeAttempted.current = true;
    setSearchParams({}, { replace: true });

    if (!pending || !isSignedIn) {
      setResumeState('idle');
      return;
    }
    startMutation.mutate({ scenarioId: pending }, { onError: () => setResumeState('failed') });
  }, [searchParams, authData, isSignedIn, setSearchParams, startMutation]);

  // Each screen swap should start at the top, not wherever the CTA was clicked.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on screen changes only.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [picking, awaitingAuthChoice]);

  const handleContinueAsGuest = () => {
    if (!selectedScenario || !recaptchaToken || !canStartLive) return;
    startWithScenario(selectedScenario.id, nativeApp ? undefined : recaptchaToken);
  };

  const handleStartSignedIn = () => {
    if (!selectedScenario || !canStartLive) return;
    startWithScenario(selectedScenario.id);
  };

  // Leaving the picker clears the choice; going back from the sign-in step keeps it.
  useEffect(() => {
    if (!picking) setSelectedScenario(null);
  }, [picking]);

  const goBackFromPicker = () => {
    // idx > 0 means an earlier entry in this app's history exists (the screen we
    // came from); on a direct load of ?step=... there is none, so replace instead.
    if ((window.history.state?.idx ?? 0) > 0) {
      navigate(-1);
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const primaryCtaLabel = startMutation.isPending
    ? 'Preparing…'
    : isSignedIn
      ? 'Start conversation'
      : 'Continue';

  return (
    <div className="min-h-screen bg-[#f7faf9] text-[#1a1916] antialiased [font-family:Inter,ui-sans-serif,system-ui,sans-serif] dark:bg-[#11110f] dark:text-[#f2efe7]">
      {resumeState !== 'idle' ? (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
          <div className="inline-flex items-center gap-2.5">
            <img src="/convolab-logo.svg" alt="" className="h-6 w-6" />
            <span className="font-semibold tracking-[-0.02em]">ConvoLab</span>
          </div>
          {resumeState === 'starting' ? (
            <>
              <div
                className="h-8 w-8 animate-spin rounded-full border-2 border-[#328278] border-t-transparent dark:border-[#eeeae1] dark:border-t-transparent"
                aria-hidden="true"
              />
              <output className="block text-sm text-[#7a756c] dark:text-[#8f8a80]">
                Signed in. Starting your conversation&hellip;
              </output>
            </>
          ) : (
            <>
              <p className="text-sm text-[#7a756c] dark:text-[#8f8a80]" role="alert">
                Signed in, but the conversation didn&rsquo;t start. Please try again.
              </p>
              <button
                type="button"
                onClick={() => {
                  setResumeState('idle');
                  setSearchParams({ step: 'pick' });
                }}
                className="rounded-xl bg-[#328278] px-6 py-3 text-sm font-semibold text-white transition hover:opacity-95 dark:bg-[#eeeae1] dark:text-[#151513]"
              >
                Pick a partner
              </button>
            </>
          )}
        </div>
      ) : !picking ? (
        <PracticeMarketing
          isSignedIn={isSignedIn}
          showPreviewBadge={showPreviewBadge}
          onChoosePartner={() => setSearchParams({ step: 'pick' })}
          resume={
            lastConversation
              ? {
                  partnerName: lastConversation.partnerName,
                  onResume: () => navigate(`/conversation/${lastConversation.sessionId}`),
                }
              : null
          }
        />
      ) : !consented ? (
        <FirstUseConsent
          onAccept={() => {
            recordConsent();
            setConsented(true);
          }}
          onBack={() => setSearchParams({}, { replace: true })}
        />
      ) : awaitingAuthChoice && !isSignedIn ? (
        // Safe-area padding keeps Back clear of the iPhone status bar (#248 step 1).
        <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 pb-[calc(1.75rem+env(safe-area-inset-bottom))] pt-[calc(1.75rem+env(safe-area-inset-top))] sm:px-10 sm:pb-[calc(2.5rem+env(safe-area-inset-bottom))] sm:pt-[calc(2.5rem+env(safe-area-inset-top))]">
          <div className="mb-8 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={goBackFromPicker}
              className="text-sm text-[#7a756c] transition hover:text-[#1a1916] focus:outline-none focus-visible:underline dark:text-[#8f8a80] dark:hover:text-[#f2efe7]"
            >
              Back
            </button>
            <div className="inline-flex items-center gap-2">
              <img src="/convolab-logo.svg" alt="" className="h-5 w-5" />
              <span className="text-sm font-semibold tracking-[-0.02em]">ConvoLab</span>
            </div>
            <ThemeToggle />
          </div>

          <div className="flex flex-1 flex-col items-center justify-center pb-16">
            <h2 className="text-center font-[Newsreader,Georgia,serif] text-[clamp(1.9rem,4vw,2.6rem)] font-medium tracking-[-0.02em]">
              How do you want to continue?
            </h2>
            <p className="mx-auto mt-2 max-w-md text-center text-sm text-[#7a756c] dark:text-[#8f8a80]">
              Practicing with{' '}
              <span className="font-medium text-[#1a1916] dark:text-[#f2efe7]">
                {selectedScenario ? practiceWithName(selectedScenario) : null}
              </span>
              . Sign in to keep your conversations, or continue as a guest.
            </p>

            <div className="mx-auto mt-8 flex w-full max-w-sm flex-col items-center gap-3">
              <Link
                to={`/login?next=${encodeURIComponent('/?resumePractice=1')}`}
                onClick={() => {
                  if (selectedScenario) {
                    sessionStorage.setItem(PENDING_SCENARIO_KEY, String(selectedScenario.id));
                  }
                }}
                className="flex w-full items-center justify-center rounded-xl bg-[#328278] px-7 py-[15px] text-[0.95rem] font-semibold text-white transition hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#328278] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f7faf9] dark:bg-[#eeeae1] dark:text-[#151513] dark:focus-visible:ring-[#eeeae1] dark:focus-visible:ring-offset-[#11110f]"
              >
                Sign in
              </Link>
              <Link
                to={`/login?next=${encodeURIComponent('/?resumePractice=1')}`}
                onClick={() => {
                  if (selectedScenario) {
                    sessionStorage.setItem(PENDING_SCENARIO_KEY, String(selectedScenario.id));
                  }
                }}
                className="flex w-full items-center justify-center rounded-xl border border-black/15 px-7 py-[15px] text-[0.95rem] font-semibold text-[#1a1916] transition hover:bg-black/[0.03] dark:border-white/15 dark:text-[#f2efe7] dark:hover:bg-white/[0.04]"
              >
                Sign in with email or create an account
              </Link>

              {/* The captcha belongs to the guest path only (signing in skips
                  it), so it sits under the divider with the guest button:
                  above both buttons it read as required for everyone, and
                  people with an account solved it for nothing (Hanna, 14 Oct). */}
              <div className="mt-2 flex w-full items-center gap-3">
                <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                <span className="text-xs text-[#7a756c] dark:text-[#8f8a80]">
                  or continue as a guest
                </span>
                <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
              </div>
              {guestNeedsRecaptcha ? (
                <>
                  <p className="text-xs text-[#7a756c] dark:text-[#8f8a80]">
                    Guests check the box first. No account needed.
                  </p>
                  <Recaptcha onChange={setRecaptchaToken} />
                </>
              ) : null}
              <button
                type="button"
                onClick={handleContinueAsGuest}
                disabled={!recaptchaToken || startMutation.isPending || !canStartLive}
                className="w-full rounded-xl border border-black/15 bg-transparent px-7 py-[15px] text-[0.95rem] font-semibold text-[#1a1916] transition hover:border-black/25 hover:bg-black/[0.03] disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#328278] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f7faf9] dark:border-white/15 dark:text-[#f2efe7] dark:hover:border-white/25 dark:hover:bg-white/[0.04] dark:focus-visible:ring-[#eeeae1] dark:focus-visible:ring-offset-[#11110f]"
              >
                {startMutation.isPending ? 'Preparing…' : 'Continue as guest'}
              </button>
              {startMutation.isError ? (
                <p className="text-sm text-[#a36b55]">Couldn’t start. Try again.</p>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <PersonaPicker
          scenarios={displayScenarios}
          listStatus={listStatus}
          onRetry={() => refetchScenarios()}
          selectedScenario={selectedScenario}
          onSelect={setSelectedScenario}
          onBack={goBackFromPicker}
          onContinue={() => {
            if (!selectedScenario || !canStartLive) return;
            if (isSignedIn) {
              handleStartSignedIn();
              return;
            }
            setSearchParams({ step: 'auth' });
          }}
          canStartLive={canStartLive}
          showPreviewBadge={showPreviewBadge}
          isPending={startMutation.isPending}
          isError={startMutation.isError}
          primaryCtaLabel={primaryCtaLabel}
        />
      )}
    </div>
  );
}
