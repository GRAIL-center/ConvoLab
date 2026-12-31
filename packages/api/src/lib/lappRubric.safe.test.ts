import { describe, expect, it } from 'vitest';
import { buildLappTranscript } from './exchangePrompts.js';
import { LAPP_RUBRIC } from './lappRubric.js';

const text = LAPP_RUBRIC.join('\n');

describe('live LAPP scorer rubric (#365)', () => {
  it('does not define a pivot as a question about the partner', () => {
    expect(text).not.toMatch(/pivot with curiosity/i);
    expect(text).toContain('A question about the partner view is NOT a pivot');
  });

  it('mirrors the pre-analysis plan on Pivot: asking and answering in one message is hollow', () => {
    expect(text).toContain('it is a hollow pivot');
    expect(text).toContain('p = 2, never higher');
    expect(text).toContain('the request is the last thing in the message');
  });

  it('defines Acknowledge the way the panel teaches it', () => {
    expect(text).toContain('name something real in what the partner said');
    expect(text).toContain('Acknowledging is not agreeing');
  });

  it('says 0 means the step is absent, not a low grade', () => {
    expect(text).toContain('0 = this step does not appear in this message');
  });

  it('keeps the JSON shape the server parses', () => {
    expect(text).toContain('{"l":0,"a":0,"p":0,"pe":0,"tone":"neutral"}');
  });

  it('is sent after the exchange, with the partner line in front of it', () => {
    const sent = buildLappTranscript(
      { turnNumber: 2, userMessage: 'I hear you.', partnerTurnAnswered: 'Costs are too high.' },
      LAPP_RUBRIC
    );
    expect(sent.indexOf('Costs are too high.')).toBeLessThan(sent.indexOf('l = Listen'));
  });
});
