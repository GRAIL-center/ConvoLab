/**
 * Guided intake for interpersonal practice (#319), in place of the single
 * free-text box. Used by the custom-scenario invitation page and the staff
 * quick-start. Public guests never see it.
 *
 * Flow: starter template (optional) → fields → interpersonal.prepare (safety
 * screen, then elaboration) → preview → onStart(draft). A safety hit shows the
 * support screen and never a preview.
 */
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTRPC } from '../../api/trpc';
import { AnimatedEllipsis } from '../CustomScenarioForm';
import {
  CONVERSATION_TYPES,
  EMPTY_INTAKE,
  INTENSITIES,
  type IntakeValues,
  intakeIsComplete,
  LIMITS,
  REACTIONS,
  RELATIONSHIPS,
  STARTER_TEMPLATES,
  toIntakePayload,
} from './intakeOptions';
import { type SafetyCategory, SupportScreen } from './SupportScreen';

const PREPARE_STEPS = [
  'Checking your scenario',
  'Creating your conversation partner',
  'Preparing coaching guidance',
];

type Outcome =
  | { kind: 'form' }
  | { kind: 'ready'; name: string; persona: string; draft: string }
  | { kind: 'support'; category: SafetyCategory }
  | { kind: 'refused'; reason: string }
  | { kind: 'retry' };

interface Props {
  /** Present on the invitation page; staff use their own role instead. */
  invitationToken?: string;
  onStart: (draft: string, preview: { name: string; persona: string }) => void;
  onCancel?: () => void;
  isStarting?: boolean;
  startError?: string | null;
  startLabel?: string;
}

const inputClass =
  'mt-1 block w-full rounded-lg border border-gray-300 bg-white p-3 text-base text-gray-900 shadow-sm focus:border-[rgba(60,140,130,1)] focus:outline-none focus:ring-2 focus:ring-[rgba(134,199,194,0.5)] dark:border-[rgba(212,232,229,0.2)] dark:bg-[rgba(30,30,30,0.9)] dark:text-[#EBEBEB]';
const labelClass = 'block text-sm font-semibold text-gray-800 dark:text-[#EBEBEB]';
const hintClass = 'mt-1 text-xs text-gray-500 dark:text-[#A0A0A0]';
const primaryBtn =
  'w-full rounded-lg bg-[rgba(40,110,100,1)] px-4 py-3 font-medium text-white hover:bg-[rgba(30,90,82,1)] disabled:cursor-not-allowed disabled:bg-gray-400 sm:flex-1';
const secondaryBtn =
  'w-full rounded-lg border border-gray-300 px-4 py-3 font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed dark:border-[rgba(212,232,229,0.2)] dark:text-[#D0D0D0] dark:hover:bg-[rgba(212,232,229,0.06)] sm:flex-1';

function Pills<K extends string>({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: readonly (readonly [K, string])[];
  value: K | '';
  onChange: (v: K) => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={name}>
      {options.map(([key, label]) => {
        const selected = value === key;
        return (
          // biome-ignore lint/a11y/useSemanticElements: pill buttons read better than native radios here
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(key)}
            className={`rounded-full border px-3 py-2 text-sm transition-colors ${
              selected
                ? 'border-[rgba(60,140,130,1)] bg-[rgba(134,199,194,0.2)] font-medium text-[rgba(30,80,72,1)] dark:text-[#EBEBEB]'
                : 'border-gray-300 text-gray-700 hover:border-gray-400 dark:border-[rgba(212,232,229,0.2)] dark:text-[#C0C0C0]'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function InterpersonalIntake({
  invitationToken,
  onStart,
  onCancel,
  isStarting = false,
  startError,
  startLabel = 'Start conversation',
}: Props) {
  const trpc = useTRPC();
  const [values, setValues] = useState<IntakeValues>(EMPTY_INTAKE);
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'form' });
  const [step, setStep] = useState(0);

  const prepare = useMutation({
    ...trpc.interpersonal.prepare.mutationOptions(),
    onSuccess: (data) => {
      if (data.status === 'ready') {
        setOutcome({ kind: 'ready', name: data.name, persona: data.persona, draft: data.draft });
      } else if (data.status === 'support') {
        setOutcome({ kind: 'support', category: data.category as SafetyCategory });
      } else if (data.status === 'refused') {
        setOutcome({ kind: 'refused', reason: data.refusalReason });
      } else {
        setOutcome({ kind: 'retry' });
      }
    },
  });

  useEffect(() => {
    if (!prepare.isPending) {
      setStep(0);
      return;
    }
    const t = setInterval(() => setStep((s) => Math.min(s + 1, PREPARE_STEPS.length - 1)), 1800);
    return () => clearInterval(t);
  }, [prepare.isPending]);

  const set = <K extends keyof IntakeValues>(key: K, v: IntakeValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: v }));

  const submit = () => {
    if (!intakeIsComplete(values)) return;
    setOutcome({ kind: 'form' });
    prepare.mutate({ intake: toIntakePayload(values), invitationToken });
  };

  const backToForm = () => setOutcome({ kind: 'form' });

  if (outcome.kind === 'support') {
    return (
      <SupportScreen
        category={outcome.category}
        actions={
          <>
            {outcome.category === 'harassment_or_manipulation' ? (
              <button type="button" onClick={backToForm} className={secondaryBtn}>
                Edit my scenario
              </button>
            ) : (
              // A fresh form, not the same text: this scenario is not one we role-play.
              <button
                type="button"
                onClick={() => {
                  setValues(EMPTY_INTAKE);
                  backToForm();
                }}
                className={secondaryBtn}
              >
                Practise a different conversation
              </button>
            )}
            {onCancel && (
              <button type="button" onClick={onCancel} className={secondaryBtn}>
                Close
              </button>
            )}
          </>
        }
      />
    );
  }

  if (outcome.kind === 'ready') {
    return (
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-[rgba(60,140,130,1)]">
          Your practice conversation
        </p>
        <h2 className="mt-1 text-2xl font-bold text-gray-900 dark:text-[#EBEBEB]">
          {outcome.name}
        </h2>
        <p className="mt-1 text-gray-600 dark:text-[#B5B5B5]">Talking with: {outcome.persona}</p>
        <div className="mt-4 rounded-xl bg-[rgba(134,199,194,0.12)] p-4 text-sm text-gray-700 dark:text-[#B5B5B5]">
          <p className="font-medium text-gray-900 dark:text-[#EBEBEB]">How this works</p>
          <p className="mt-1">
            You start the conversation. Your coach will first look at how you open it, then at how
            you listen and respond as it goes on. Only you can see the coach.
          </p>
        </div>
        {startError && <p className="mt-3 text-sm text-red-600">{startError}</p>}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
          <button type="button" onClick={backToForm} disabled={isStarting} className={secondaryBtn}>
            Edit details
          </button>
          <button
            type="button"
            onClick={() => onStart(outcome.draft, { name: outcome.name, persona: outcome.persona })}
            disabled={isStarting}
            className={primaryBtn}
          >
            {isStarting ? 'Starting…' : startLabel}
          </button>
        </div>
      </div>
    );
  }

  const situationLength = values.situation.trim().length;

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 dark:text-[#EBEBEB]">
        Practise a hard conversation
      </h2>
      <p className="mt-2 text-gray-600 dark:text-[#B5B5B5]">
        Tell us a little about it. We'll set up someone to practise with, and a coach to help.
      </p>

      <section className="mt-5">
        <p className={labelClass}>Start from an example (optional)</p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {STARTER_TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={values.templateId === t.id}
              onClick={() => setValues({ ...t.values, templateId: t.id })}
              className={`rounded-lg border px-3 py-2.5 text-left text-sm transition-colors ${
                values.templateId === t.id
                  ? 'border-[rgba(60,140,130,1)] bg-[rgba(134,199,194,0.2)] font-medium text-[rgba(30,80,72,1)] dark:text-[#EBEBEB]'
                  : 'border-gray-300 text-gray-700 hover:border-gray-400 dark:border-[rgba(212,232,229,0.2)] dark:text-[#C0C0C0]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      <form
        className="mt-6 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset disabled={prepare.isPending} className="space-y-5">
          <div>
            <p className={labelClass}>What kind of conversation is it?</p>
            <Pills
              name="Conversation type"
              options={CONVERSATION_TYPES}
              value={values.conversationType}
              onChange={(v) => set('conversationType', v)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="intake-who" className={labelClass}>
                Who is it with?
              </label>
              <select
                id="intake-who"
                value={values.relationship}
                onChange={(e) =>
                  set('relationship', e.target.value as IntakeValues['relationship'])
                }
                className={inputClass}
              >
                <option value="" disabled>
                  Choose…
                </option>
                {RELATIONSHIPS.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="intake-name" className={labelClass}>
                Their first name <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <input
                id="intake-name"
                value={values.partnerName}
                onChange={(e) => set('partnerName', e.target.value)}
                maxLength={30}
                autoComplete="off"
                className={inputClass}
              />
            </div>
          </div>

          {values.relationship === 'other' && (
            <div>
              <label htmlFor="intake-other" className={labelClass}>
                Who is that?
              </label>
              <input
                id="intake-other"
                value={values.otherWho}
                onChange={(e) => set('otherWho', e.target.value)}
                maxLength={60}
                placeholder="For example: my landlord"
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label htmlFor="intake-situation" className={labelClass}>
              What's going on?
            </label>
            <textarea
              id="intake-situation"
              value={values.situation}
              onChange={(e) => set('situation', e.target.value)}
              maxLength={LIMITS.situationMax}
              rows={4}
              className={inputClass}
            />
            <div className={`${hintClass} flex justify-between gap-3`}>
              <span>Use first names only, and leave out anything that could identify someone.</span>
              <span className="shrink-0">
                {situationLength}/{LIMITS.situationMax}
              </span>
            </div>
          </div>

          <div>
            <p className={labelClass}>How do they usually react?</p>
            <Pills
              name="Usual reaction"
              options={REACTIONS}
              value={values.reaction}
              onChange={(v) => set('reaction', v)}
            />
          </div>

          <div>
            <label htmlFor="intake-worry" className={labelClass}>
              What are you worried about?{' '}
              <span className="font-normal text-gray-500">(optional)</span>
            </label>
            <input
              id="intake-worry"
              value={values.worry}
              onChange={(e) => set('worry', e.target.value)}
              maxLength={LIMITS.shortMax}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="intake-outcome" className={labelClass}>
              What would a good outcome look like?{' '}
              <span className="font-normal text-gray-500">(optional)</span>
            </label>
            <input
              id="intake-outcome"
              value={values.goodOutcome}
              onChange={(e) => set('goodOutcome', e.target.value)}
              maxLength={LIMITS.shortMax}
              className={inputClass}
            />
          </div>

          <div>
            <p className={labelClass}>How should they respond in practice?</p>
            <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Intensity">
              {INTENSITIES.map(([key, label, hint]) => (
                // biome-ignore lint/a11y/useSemanticElements: segmented control
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={values.intensity === key}
                  onClick={() => set('intensity', key)}
                  className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    values.intensity === key
                      ? 'border-[rgba(60,140,130,1)] bg-[rgba(134,199,194,0.2)]'
                      : 'border-gray-300 hover:border-gray-400 dark:border-[rgba(212,232,229,0.2)]'
                  }`}
                >
                  <span className="block text-sm font-medium text-gray-900 dark:text-[#EBEBEB]">
                    {label}
                  </span>
                  <span className="block text-xs text-gray-500 dark:text-[#A0A0A0]">{hint}</span>
                </button>
              ))}
            </div>
          </div>
        </fieldset>

        {outcome.kind === 'refused' && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {outcome.reason}
          </p>
        )}
        {outcome.kind === 'retry' && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            We couldn't check your scenario just now. Please try again in a moment.
          </p>
        )}
        {prepare.error && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {prepare.error.message || 'Something went wrong. Please try again.'}
          </p>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          {onCancel && (
            <button type="button" onClick={onCancel} className={secondaryBtn}>
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={prepare.isPending || !intakeIsComplete(values)}
            className={primaryBtn}
          >
            {prepare.isPending ? (
              <span>
                {PREPARE_STEPS[step]}
                <AnimatedEllipsis />
              </span>
            ) : (
              'Set up my conversation'
            )}
          </button>
        </div>
        {!intakeIsComplete(values) && (
          <p className={hintClass}>
            Choose the kind of conversation, who it's with and how they react, and describe what's
            going on in at least {LIMITS.situationMin} characters.
          </p>
        )}
      </form>
    </div>
  );
}
