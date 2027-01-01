/**
 * CustomScenarioForm - Shared component for creating custom conversation scenarios.
 *
 * Handles the full flow:
 * 1. Description input with character count
 * 2. Elaboration with animated loading states
 * 3. Preview display with name/persona
 * 4. "Try again" flow for revisions
 * 5. Error/refusal handling
 *
 * Also exports:
 * - useElaboration hook for custom integrations
 * - AnimatedEllipsis component
 * - ELABORATION_STEPS array
 *
 * Used by:
 * - Invite.tsx (guests claiming custom invitations)
 * - ScenarioList.tsx (the /home quick-start)
 */
import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useTRPC } from '../api/trpc';
import { muted, primaryButton, secondaryButton, serif, soft } from '../pages/practice/ui';
import { type SafetyCategory, SupportScreen } from './interpersonal/SupportScreen';
import { errorBox, insetBox, noticeBox, textField } from './shellUi';

const formHeading = `${serif} text-[1.4rem] font-medium leading-tight tracking-[-0.015em]`;
/** Two buttons side by side from sm; stacked full width on phones so neither label overflows. */
const buttonRow = 'mt-6 flex flex-col-reverse gap-3 sm:flex-row';
const rowButton = 'w-full px-5 sm:flex-1';

export const ELABORATION_STEPS = [
  'Understanding your scenario',
  'Creating your conversation partner',
  'Preparing coaching guidance',
];

export interface ElaboratedScenario {
  name: string;
  persona: string;
  partnerPrompt: string;
  coachPrompt: string;
  /** Server signature over this result; startNew trusts the prompts only with it (B28). */
  signature?: string;
}

interface CustomScenarioFormProps {
  /** Called when user confirms the elaborated scenario */
  onConfirm: (description: string, elaborated: ElaboratedScenario) => void;
  /** Called when user cancels */
  onCancel: () => void;
  /** Whether the confirm action is in progress */
  isConfirming?: boolean;
  /** Label for the confirm button (default: "Start Conversation") */
  confirmLabel?: string;
  /** Label while confirming (default: "Starting...") */
  confirmingLabel?: string;
}

export function AnimatedEllipsis() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setStep((prev) => (prev + 1) % 3);
    }, 400);
    return () => clearInterval(interval);
  }, []);

  // Fixed-width ellipsis: ".  " → ".. " → "..."
  const frames = ['.\u00A0\u00A0', '..\u00A0', '...'];
  return <span>{frames[step]}</span>;
}

/**
 * Hook for managing custom scenario elaboration state.
 * Use this when you need more control over the UI than CustomScenarioForm provides.
 */
export function useElaboration() {
  const trpc = useTRPC();
  const [description, setDescription] = useState('');
  const [elaborationStep, setElaborationStep] = useState(0);
  const [elaborated, setElaborated] = useState<ElaboratedScenario | null>(null);
  const [refusalReason, setRefusalReason] = useState<string | null>(null);
  // The safety screen matched the description (22 Dec 2026): show support,
  // not a refusal.
  const [safetyCategory, setSafetyCategory] = useState<SafetyCategory | null>(null);

  const elaborate = useMutation({
    ...trpc.scenario.elaborate.mutationOptions(),
    onSuccess: (data) => {
      if (data.success) {
        setRefusalReason(null);
        setSafetyCategory(null);
        setElaborated({
          name: data.name,
          persona: data.persona,
          partnerPrompt: data.partnerPrompt,
          coachPrompt: data.coachPrompt,
          signature: 'signature' in data ? data.signature : undefined,
        });
      } else {
        setRefusalReason(data.refusalReason);
        setSafetyCategory(
          'safetyCategory' in data ? (data.safetyCategory as SafetyCategory) : null
        );
        setElaborated(null);
      }
    },
  });

  // Cycle through elaboration steps while elaborating
  useEffect(() => {
    if (!elaborate.isPending) {
      setElaborationStep(0);
      return;
    }

    const interval = setInterval(() => {
      setElaborationStep((prev) => (prev < ELABORATION_STEPS.length - 1 ? prev + 1 : prev));
    }, 1500);

    return () => clearInterval(interval);
  }, [elaborate.isPending]);

  const canElaborate = description.trim().length >= 10 && description.length <= 2000;

  const handleElaborate = useCallback(() => {
    if (!canElaborate) return;
    elaborate.mutate({ description: description.trim() });
  }, [canElaborate, description, elaborate.mutate]);

  const reset = useCallback(() => {
    setElaborated(null);
    setRefusalReason(null);
    setSafetyCategory(null);
    elaborate.reset();
  }, [elaborate.reset]);

  return {
    // State
    description,
    setDescription,
    elaborated,
    refusalReason,
    safetyCategory,
    // "Change my description" from the support screen: clear the refusal
    // reason too, or it lands on the refusal screen instead of the form (B42).
    clearSafety: reset,
    elaborationStep,
    canElaborate,
    // Mutation state
    isPending: elaborate.isPending,
    error: elaborate.error,
    // Actions
    elaborate: handleElaborate,
    reset,
  };
}

export function CustomScenarioForm({
  onConfirm,
  onCancel,
  isConfirming = false,
  confirmLabel = 'Start Conversation',
  confirmingLabel = 'Starting...',
}: CustomScenarioFormProps) {
  const {
    description,
    setDescription,
    elaborated,
    refusalReason,
    safetyCategory,
    clearSafety,
    elaborationStep,
    canElaborate,
    isPending,
    error,
    elaborate,
    reset,
  } = useElaboration();

  const handleConfirm = () => {
    if (!elaborated) return;
    onConfirm(description.trim(), elaborated);
  };

  // Preview state - show the elaborated result
  if (elaborated) {
    return (
      <div>
        <h3 className={formHeading}>{elaborated.name}</h3>
        <p className={`mt-1 ${soft}`}>Talking with: {elaborated.persona}</p>

        <div className={`${insetBox} mt-4 p-4`}>
          <p className={`text-sm ${soft}`}>
            Based on: "{description.slice(0, 100)}
            {description.length > 100 ? '...' : ''}"
          </p>
        </div>

        <p className={`mt-4 text-sm ${muted}`}>
          Ready to start? You'll practice with this partner while a coach provides guidance.
        </p>

        <div className={buttonRow}>
          <button
            type="button"
            onClick={reset}
            disabled={isConfirming}
            className={`${secondaryButton} ${rowButton}`}
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isConfirming}
            className={`${primaryButton} ${rowButton}`}
          >
            {isConfirming ? confirmingLabel : confirmLabel}
          </button>
        </div>
      </div>
    );
  }

  // Safety screen matched: support resources instead of a partner
  if (safetyCategory) {
    return (
      <SupportScreen
        category={safetyCategory}
        actions={
          <>
            <button type="button" onClick={onCancel} className={`${secondaryButton} ${rowButton}`}>
              Close
            </button>
            <button type="button" onClick={clearSafety} className={`${primaryButton} ${rowButton}`}>
              Change my description
            </button>
          </>
        }
      />
    );
  }

  // Refusal state - AI declined, let user revise
  if (refusalReason) {
    return (
      <div>
        <h3 className={formHeading}>Let's try something else</h3>

        <div className={`${noticeBox} mt-4`}>
          <p>{refusalReason}</p>
        </div>

        <div className="mt-4">
          <label htmlFor="description-revise" className="mb-1.5 block text-sm font-medium">
            Revise your description:
          </label>
          <textarea
            id="description-revise"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={`${textField} min-h-[120px]`}
            maxLength={2000}
            disabled={isPending}
          />
          <p className={`mt-2 text-sm ${muted}`}>
            Try describing a realistic conversation you'd like to practice—like a difficult
            coworker, family member, or someone you need to have a tough talk with.
          </p>
        </div>

        <div className={buttonRow}>
          <button type="button" onClick={onCancel} className={`${secondaryButton} ${rowButton}`}>
            Cancel
          </button>
          <button
            type="button"
            onClick={elaborate}
            disabled={isPending || !canElaborate}
            className={`${primaryButton} ${rowButton}`}
          >
            {isPending ? (
              <span>
                {ELABORATION_STEPS[elaborationStep]}
                <AnimatedEllipsis />
              </span>
            ) : (
              'Try Again'
            )}
          </button>
        </div>
      </div>
    );
  }

  // Initial state - description input
  return (
    <div>
      <h3 className={formHeading}>Describe your conversation partner</h3>
      <p className={`mt-2 ${soft}`}>
        Tell us about the person you want to practice talking to. Be specific about their
        personality, your relationship, and the situation.
      </p>

      <div className="mt-4">
        <label htmlFor="description-input" className="mb-1.5 block text-sm font-medium">
          Who do you want to practice with?
        </label>
        <textarea
          id="description-input"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Example: My manager who micromanages everything and doesn't trust me to do my job. They constantly check in and question my decisions."
          className={`${textField} min-h-[120px]`}
          maxLength={2000}
          disabled={isPending}
        />
        <div className={`mt-1.5 flex justify-between text-xs ${muted}`}>
          <span>
            {description.length < 10 && description.length > 0
              ? `${10 - description.length} more characters needed`
              : 'At least 10 characters'}
          </span>
          <span>{description.length}/2000</span>
        </div>
      </div>

      {error && (
        <div className={`${errorBox} mt-3`}>
          <p className="text-center">
            {error.message || 'Failed to create partner. Please try again.'}
          </p>
        </div>
      )}

      <div className={buttonRow}>
        <button type="button" onClick={onCancel} className={`${secondaryButton} ${rowButton}`}>
          Cancel
        </button>
        <button
          type="button"
          onClick={elaborate}
          disabled={isPending || !canElaborate}
          className={`${primaryButton} ${rowButton}`}
        >
          {isPending ? (
            <span>
              {ELABORATION_STEPS[elaborationStep]}
              <AnimatedEllipsis />
            </span>
          ) : (
            'Preview Partner'
          )}
        </button>
      </div>
    </div>
  );
}
