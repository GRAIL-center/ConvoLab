import { useState } from 'react';
import { MemberAvatar } from './MemberAvatar';
import { placeholderCopy, type TeamMember } from './placeholderCopy';
import { ResearchAffiliation } from './ResearchAffiliation';
import { Reveal } from './Reveal';
import { TeamBioModal } from './TeamBioModal';
import {
  accent,
  container,
  muted,
  panel,
  section,
  sectionTitle,
  serif,
  soft,
  textLink,
} from './ui';

const cardClass = `${panel} flex flex-col items-start gap-2.5 p-3.5`;

function MemberCardBody({ member, hasBio }: { member: TeamMember; hasBio: boolean }) {
  return (
    <>
      <MemberAvatar member={member} size="sm" />
      <div className="min-w-0 break-words">
        <div className="text-[0.88rem] font-semibold leading-snug">{member.name}</div>
        <div className={`mt-0.5 text-[0.8rem] leading-snug ${muted}`}>{member.role}</div>
        {hasBio ? (
          <div className={`mt-1.5 text-[0.75rem] font-medium ${accent}`}>Read bio &rarr;</div>
        ) : null}
      </div>
    </>
  );
}

export function AboutSection() {
  const [selected, setSelected] = useState<TeamMember | null>(null);

  return (
    <section id="about" className={section} aria-labelledby="about-title">
      <div className={container}>
        <Reveal className="max-w-2xl">
          <p className={`text-[11px] font-medium uppercase tracking-[0.22em] ${accent}`}>
            {placeholderCopy.aboutTitle}
          </p>
          <h2 id="about-title" className={`${sectionTitle} mt-3`}>
            A research project on talking across difference.
          </h2>
        </Reveal>

        <div className="mt-10 grid items-start gap-10 sm:mt-12 lg:grid-cols-[1.2fr_1fr] lg:gap-12">
          <Reveal delayMs={60}>
            <article className={`${panel} relative overflow-hidden`}>
              <span
                className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-[#ceb888]/20 blur-3xl dark:bg-[#ceb888]/[0.08]"
                aria-hidden="true"
              />
              <div className="relative p-6 sm:p-9">
                <p className={`text-[1.08rem] leading-relaxed ${soft}`}>
                  {placeholderCopy.aboutMission}
                </p>
                <p className={`mt-4 text-[1.02rem] leading-relaxed ${soft}`}>
                  {placeholderCopy.aboutMission2}
                </p>
              </div>

              <div className="relative border-t border-black/[0.07] p-6 sm:p-9 dark:border-white/[0.07]">
                <h3 className="flex items-baseline gap-3 text-[0.98rem] font-semibold">
                  <span className={`${serif} text-[1.1rem] ${accent}`}>01</span>
                  {placeholderCopy.aboutResearchHeading}
                </h3>
                <p className={`mt-3 text-[0.98rem] leading-relaxed ${soft}`}>
                  {placeholderCopy.aboutResearch}
                </p>
              </div>

              <div className="relative border-t border-black/[0.07] p-6 sm:p-9 dark:border-white/[0.07]">
                <h3 className="flex items-baseline gap-3 text-[0.98rem] font-semibold">
                  <span className={`${serif} text-[1.1rem] ${accent}`}>02</span>
                  {placeholderCopy.aboutPersonasHeading}
                </h3>
                <p className={`mt-3 text-[0.98rem] leading-relaxed ${soft}`}>
                  {placeholderCopy.aboutPersonas1}{' '}
                  <a
                    href="https://www.pewresearch.org/politics/2026/06/10/beyond-red-vs-blue-the-political-typology/"
                    target="_blank"
                    rel="noreferrer"
                    className={`font-medium underline decoration-black/20 underline-offset-4 dark:decoration-white/25 ${accent} ${textLink}`}
                  >
                    Pew Research Center political typology
                  </a>
                  .
                </p>
                <p className={`mt-4 text-[0.98rem] leading-relaxed ${soft}`}>
                  {placeholderCopy.aboutPersonas2}
                </p>
              </div>

              <div className="relative border-t border-black/[0.07] bg-[#f6f4ef] px-6 py-6 sm:px-9 dark:border-white/[0.07] dark:bg-[#1b1a16]">
                <ResearchAffiliation logoClassName="h-8" />
              </div>
            </article>
          </Reveal>

          <div className="flex flex-col gap-6">
            <Reveal delayMs={100}>
              <h3 className="text-[0.95rem] font-semibold">{placeholderCopy.teamTitle}</h3>
              <ul className="mt-4 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                {placeholderCopy.team.map((member) => {
                  const hasBio = Boolean(member.bio?.trim());
                  return (
                    <li key={member.name} className="flex">
                      {hasBio ? (
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => setSelected(member)}
                          className={`${cardClass} w-full cursor-pointer text-left transition hover:border-black/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#171614] dark:hover:border-white/20 dark:focus-visible:ring-[#eeeae1]`}
                        >
                          <MemberCardBody member={member} hasBio />
                        </button>
                      ) : (
                        <div className={`${cardClass} w-full`}>
                          <MemberCardBody member={member} hasBio={false} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Reveal>

            <Reveal delayMs={200}>
              <div className={`${panel} p-6`}>
                <h3 className="text-[0.95rem] font-semibold">{placeholderCopy.contactTitle}</h3>
                <p className={`mt-2 text-[0.92rem] leading-relaxed ${muted}`}>
                  {placeholderCopy.contactBody}{' '}
                  <a
                    href={`mailto:${placeholderCopy.contactEmail}`}
                    className={`font-medium underline decoration-black/20 underline-offset-4 dark:decoration-white/25 ${accent} ${textLink}`}
                  >
                    {placeholderCopy.contactEmail}
                  </a>
                  .
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
      <TeamBioModal member={selected} onClose={() => setSelected(null)} />
    </section>
  );
}
