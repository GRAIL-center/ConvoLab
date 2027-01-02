import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTRPC } from '../api/trpc';
import { LappFramework } from '../components/LappFramework';
import { ScenarioList } from '../components/ScenarioList';
import { SetupGuide } from '../components/SetupGuide';
import { pageHeading } from '../components/shellUi';
import { YourSessions } from '../components/YourSessions';
import { container, muted, panel, primaryButton } from './practice/ui';

function LandingPage() {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-57px)] w-full max-w-6xl flex-col items-center justify-center px-6 py-12 sm:px-10">
      {/* The brand is in the header now, so the card leads with what the app does. */}
      <h1 className={`${pageHeading} text-center`}>Practice difficult conversations with AI</h1>

      {/* Sign-in options. */}
      <div className={`${panel} mt-6 w-full max-w-[520px] px-6 py-7 sm:px-8`}>
        <Link to="/login" className={`${primaryButton} w-full`}>
          Sign in or create an account
        </Link>
        <p className={`mt-4 text-center text-sm ${muted}`}>
          Choose Google or email and password on the next screen.
        </p>
      </div>

      {/* What the product actually is — a visitor deciding whether to sign in
          otherwise sees only a login card. */}
      <LappFramework
        className="mt-10 w-full max-w-2xl"
        heading="What you'll practise"
        intro="Talk with an AI partner who genuinely disagrees with you, while a coach helps you stay in the conversation. The goal is not to win the argument."
      />
    </div>
  );
}

function AuthenticatedHome() {
  return (
    <div className={`${container} px-6 py-10 sm:px-10 sm:py-12`}>
      <SetupGuide />
      <YourSessions />
      <LappFramework className="mb-10" />

      <h2 className={`${pageHeading} mb-6`}>Start a new conversation</h2>
      <ScenarioList />
    </div>
  );
}

export function Home() {
  const trpc = useTRPC();
  const { data: authData, isLoading, isFetching } = useQuery(trpc.auth.me.queryOptions());
  const isSignedIn = Boolean(authData?.user && authData.user.role !== 'GUEST');

  if (isLoading || (isFetching && !isSignedIn)) {
    return (
      <div className="flex min-h-[calc(100vh-57px)] items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2 border-[#328278] border-t-transparent dark:border-[#eeeae1] dark:border-t-transparent"
          aria-hidden="true"
        />
      </div>
    );
  }

  if (!authData?.user) return <LandingPage />;
  return <AuthenticatedHome />;
}
