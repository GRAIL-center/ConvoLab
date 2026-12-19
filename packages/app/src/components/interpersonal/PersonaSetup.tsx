/**
 * "Before you start" (#319): a few dropdowns that tailor the persona the user
 * picked. Hanna and Tomer, 19 Dec 2026. The questions and options come from
 * the server (connected payload), so this component only renders them.
 */
import { useState } from 'react';

export interface SetupQuestion {
  id: string;
  label: string;
  hint?: string;
  options: { value: string; label: string }[];
  defaultValue: string;
}

const selectClass =
  'mt-1 block w-full rounded-xl border border-[#d8d3c8] bg-[#fbfaf6] px-3 py-2.5 text-base text-[#24221d] focus:border-[#8a857b] focus:outline-none dark:border-[#34312c] dark:bg-[#1b1a17] dark:text-[#efece4]';

export function PersonaSetup({
  questions,
  partnerName,
  onSubmit,
}: {
  questions: SetupQuestion[];
  partnerName: string;
  onSubmit: (answers: Record<string, string>) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries(questions.map((q) => [q.id, q.defaultValue]))
  );
  const [sent, setSent] = useState(false);

  const submit = (values: Record<string, string>) => {
    if (sent) return;
    setSent(true);
    onSubmit(values);
  };

  return (
    <div className="mx-auto w-full max-w-2xl py-4 text-left">
      <h2 className="font-serif text-3xl text-[#2e2b25] dark:text-[#f2efe7]">Before you start</h2>
      <p className="mt-2 text-[#726d64] dark:text-[#9d9890]">
        A few quick questions so {partnerName} feels more like the person you have in mind. All
        optional.
      </p>

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        {questions.map((q) => (
          <div key={q.id}>
            <label
              htmlFor={`setup-${q.id}`}
              className="block text-sm font-semibold text-[#3a362f] dark:text-[#dedbd4]"
            >
              {q.label}
            </label>
            <select
              id={`setup-${q.id}`}
              value={answers[q.id]}
              onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
              disabled={sent}
              className={selectClass}
            >
              {q.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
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

      <p className="mt-5 text-xs text-[#8c877d] dark:text-[#77736b]">
        This is practice, not therapy. {partnerName} is played by an AI.
      </p>

      <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={() => submit(Object.fromEntries(questions.map((q) => [q.id, q.defaultValue])))}
          disabled={sent}
          className="rounded-xl border border-[#d8d3c8] px-5 py-2.5 text-sm font-medium text-[#6a655c] transition-colors hover:bg-[#eeeae1] disabled:opacity-45 dark:border-[#34312c] dark:text-[#9d9890] dark:hover:bg-[#22211d]"
        >
          Skip
        </button>
        <button
          type="button"
          onClick={() => submit(answers)}
          disabled={sent}
          className="rounded-xl bg-[#24221d] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#3a362f] disabled:opacity-45 dark:bg-[#eeeae1] dark:text-[#151513] dark:hover:bg-white"
        >
          {sent ? 'Starting…' : 'Start'}
        </button>
      </div>
    </div>
  );
}
