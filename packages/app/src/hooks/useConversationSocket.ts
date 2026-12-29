import { useCallback, useEffect, useRef, useState } from "react";
import { wsUrl } from "../lib/apiUrl";
import { wsProtocols } from "../lib/authToken";
import { mergeAsideHistory } from "./asideHistory";
import { bounceNotice, removeOptimisticUserMessage } from "./sendBounce";
import { lastStreamingIndex, removeAt, replaceAt } from "./streamingMessages";

export type EntityId = string | number;

// LAPP score for a single user message
export interface LappScore {
	userMessageId: EntityId;
	turnNumber: number;
	scores: { l: number; a: number; p: number; pe: number };
	tone: "constructive" | "warm" | "neutral" | "tense";
}

// Mirror types from API protocol (no shared package yet)
export interface ScenarioInfo {
	id: EntityId;
	name: string;
	description: string;
	partnerPersona: string;
	/** Starter chips for the empty chat; absent = the generic OPENING_PROMPTS. */
	openingPrompts?: string[];
	/** Interpersonal practice session (#319): no partisan starters. */
	interpersonal?: boolean;
	/** The partner's first name, when known (interpersonal sessions). */
	partnerName?: string;
	/** Interpersonal sessions (#319): the "Before you start" questions. */
	setup?: {
		done: boolean;
		questions: {
			id: string;
			label: string;
			hint?: string;
			options: { value: string; label: string }[];
			defaultValue: string;
		}[];
	};
	/** Scene-setting text for the empty conversation; absent for non-partisan scenarios. */
	intro?: { heading: string; body: string };
}

export interface StudyInfo {
	source: "qualtrics_prolific";
	topic: string;
	condition: 0 | 1;
	coachEnabled: boolean;
	/**
	 * True when the partner opened with a fixed statement, so the transcript
	 * already holds a partner message at connect time. Optional so an older API
	 * build degrades to the participant-first variant rather than crashing.
	 */
	partnerOpens?: boolean;
	participantTurnCount: number;
	softCapSeconds: number;
	hardStopSeconds: number;
	minParticipantTurns: number;
	/**
	 * Seconds already on the server-anchored clock when this socket connected.
	 * Optional so an older API build (or a session created before the anchor
	 * existed) degrades to counting from zero rather than crashing.
	 */
	elapsedSecondsAtConnect?: number;
}

export interface Message {
	id: EntityId;
	role: "user" | "partner" | "coach";
	content: string;
	timestamp: string;
	isStreaming?: boolean;
	messageType?: "main" | "aside";
	asideThreadId?: string;
	action?: string;
	clientTone?: LappScore["tone"];
	/**
	 * True while this is the locally-added echo of a message the server has not
	 * confirmed yet. Optimistic messages carry a client-generated id that can
	 * never equal a Firestore document id, so id comparison alone cannot dedupe
	 * them against a server copy. Cleared once score:update supplies the real id.
	 */
	isOptimistic?: boolean;
}

export interface AsideMessage {
	id: EntityId;
	role: "user" | "coach";
	content: string;
	timestamp: string;
	threadId: string;
	isStreaming?: boolean;
}

interface TokenUsage {
	inputTokens: number;
	outputTokens: number;
}

type ServerMessage =
	| {
			type: "connected";
			sessionId: EntityId;
			scenario: ScenarioInfo;
			study?: StudyInfo;
	  }
	| { type: "history"; messages: Message[] }
	| {
			type: "score:update";
			userMessageId: EntityId;
			turnNumber: number;
			scores: { l: number; a: number; p: number; pe: number };
			tone: "constructive" | "warm" | "neutral" | "tense";
	  }
	| { type: "partner:delta"; content: string }
	| { type: "partner:retry" }
	| {
			type: "partner:done";
			messageId: EntityId;
			usage: TokenUsage;
			content: string;
	  }
	| { type: "exchange:complete" }
	| { type: "coach:delta"; content: string }
	| { type: "coach:retry" }
	| {
			type: "coach:done";
			messageId: EntityId;
			usage: TokenUsage;
			content: string;
	  }
	| { type: "aside:delta"; threadId: string; content: string }
	| {
			type: "aside:done";
			threadId: string;
			messageId: EntityId;
			usage: TokenUsage;
	  }
	| { type: "aside:error"; threadId: string; error: string }
	| { type: "error"; code: string; message: string; recoverable: boolean }
	| { type: "quota:warning"; remaining: number; total: number }
	| { type: "quota:exhausted" }
	| { type: "safety:pause"; category: string; userMessageId: EntityId }
	| { type: "replay:done"; removedIds: EntityId[]; attempt: string }
	| {
			type: "setup:done";
			setup: Record<string, string>;
			partnerName?: string;
			name?: string;
			partnerPersona?: string;
			intro: { heading: string; body: string };
	  }
	| { type: "setup:refused"; reason: string }
	| { type: "setup:retry" }
	| { type: "setup:support"; category: string };

type ClientMessage =
	| { type: "message"; content: string }
	| { type: "ping" }
	| { type: "resume"; afterMessageId?: EntityId }
	| { type: "aside:start"; content: string; threadId: string }
	| { type: "aside:cancel"; threadId: string }
	| { type: "replay" }
	| {
			type: "setup";
			answers: Record<string, string>;
			situation?: string;
			partnerName?: string;
	  };

export type ConnectionStatus =
	| "connecting"
	| "connected"
	| "disconnected"
	| "error";

export interface ConversationError {
	code: string;
	message: string;
	recoverable: boolean;
}

export interface QuotaState {
	remaining: number;
	total: number;
	exhausted: boolean;
}

export interface AsideError {
	threadId: string;
	message: string;
}

/** A message the server refused before storing it, handed back to the composer. */
export interface BouncedMessage {
	text: string;
	notice: string;
	/** Changes on every bounce, so the same text bounced twice still refills. */
	key: number;
}

interface UseConversationSocketResult {
	status: ConnectionStatus;
	scenario: ScenarioInfo | null;
	study: StudyInfo | null;
	messages: Message[];
	sendMessage: (content: string) => void;
	isStreaming: boolean;
	streamingRole: "partner" | "coach" | null;
	quota: QuotaState | null;
	error: ConversationError | null;
	// LAPP scores keyed by userMessageId
	lappScores: Map<string, LappScore>;
	/** Interpersonal safety pause category, or null (#319). */
	safetyPause: string | null;
	dismissSafetyPause: () => void;
	/** Interpersonal sessions (#319): set aside the last exchange to try it again. */
	replayLastMoment: () => void;
	/** What the user wrote before replaying, shown as a reference until they send. */
	replayedAttempt: string | null;
	/** Interpersonal sessions (#319): send the "Before you start" answers. */
	sendSetup: (
		answers: Record<string, string>,
		own?: { situation: string; partnerName?: string },
	) => void;
	/** True from asking for a replay until the server answers (B40). */
	replayPending: boolean;
	/**
	 * The last message the server refused, to put back in the reply box
	 * (B32/B40). Cleared by the next send.
	 */
	bouncedMessage: BouncedMessage | null;
	/** True while the server sets up the persona (rewriting it can take ~15 s). */
	isSettingUp: boolean;
	/** Why the user's own description could not be used, if it could not. */
	setupNotice: string | null;
	// Aside state
	asideMessages: AsideMessage[];
	isAsideStreaming: boolean;
	activeAsideThreadId: string | null;
	asideError: AsideError | null;
	// Aside actions
	startAside: (question: string) => string;
	cancelAside: () => void;
}

const MAX_RECONNECT_ATTEMPTS = 5;
const PING_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

function estimateProvisionalTone(content: string): LappScore["tone"] {
	const text = content.toLowerCase();

	if (
		/\b(stupid|idiot|dumb|racist|liar|shut up|who cares|who gaf|fuck|shit)\b/.test(
			text,
		)
	) {
		return "tense";
	}

	if (
		/\b(i hear|i get|that makes sense|fair|valid|understand|i see|sorry)\b/.test(
			text,
		)
	) {
		return "warm";
	}

	if (
		/\b(can i|could i|what|why|how|where|when|tell me|i think|my view|from my perspective)\b/.test(
			text,
		)
	) {
		return "constructive";
	}

	return "neutral";
}

/** Empty streaming bubble: renders the typing dots until the first partner token arrives. */
function pendingPartnerBubble(): Message {
	return {
		id: -1,
		role: "partner",
		content: "",
		timestamp: new Date().toISOString(),
		isStreaming: true,
	};
}

export function useConversationSocket(
	sessionId: string,
): UseConversationSocketResult {
	const [status, setStatus] = useState<ConnectionStatus>("connecting");
	const [scenario, setScenario] = useState<ScenarioInfo | null>(null);
	const [study, setStudy] = useState<StudyInfo | null>(null);
	const [messages, setMessages] = useState<Message[]>([]);
	const [isStreaming, setIsStreaming] = useState(false);
	const [streamingRole, setStreamingRole] = useState<
		"partner" | "coach" | null
	>(null);
	const [quota, setQuota] = useState<QuotaState | null>(null);
	// Interpersonal sessions (#319): the category of the turn the safety layer
	// paused, until the user dismisses the support screen.
	const [safetyPause, setSafetyPause] = useState<string | null>(null);
	const [replayedAttempt, setReplayedAttempt] = useState<string | null>(null);
	const [isSettingUp, setIsSettingUp] = useState(false);
	const [replayPending, setReplayPending] = useState(false);
	const [bouncedMessage, setBouncedMessage] = useState<BouncedMessage | null>(
		null,
	);
	const [setupNotice, setSetupNotice] = useState<string | null>(null);
	const [error, setError] = useState<ConversationError | null>(null);
	const [lappScores, setLappScores] = useState<Map<string, LappScore>>(
		new Map(),
	);

	// Aside state
	const [asideMessages, setAsideMessages] = useState<AsideMessage[]>([]);
	const [isAsideStreaming, setIsAsideStreaming] = useState(false);
	const [activeAsideThreadId, setActiveAsideThreadId] = useState<string | null>(
		null,
	);
	const [asideError, setAsideError] = useState<AsideError | null>(null);

	const wsRef = useRef<WebSocket | null>(null);
	const reconnectAttemptsRef = useRef(0);
	// Messages typed while the socket was closed. They are sent as soon as the
	// connection is back, in order (3 Nov 2026: a message typed after the
	// server's idle close was shown but never sent).
	const outboxRef = useRef<string[]>([]);
	const flushedThisConnectionRef = useRef(false);
	// Lets callbacks outside the connection effect reopen the socket.
	const reconnectNowRef = useRef<() => void>(() => {});
	const lastMessageIdRef = useRef<EntityId | null>(null);
	const hasLoadedHistoryRef = useRef(false);
	const partnerStreamingContentRef = useRef<string>("");
	const coachStreamingContentRef = useRef<string>("");
	const asideStreamingContentRef = useRef<string>("");
	const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	);
	const isStreamingRef = useRef(false);
	const activeAsideThreadIdRef = useRef<string | null>(null);
	const fatalErrorRef = useRef<ConversationError | null>(null);
	// True from the moment a message is sent until the partner's first token (or
	// any terminal event). The server confirms the user's message with a
	// `history` event before the model has produced anything; this flag keeps
	// the typing dots up through that gap instead of clearing them.
	const awaitingPartnerRef = useRef(false);
	// The message just sent, until the server confirms it with `history`. If
	// the server refuses it instead, this is the bubble to take back (B32/B40).
	const pendingSendRef = useRef<{ id: EntityId; content: string } | null>(
		null,
	);
	// Mirrors replayPending for the callbacks (B40).
	const replayPendingRef = useRef(false);

	// Keep refs in sync with state for use in callbacks
	useEffect(() => {
		isStreamingRef.current = isStreaming;
	}, [isStreaming]);

	useEffect(() => {
		activeAsideThreadIdRef.current = activeAsideThreadId;
	}, [activeAsideThreadId]);

	const send = useCallback((msg: ClientMessage): boolean => {
		if (wsRef.current?.readyState === WebSocket.OPEN) {
			wsRef.current.send(JSON.stringify(msg));
			return true;
		}
		return false;
	}, []);

	const sendMessage = useCallback(
		(content: string) => {
			// Use ref to avoid recreating callback on every isStreaming change.
			// While a replay is in flight the server holds its processing lock and
			// would refuse the message (B40).
			if (
				!content.trim() ||
				isStreamingRef.current ||
				replayPendingRef.current
			)
				return;

			// Optimistically add user message
			const userMessage: Message = {
				id: Date.now(),
				role: "user",
				content: content.trim(),
				timestamp: new Date().toISOString(),
				messageType: "main",
				clientTone: estimateProvisionalTone(content.trim()),
				isOptimistic: true,
			};
			setMessages((prev) => [...prev, userMessage]);
			setReplayedAttempt(null);
			setBouncedMessage(null);

			if (send({ type: "message", content: content.trim() })) {
				pendingSendRef.current = {
					id: userMessage.id,
					content: userMessage.content,
				};
				// Show the typing dots straight away; without them the participant
				// stares at a still screen while the model starts up.
				awaitingPartnerRef.current = true;
				isStreamingRef.current = true;
				setIsStreaming(true);
				setStreamingRole("partner");
				setMessages((prev) => [...prev, pendingPartnerBubble()]);
			} else {
				// Not connected (e.g. the server closed an idle conversation while
				// the laptop slept). Keep the message, reconnect, and send it then.
				outboxRef.current.push(content.trim());
				reconnectNowRef.current();
			}
		},
		[send],
	);

	const sendSetup = useCallback(
		(
			answers: Record<string, string>,
			own?: { situation: string; partnerName?: string },
		) => {
			setSetupNotice(null);
			if (send({ type: "setup", answers, ...own })) setIsSettingUp(true);
		},
		[send],
	);

	const replayLastMoment = useCallback(() => {
		if (isStreamingRef.current || replayPendingRef.current) return;
		if (send({ type: "replay" })) {
			replayPendingRef.current = true;
			setReplayPending(true);
		}
	}, [send]);

	const startAside = useCallback(
		(question: string): string => {
			// Generate unique thread ID
			const threadId = `aside-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

			if (
				!question.trim() ||
				isStreamingRef.current ||
				activeAsideThreadIdRef.current
			) {
				return threadId;
			}

			setAsideError(null);
			setActiveAsideThreadId(threadId);

			// Optimistically add user aside message
			const userMessage: AsideMessage = {
				id: Date.now(),
				role: "user",
				content: question.trim(),
				timestamp: new Date().toISOString(),
				threadId,
			};
			setAsideMessages((prev) => [...prev, userMessage]);

			send({ type: "aside:start", content: question.trim(), threadId });

			return threadId;
		},
		[send],
	);

	const cancelAside = useCallback(() => {
		const threadId = activeAsideThreadIdRef.current;
		if (threadId) {
			send({ type: "aside:cancel", threadId });
		}
	}, [send]);

	useEffect(() => {
		function connect() {
			// Check for CONNECTING or OPEN state to avoid orphan sockets
			if (wsRef.current && wsRef.current.readyState !== WebSocket.CLOSED)
				return;

			fatalErrorRef.current = null;
			// wsProtocols() is undefined on the website; in the native app it
			// carries the bearer token as a subprotocol (plan 18, step 3).
			const ws = new WebSocket(
				wsUrl(`/ws/conversation/${encodeURIComponent(sessionId)}`),
				wsProtocols(),
			);
			wsRef.current = ws;

			ws.onopen = () => {
				setStatus("connected");
				setError(null);
				flushedThisConnectionRef.current = false;

				// Reset streaming content refs on (re)connect — stale content from a
				// dropped connection would otherwise get prepended to the next stream.
				partnerStreamingContentRef.current = "";
				coachStreamingContentRef.current = "";
				asideStreamingContentRef.current = "";

				// Clear any in-progress streaming state left over from a dropped connection
				awaitingPartnerRef.current = false;
				setIsStreaming(false);
				setStreamingRole(null);
				setIsAsideStreaming(false);
				// A setup or replay answer that was in flight died with the old
				// socket; waiting for it would leave the page stuck (B39, B40).
				setIsSettingUp(false);
				replayPendingRef.current = false;
				setReplayPending(false);
				pendingSendRef.current = null;

				// If reconnecting, request messages since last known
				if (lastMessageIdRef.current !== null) {
					send({ type: "resume", afterMessageId: lastMessageIdRef.current });
				}

				// Start ping interval
				pingIntervalRef.current = setInterval(() => {
					send({ type: "ping" });
				}, PING_INTERVAL_MS);
			};

			ws.onclose = (event) => {
				if (pingIntervalRef.current) {
					clearInterval(pingIntervalRef.current);
					pingIntervalRef.current = null;
				}

				if (fatalErrorRef.current || event.code === 1008) {
					setStatus("error");
					setError(
						fatalErrorRef.current ?? {
							code: "CONNECTION_CLOSED",
							message: event.reason || "The server closed the connection.",
							recoverable: false,
						},
					);
				} else if (event.code !== 1000) {
					// Not a clean close, attempt reconnect
					if (reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS) {
						const delay = Math.min(
							1000 * 2 ** reconnectAttemptsRef.current,
							30000,
						);
						reconnectAttemptsRef.current++;
						setStatus("connecting");
						// Store timeout ref for cleanup
						reconnectTimeoutRef.current = setTimeout(connect, delay);
					} else {
						setStatus("error");
						setError({
							code: "CONNECTION_LOST",
							message: "Connection lost. Please refresh the page.",
							recoverable: false,
						});
					}
				} else {
					setStatus("disconnected");
				}
			};

			ws.onerror = () => {
				// Error handling is done in onclose
			};

			ws.onmessage = (event) => {
				let msg: ServerMessage;
				try {
					msg = JSON.parse(event.data) as ServerMessage;
				} catch {
					setError({
						code: "INVALID_MESSAGE",
						message: "Received an invalid message from the server.",
						recoverable: true,
					});
					return;
				}

				switch (msg.type) {
					case "connected":
						reconnectAttemptsRef.current = 0;
						setIsSettingUp(false);
						setScenario(msg.scenario);
						setStudy(msg.study ?? null);
						break;

					case "history": {
						const keepWaiting = awaitingPartnerRef.current;
						if (!keepWaiting) {
							setIsStreaming(false);
							setStreamingRole(null);
						}
						partnerStreamingContentRef.current = "";
						coachStreamingContentRef.current = "";
						// The server stored the message it is echoing back.
						if (
							msg.messages.some(
								(m) => m.role === "user" && m.messageType !== "aside",
							)
						) {
							pendingSendRef.current = null;
						}

						// Separate main messages from aside messages
						const mainMessages = msg.messages.filter(
							(m) => m.messageType !== "aside",
						);
						const newAsideMessages = msg.messages
							.filter((m) => m.messageType === "aside")
							.map((m) => ({
								id: m.id,
								role: m.role as "user" | "coach",
								content: m.content,
								timestamp: m.timestamp,
								threadId: m.asideThreadId ?? "",
							}));

						if (!hasLoadedHistoryRef.current) {
							// Initial load: replace empty state with full history from DB
							hasLoadedHistoryRef.current = true;
							setMessages(mainMessages);
						} else {
							// Resume after reconnect: merge new messages into existing confirmed state.
							// The server only sends messages after lastMessageIdRef, so keep
							// confirmed messages and append the new batch.
							setMessages((prev) => {
								const serverIds = new Set(
									mainMessages.map((m) => String(m.id)),
								);
								// An optimistic user message keeps a client-generated id, so it can
								// never match a server id and would survive this merge as a visible
								// duplicate of the same text. Match those by content instead, and
								// only drop as many as the server actually sent, so a participant
								// who genuinely repeats themselves keeps both turns.
								const unclaimedServerText = new Map<string, number>();
								for (const m of mainMessages) {
									if (m.role !== "user") continue;
									const key = m.content.trim();
									unclaimedServerText.set(
										key,
										(unclaimedServerText.get(key) ?? 0) + 1,
									);
								}
								const confirmed = prev.filter((m) => {
									if (m.isStreaming) return false;
									if (serverIds.has(String(m.id))) return false;
									if (m.isOptimistic && m.role === "user") {
										const key = m.content.trim();
										const remaining = unclaimedServerText.get(key) ?? 0;
										if (remaining > 0) {
											unclaimedServerText.set(key, remaining - 1);
											return false;
										}
									}
									return true;
								});
								// Messages the server has not confirmed yet are the newest
								// thing on screen, so they go after the server's history. Put
								// first, a full history replay pushed them to the top.
								const settled = confirmed.filter(
									(m) => !(m.isOptimistic && m.role === "user"),
								);
								const unconfirmed = confirmed.filter(
									(m) => m.isOptimistic && m.role === "user",
								);
								return keepWaiting
									? [
											...settled,
											...mainMessages,
											...unconfirmed,
											pendingPartnerBubble(),
										]
									: [...settled, ...mainMessages, ...unconfirmed];
							});
						}
						if (newAsideMessages.length > 0) {
							// A reconnect resends side messages already on screen (#345).
							setAsideMessages((prev) =>
								mergeAsideHistory(prev, newAsideMessages),
							);
						}
						if (msg.messages.length > 0) {
							lastMessageIdRef.current =
								msg.messages[msg.messages.length - 1].id;
						}
						// Send anything typed while disconnected, once per connection.
						if (
							!flushedThisConnectionRef.current &&
							outboxRef.current.length > 0
						) {
							flushedThisConnectionRef.current = true;
							const queued = outboxRef.current.splice(0);
							for (const content of queued) {
								send({ type: "message", content });
							}
							awaitingPartnerRef.current = true;
							isStreamingRef.current = true;
							setIsStreaming(true);
							setStreamingRole("partner");
							setMessages((prev) => [...prev, pendingPartnerBubble()]);
						}
						break;
					}

					case "partner:retry":
						awaitingPartnerRef.current = false;
						// Sent on a model fallback (e.g. Gemini quota → Claude) and before
						// every backoff retry. Clear any partial reply so the retry's output
						// isn't appended to the failed attempt's text.
						partnerStreamingContentRef.current = "";
						setIsStreaming(true);
						setStreamingRole("partner");
						setMessages((prev) => {
							const i = lastStreamingIndex(prev, "partner");
							if (i !== -1) {
								const last = prev[i];
								return replaceAt(prev, i, { ...last, content: "" });
							}
							// No partner bubble yet — the request failed before producing any
							// text, which is what a rate-limit 429 looks like. Open an empty
							// streaming bubble so the typing dots carry the participant
							// through the backoff; without it they watch a frozen screen and
							// the silent retry reads as the app being broken.
							return [
								...prev,
								{
									id: -1,
									role: "partner",
									content: "",
									timestamp: new Date().toISOString(),
									isStreaming: true,
								},
							];
						});
						break;

					case "coach:retry":
						coachStreamingContentRef.current = "";
						setMessages((prev) => {
							const i = lastStreamingIndex(prev, "coach");
							if (i !== -1) {
								return removeAt(prev, i);
							}
							return prev;
						});
						break;

					case "partner:delta": {
						awaitingPartnerRef.current = false;
						setIsStreaming(true);
						setStreamingRole("partner");
						partnerStreamingContentRef.current += msg.content;
						const partnerAccumulated = partnerStreamingContentRef.current;
						setMessages((prev) => {
							const i = lastStreamingIndex(prev, "partner");
							if (i !== -1) {
								const last = prev[i];
								return replaceAt(prev, i, { ...last, content: partnerAccumulated });
							}
							return [
								...prev,
								{
									id: -1, // Temporary
									role: "partner",
									content: partnerAccumulated,
									timestamp: new Date().toISOString(),
									isStreaming: true,
								},
							];
						});
						break;
					}

					case "exchange:complete":
						awaitingPartnerRef.current = false;
						setIsStreaming(false);
						setStreamingRole(null);
						break;

					case "partner:done":
						awaitingPartnerRef.current = false;
						setMessages((prev) => {
							// A reconnect can replay this reply in history before its done
							// message arrives on the new socket; don't add it twice.
							if (prev.some((m) => !m.isStreaming && String(m.id) === String(msg.messageId))) {
								return prev.filter((m) => !(m.isStreaming && m.role === "partner"));
							}
							const i = lastStreamingIndex(prev, "partner");
							if (i !== -1) {
								const last = prev[i];
								// The server's text is the whole reply. After a reconnect the
								// bubble may hold only the tail that streamed to the new socket,
								// so prefer the server copy and keep the streamed text as fallback.
								const finalContent = msg.content || last.content;
								return replaceAt(prev, i, {
										...last,
										content: finalContent,
										id: msg.messageId,
										isStreaming: false,
									});
							}
							// No streaming message (e.g. Gemini search chunks had null text) — create from content
							if (msg.content) {
								return [
									...prev,
									{
										id: msg.messageId,
										role: "partner" as const,
										content: msg.content,
										timestamp: new Date().toISOString(),
										isStreaming: false,
									},
								];
							}
							return prev;
						});
						lastMessageIdRef.current = msg.messageId;
						partnerStreamingContentRef.current = "";
						setIsStreaming(false);
						setStreamingRole(null);
						break;

					case "coach:delta": {
						coachStreamingContentRef.current += msg.content;
						const coachAccumulated = coachStreamingContentRef.current;
						setMessages((prev) => {
							const i = lastStreamingIndex(prev, "coach");
							if (i !== -1) {
								const last = prev[i];
								return replaceAt(prev, i, { ...last, content: coachAccumulated });
							}
							return [
								...prev,
								{
									id: -1,
									role: "coach",
									content: coachAccumulated,
									timestamp: new Date().toISOString(),
									isStreaming: true,
								},
							];
						});
						break;
					}

					case "coach:done":
						setMessages((prev) => {
							const i = lastStreamingIndex(prev, "coach");
							if (i !== -1) {
								const last = prev[i];
								// Same fallback as partner:done — use server content if bubble was cleared.
								const finalContent = last.content || msg.content;
								return replaceAt(prev, i, {
										...last,
										content: finalContent,
										id: msg.messageId,
										isStreaming: false,
									});
							}
							// No streaming message — create from content
							if (msg.content) {
								return [
									...prev,
									{
										id: msg.messageId,
										role: "coach" as const,
										content: msg.content,
										timestamp: new Date().toISOString(),
										isStreaming: false,
									},
								];
							}
							return prev;
						});
						lastMessageIdRef.current = msg.messageId;
						coachStreamingContentRef.current = "";
						break;

					case "aside:delta":
						setIsAsideStreaming(true);
						asideStreamingContentRef.current += msg.content;
						setAsideMessages((prev) => {
							const last = prev[prev.length - 1];
							if (
								last?.role === "coach" &&
								last.isStreaming &&
								last.threadId === msg.threadId
							) {
								return [
									...prev.slice(0, -1),
									{ ...last, content: asideStreamingContentRef.current },
								];
							}
							return [
								...prev,
								{
									id: -1,
									role: "coach",
									content: asideStreamingContentRef.current,
									timestamp: new Date().toISOString(),
									threadId: msg.threadId,
									isStreaming: true,
								},
							];
						});
						break;

					case "aside:done":
						setAsideMessages((prev) => {
							const last = prev[prev.length - 1];
							if (
								last?.role === "coach" &&
								last.isStreaming &&
								last.threadId === msg.threadId
							) {
								return [
									...prev.slice(0, -1),
									{ ...last, id: msg.messageId, isStreaming: false },
								];
							}
							return prev;
						});
						asideStreamingContentRef.current = "";
						setIsAsideStreaming(false);
						setActiveAsideThreadId(null);
						break;

					case "aside:error":
						setAsideError({ threadId: msg.threadId, message: msg.error });
						asideStreamingContentRef.current = "";
						setIsAsideStreaming(false);
						setActiveAsideThreadId(null);
						setAsideMessages((prev) => {
							const last = prev[prev.length - 1];
							if (
								last?.role === "coach" &&
								last.isStreaming &&
								last.threadId === msg.threadId
							) {
								return prev.slice(0, -1);
							}
							return prev;
						});
						break;

					case "score:update":
						setMessages((prev) => {
							const confirmedIndex = prev.findIndex(
								(message) => String(message.id) === String(msg.userMessageId),
							);
							if (confirmedIndex !== -1) {
								// The server copy is already here (a reconnect replayed history
								// before this score arrived). Bailing out used to leave the
								// optimistic twin on screen, so the participant saw their own
								// message twice. Drop the twin instead.
								const confirmedText = prev[confirmedIndex].content.trim();
								const deduped = prev.filter(
									(message, index) =>
										index === confirmedIndex ||
										!(
											message.isOptimistic &&
											message.role === "user" &&
											message.content.trim() === confirmedText
										),
								);
								return deduped.length === prev.length ? prev : deduped;
							}

							let userTurn = 0;
							let matchedIndex = -1;
							for (let index = 0; index < prev.length; index++) {
								if (prev[index].role !== "user") continue;
								userTurn++;
								if (userTurn === msg.turnNumber) {
									matchedIndex = index;
									break;
								}
							}

							if (matchedIndex === -1) return prev;

							return prev.map((message, index) =>
								index === matchedIndex
									? { ...message, id: msg.userMessageId, isOptimistic: false }
									: message,
							);
						});
						setLappScores((prev) => {
							const next = new Map(prev);
							next.set(String(msg.userMessageId), {
								userMessageId: msg.userMessageId,
								turnNumber: msg.turnNumber,
								scores: msg.scores,
								tone: msg.tone,
							});
							return next;
						});
						break;

					case "error": {
						awaitingPartnerRef.current = false;
						// Whatever was being set up or replayed has failed (B39, B40).
						setIsSettingUp(false);
						replayPendingRef.current = false;
						setReplayPending(false);
						// A message the server refused before storing it: take the
						// bubble back and return the text to the reply box (B32/B40).
						const refused = pendingSendRef.current;
						const notice = bounceNotice(msg.code, msg.message);
						if (refused && notice) {
							pendingSendRef.current = null;
							setMessages((prev) =>
								removeOptimisticUserMessage(prev, refused.id),
							);
							setBouncedMessage({
								text: refused.content,
								notice,
								key: Date.now(),
							});
						}
						setError({
							code: msg.code,
							message: msg.message,
							recoverable: msg.recoverable,
						});
						if (!msg.recoverable) {
							fatalErrorRef.current = {
								code: msg.code,
								message: msg.message,
								recoverable: msg.recoverable,
							};
							setStatus("error");
						}
						setIsStreaming(false);
						setStreamingRole(null);
						partnerStreamingContentRef.current = "";
						coachStreamingContentRef.current = "";
						// Remove any dangling streaming bubble — e.g. after partner:retry if the
						// fallback model also fails, leaving an empty isStreaming:true message.
						setMessages((prev) => {
							// The partner's bubble specifically: the coach may still be
							// streaming its own note for the same message.
							const i = lastStreamingIndex(prev, "partner");
							return i !== -1 ? removeAt(prev, i) : prev;
						});
						break;
					}

					case "quota:warning":
						setQuota({
							remaining: msg.remaining,
							total: msg.total,
							exhausted: false,
						});
						break;

					case "setup:done":
						setIsSettingUp(false);
						setScenario((prev) =>
							prev?.setup
								? {
										...prev,
										partnerName: msg.partnerName ?? prev.partnerName,
										name: msg.name ?? prev.name,
										partnerPersona: msg.partnerPersona ?? prev.partnerPersona,
										intro: msg.intro,
										setup: { ...prev.setup, done: true },
									}
								: prev,
						);
						break;

					case "setup:refused":
						setIsSettingUp(false);
						setSetupNotice(msg.reason);
						break;

					case "setup:retry":
						setIsSettingUp(false);
						setSetupNotice(
							"We couldn't check your description just now. Please try again in a moment.",
						);
						break;

					case "setup:support":
						setIsSettingUp(false);
						setSafetyPause(msg.category);
						break;

					case "replay:done": {
						// Mirror the server: the last main-thread user turn and the
						// partner reply after it leave the conversation. Coach notes stay.
						// Matched by position too, because a turn the scorer never saw
						// (turn 1) still carries its optimistic client id.
						const removed = new Set(msg.removedIds.map(String));
						setMessages((prev) => {
							let last = -1;
							for (let i = prev.length - 1; i >= 0; i--) {
								if (
									prev[i].role === "user" &&
									(prev[i].messageType ?? "main") === "main"
								) {
									last = i;
									break;
								}
							}
							return prev.filter(
								(m, i) =>
									!removed.has(String(m.id)) &&
									!(
										last >= 0 &&
										i >= last &&
										(m.messageType ?? "main") === "main" &&
										(m.role === "user" || m.role === "partner")
									),
							);
						});
						setLappScores((prev) => {
							const next = new Map(prev);
							for (const id of removed) next.delete(id);
							return next;
						});
						setReplayedAttempt(msg.attempt);
						replayPendingRef.current = false;
						setReplayPending(false);
						break;
					}

					case "safety:pause": {
						// The partner will not answer this turn: end the wait like
						// quota:exhausted does, and show the support screen.
						setSafetyPause(msg.category);
						// The server set the message aside, so it leaves the screen too
						// (B41). Its optimistic copy carries a client id, so match the
						// one just sent, else the last unconfirmed user turn.
						const paused = pendingSendRef.current;
						pendingSendRef.current = null;
						setMessages((prev) =>
							removeOptimisticUserMessage(prev, paused?.id),
						);
						if (awaitingPartnerRef.current) {
							awaitingPartnerRef.current = false;
							setIsStreaming(false);
							setStreamingRole(null);
							setMessages((prev) => {
								const i = lastStreamingIndex(prev, "partner");
								return i !== -1 && !prev[i].content ? removeAt(prev, i) : prev;
							});
						}
						break;
					}

					case "quota:exhausted":
						setQuota((prev) =>
							prev
								? { ...prev, exhausted: true }
								: { remaining: 0, total: 0, exhausted: true },
						);
						// The server drops the message without a terminal event, so end the
						// wait here and remove the empty typing bubble.
						if (awaitingPartnerRef.current) {
							awaitingPartnerRef.current = false;
							setIsStreaming(false);
							setStreamingRole(null);
							setMessages((prev) => {
								const i = lastStreamingIndex(prev, "partner");
								return i !== -1 && !prev[i].content ? removeAt(prev, i) : prev;
							});
						}
						break;
				}
			};
		}

		connect();

		reconnectNowRef.current = () => {
			if (fatalErrorRef.current) return;
			if (reconnectTimeoutRef.current) {
				clearTimeout(reconnectTimeoutRef.current);
				reconnectTimeoutRef.current = null;
			}
			reconnectAttemptsRef.current = 0;
			setStatus("connecting");
			setError(null);
			connect();
		};

		// Coming back to the tab (laptop opened, phone unlocked) or getting the
		// network back: reconnect if the socket closed while we were away,
		// including the server's clean idle close, which never retries itself.
		const reconnectIfClosed = () => {
			if (document.visibilityState !== "visible") return;
			if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
				reconnectNowRef.current();
			}
		};
		document.addEventListener("visibilitychange", reconnectIfClosed);
		window.addEventListener("online", reconnectIfClosed);

		return () => {
			document.removeEventListener("visibilitychange", reconnectIfClosed);
			window.removeEventListener("online", reconnectIfClosed);
			reconnectNowRef.current = () => {};
			// Clean up reconnection timeout
			if (reconnectTimeoutRef.current) {
				clearTimeout(reconnectTimeoutRef.current);
				reconnectTimeoutRef.current = null;
			}
			if (pingIntervalRef.current) {
				clearInterval(pingIntervalRef.current);
				pingIntervalRef.current = null;
			}
			if (wsRef.current) {
				wsRef.current.close(1000, "Component unmounting");
				wsRef.current = null;
			}
		};
	}, [sessionId, send]);

	return {
		status,
		scenario,
		study,
		messages,
		sendMessage,
		isStreaming,
		streamingRole,
		quota,
		error,
		lappScores,
		safetyPause,
		dismissSafetyPause: () => setSafetyPause(null),
		replayLastMoment,
		replayedAttempt,
		sendSetup,
		replayPending,
		bouncedMessage,
		isSettingUp,
		setupNotice,
		// Aside state
		asideMessages,
		isAsideStreaming,
		activeAsideThreadId,
		asideError,
		// Aside actions
		startAside,
		cancelAside,
	};
}
