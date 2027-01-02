import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useTRPC } from '../api/trpc';
import { muted, panel, serif } from '../pages/practice/ui';
import { cardInteraction, pageHeading } from './shellUi';

interface Session {
  id: string | number;
  startedAt: string;
  messageCount: number;
  scenario?: {
    name: string;
    partnerPersona?: string;
  };
}

function formatRelativeTime(date: string | Date): string {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();

  if (diffMs < 0) return d.toLocaleDateString();

  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return d.toLocaleDateString();
}

export function YourSessions() {
  const trpc = useTRPC();
  const navigate = useNavigate();

  const { data: authData, isLoading: userLoading } = useQuery(trpc.auth.me.queryOptions());
  const { data: sessions, isLoading: sessionsLoading } = useQuery(
    trpc.session.listMine.queryOptions()
  );

  const isLoading = userLoading || sessionsLoading;

  if (!isLoading && !authData?.user) {
    return (
      <div className={`${panel} mb-10 p-6`}>
        <h2 className="mb-2 text-base font-semibold">Welcome</h2>
        <p className={muted}>
          Sign in or use an invitation link to start practicing conversations.
        </p>
      </div>
    );
  }

  if (isLoading || !sessions || !Array.isArray(sessions) || sessions.length === 0) {
    // Show empty state when not loading and authenticated but no sessions
    if (
      !isLoading &&
      authData?.user &&
      (!sessions || (sessions as unknown as Session[]).length === 0)
    ) {
      return (
        <div className="mb-10">
          <h2 className={`${pageHeading} mb-5`}>Your conversations</h2>
          <div className={`${panel} p-6 text-center`}>
            <p className={muted}>No conversations yet. Start one below!</p>
          </div>
        </div>
      );
    }
    return null;
  }

  return (
    <div className="mb-10">
      <h2 className={`${pageHeading} mb-5`}>Your conversations</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(sessions as Session[]).map((session) => (
          <button
            key={session.id}
            type="button"
            onClick={() => navigate(`/conversation/${session.id}`)}
            className={`${panel} ${cardInteraction} p-5 text-left`}
          >
            <div className={`${serif} text-[1.1rem] font-medium leading-snug tracking-[-0.01em]`}>
              {session.scenario?.name || 'Conversation'}
            </div>
            {session.scenario?.partnerPersona && (
              <div className={`mt-0.5 text-sm ${muted}`}>
                with {session.scenario.partnerPersona}
              </div>
            )}
            <div className={`mt-4 flex items-center justify-between text-xs ${muted}`}>
              <span>{session.messageCount} messages</span>
              <span>{formatRelativeTime(session.startedAt)}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
