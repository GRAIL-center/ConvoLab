/**
 * Marks personal-conversation practice (#319) as new and still changing
 * (Hanna, 22 Dec 2026), in place of a "draft wording" tag on the support
 * screen: a crisis screen should not look tentative, the feature as a whole is
 * what is in beta.
 */
export function BetaBadge({ className = '' }: { className?: string }) {
  return (
    <span
      title="New, and we're still improving it"
      className={`inline-flex items-center rounded-full border border-[#328278]/40 bg-[#328278]/10 px-2 py-1 align-middle font-sans leading-none text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-[#2b6f66] dark:border-[#86c7c2]/40 dark:bg-[#86c7c2]/10 dark:text-[#a9d6d2] ${className}`}
    >
      Beta
    </span>
  );
}
