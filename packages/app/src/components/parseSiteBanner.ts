export type BannerPart =
  | { kind: 'text'; text: string; at: number }
  | { kind: 'link'; href: string; label: string; at: number };

/**
 * Banner copy may include https links, either as an anchor or as a markdown
 * link. Everything else, including script tags and non-https URLs, stays
 * literal text so the browser cannot execute it.
 */
export function parseSiteBanner(input: string): BannerPart[] {
  const token =
    /<a\b[^>]*?\bhref\s*=\s*(?:"(https:\/\/[^"]+)"|'(https:\/\/[^']+)')[^>]*>([\s\S]*?)<\/a>|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/gi;
  const parts: BannerPart[] = [];
  let last = 0;

  for (const match of input.matchAll(token)) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ kind: 'text', text: input.slice(last, at), at: last });

    const href = match[1] ?? match[2] ?? match[5];
    const label = (match[3] ?? match[4] ?? href ?? '').trim();
    if (href?.startsWith('https://') && label.length > 0) {
      parts.push({ kind: 'link', href, label, at });
    } else {
      parts.push({ kind: 'text', text: match[0], at });
    }

    last = at + match[0].length;
  }

  if (last < input.length) parts.push({ kind: 'text', text: input.slice(last), at: last });
  return parts;
}
