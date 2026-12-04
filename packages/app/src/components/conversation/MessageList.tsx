import { type ReactNode, useEffect, useRef } from 'react';
import type { LappScore, Message } from '../../hooks/useConversationSocket';
import { MessageBubble } from './MessageBubble';

interface MessageListProps {
  messages: Message[];
  isStreaming: boolean;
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
  isStreaming,
  partnerName,
  lappScores,
  showTone = true,
  afterPartnerOpener,
  dimPartnerOpener = false,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll on messages change
  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
    }
  }, [messages, isStreaming]);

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
        const tone =
          showTone && message.role === 'user' && lappScores
            ? (lappScores.get(String(message.id))?.tone ?? message.clientTone ?? null)
            : null;
        const isFirstPartner =
          message.role === 'partner' &&
          message.content.trim().length > 0 &&
          messages.findIndex(
            (candidate) => candidate.role === 'partner' && candidate.content.trim().length > 0
          ) === index;
        return (
          <div key={message.id !== -1 ? message.id : `streaming-${index}`}>
            <div
              className={
                dimPartnerOpener && isFirstPartner
                  ? 'pointer-events-none opacity-20 transition-opacity duration-1000 ease-out'
                  : 'opacity-100 transition-opacity duration-1000 ease-out'
              }
            >
              <MessageBubble message={message} partnerName={partnerName} tone={tone} />
            </div>
            {isFirstPartner ? afterPartnerOpener : null}
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}
