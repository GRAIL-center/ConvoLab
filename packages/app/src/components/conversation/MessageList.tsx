import type { LappScore, Message } from '../../hooks/useConversationSocket';
import { MessageBubble } from './MessageBubble';

interface MessageListProps {
  messages: Message[];
  /** Unused since B36 (scrolling moved to the page); kept so callers need not change. */
  isStreaming?: boolean;
  partnerName?: string;
  lappScores?: Map<string, LappScore>;
  showTone?: boolean;
}

export function MessageList({
  messages,
  partnerName,
  lappScores,
  showTone = true,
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
        return (
          <MessageBubble
            key={message.id !== -1 ? message.id : `streaming-${index}`}
            message={message}
            partnerName={partnerName}
            tone={tone}
          />
        );
      })}
    </div>
  );
}
