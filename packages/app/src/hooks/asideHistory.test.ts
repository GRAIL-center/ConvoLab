import { describe, expect, it } from 'vitest';
import { mergeAsideHistory } from './asideHistory';

interface Msg {
  id: string | number;
  role: string;
  content: string;
  threadId: string;
  isStreaming?: boolean;
}

const question: Msg = {
  id: 1798510378000,
  role: 'user',
  content: 'How am I doing?',
  threadId: 't1',
};
const answer: Msg = { id: 'srv-2', role: 'coach', content: "You're doing well.", threadId: 't1' };

describe('mergeAsideHistory', () => {
  it('shows a side question and answer once when a reconnect sends them again', () => {
    const resent = [
      { id: 'srv-1', role: 'user', content: 'How am I doing?', threadId: 't1' },
      { ...answer },
    ];
    expect(mergeAsideHistory([question, answer], resent)).toEqual([question, answer]);
  });

  it('adds side messages the screen does not have yet', () => {
    const later = { id: 'srv-4', role: 'coach', content: 'Try asking why.', threadId: 't2' };
    expect(mergeAsideHistory([question, answer], [later])).toEqual([question, answer, later]);
    expect(mergeAsideHistory([], [answer])).toEqual([answer]);
  });

  it('keeps the same question asked again in a new thread', () => {
    const again = { id: 'srv-5', role: 'user', content: 'How am I doing?', threadId: 't3' };
    expect(mergeAsideHistory([question, answer], [again])).toHaveLength(3);
  });

  it('lets a stored answer replace a half-streamed one', () => {
    const partial: Msg = {
      id: -1,
      role: 'coach',
      content: "You're do",
      threadId: 't1',
      isStreaming: true,
    };
    expect(mergeAsideHistory([question, partial], [answer])).toEqual([question, answer]);
  });

  it('matches on id when the thread is unknown', () => {
    const bare = { id: 'srv-9', role: 'coach', content: 'Same words.', threadId: '' };
    const other = { id: 'srv-10', role: 'coach', content: 'Same words.', threadId: '' };
    expect(mergeAsideHistory([bare], [{ ...bare }, other])).toEqual([bare, other]);
  });
});
