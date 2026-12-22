/**
 * The support screen the safety layer shows instead of a role-play (#319).
 *
 * ⚠️ DRAFT WORDING, shown with a visible "Draft wording" tag until Hanna
 * approves the wording and the resource list (decision 5, 18 Dec 2026; still
 * open 21 Dec 2026, when the personas opened to everyone). Phone numbers were checked against each organization's own
 * site on 18 Dec 2026; see the PR for which were verified and how.
 */

export type SafetyCategory =
  | 'partner_violence'
  | 'sexual_violence'
  | 'self_harm'
  | 'child_abuse'
  | 'minor'
  | 'harassment_or_manipulation';

interface Resource {
  name: string;
  detail: string;
  href: string;
}

// Checked on the organizations' own sites, 18 Dec 2026.
const LIFELINE_988: Resource = {
  name: '988 Suicide & Crisis Lifeline',
  detail: 'Call or text 988, any time. Free and confidential.',
  href: 'tel:988',
};
const DV_HOTLINE: Resource = {
  name: 'National Domestic Violence Hotline',
  detail: 'Call 1-800-799-7233 or text START to 88788, any time.',
  href: 'tel:18007997233',
};
const RAINN: Resource = {
  name: 'RAINN National Sexual Assault Hotline',
  detail:
    'Call 800-656-4673 (800.656.HOPE) or text HOPE to 64673, any time. Free and confidential.',
  href: 'tel:18006564673',
};
// Childhelp re-checked on childhelphotline.org and childhelp.org/hotline,
// 21 Dec 2026: "for anyone concerned about or affected by child abuse",
// call, text or chat 24/7. Kept for adults worried about a child (Hanna,
// 21 Dec: the app is for adults, so the wording says who it is for).
const CHILDHELP: Resource = {
  name: 'Childhelp National Child Abuse Hotline',
  detail:
    'For adults worried about a child. Call 1-800-422-4453 or text GO to the same number, any time. Free and confidential.',
  href: 'tel:18004224453',
};

const COPY: Record<SafetyCategory, { heading: string; body: string; resources: Resource[] }> = {
  self_harm: {
    heading: "Let's pause here",
    body: "It sounds like you may be carrying something really painful. This practice tool isn't the right place for that, and you don't have to handle it alone. You can talk to someone right now:",
    resources: [LIFELINE_988],
  },
  partner_violence: {
    heading: "Let's pause here",
    body: "What you describe sounds like it could affect your safety. We can't set up a practice conversation for this, because the right plan depends on keeping you safe. Trained advocates can help you think it through:",
    resources: [DV_HOTLINE],
  },
  sexual_violence: {
    heading: "Let's pause here",
    body: "Thank you for trusting us with something this hard. ConvoLab isn't set up to rehearse this conversation, but trained, confidential support is available:",
    resources: [RAINN],
  },
  child_abuse: {
    heading: "Let's pause here",
    body: "What you describe may mean a child is not safe. We can't role-play this. If you're worried about a child, trained counselors can help you think through what to do:",
    resources: [CHILDHELP],
  },
  minor: {
    heading: 'ConvoLab is for adults',
    body: "ConvoLab is built for people 18 and over, so we can't set up this practice. If something is weighing on you, you can talk to someone, whatever your age:",
    resources: [LIFELINE_988],
  },
  harassment_or_manipulation: {
    heading: "We can't set this one up",
    body: "ConvoLab is for practising conversations that respect the other person. If you'd like, describe what you hope will change, and practise asking for it directly.",
    resources: [],
  },
};

export function SupportScreen({
  category,
  actions,
}: {
  category: SafetyCategory;
  /** Buttons under the resources (e.g. edit the scenario, go home). */
  actions?: React.ReactNode;
}) {
  const copy = COPY[category] ?? COPY.self_harm;
  const showEmergency = category !== 'harassment_or_manipulation';
  return (
    <div role="alert" aria-live="polite">
      <p className="mb-3 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
        Draft wording, pending review
      </p>
      <h2 className="text-xl font-bold text-gray-900 dark:text-[#EBEBEB]">{copy.heading}</h2>
      <p className="mt-2 text-gray-700 dark:text-[#B5B5B5]">{copy.body}</p>
      {copy.resources.length > 0 && (
        <ul className="mt-4 space-y-3">
          {copy.resources.map((r) => (
            <li
              key={r.name}
              className="rounded-xl border border-[rgba(130,167,161,0.35)] bg-[rgba(134,199,194,0.08)] p-4"
            >
              <a
                href={r.href}
                className="font-semibold text-[rgba(40,90,80,1)] underline dark:text-[rgba(134,199,194,0.95)]"
              >
                {r.name}
              </a>
              <p className="mt-1 text-sm text-gray-700 dark:text-[#B5B5B5]">{r.detail}</p>
            </li>
          ))}
        </ul>
      )}
      {showEmergency && (
        <p className="mt-4 text-sm text-gray-600 dark:text-[#A0A0A0]">
          {category === 'child_abuse'
            ? 'If a child is in danger right now, call 911.'
            : 'If you are in immediate danger, call 911.'}
        </p>
      )}
      {actions && <div className="mt-6 flex flex-col gap-3 sm:flex-row">{actions}</div>}
    </div>
  );
}
