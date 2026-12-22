/**
 * "Before you start" (#319), after the user has picked a persona.
 *
 * Hanna and Tomer, 19 Dec 2026: it starts with "Do you have a particular
 * conflict in mind?". Yes: the user describes it in their own words and the
 * partner is rewritten from it (after a safety check). No: the persona's
 * ready-made situation plays. Either way six dropdowns tailor it. The
 * dropdown questions come from the server (connected payload).
 */
import { useState } from 'react';
import { AnimatedEllipsis } from '../CustomScenarioForm';
import { BetaBadge } from './BetaBadge';

export interface SetupQuestion {
  id: string;
  label: string;
  hint?: string;
  options: { value: string; label: string }[];
  defaultValue: string;
  /** "Something else…" (value OTHER) opens a short answer in the user's own words. */
  allowOther?: boolean;
}

const OTHER = 'other';
const OTHER_MAX = 150;

const SITUATION_MIN = 20;
const SITUATION_MAX = 800;

const fieldClass =
  'mt-1 block w-full rounded-xl border border-[#d8d3c8] bg-[#fbfaf6] px-3 py-2.5 text-base text-[#24221d] focus:border-[#8a857b] focus:outline-none disabled:opacity-60 dark:border-[#34312c] dark:bg-[#1b1a17] dark:text-[#efece4]';
const labelClass = 'block text-sm font-semibold text-[#3a362f] dark:text-[#dedbd4]';
const choiceClass = (selected: boolean) =>
  `flex-1 rounded-xl border px-4 py-3 text-left transition-colors ${
    selected
      ? 'border-[#24221d] bg-[#eeeae1] dark:border-[#eeeae1] dark:bg-[#22211d]'
      : 'border-[#d8d3c8] hover:bg-[#eeeae1] dark:border-[#34312c] dark:hover:bg-[#22211d]'
  }`;

export function PersonaSetup({
  questions,
  partnerName,
  readyMadeSituation,
  busy,
  notice,
  onSubmit,
}: {
  questions: SetupQuestion[];
  partnerName: string;
  /** The persona's own situation, shown when the user answers No. */
  readyMadeSituation?: string;
  /** True while the server sets the conversation up. */
  busy: boolean;
  /** Why the user's description could not be used, if it could not. */
  notice: string | null;
  onSubmit: (
    answers: Record<string, string>,
    own?: { situation: string; partnerName?: string }
  ) => void;
}) {
  const [inMind, setInMind] = useState<'yes' | 'no' | null>(null);
  const [situation, setSituation] = useState('');
  const [ownName, setOwnName] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries(questions.map((q) => [q.id, q.defaultValue]))
  );

  const situationLength = situation.trim().length;
  const canStart =
    !busy && (inMind === 'no' || (inMind === 'yes' && situationLength >= SITUATION_MIN));

  const start = () => {
    if (!canStart) return;
    if (inMind === 'yes') {
      onSubmit(answers, {
        situation: situation.trim(),
        ...(ownName.trim() ? { partnerName: ownName.trim() } : {}),
      });
    } else {
      onSubmit(answers);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl py-4 text-left">
      <h2 className="font-serif text-3xl text-[#2e2b25] dark:text-[#f2efe7]">
        Before you start <BetaBadge className="ml-1" />
      </h2>

      <p className={`mt-4 ${labelClass} text-base`}>
        Do you have a particular conflict with {partnerName} in mind?
      </p>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row" role="radiogroup">
        {/* biome-ignore lint/a11y/useSemanticElements: two large choice buttons */}
        <button
          type="button"
          role="radio"
          aria-checked={inMind === 'yes'}
          onClick={() => setInMind('yes')}
          disabled={busy}
          className={choiceClass(inMind === 'yes')}
        >
          <span className="block font-medium text-[#24221d] dark:text-[#efece4]">Yes</span>
          <span className="block text-sm text-[#726d64] dark:text-[#9d9890]">
            I'll describe what's going on
          </span>
        </button>
        {/* biome-ignore lint/a11y/useSemanticElements: two large choice buttons */}
        <button
          type="button"
          role="radio"
          aria-checked={inMind === 'no'}
          onClick={() => setInMind('no')}
          disabled={busy}
          className={choiceClass(inMind === 'no')}
        >
          <span className="block font-medium text-[#24221d] dark:text-[#efece4]">No</span>
          <span className="block text-sm text-[#726d64] dark:text-[#9d9890]">
            Use a ready-made situation
          </span>
        </button>
      </div>

      {inMind === 'yes' && (
        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="setup-situation" className={labelClass}>
              What's going on?
            </label>
            <textarea
              id="setup-situation"
              value={situation}
              onChange={(e) => setSituation(e.target.value)}
              maxLength={SITUATION_MAX}
              rows={4}
              disabled={busy}
              placeholder="For example: what happened last time, what you want to change, what makes it hard to raise."
              className={fieldClass}
            />
            <div className="mt-1 flex justify-between gap-3 text-xs text-[#8c877d]">
              <span>Use first names only, and leave out anything that could identify someone.</span>
              <span className="shrink-0">
                {situationLength}/{SITUATION_MAX}
              </span>
            </div>
          </div>
          <div className="sm:w-1/2">
            <label htmlFor="setup-name" className={labelClass}>
              Their first name <span className="font-normal text-[#8c877d]">(optional)</span>
            </label>
            <input
              id="setup-name"
              value={ownName}
              onChange={(e) => setOwnName(e.target.value)}
              maxLength={30}
              autoComplete="off"
              disabled={busy}
              placeholder={partnerName}
              className={fieldClass}
            />
          </div>
        </div>
      )}

      {inMind === 'no' && readyMadeSituation && (
        <p className="mt-4 rounded-xl bg-[#eeeae1] px-4 py-3 text-sm text-[#5f5a51] dark:bg-[#22211d] dark:text-[#aaa59b]">
          The situation: {readyMadeSituation}
        </p>
      )}

      {inMind && (
        <>
          <p className="mt-6 text-sm text-[#726d64] dark:text-[#9d9890]">
            A few quick questions so {partnerName} feels more like the person you have in mind. All
            optional.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
            {questions.map((q) => (
              <div key={q.id}>
                <label htmlFor={`setup-${q.id}`} className={labelClass}>
                  {q.label}
                </label>
                <select
                  id={`setup-${q.id}`}
                  value={answers[q.id]}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  disabled={busy}
                  className={fieldClass}
                >
                  {q.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {q.allowOther && answers[q.id] === OTHER && (
                  <input
                    aria-label={`${q.label} In your own words`}
                    value={answers[`${q.id}Other`] ?? ''}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [`${q.id}Other`]: e.target.value }))
                    }
                    maxLength={OTHER_MAX}
                    disabled={busy}
                    placeholder="In your own words"
                    // biome-ignore lint/a11y/noAutofocus: the box appears because the user just asked for it
                    autoFocus
                    className={fieldClass}
                  />
                )}
                {q.hint && <p className="mt-1 text-xs text-[#8c877d]">{q.hint}</p>}
                {q.id === 'outcome' && answers.outcome === 'admit_wrong' && (
                  <p className="mt-1 text-xs text-[#6a655c] dark:text-[#9d9890]">
                    Worth knowing: you can't make them admit it. Being understood, or agreeing one
                    change, is often more within reach.
                  </p>
                )}
              </div>
            ))}
          </div>

          {notice && (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {notice}
            </p>
          )}

          <p className="mt-5 text-xs text-[#8c877d] dark:text-[#77736b]">
            This is practice, not therapy. {partnerName} is played by an AI.
          </p>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={start}
              disabled={!canStart}
              className="w-full rounded-xl bg-[#24221d] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#3a362f] disabled:opacity-45 sm:w-auto dark:bg-[#eeeae1] dark:text-[#151513] dark:hover:bg-white"
            >
              {busy ? (
                <span>
                  {inMind === 'yes'
                    ? `Setting up ${partnerName} from your description`
                    : 'Starting'}
                  <AnimatedEllipsis />
                </span>
              ) : (
                'Start'
              )}
            </button>
          </div>
          {inMind === 'yes' && situationLength > 0 && situationLength < SITUATION_MIN && (
            <p className="mt-2 text-right text-xs text-[#8c877d]">
              A sentence or two more, please.
            </p>
          )}
        </>
      )}
    </div>
  );
}
