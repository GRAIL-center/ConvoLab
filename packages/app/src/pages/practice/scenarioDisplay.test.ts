import { describe, expect, it } from 'vitest';
import { avatarLetter, isPersonalScenario, practiceWithName } from './scenarioDisplay';

describe('picker display of personal personas (#319)', () => {
  const maya = {
    id: 'a',
    name: 'A friend who keeps cancelling',
    description: null,
    partnerPersona: 'Maya, a close friend',
    audience: 'interpersonal',
  };
  const political = {
    id: 'b',
    name: 'Dave',
    description: null,
    partnerPersona: 'Right-populist',
    audience: 'general',
  };

  it('marks only interpersonal scenarios as personal', () => {
    expect(isPersonalScenario(maya)).toBe(true);
    expect(isPersonalScenario(political)).toBe(false);
  });

  it("uses the partner's first name for a personal persona and the name otherwise", () => {
    expect(avatarLetter(maya)).toBe('M');
    expect(avatarLetter(political)).toBe('D');
  });

  it('names the partner, not the situation, in "Practicing with"', () => {
    expect(practiceWithName(maya)).toBe('Maya');
    expect(practiceWithName(political)).toBe('Dave');
  });
});
