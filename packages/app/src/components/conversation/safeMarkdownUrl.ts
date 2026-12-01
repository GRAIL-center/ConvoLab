/**
 * react-markdown will put this string into an href. Only http(s), mailto,
 * and same-document relative URLs are returned; anything else becomes an
 * empty string so the link is not navigable.
 */
export function safeMarkdownUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('#') && !trimmed.toLowerCase().includes('javascript:')) return trimmed;
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.toLowerCase().includes('\\')
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      return trimmed;
    }
  } catch {
    return '';
  }

  return '';
}
