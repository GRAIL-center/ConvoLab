import { describe, expect, it } from 'vitest';
import { AsideMarkerStripper, stripAsideMarker } from './asideMarker.js';

function streamThrough(chunks: string[]): string {
  const stripper = new AsideMarkerStripper();
  return chunks.map((c) => stripper.push(c)).join('') + stripper.flush();
}

describe('AsideMarkerStripper (#321)', () => {
  it('strips the marker seen in the wild, with the space after it', () => {
    expect(stripAsideMarker("[ASIDE QUESTION] You're doing really well.")).toBe(
      "You're doing really well."
    );
  });

  it('strips a marker split across chunks', () => {
    expect(streamThrough(['[ASI', 'DE QUES', 'TION]', ' ', 'You did ', 'well.'])).toBe(
      'You did well.'
    );
  });

  it('strips leading whitespace before the marker and a colon after it', () => {
    expect(streamThrough(['\n [ASIDE QUESTION]:', '\n\nTry asking her.'])).toBe('Try asking her.');
  });

  it('ignores case', () => {
    expect(stripAsideMarker('[Aside question] Good pivot.')).toBe('Good pivot.');
  });

  it('leaves an answer without the marker unchanged, chunk by chunk', () => {
    const chunks = ['[Your opener] ', 'was specific.', ' Keep going.'];
    const stripper = new AsideMarkerStripper();
    expect(stripper.push(chunks[0])).toBe('[Your opener] ');
    expect(stripper.push(chunks[1])).toBe('was specific.');
    expect(stripper.push(chunks[2])).toBe(' Keep going.');
    expect(stripper.flush()).toBe('');
  });

  it('only strips the marker at the start, not later in the answer', () => {
    const text = 'You asked: [ASIDE QUESTION] is my label.';
    expect(stripAsideMarker(text)).toBe(text);
  });

  it('releases a short answer that merely looks like the start of the marker', () => {
    expect(streamThrough(['[A'])).toBe('[A');
  });

  it('holds nothing back once the start is clearly not the marker', () => {
    const stripper = new AsideMarkerStripper();
    expect(stripper.push('[')).toBe('');
    expect(stripper.push('Ok')).toBe('[Ok');
  });
});
