/**
 * The small line under the partner's name in the conversation header.
 *
 * A session's name is "<partner>: <topic>" for study sessions and
 * "<partner> - <situation>" or similar elsewhere. The partner's name is already
 * the heading, so it is dropped here. Only "-" and "·" used to be stripped with
 * it, which left study sessions reading ": iran war".
 */
export function headerSubtitle(
  scenarioName: string | null | undefined,
  partnerName: string,
  isStudySession: boolean
): string {
  const rest = (scenarioName ?? '')
    .replace(partnerName, '')
    .replace(/^[\s\-·:–—]+/, '')
    .trim();
  if (!rest) return '';
  return isStudySession ? `Topic: ${rest}` : rest;
}
