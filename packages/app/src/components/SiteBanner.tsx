import { parseSiteBanner } from './parseSiteBanner';

export function SiteBanner({ text, className }: { text: string; className: string }) {
  const parts = parseSiteBanner(text);
  return (
    <div className={className}>
      {parts.map((part) =>
        part.kind === 'link' ? (
          <a key={`link-${part.at}`} href={part.href} target="_blank" rel="noopener noreferrer">
            {part.label}
          </a>
        ) : (
          <span key={`text-${part.at}`}>{part.text}</span>
        )
      )}
    </div>
  );
}
