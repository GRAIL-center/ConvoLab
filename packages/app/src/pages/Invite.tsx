import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTRPC } from '../api/trpc';
import {
  AnimatedEllipsis,
  ELABORATION_STEPS,
  useElaboration,
} from '../components/CustomScenarioForm';
import { SupportScreen } from '../components/interpersonal/SupportScreen';
import { SignOutConfirmDialog } from '../components/SignOutConfirmDialog';
import { errorBox, insetBox, noticeBox, textField } from '../components/shellUi';
import { apiUrl } from '../lib/apiUrl';
import { clearAuthToken, nativeAuthHeaders, setAuthToken } from '../lib/authToken';
import {
  accent,
  muted,
  panel,
  primaryButton,
  secondaryButton,
  serif,
  soft,
  textLink,
} from './practice/ui';

const pageWrap = 'mx-auto w-full max-w-lg px-6 py-12 sm:py-16';
const cardHeading = `${serif} text-[clamp(1.5rem,3vw,1.9rem)] font-medium leading-[1.15] tracking-[-0.02em]`;
const statusCard = `${panel} p-6 text-center sm:p-8`;

export function Invite() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  // Elaboration state from shared hook
  const {
    description: customDescription,
    setDescription: setCustomDescription,
    elaborated: elaborationPreview,
    refusalReason,
    safetyCategory,
    elaborationStep,
    canElaborate,
    isPending: isElaborating,
    error: elaborationError,
    elaborate: handleCreatePartner,
    reset: handleTryAgain,
  } = useElaboration();

  // Get current user to show appropriate sign-out messaging
  const { data: authData } = useQuery(trpc.auth.me.queryOptions());
  const user = authData?.user;
  const isGuest = user?.role === 'GUEST';
  const hasUsage = (user?.sessionCount ?? 0) > 0;
  const {
    data: invitation,
    isLoading,
    error,
  } = useQuery({
    ...trpc.invitation.validate.queryOptions({ token: token! }),
    enabled: !!token,
    retry: false,
  });

  const claimMutation = useMutation({
    ...trpc.invitation.claim.mutationOptions(),
    onSuccess: (data) => {
      // Only ever present inside the native app (plan 18, step 4).
      if (data.authToken) setAuthToken(data.authToken);

      // Invalidate auth query so UserMenu updates to show guest state
      queryClient.invalidateQueries(trpc.auth.me.pathFilter());

      // Navigate to conversation
      navigate(`/conversation/${data.sessionId}`);
    },
  });

  if (!token) {
    return (
      <div className={pageWrap}>
        <div className={statusCard}>
          <h2 className={cardHeading}>Invalid link</h2>
          <p className={`mt-2 ${muted}`}>No invitation token provided.</p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className={pageWrap}>
        <div className={`text-center ${muted}`}>Loading invitation...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={pageWrap}>
        <div className={statusCard}>
          <h2 className={cardHeading}>Invalid invitation</h2>
          <p className={`mt-2 ${muted}`}>This invitation is invalid or has expired.</p>
        </div>
      </div>
    );
  }

  if (!invitation) {
    return null;
  }

  // Determine if this is a custom scenario invitation
  const isCustomScenario = invitation?.allowCustomScenario && !invitation?.scenario;
  const hasExistingPartner = !!invitation?.existingCustomPartner;

  const handleStartConversation = () => {
    if (isCustomScenario && elaborationPreview) {
      // Custom scenario with preview - pass pre-elaborated prompts
      claimMutation.mutate({
        token,
        customDescription: customDescription.trim(),
        elaborated: {
          name: elaborationPreview.name,
          persona: elaborationPreview.persona,
          partnerPrompt: elaborationPreview.partnerPrompt,
          coachPrompt: elaborationPreview.coachPrompt,
        },
        // Lets the server keep the previewed prompts instead of rewriting them (B47).
        signature: elaborationPreview.signature,
      });
    } else {
      // Predefined scenario
      claimMutation.mutate({ token });
    }
  };

  const handleContinueExisting = () => {
    if (invitation?.existingCustomPartner) {
      navigate(`/conversation/${invitation.existingCustomPartner.sessionId}`);
    }
  };

  const handleSignOut = async (unclaim = false) => {
    const url = apiUrl(unclaim ? '/api/auth/logout?unclaim=true' : '/api/auth/logout');
    try {
      // Carry the native bearer (guest unclaim needs it) and drop the token.
      await fetch(url, { method: 'POST', credentials: 'include', headers: nativeAuthHeaders() });
      clearAuthToken();
      setShowSignOutConfirm(false);
      queryClient.invalidateQueries(trpc.auth.me.pathFilter());
      queryClient.invalidateQueries(trpc.invitation.validate.pathFilter());
    } catch (error) {
      console.error('Failed to sign out:', error);
    }
  };

  return (
    <div className={pageWrap}>
      <div className={`${panel} p-6 sm:p-8`}>
        {invitation.scenario ? (
          <>
            <h1 className={cardHeading}>{invitation.scenario.name}</h1>
            <p className={`mt-2 ${soft}`}>{invitation.scenario.description}</p>

            <div className={`${insetBox} mt-4 p-4`}>
              <h3 className={`text-sm font-medium ${muted}`}>You'll be talking with:</h3>
              <p className={`mt-1 font-semibold ${accent}`}>{invitation.scenario.partnerPersona}</p>
            </div>
          </>
        ) : hasExistingPartner ? (
          // Show existing custom partner (already created)
          <>
            <h1 className={cardHeading}>Your conversation partner</h1>
            <div className={`${insetBox} mt-4 p-4`}>
              <h3 className="font-medium">{invitation.existingCustomPartner!.persona}</h3>
              <p className={`mt-2 text-sm ${soft}`}>
                Based on: "{invitation.existingCustomPartner!.description.slice(0, 100)}
                {invitation.existingCustomPartner!.description.length > 100 ? '...' : ''}"
              </p>
            </div>
            <p className={`mt-4 text-sm ${muted}`}>
              Your conversation partner is ready. Continue where you left off.
            </p>
          </>
        ) : isCustomScenario ? (
          elaborationPreview ? (
            // Show preview after elaboration
            <>
              <h1 className={cardHeading}>{elaborationPreview.name}</h1>
              <p className={`mt-1 ${soft}`}>Talking with: {elaborationPreview.persona}</p>
              <div className={`${insetBox} mt-4 p-4`}>
                <p className={`text-sm ${soft}`}>
                  Based on: "{customDescription.slice(0, 100)}
                  {customDescription.length > 100 ? '...' : ''}"
                </p>
              </div>
              <p className={`mt-4 text-sm ${muted}`}>
                Ready to start? You'll practice with this partner while a coach provides guidance.
              </p>
            </>
          ) : refusalReason ? (
            // Show refusal with option to revise
            <>
              {safetyCategory ? (
                <SupportScreen category={safetyCategory} />
              ) : (
                <>
                  <h1 className={cardHeading}>Let's try something else</h1>
                  <div className={`${noticeBox} mt-4`}>
                    <p>{refusalReason}</p>
                  </div>
                </>
              )}
              <div className="mt-4">
                <label htmlFor="description" className="mb-1.5 block text-sm font-medium">
                  Revise your description:
                </label>
                <textarea
                  id="description"
                  value={customDescription}
                  onChange={(e) => setCustomDescription(e.target.value)}
                  className={`${textField} min-h-[120px]`}
                  maxLength={2000}
                  disabled={isElaborating}
                  // biome-ignore lint/a11y/noAutofocus: Intentional UX for form input
                  autoFocus
                />
                <p className={`mt-2 text-sm ${muted}`}>
                  Try describing a realistic conversation you'd like to practice—like a difficult
                  coworker, family member, or someone you need to have a tough talk with.
                </p>
              </div>
            </>
          ) : (
            // Show description input
            <>
              <h1 className={cardHeading}>Describe your conversation partner</h1>
              <p className={`mt-2 ${soft}`}>
                Tell us about the person you want to practice talking to. Be specific about their
                personality, your relationship, and the situation.
              </p>

              <div className="mt-4">
                <label htmlFor="description" className="mb-1.5 block text-sm font-medium">
                  Who do you want to practice with?
                </label>
                <textarea
                  id="description"
                  value={customDescription}
                  onChange={(e) => setCustomDescription(e.target.value)}
                  placeholder="Example: My manager who micromanages everything and doesn't trust me to do my job. They constantly check in and question my decisions."
                  className={`${textField} min-h-[120px]`}
                  maxLength={2000}
                  disabled={isElaborating}
                  // biome-ignore lint/a11y/noAutofocus: Intentional UX for form input
                  autoFocus
                />
                <div className={`mt-1.5 flex justify-between text-xs ${muted}`}>
                  <span>
                    {customDescription.length < 10 && customDescription.length > 0
                      ? `${10 - customDescription.length} more characters needed`
                      : 'At least 10 characters'}
                  </span>
                  <span>{customDescription.length}/2000</span>
                </div>
              </div>
            </>
          )
        ) : (
          <>
            <h1 className={cardHeading}>Conversation practice</h1>
            <p className={`mt-2 ${soft}`}>You've been invited to practice conversations.</p>
          </>
        )}

        <div
          className={`${insetBox} mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3`}
        >
          <span className={`text-sm ${muted}`}>{invitation.quota.label || 'Token quota'}</span>
          <span className="font-medium">
            {invitation.quota.remaining.toLocaleString()} /{' '}
            {invitation.quota.total.toLocaleString()} tokens
          </span>
        </div>

        {invitation.claimed && (
          <div className={`${noticeBox} mt-4`}>
            This invitation has already been claimed. You can continue your conversation.
          </div>
        )}

        {/* Button section - different flows for custom vs predefined scenarios */}
        {hasExistingPartner ? (
          // Existing custom partner: just continue
          <button
            type="button"
            onClick={handleContinueExisting}
            disabled={invitation.quota.remaining === 0}
            className={`${primaryButton} mt-6 w-full`}
          >
            {invitation.quota.remaining === 0 ? 'No quota remaining' : 'Continue Conversation'}
          </button>
        ) : isCustomScenario && !elaborationPreview ? (
          // Custom scenario: first step - create partner (or retry after refusal)
          <button
            type="button"
            onClick={handleCreatePartner}
            disabled={isElaborating || !canElaborate}
            className={`${primaryButton} mt-6 w-full`}
          >
            {isElaborating ? (
              <span>
                {ELABORATION_STEPS[elaborationStep]}
                <AnimatedEllipsis />
              </span>
            ) : refusalReason ? (
              'Try Again'
            ) : (
              'Create Partner'
            )}
          </button>
        ) : isCustomScenario && elaborationPreview ? (
          // Custom scenario: second step - confirm or retry
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
            <button
              type="button"
              onClick={handleTryAgain}
              disabled={claimMutation.isPending}
              className={`${secondaryButton} w-full px-5 sm:flex-1`}
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={handleStartConversation}
              disabled={claimMutation.isPending || invitation.quota.remaining === 0}
              className={`${primaryButton} w-full px-5 sm:flex-1`}
            >
              {claimMutation.isPending ? 'Starting...' : 'Start Conversation'}
            </button>
          </div>
        ) : (
          // Predefined scenario: direct start
          <button
            type="button"
            onClick={handleStartConversation}
            disabled={claimMutation.isPending || invitation.quota.remaining === 0}
            className={`${primaryButton} mt-6 w-full`}
          >
            {claimMutation.isPending
              ? 'Starting...'
              : invitation.quota.remaining === 0
                ? 'No quota remaining'
                : 'Start Conversation'}
          </button>
        )}

        {/* Error messages */}
        {elaborationError && (
          <div className={`${errorBox} mt-3`}>
            <p className="text-center">
              {elaborationError.message || 'Failed to create partner. Please try again.'}
            </p>
          </div>
        )}
        {claimMutation.error && (
          <div className={`${errorBox} mt-3`}>
            <p className="text-center">
              {claimMutation.error.message || 'Failed to start conversation. Please try again.'}
            </p>
          </div>
        )}

        <div className="mt-6 space-y-2 border-t border-black/[0.08] pt-4 dark:border-white/[0.08]">
          <p className={`text-center text-sm ${muted}`}>
            Want to save your progress?{' '}
            <Link
              to="/login"
              className={`font-medium ${accent} underline-offset-4 hover:underline ${textLink}`}
            >
              Sign in
            </Link>
          </p>
          {isGuest && (
            <p className={`text-center text-xs ${muted}`}>
              <button
                type="button"
                onClick={() => setShowSignOutConfirm(true)}
                className={`underline ${textLink}`}
              >
                Sign out
              </button>{' '}
              to free up this invitation
            </p>
          )}
        </div>
      </div>

      {/* Sign out confirmation dialog */}
      {showSignOutConfirm && (
        <SignOutConfirmDialog
          hasUsage={hasUsage}
          onSignOut={handleSignOut}
          onCancel={() => setShowSignOutConfirm(false)}
        />
      )}
    </div>
  );
}
