import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { createTRPCClient, httpBatchLink } from '@trpc/client';
import { useEffect } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import type { AppRouter } from './api/trpc';
import { TRPCProvider, useTRPC } from './api/trpc';
import { FeedbackButton } from './components/FeedbackButton';
import { SiteBanner } from './components/SiteBanner';
import { ThemeToggle } from './components/ThemeToggle';
import { UserMenu } from './components/UserMenu';
import { AdminLayout } from './layouts/AdminLayout';
import { apiUrl } from './lib/apiUrl';
import { trpcRequestHeaders } from './lib/appCheck';
import { isNativeApp, NATIVE_SIGN_IN_COMPLETE_EVENT } from './lib/authToken';
import { Feedback } from './pages/admin/Feedback';
import { Telemetry } from './pages/admin/Telemetry';
import { UserDetail } from './pages/admin/UserDetail';
import { UserList } from './pages/admin/UserList';
import { Conversation } from './pages//Conversation';
import { Home } from './pages/Home';
import { Invite } from './pages/Invite';
import LoginPage from './pages/Login';
import { PilotLanding } from './pages/PilotLanding';
import { PracticeLanding } from './pages/PracticeLanding';
import { textLink } from './pages/practice/ui';
import { PrivacyPolicy } from './pages/privacy/PrivacyPolicy';
import { InvitationDetail } from './pages/research/InvitationDetail';
import { InvitationList } from './pages/research/InvitationList';
import { ObserveSession } from './pages/research/ObserveSession';
import { Study } from './pages/Study';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
      },
    },
  });
}

function makeTRPCClient() {
  return createTRPCClient<AppRouter>({
    links: [
      httpBatchLink({
        url: apiUrl('/trpc'),
        // {} on the website; bearer + X-ConvoLab-Client inside the native app
        // (plan 18, step 6), plus the App Check token on practice.start there
        // (#243). Read per request so a token stored after sign-in is picked
        // up without a reload.
        headers: trpcRequestHeaders,
        fetch(url, options) {
          return fetch(url, {
            ...options,
            // The native app authenticates with the bearer header; the
            // website keeps its cookie exactly as before.
            ...(isNativeApp() ? {} : { credentials: 'include' as const }),
          });
        },
      }),
    ],
  });
}

let browserQueryClient: QueryClient | undefined;
let browserTRPCClient: ReturnType<typeof makeTRPCClient> | undefined;

function getQueryClient() {
  if (typeof window === 'undefined') return makeQueryClient();
  if (!browserQueryClient) browserQueryClient = makeQueryClient();
  return browserQueryClient;
}

function getTRPCClient() {
  if (typeof window === 'undefined') return makeTRPCClient();
  if (!browserTRPCClient) browserTRPCClient = makeTRPCClient();
  return browserTRPCClient;
}

const siteBanner = import.meta.env.VITE_SITE_BANNER as string | undefined;

function ResearchInvitationRedirect() {
  const { invitationId } = useParams<{ invitationId: string }>();
  return <Navigate to={`/admin/invitations/${invitationId}`} replace />;
}

function ResearchObserveRedirect() {
  const { invitationId } = useParams<{ invitationId: string }>();
  return <Navigate to={`/admin/invitations/${invitationId}/observe`} replace />;
}

function NativeAuthRefreshListener() {
  const queryClient = useQueryClient();
  const trpc = useTRPC();

  useEffect(() => {
    const refreshAuth = () => {
      void queryClient.invalidateQueries(trpc.auth.me.pathFilter());
    };
    window.addEventListener(NATIVE_SIGN_IN_COMPLETE_EVENT, refreshAuth);
    return () => window.removeEventListener(NATIVE_SIGN_IN_COMPLETE_EVENT, refreshAuth);
  }, [queryClient, trpc]);

  return null;
}

export function App() {
  const queryClient = getQueryClient();
  const trpcClient = getTRPCClient();

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <NativeAuthRefreshListener />
        <BrowserRouter>
          <Routes>
            {/* Full-screen conversation page (no main header) */}
            <Route path="/conversation/:sessionId" element={<Conversation />} />
            <Route path="/pilot" element={<PilotLanding />} />
            {/* Public practice landing is the app entry; /practice kept as alias */}
            <Route path="/" element={<PracticeLanding />} />
            <Route path="/practice" element={<Navigate to="/" replace />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<Navigate to="/login?mode=signup" replace />} />
            <Route path="/study" element={<Study />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />

            {/* Admin area with sidebar layout */}
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="users" replace />} />
              <Route path="users" element={<UserList />} />
              <Route path="users/:id" element={<UserDetail />} />
              <Route path="invitations" element={<InvitationList />} />
              <Route path="invitations/:invitationId" element={<InvitationDetail />} />
              <Route path="invitations/:invitationId/observe" element={<ObserveSession />} />
              <Route path="telemetry" element={<Telemetry />} />
              <Route path="feedback" element={<Feedback />} />
            </Route>

            {/* Backward-compatible redirects for old research URLs */}
            <Route path="/research" element={<Navigate to="/admin/invitations" replace />} />
            <Route
              path="/research/invitations"
              element={<Navigate to="/admin/invitations" replace />}
            />
            <Route
              path="/research/invitations/:invitationId"
              element={<ResearchInvitationRedirect />}
            />
            <Route
              path="/research/invitations/:invitationId/observe"
              element={<ResearchObserveRedirect />}
            />

            {/* Standard layout with header */}
            <Route
              path="*"
              element={
                <div className="min-h-screen bg-[#f7faf9] text-[#1a1916] antialiased [font-family:Inter,ui-sans-serif,system-ui,sans-serif] dark:bg-[#11110f] dark:text-[#f2efe7]">
                  {siteBanner && (
                    <SiteBanner
                      text={siteBanner}
                      className="bg-amber-300 px-4 py-2 text-center text-sm font-medium text-black [&_a]:underline [&_a]:hover:text-amber-700"
                    />
                  )}
                  {/* Same bar as the landing page's PracticeNav in its scrolled state. */}
                  <header className="sticky top-0 z-30 border-b border-black/[0.08] bg-[#f7faf9]/85 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-white/[0.08] dark:bg-[#11110f]/85">
                    <nav
                      className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4 sm:px-10"
                      aria-label="Main"
                    >
                      <Link to="/" className={`inline-flex items-center gap-2.5 ${textLink}`}>
                        <img src="/convolab-logo.svg" alt="" className="h-6 w-6" />
                        <span className="text-[1.05rem] font-semibold tracking-[-0.02em]">
                          ConvoLab
                        </span>
                      </Link>
                      <div className="flex items-center gap-2">
                        <ThemeToggle />
                        <UserMenu />
                      </div>
                    </nav>
                  </header>
                  <main>
                    <Routes>
                      <Route path="/home" element={<Home />} />
                      <Route path="/login" element={<Home />} />
                      <Route path="/invite/:token" element={<Invite />} />
                    </Routes>
                  </main>
                  <FeedbackButton />
                </div>
              }
            />
          </Routes>
        </BrowserRouter>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
