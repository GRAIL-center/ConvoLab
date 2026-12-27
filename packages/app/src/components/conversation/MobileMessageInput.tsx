import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { keepFocusOnPress } from './keepFocusOnPress';

/** The box grows with its text up to about five lines, then scrolls. */
const MAX_INPUT_HEIGHT_PX = 144;

interface MobileMessageInputProps {
  onSendPartner: (content: string) => void;
  partnerName: string;
  /** The conversation cannot take a reply at all (ended, quota used up, setup). */
  disabled: boolean;
  /**
   * A reply is on its way, so sending waits. The box stays enabled (read-only)
   * so it keeps focus: WebKit drops focus from a disabled field and closes the
   * keyboard after every send (B38).
   */
  busy?: boolean;
  /** The keyboard is open, so the home-bar inset is not needed under the box. */
  keyboardOpen?: boolean;
  onInputChange?: (value: string) => void;
  /** A starter chip the person tapped: fills the box (editable) and focuses it. */
  prefill?: { text: string; key: number };
  /** A short line under the box, e.g. why a message came back (B32/B40). */
  notice?: string | null;
}

/**
 * The narrow-screen composer. It only ever addresses the partner.
 *
 * It used to carry a recipient dropdown that could switch to the coach, but
 * nothing on a narrow screen rendered the coach's reply, so choosing "coach"
 * sent a question into a thread the participant could not see and read as the
 * app doing nothing at all. Asking the coach now happens inside the coach
 * tab, next to its answers.
 */
export function MobileMessageInput({
  onSendPartner,
  partnerName,
  disabled,
  busy = false,
  keyboardOpen = false,
  onInputChange,
  prefill,
  notice,
}: MobileMessageInputProps) {
  const [content, setContent] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Grow to fit the text (a tapped starter or a long reply), then scroll.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure whenever the text changes
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const border = el.offsetHeight - el.clientHeight;
    const needed = el.scrollHeight + border;
    el.style.height = `${Math.min(needed, MAX_INPUT_HEIGHT_PX)}px`;
    el.style.overflowY = needed > MAX_INPUT_HEIGHT_PX ? 'auto' : 'hidden';
  }, [content]);

  useEffect(() => {
    if (!prefill) return;
    setContent(prefill.text);
    textareaRef.current?.focus();
  }, [prefill]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || disabled || busy) return;
    onSendPartner(trimmed);
    setContent('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <div
      className={`border-t border-[#ddd8cc] bg-[#fbfaf6] p-3 dark:border-[#2b2925] dark:bg-[#151513] ${
        keyboardOpen ? '' : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
      }`}
    >
      {notice && (
        <output className="mb-2 block px-2 text-sm text-[#8a5a3c] dark:text-[#d9a77f]">
          {notice}
        </output>
      )}
      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            onInputChange?.(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          placeholder={`Reply to ${partnerName}...`}
          disabled={disabled}
          readOnly={busy}
          aria-disabled={busy || undefined}
          rows={1}
          className="min-h-[48px] flex-1 resize-none rounded-3xl border border-[#d8d3c8] bg-[#f6f4ee] px-5 py-3 text-base text-[#24221d] outline-none placeholder:text-[#8c877d] focus:border-[#b9b3a6] disabled:opacity-50 aria-disabled:opacity-50 dark:border-[#34312c] dark:bg-[#1b1a17] dark:text-[#efece4] dark:placeholder:text-[#77736b]"
        />

        <button
          type="submit"
          {...keepFocusOnPress}
          disabled={disabled || busy || !content.trim()}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#24221d] text-white transition-colors hover:bg-[#3a362f] disabled:bg-[#e0ddd4] disabled:text-[#928d84] dark:bg-[#eeeae1] dark:text-[#151513] dark:hover:bg-white dark:disabled:bg-[#2d2b27] dark:disabled:text-[#77736b]"
          aria-label={`Send reply to ${partnerName}`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="h-5 w-5 -rotate-45 translate-x-0.5 -translate-y-0.5"
            aria-hidden="true"
          >
            <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
          </svg>
        </button>
      </form>
    </div>
  );
}
