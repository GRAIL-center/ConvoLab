/**
 * The label `buildAsideTranscript` puts in front of a participant's private
 * question to the coach. Models sometimes echo it at the start of their
 * answer ("[ASIDE QUESTION] You're doing really well…"), and the aside stream
 * used to pass that straight to the participant and into Firestore (#321).
 */
export const ASIDE_MARKER = '[ASIDE QUESTION]';

type State = 'undecided' | 'skipSpace' | 'pass';

/**
 * Removes an echoed ASIDE_MARKER from the start of a streamed coach answer.
 *
 * The marker can arrive split across chunks ("[ASIDE", " QUESTION] You…"), so
 * the first characters are held back only while they could still be the
 * marker; anything else is released at once. After a stripped marker, the
 * spaces or colon that followed it are dropped too. Call `flush()` when the
 * stream ends to release text that was still held back.
 */
export class AsideMarkerStripper {
  private held = '';
  private state: State = 'undecided';

  push(chunk: string): string {
    if (this.state === 'pass') return chunk;
    if (this.state === 'skipSpace') return this.skipLeading(chunk);

    this.held += chunk;
    const start = this.held.trimStart();
    const marker = ASIDE_MARKER.toLowerCase();
    if (start.length < marker.length) {
      if (marker.startsWith(start.toLowerCase())) return '';
      return this.release();
    }
    if (start.slice(0, marker.length).toLowerCase() === marker) {
      this.held = '';
      this.state = 'skipSpace';
      return this.skipLeading(start.slice(marker.length));
    }
    return this.release();
  }

  flush(): string {
    if (this.state !== 'undecided') return '';
    return this.release();
  }

  private release(): string {
    const out = this.held;
    this.held = '';
    this.state = 'pass';
    return out;
  }

  private skipLeading(text: string): string {
    const rest = text.replace(/^[\s:]+/, '');
    if (rest.length > 0) this.state = 'pass';
    return rest;
  }
}

/** Strips an echoed ASIDE_MARKER from a complete answer. */
export function stripAsideMarker(text: string): string {
  const stripper = new AsideMarkerStripper();
  return stripper.push(text) + stripper.flush();
}
