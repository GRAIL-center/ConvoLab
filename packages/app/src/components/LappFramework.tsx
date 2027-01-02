/**
 * The LAPP method, explained.
 *
 * Shared so the signed-out landing page, the signed-in home and the pilot
 * landing page describe the method in the same words. The wording matches
 * PilotLanding.tsx deliberately: a participant who sees one surface and then
 * the other should not have to work out whether they are being told two
 * different things.
 */
import { accent, muted, panel, serif } from '../pages/practice/ui';

const LAPP_STEPS = [
  {
    letter: 'L',
    title: 'Listen',
    body: 'Understand what actually matters to the other person.',
  },
  {
    letter: 'A',
    title: 'Acknowledge',
    body: 'Name something real you can validate before responding.',
  },
  {
    letter: 'P',
    title: 'Pivot',
    body: 'Ask for your turn before making your point.',
  },
  {
    letter: 'P',
    title: 'Perspective',
    body: 'Share your view in first-person terms, not accusations.',
  },
] as const;

export function LappFramework({
  heading = 'The method',
  intro = 'Your goal is not to win the argument. It is to stay engaged through disagreement.',
  className = '',
}: {
  heading?: string;
  intro?: string;
  className?: string;
}) {
  return (
    <section className={`${panel} p-6 sm:p-8 ${className}`} aria-labelledby="lapp-heading">
      <p className={`text-[11px] font-medium uppercase tracking-[0.22em] ${accent}`}>{heading}</p>
      <h2
        id="lapp-heading"
        className={`${serif} mt-3 max-w-2xl text-[1.3rem] font-medium leading-[1.3] tracking-[-0.015em]`}
      >
        {intro}
      </h2>

      <dl className="mt-6 grid gap-5 sm:grid-cols-2">
        {LAPP_STEPS.map((step) => (
          <div key={step.title} className="grid grid-cols-[28px_1fr] gap-3">
            <dt aria-hidden="true">
              <span
                className={`${serif} text-xl font-medium leading-none text-[#328278] dark:text-[#8fb5ae]`}
              >
                {step.letter}
              </span>
              <span className="mt-1 block h-px w-6 bg-[#2f5a53]/20 dark:bg-white/[0.12]" />
            </dt>
            <dd>
              <p className="text-sm font-semibold">{step.title}</p>
              <p className={`mt-0.5 text-sm leading-6 ${muted}`}>{step.body}</p>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
