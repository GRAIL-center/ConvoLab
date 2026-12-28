import { describe, expect, it } from 'vitest';
import { getShortName } from './partnerShortName';

describe('getShortName', () => {
  it('uses a persona that is a person name', () => {
    expect(getShortName({ name: 'Difficult Coworker', partnerPersona: 'Jordan Hale' })).toBe(
      'Jordan Hale'
    );
  });

  it('prefers a quoted nickname', () => {
    expect(
      getShortName({ name: 'Angry Uncle at Thanksgiving', partnerPersona: 'Richard "Rick" Miller' })
    ).toBe('Rick');
  });

  it('keeps study and general scenarios unchanged (name and persona are the same)', () => {
    expect(getShortName({ name: 'Mark Ellison', partnerPersona: 'Mark Ellison' })).toBe(
      'Mark Ellison'
    );
  });

  it('falls back to the scenario name when the persona is a description', () => {
    expect(
      getShortName({
        name: 'Angry Uncle at Thanksgiving',
        partnerPersona: 'Your uncle who has strong political opinions',
      })
    ).toBe('Angry Uncle');
    expect(
      getShortName({
        name: 'Difficult Coworker Feedback',
        partnerPersona: 'A coworker who becomes defensive when receiving feedback',
      })
    ).toBe('Difficult Coworker Feedback');
  });

  it('copes with missing data', () => {
    expect(getShortName(null)).toBe('Partner');
    expect(getShortName({})).toBe('Partner');
  });
});
