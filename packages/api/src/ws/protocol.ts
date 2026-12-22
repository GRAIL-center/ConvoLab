import type { TokenUsage } from '../llm/types.js';

export type EntityId = string | number;

/**
 * WebSocket Protocol Types
 *
 * Connection URL: /ws/conversation/:sessionId
 * Auth: Session cookie (automatic) or ?token=invitation_token
 */

// Server -> Client messages
export type ServerMessage =
  | { type: 'connected'; sessionId: EntityId; scenario: ScenarioInfo; study?: StudyInfo }
  | { type: 'history'; messages: HistoryMessage[] }
  | { type: 'partner:delta'; content: string }
  | { type: 'partner:retry' }
  | { type: 'partner:done'; messageId: EntityId; usage: TokenUsage; content: string }
  | { type: 'exchange:complete' }
  | { type: 'coach:delta'; content: string }
  | { type: 'coach:retry' }
  | { type: 'coach:done'; messageId: EntityId; usage: TokenUsage; content: string }
  | { type: 'aside:delta'; threadId: string; content: string }
  | { type: 'aside:done'; threadId: string; messageId: EntityId; usage: TokenUsage }
  | { type: 'aside:error'; threadId: string; error: string }
  | { type: 'error'; code: ErrorCode; message: string; recoverable: boolean }
  | { type: 'quota:warning'; remaining: number; total: number }
  | { type: 'quota:exhausted' }
  /**
   * Interpersonal sessions (#319): the safety layer paused the role-play on
   * this user turn. The partner does not reply; the client shows support.
   */
  /** Interpersonal sessions (#319): the "Before you start" answers were stored. */
  | {
      type: 'setup:done';
      setup: import('../lib/interpersonal/setup.js').PersonaSetup;
      partnerName?: string;
      /** A new conversation title, when the user described their own situation. */
      name?: string;
      /** The partner's label, when the user described their own situation. */
      partnerPersona?: string;
      intro: ConversationIntro;
    }
  /** The user's own description could not be used; they can edit it or answer No. */
  | { type: 'setup:refused'; reason: string }
  /** The safety check on the description could not run (fails closed): try again. */
  | { type: 'setup:retry' }
  /** The description matched the safety screen: show support, no role-play. */
  | { type: 'setup:support'; category: import('../lib/interpersonal/safety.js').SafetyCategory }
  /** Interpersonal sessions (#319): the last exchange was set aside (replay a moment). */
  | { type: 'replay:done'; removedIds: EntityId[]; attempt: string }
  | {
      type: 'safety:pause';
      category: import('../lib/interpersonal/safety.js').SafetyCategory;
      userMessageId: EntityId;
    }
  | {
      type: 'score:update';
      userMessageId: EntityId;
      turnNumber: number;
      scores: { l: number; a: number; p: number; pe: number };
      tone: 'constructive' | 'warm' | 'neutral' | 'tense';
    };

// Client -> Server messages
export type ClientMessage =
  | { type: 'message'; content: string }
  | { type: 'ping' }
  | { type: 'resume'; afterMessageId?: EntityId }
  | { type: 'aside:start'; content: string; threadId: string }
  | { type: 'aside:cancel'; threadId: string }
  /** Interpersonal sessions (#319): try the last moment again. */
  | { type: 'replay' }
  /** Interpersonal sessions (#319): the "Before you start" answers. */
  | { type: 'setup'; answers: Record<string, string>; situation?: string; partnerName?: string };

export interface ScenarioInfo {
  id: EntityId;
  name: string;
  description: string;
  partnerPersona: string;
  isCustom?: boolean;
  /** Starter chips for the empty chat; absent = the app's generic list. */
  openingPrompts?: string[];
  /** Interpersonal practice session (#319): no partisan starters. */
  interpersonal?: boolean;
  /** The partner's first name, when known (interpersonal sessions). */
  partnerName?: string;
  /** Interpersonal sessions (#319): the "Before you start" questions, and whether they were answered. */
  setup?: {
    done: boolean;
    questions: import('../lib/interpersonal/setup.js').SetupQuestion[];
  };
  /** Scene-setting text for the empty conversation; absent for scenarios without a partisan partner. */
  intro?: ConversationIntro;
}

export interface ConversationIntro {
  /** "Meet Megan." */
  heading: string;
  /** "She is a conservative who sees immigration differently from you. ..." */
  body: string;
}

export interface StudyInfo {
  source: 'qualtrics_prolific';
  topic: string;
  condition: 0 | 1;
  coachEnabled: boolean;
  /**
   * True when the partner sent a fixed opening message before the participant
   * wrote, so the transcript already has a partner bubble at connect time.
   */
  partnerOpens: boolean;
  participantTurnCount: number;
  softCapSeconds: number;
  hardStopSeconds: number;
  minParticipantTurns: number;
  /**
   * Seconds already elapsed on the server-anchored conversation clock at the
   * moment this payload was sent. The client adds its own wall-clock delta on
   * top, so the timer survives a page refresh and is immune to a skewed client
   * clock. 0 for sessions that predate the anchor being persisted.
   */
  elapsedSecondsAtConnect: number;
}

export interface HistoryMessage {
  id: EntityId;
  role: 'user' | 'partner' | 'coach';
  content: string;
  timestamp: string;
  messageType?: 'main' | 'aside';
  asideThreadId?: string;
}

export type ErrorCode =
  | 'AUTH_FAILED'
  | 'SESSION_NOT_FOUND'
  | 'NO_SCENARIO'
  | 'QUOTA_EXHAUSTED'
  | 'RATE_LIMITED'
  | 'PROVIDER_ERROR'
  | 'INTERNAL_ERROR';

/**
 * Helper to send a message to WebSocket.
 */
export function send(ws: { send: (data: string) => void }, message: ServerMessage): void {
  ws.send(JSON.stringify(message));
}

/**
 * Parse incoming client message.
 *
 * @returns The parsed message, or null if:
 *   - The data is not valid JSON
 *   - The parsed value is not an object
 *   - The object lacks a 'type' field
 */
export function parseClientMessage(data: string): ClientMessage | null {
  try {
    const parsed = JSON.parse(data);
    if (typeof parsed !== 'object' || !parsed.type) {
      return null;
    }
    return parsed as ClientMessage;
  } catch {
    return null;
  }
}
