/**
 * Class strings for the signed-in app pages that share the /home shell (#377).
 * They build on the landing page's tokens in pages/practice/ui.ts.
 */
import { serif } from '../pages/practice/ui';

/** The landing page's serif, sized for a working page rather than a marketing section. */
export const pageHeading = `${serif} text-[clamp(1.5rem,3vw,1.9rem)] font-medium leading-[1.15] tracking-[-0.02em]`;

/** Hover and keyboard focus for a `panel` that is itself a button. */
export const cardInteraction =
  'transition duration-200 hover:-translate-y-0.5 hover:border-[#328278]/45 hover:shadow-[0_18px_40px_-24px_rgba(47,90,83,0.35)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#328278] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f7faf9] dark:hover:border-white/20 dark:hover:shadow-none dark:focus-visible:ring-[#eeeae1] dark:focus-visible:ring-offset-[#11110f]';

/** Text inputs and textareas, as on the login page. */
export const textField =
  'block w-full rounded-xl border border-black/15 bg-transparent px-4 py-3 text-base outline-none transition placeholder:text-[#7a756c]/70 focus:border-[#328278] disabled:opacity-60 dark:border-white/15 dark:placeholder:text-[#8f8a80]/70 dark:focus:border-[#8fb5ae]';

/** A quieter inset box inside a panel (quota line, "based on" quote). */
export const insetBox =
  'rounded-xl border border-[#2f5a53]/[0.12] bg-[#328278]/[0.06] dark:border-white/[0.08] dark:bg-[#20201d]';

/** Error message box. */
export const errorBox =
  'rounded-xl border border-red-700/20 bg-red-50 p-3 text-sm text-red-700 dark:border-red-300/20 dark:bg-red-950/30 dark:text-red-300';

/** Caution box (refusal reason, already-claimed note). */
export const noticeBox =
  'rounded-xl border border-amber-300/60 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-300/20 dark:bg-amber-950/25 dark:text-amber-200';
