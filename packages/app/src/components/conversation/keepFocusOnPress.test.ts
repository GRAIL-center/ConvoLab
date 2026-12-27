import { describe, expect, it, vi } from 'vitest';
import { keepFocusOnPress } from './keepFocusOnPress';

describe('keepFocusOnPress', () => {
  it('stops the press from moving focus off the reply box', () => {
    const pointer = { preventDefault: vi.fn() };
    const mouse = { preventDefault: vi.fn() };
    keepFocusOnPress.onPointerDown(pointer);
    keepFocusOnPress.onMouseDown(mouse);
    expect(pointer.preventDefault).toHaveBeenCalledOnce();
    expect(mouse.preventDefault).toHaveBeenCalledOnce();
  });
});
