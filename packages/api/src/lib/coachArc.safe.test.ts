import { describe, expect, it } from 'vitest';
import {
  buildCoachInsightSystemPrompt,
  buildCoachTranscript,
  buildLappTranscript,
  COACH_ARC_INSTRUCTIONS,
} from './exchangePrompts.js';

/**
 * #353: the coach picked the next step of its framework from the latest message
 * alone, sending a participant back to acknowledging after she had already
 * acknowledged, asked to share and shared, and offering her own sentence back
 * as the example.
 */
describe('the coach reads the whole conversation (#353)', () => {
  const earlier = [
    { role: 'user', content: 'What is your take?', messageType: 'main' },
    { role: 'partner', content: 'We are way behind.', messageType: 'main' },
  ];

  it('puts the big-picture rules in the insight system prompt', () => {
    const prompt = buildCoachInsightSystemPrompt({ basePrompt: 'BASE', factContext: 'FACTS' });
    expect(prompt.startsWith('BASE\n\nFACTS')).toBe(true);
    for (const line of COACH_ARC_INSTRUCTIONS) expect(prompt).toContain(line);
  });

  it('covers stage, agreement and echoing', () => {
    const rules = COACH_ARC_INSTRUCTIONS.join(' ');
    expect(rules).toContain('read the whole conversation so far');
    expect(rules).toContain('Do not send the user back to a step they have just completed');
    expect(rules).toContain('If the partner is agreeing with the user');
    expect(rules).toContain('Never offer as an example something the user has already said');
  });

  it('still sends the coach back to acknowledging when the partner is defensive', () => {
    expect(COACH_ARC_INSTRUCTIONS.join(' ')).toContain(
      'when the partner has become defensive or is repeating their point'
    );
  });

  it('keeps the retry line last for a replayed moment', () => {
    const prompt = buildCoachInsightSystemPrompt({
      basePrompt: 'BASE',
      factContext: 'FACTS',
      retryOf: 'first try',
    });
    expect(prompt.trimEnd().endsWith('Say briefly what changed and whether it helped.')).toBe(true);
    expect(prompt).toContain('"first try"');
  });

  it('tells the coach the earlier turns are not just background, and leaves the scorer as it was', () => {
    const input = { turnNumber: 2, userMessage: 'I see.', partnerTurnAnswered: 'Yes.', earlier };
    expect(buildCoachTranscript(input)).toContain('THE CONVERSATION BEFORE THIS EXCHANGE');
    expect(buildCoachTranscript(input)).not.toContain('(context only)');
    expect(buildLappTranscript(input, [])).toContain('EARLIER IN THE CONVERSATION (context only):');
  });
});
