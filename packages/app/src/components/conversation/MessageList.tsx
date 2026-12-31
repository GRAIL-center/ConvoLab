import type { ReactNode } from 'react';
import type { LappScore, Message } from '../../hooks/useConversationSocket';
import { MessageBubble } from './MessageBubble';

interface MessageListProps {
  messages: Message[];
  /** Unused since B36 (scrolling moved to the page); kept so callers need not change. */
  isStreaming?: boolean;
  partnerName?: string;
  lappScores?: Map<string, LappScore>;
  showTone?: boolean;
  /** Rendered once, directly under the partner's first message with text. */
  afterPartnerOpener?: ReactNode;
  /** Fade the opening partner bubble while the intro callout is the focus. */
  dimPartnerOpener?: boolean;
}

export function MessageList({
  messages,
  partnerName,
  lappScores,
  showTone = true,
  afterPartnerOpener,
  dimPartnerOpener = false,
}: MessageListProps) {
  // No scrolling here: the conversation page scrolls its message pane, and
  // only that pane (B36). scrollIntoView from here also moved the page.
  if (messages.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-gray-400 dark:text-[#6B6B6B] text-sm">
          Send a message to start the conversation
        </p>
      </div>
    );
  }

  return (
    <div
      className="flex-1 overflow-y-auto px-0 py-2 space-y-4 sm:px-6 sm:py-6"
      role="log"
      aria-label="Conversation messages"
    >
      {messages.map((message, index) => {
        // No label until the scorer's arrives. A keyword guess used to fill
        // the gap, and people saw "Neutral" turn into "Tense" a few seconds
        // after sending (B54).
        const tone =
          showTone && message.role === 'user' && lappScores
            ? (lappScores.get(String(message.id))?.tone ?? null)
            : null;
        const isFirstPartner =
          message.role === 'partner' &&
          message.content.trim().length > 0 &&
          messages.findIndex(
            (candidate) => candidate.role === 'partner' && candidate.content.trim().length > 0
          ) === index;
        return (
          <div key={message.id !== -1 ? message.id : `streaming-${index}`}>
            {/* Hidden, not dimmed, while the Meet card is up: a faint opener
                behind the card read as a second thing to look at. It still
                holds its space, so nothing jumps when it fades in. */}
            <div
              aria-hidden={dimPartnerOpener && isFirstPartner ? true : undefined}
              className={
                dimPartnerOpener && isFirstPartner
                  ? 'pointer-events-none opacity-0 transition-opacity duration-1000 ease-out'
                  : 'opacity-100 transition-opacity duration-1000 ease-out'
              }
            >
              <MessageBubble message={message} partnerName={partnerName} tone={tone} />
            </div>
            {isFirstPartner ? afterPartnerOpener : null}
          </div>
        );
      })}
    </div>
  );
}
