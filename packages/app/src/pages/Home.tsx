import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTRPC } from '../api/trpc';
import { LappFramework } from '../components/LappFramework';
import { ScenarioList } from '../components/ScenarioList';
import { SetupGuide } from '../components/SetupGuide';
import { YourSessions } from '../components/YourSessions';

function LandingPage() {
  return (
    <div className="min-h-[calc(100vh-73px)] flex flex-col items-center justify-center px-4 py-12">
      <div className="text-center mb-6">
        <h2 className="text-3xl font-bold text-gray-900 dark:text-[#EBEBEB]">Conversation Coach</h2>
        <p className="mt-2 text-lg text-gray-500 dark:text-[#A0A0A0]">
          Practice difficult conversations with AI
        </p>
      </div>

      {/* Sign-in options. */}
      <div
        className="w-full max-w-[520px]
                      rounded-2xl px-8 py-7
                      bg-white dark:bg-[rgba(32,32,32,0.95)]
                      border border-gray-200 dark:border-[rgba(255,255,255,0.07)]
                      shadow-sm"
      >
        <Link
          to="/login"
          className="flex items-center justify-center gap-3 w-full py-3 rounded-xl
                     text-base font-medium
                     bg-white dark:bg-[rgba(50,50,50,0.8)]
                     border border-gray-200 dark:border-[rgba(255,255,255,0.1)]
                     text-gray-700 dark:text-[#EBEBEB]
                     hover:bg-gray-50 dark:hover:bg-[rgba(60,60,60,0.9)]
                     hover:border-gray-300 dark:hover:border-[rgba(255,255,255,0.2)]
                     transition-all duration-200 shadow-sm"
        >
          Sign in or create an account
        </Link>
        <p className="mt-4 text-center text-sm text-gray-500 dark:text-[#707070]">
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
  /*
   * ── HOME PAGE SIDE PADDING ───────────────────────────────────────────────
   * px-6 / px-10 / px-16 = side padding at sm/lg breakpoints
   * py-10 = top/bottom padding              (try py-12 for more space)
   */
  return (
    <div className="w-full py-10 px-6 sm:px-10 lg:px-16">
      <SetupGuide />
      <YourSessions />
      <LappFramework className="mb-10" />

      <>
        {/* SECTION HEADING SIZE → text-2xl, try text-3xl to go bigger */}
        <h2 className="mb-6 text-2xl font-semibold text-gray-900 dark:text-[#EBEBEB]">
          Start a New Conversation
        </h2>
        <ScenarioList />
      </>
    </div>
  );
}

export function Home() {
  const trpc = useTRPC();
  const { data: authData, isLoading, isFetching } = useQuery(trpc.auth.me.queryOptions());
  const isSignedIn = Boolean(authData?.user && authData.user.role !== 'GUEST');

  if (isLoading || (isFetching && !isSignedIn)) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-73px)]">
        <div
          className="w-9 h-9 rounded-full border-2
                        border-[rgba(130,167,161,0.3)] border-t-[rgba(130,167,161,0.9)]
                        animate-spin"
        />
      </div>
    );
  }

  if (!authData?.user) return <LandingPage />;
  return <AuthenticatedHome />;
}
