/**
 * Keeps the focus in the reply box when the send button is pressed (B38).
 * On iOS the box blurring on touch closes the keyboard, the layout jumps,
 * and the click can land on nothing, so the first tap did not send.
 */
export const keepFocusOnPress = {
  onPointerDown: (e: { preventDefault: () => void }) => e.preventDefault(),
  onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
};
