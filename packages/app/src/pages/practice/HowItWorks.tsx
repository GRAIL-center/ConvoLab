import { placeholderCopy } from './placeholderCopy';
import { Reveal } from './Reveal';
import { accent, container, muted, section, sectionTitle, serif } from './ui';

export function HowItWorks() {
  return (
    <section id="how" className={section} aria-labelledby="how-title">
      <div className={container}>
        <Reveal>
          <p
            className={`text-center text-[11px] font-medium uppercase tracking-[0.22em] ${accent}`}
          >
            Three steps
          </p>
          <h2 id="how-title" className={`${sectionTitle} mt-3 text-center`}>
            {placeholderCopy.howTitle}
          </h2>
        </Reveal>

        <div className="relative mt-10 overflow-hidden rounded-2xl border border-[#2f5a53]/[0.08] bg-[#e9f2ef] px-7 py-12 sm:mt-12 sm:px-14 sm:py-16 dark:border-white/[0.05] dark:bg-[#1d1c18]">
          <span
            className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-[#ceb888]/25 blur-3xl dark:bg-[#ceb888]/[0.12]"
            aria-hidden="true"
          />
          <span
            className="pointer-events-none absolute -bottom-28 -right-10 h-64 w-64 rounded-full border border-black/10 dark:border-white/10"
            aria-hidden="true"
          />

          <ol className="relative grid list-none gap-12 p-0 md:grid-cols-3 md:gap-8">
            <span
              className="absolute left-[16.5%] right-[16.5%] top-7 hidden h-px bg-gradient-to-r from-transparent via-black/15 to-transparent md:block dark:via-white/15"
              aria-hidden="true"
            />
            {placeholderCopy.howSteps.map((step, index) => (
              <li key={step.title}>
                <Reveal delayMs={index * 120} className="flex flex-col items-center text-center">
                  <span
                    className={`${serif} relative flex h-14 w-14 items-center justify-center rounded-full border border-black/10 bg-[#ffffff] text-[1.4rem] font-medium dark:border-white/10 dark:bg-[#171612] ${accent}`}
                  >
                    {index + 1}
                  </span>
                  <h3 className="mt-6 text-[1.05rem] font-semibold tracking-[-0.01em]">
                    {step.title}
                  </h3>
                  <p className={`mt-2 max-w-[30ch] text-[0.92rem] leading-relaxed ${muted}`}>
                    {step.body}
                  </p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
