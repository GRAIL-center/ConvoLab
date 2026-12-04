import { HarvardLogo, PurdueLogo } from './institutionLogos';
import { placeholderCopy } from './placeholderCopy';
import { muted, serif } from './ui';

const logoColor = 'text-[#1e1e1e] dark:text-[#eeeae1]';

/** The "Built by researchers" line with the Harvard and Purdue wordmarks. */
export function ResearchAffiliation({
  className = '',
  textClassName = 'text-[1.02rem]',
  logoClassName = 'h-7',
}: {
  className?: string;
  textClassName?: string;
  logoClassName?: string;
}) {
  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      <p className={`${serif} italic ${muted} ${textClassName}`}>{placeholderCopy.purdueLine}</p>
      <div className={`flex items-center gap-4 ${logoColor}`}>
        <HarvardLogo className={`w-auto ${logoClassName}`} />
        <span className="h-6 w-px bg-black/15 dark:bg-white/15" aria-hidden="true" />
        <PurdueLogo className={`w-auto ${logoClassName}`} />
      </div>
    </div>
  );
}
