import { describe, expect, it, vi } from 'vitest';
import { focusOpenedDialog } from './dialogFocus';

function fakeElement() {
  const attrs = new Map<string, string>();
  return {
    focus: vi.fn(),
    setAttribute: (name: string, value: string) => attrs.set(name, value),
    hasAttribute: (name: string) => attrs.has(name),
    attrs,
  };
}

function fakeDialog(found: Record<string, ReturnType<typeof fakeElement> | null>) {
  return {
    ...fakeElement(),
    querySelector: (selector: string) => found[selector] ?? null,
  };
}

describe('focusOpenedDialog', () => {
  it('closes the keyboard and focuses the heading', () => {
    const heading = fakeElement();
    const textarea = { tagName: 'TEXTAREA', blur: vi.fn() };
    focusOpenedDialog(fakeDialog({ 'h1, h2, h3': heading }), textarea);
    expect(textarea.blur).toHaveBeenCalledOnce();
    expect(heading.attrs.get('tabindex')).toBe('-1');
    expect(heading.focus).toHaveBeenCalledOnce();
  });

  it('falls back to the first button, then the dialog', () => {
    const button = fakeElement();
    focusOpenedDialog(fakeDialog({ button }), null);
    expect(button.focus).toHaveBeenCalledOnce();

    const bare = fakeDialog({});
    focusOpenedDialog(bare, null);
    expect(bare.focus).toHaveBeenCalledOnce();
  });

  it('leaves a focused button alone', () => {
    const button = { tagName: 'BUTTON', blur: vi.fn() };
    focusOpenedDialog(fakeDialog({}), button);
    expect(button.blur).not.toHaveBeenCalled();
  });
});
