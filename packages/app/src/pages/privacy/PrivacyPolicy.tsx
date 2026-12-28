import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ThemeToggle } from '../../components/ThemeToggle';
import { placeholderCopy } from '../practice/placeholderCopy';
import { muted, serif, soft, textLink } from '../practice/ui';
import { useLandingFonts } from '../practice/useLandingFonts';
import {
  type Block,
  CONTACT_EMAIL,
  PRIVACY_POLICY_LAST_UPDATED,
  privacyPolicy,
  type Segment,
} from './policyText';

const link = `underline decoration-black/25 underline-offset-[3px] hover:decoration-black/60 dark:decoration-white/30 dark:hover:decoration-white/70 ${textLink}`;

function Segments({ content }: { content: Segment[] }) {
  return (
    <>
      {content.map((s, i) => {
        // Segments are fixed copy in a fixed order, so the index is a stable key.
        const key = i;
        if (typeof s === 'string') return <span key={key}>{s}</span>;
        if ('email' in s) {
          return (
            <a key={key} href={`mailto:${CONTACT_EMAIL}`} className={link}>
              {CONTACT_EMAIL}
            </a>
          );
        }
        return (
          <a key={key} href={s.href} target="_blank" rel="noopener noreferrer" className={link}>
            {s.text}
          </a>
        );
      })}
    </>
  );
}

function PolicyBlock({ block }: { block: Block }) {
  if (block.kind === 'p') {
    return (
      <p className="mt-4">
        <Segments content={block.content} />
      </p>
    );
  }
  if (block.kind === 'list') {
    return (
      <ul className="mt-4 list-disc space-y-3 pl-5 marker:text-[#7a756c]">
        {block.items.map((item) => (
          <li key={JSON.stringify(item)}>
            <Segments content={item} />
          </li>
        ))}
      </ul>
    );
  }
  const [what, when, why] = block.head;
  return (
    <>
      {/* Phones: one card per row, labelled, since three text columns do not fit. */}
      <dl className="mt-5 space-y-3 sm:hidden">
        {block.rows.map(([a, b, c]) => (
          <div
            key={a}
            className="rounded-xl border border-black/[0.08] p-4 dark:border-white/[0.1]"
          >
            <dt className="font-medium text-[#1a1916] dark:text-[#f2efe7]">{a}</dt>
            <dd className="mt-2 text-[0.92rem]">
              <span className={muted}>{when}: </span>
              {b}
            </dd>
            <dd className="mt-1 text-[0.92rem]">
              <span className={muted}>{why}: </span>
              {c}
            </dd>
          </div>
        ))}
      </dl>
      <table className="mt-5 hidden w-full border-collapse text-left text-[0.95rem] sm:table">
        <thead>
          <tr className="border-b border-black/15 dark:border-white/20">
            <th scope="col" className="w-1/2 py-2 pr-4 font-semibold">
              {what}
            </th>
            <th scope="col" className="w-1/4 py-2 pr-4 font-semibold">
              {when}
            </th>
            <th scope="col" className="w-1/4 py-2 font-semibold">
              {why}
            </th>
          </tr>
        </thead>
        <tbody>
          {block.rows.map(([a, b, c]) => (
            <tr key={a} className="border-b border-black/[0.08] align-top dark:border-white/[0.1]">
              <td className="py-3 pr-4">{a}</td>
              <td className="py-3 pr-4">{b}</td>
              <td className="py-3">{c}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function PrivacyPolicy() {
  useLandingFonts();
  const { hash } = useLocation();

  useEffect(() => {
    const previous = document.title;
    document.title = 'Privacy policy | ConvoLab';
    return () => {
      document.title = previous;
    };
  }, []);

  // The page renders after load, so the browser's own jump to #your-choices
  // (the link the Play Data safety form uses) finds nothing; do it here.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [hash]);

  return (
    <div className="min-h-screen bg-[#f7faf9] text-[#1a1916] antialiased [font-family:Inter,ui-sans-serif,system-ui,sans-serif] dark:bg-[#11110f] dark:text-[#f2efe7]">
      <header className="border-b border-black/[0.08] pt-[env(safe-area-inset-top)] dark:border-white/[0.08]">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-6 px-6 py-4 sm:px-10">
          <Link to="/" className={`inline-flex items-center gap-2.5 ${textLink}`}>
            <img src="/convolab-logo.svg" alt="" className="h-6 w-6" />
            <span className="text-[1.05rem] font-semibold tracking-[-0.02em]">ConvoLab</span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main
        className={`mx-auto max-w-3xl px-6 pb-20 pt-10 text-[0.98rem] leading-relaxed sm:px-10 sm:pt-14 ${soft}`}
      >
        <h1
          className={`${serif} text-[clamp(2rem,5vw,2.8rem)] font-medium leading-[1.1] tracking-[-0.02em] text-[#1a1916] dark:text-[#f2efe7]`}
        >
          Privacy policy
        </h1>
        <p className={`mt-3 text-sm ${muted}`}>Last updated {PRIVACY_POLICY_LAST_UPDATED}.</p>

        {privacyPolicy.map((section) => (
          <section
            key={section.id}
            id={section.id}
            aria-labelledby={`${section.id}-title`}
            className="scroll-mt-6"
          >
            <h2
              id={`${section.id}-title`}
              className={`${serif} mt-10 text-[1.5rem] font-medium leading-tight tracking-[-0.01em] text-[#1a1916] dark:text-[#f2efe7]`}
            >
              {section.title}
            </h2>
            {section.blocks.map((block) => (
              <PolicyBlock key={JSON.stringify(block)} block={block} />
            ))}
          </section>
        ))}
      </main>

      <footer className="border-t border-black/[0.08] px-6 py-10 dark:border-white/[0.08] sm:px-10">
        <div className="mx-auto flex max-w-3xl flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
          <Link to="/" className={`text-sm font-medium ${muted} ${textLink}`}>
            Back to ConvoLab
          </Link>
          <p className={`${serif} text-[0.95rem] italic ${muted}`}>{placeholderCopy.purdueLine}</p>
        </div>
      </footer>
    </div>
  );
}
