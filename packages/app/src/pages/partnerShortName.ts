// What the conversation screen calls the partner: the empty-chat heading
// ("Jordan Hale is ready when you are."), the reply box placeholder and the
// tab labels.
//
// A persona that is a person's name wins, so a scenario titled
// "Difficult Coworker" with persona "Jordan Hale" reads as Jordan Hale, and
// 'Richard "Rick" Miller' reads as Rick. A persona that is a description
// ("A coworker who becomes defensive...") falls back to the scenario name,
// cut at " at " ("Angry Uncle at Thanksgiving" -> "Angry Uncle").
//
// Study and general scenarios use the same full name for both fields, so
// they read exactly as before (#317).

const NAME_WORD = String.raw`[A-Z][\p{L}'’.-]*`;
const NICKNAME = String.raw`(?:"[^"]+"|“[^”]+”)`;
const PERSON_NAME = new RegExp(`^${NAME_WORD}(?:\\s+(?:${NICKNAME}|${NAME_WORD})){0,3}$`, 'u');

export function getShortName(
  scenario: { name?: string; partnerPersona?: string } | null | undefined
): string {
  if (!scenario) return 'Partner';
  const persona = scenario.partnerPersona?.trim();
  if (persona && PERSON_NAME.test(persona)) {
    const nickname = persona.match(/["“]([^"”]+)["”]/);
    return nickname ? nickname[1] : persona;
  }
  if (scenario.name) {
    const beforeAt = scenario.name.split(/\s+at\s+/i)[0].trim();
    if (beforeAt) return beforeAt;
  }
  return persona?.split(' ').slice(0, 3).join(' ') || 'Partner';
}
