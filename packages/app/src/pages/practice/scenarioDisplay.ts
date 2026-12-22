import type { PracticeScenario } from './PersonaPicker';

export function isPersonalScenario(scenario: PracticeScenario): boolean {
  return scenario.audience === 'interpersonal';
}

/**
 * The avatar letter. Personal personas are titled by situation ("A friend who
 * keeps cancelling"), so they take the partner's first name ("Maya, a close
 * friend") instead.
 */
export function avatarLetter(scenario: PracticeScenario): string {
  const source = isPersonalScenario(scenario) ? scenario.partnerPersona : scenario.name;
  return source.trim().charAt(0).toUpperCase();
}

/**
 * Who "Practicing with ..." names: the partner's first name for a personal
 * persona ("Mom", not "A parent's unsolicited comments"), the name otherwise.
 */
export function practiceWithName(scenario: PracticeScenario): string {
  if (!isPersonalScenario(scenario)) return scenario.name;
  return scenario.partnerPersona.split(',')[0].trim() || scenario.name;
}
