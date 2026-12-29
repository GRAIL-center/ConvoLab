import { describe, expect, it } from 'vitest';
import {
  forgetLastConversation,
  readLastConversation,
  rememberLastConversation,
} from './lastConversation';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe('lastConversation', () => {
  it('reads back what was remembered', () => {
    const storage = memoryStorage();
    rememberLastConversation({ sessionId: 'abc123', partnerName: 'Jamie' }, storage);
    expect(readLastConversation(storage)).toEqual({ sessionId: 'abc123', partnerName: 'Jamie' });
  });

  it('is empty before anything is remembered and after forgetting', () => {
    const storage = memoryStorage();
    expect(readLastConversation(storage)).toBeNull();
    rememberLastConversation({ sessionId: 'abc123', partnerName: 'Jamie' }, storage);
    forgetLastConversation(storage);
    expect(readLastConversation(storage)).toBeNull();
  });

  it('ignores a damaged or incomplete entry', () => {
    expect(
      readLastConversation(memoryStorage({ 'convolab.lastConversation': 'not json' }))
    ).toBeNull();
    expect(
      readLastConversation(
        memoryStorage({ 'convolab.lastConversation': '{"partnerName":"Jamie"}' })
      )
    ).toBeNull();
    expect(
      readLastConversation(memoryStorage({ 'convolab.lastConversation': '"abc"' }))
    ).toBeNull();
  });

  it('does nothing when storage is unavailable', () => {
    expect(readLastConversation(undefined)).toBeNull();
    expect(() =>
      rememberLastConversation({ sessionId: 'abc123', partnerName: 'Jamie' }, undefined)
    ).not.toThrow();
  });
});
