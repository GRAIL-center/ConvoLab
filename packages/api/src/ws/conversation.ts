import * as Sentry from '@sentry/node';
import type {
  ConversationSession,
  Invitation,
  Message,
  PrismaClient,
  Scenario,
} from '@workspace/database';
import type { FastifyBaseLogger } from 'fastify';
import type { WebSocket } from 'ws';
import {
  completeSession,
  createLappScore,
  createMessage,
  getLappScoresForSession,
  getMessagesForSession,
  updateMessage,
  updateMessagesInBatch,
  updateSession,
} from '../data/index.js';

//import { DEFAULT_MODEL } from '../lib/constants.js';

import { AsideMarkerStripper } from '../lib/asideMarker.js';
import {
  buildConversationIntro,
  type IntroGender,
  type IntroIdeology,
  personaFromScenarioSlug,
} from '../lib/conversationIntro.js';
import {
  buildAsideTranscript,
  buildCoachTranscript,
  buildLappTranscript,
} from '../lib/exchangePrompts.js';
import { cleanSituation } from '../lib/interpersonal/intake.js';
import {
  checkSetupWords,
  RewriteFailedError,
  type RewriteResult,
  rewriteModel,
  rewritePersonaFromSituation,
} from '../lib/interpersonal/prepare.js';
import { safetyModel } from '../lib/interpersonal/safety.js';
import {
  interpersonalIntro,
  interpersonalPartnerName,
  isCustomPracticeSession,
  isInterpersonalSession,
  isSafetyScreenedSession,
  isSetAside,
} from '../lib/interpersonal/session.js';
import {
  coachSetupBlock,
  PARTNER_OPENER_CUE,
  type PersonaSetup,
  parseSetup,
  partnerSetupBlock,
  partnerStarts,
  setupQuestions,
} from '../lib/interpersonal/setup.js';
import {
  interpersonalCoachesOpeningTurn,
  screenUserTurn,
} from '../lib/interpersonal/turnSafety.js';
import {
  DEFAULT_PARTNER_MODEL,
  defaultCoachModel,
  isAnthropicModel,
  type ModelEnv,
  type ProviderAvailability,
  resolveConfiguredModel as resolveConfiguredModelFor,
  resolveSessionModels,
  type SessionModels,
} from '../lib/modelResolution.js';
import { getPartnerOpener } from '../lib/partnerOpeners.js';
import { buildFactContext, buildPartnerSystemPrompt } from '../lib/partnerRuntimePrompt.js';
import {
  precedingPartnerTurn,
  shouldRunPostExchangeJobs,
  turnsBeforeExchange,
} from '../lib/postExchangeGate.js';
import { getInvitationQuotaStatus, type Quota } from '../lib/quota.js';
import { retryBackoffMs } from '../lib/retryBackoff.js';
import { TelemetryEvents, track } from '../lib/telemetry.js';
import { streamCompletion } from '../llm/registry.js';
import type { LLMMessage, TokenUsage, WebSearchTrace } from '../llm/types.js';
import { broadcast } from './broadcaster.js';
import { socketFor } from './liveSockets.js';
import { type HistoryMessage, type ScenarioInfo, send } from './protocol.js';

function isIntroGender(value: unknown): value is IntroGender {
  return value === 'male' || value === 'female';
}

function isIntroIdeology(value: unknown): value is IntroIdeology {
  return value === 'left' || value === 'right';
}

// Default models for custom scenarios. The partner, coach and scorer defaults
// and their COACH_MODEL / LAPP_SCORER_MODEL overrides live in
// lib/modelResolution.ts, which the study router also uses to snapshot the
// models onto a study session, so the two cannot disagree. The environment is
// read once at module load, as it always has been here.
const MODEL_ENV: ModelEnv = {
  COACH_MODEL: process.env.COACH_MODEL,
  LAPP_SCORER_MODEL: process.env.LAPP_SCORER_MODEL,
};
const DEFAULT_COACH_MODEL = defaultCoachModel(MODEL_ENV);
// claude-sonnet-4-20250514 is deprecated/retired; claude-sonnet-5 is its drop-in replacement
const FALLBACK_PARTNER_MODEL = 'claude-sonnet-5';
// Emergency partner lane. Note FALLBACK_PARTNER_MODEL is now identical to
// DEFAULT_PARTNER_MODEL, so it is a no-op for the pinned-Claude study partner:
// once Sonnet has exhausted its retries there is nothing left to fall back to
// and the turn fails. Drop to a different Claude model instead. Staying inside
// the Claude family is the point — a Gemini partner mid-conversation would be a
// different interlocutor in the middle of a study session (Hanna, 11 Aug).
const EMERGENCY_PARTNER_MODEL = 'claude-haiku-4-5';
// Model switches per turn (initial model + one fallback). Falling out of this
// loop returns null WITHOUT sending an error, so a switch must never be taken
// on the final attempt — there would be no attempt left to run it on and the
// participant would sit on the typing indicator forever.
const MAX_STREAM_ATTEMPTS = 2;
const COACH_TIMEOUT_MS = 12_000;
const LAPP_SCORE_TIMEOUT_MS = 15_000;
// LAPP scorer instrument version — stored on every score row for reproducibility/
// audit. Bump when the prompt, schema, model default, or sampling params change.
const LAPP_SCORER_VERSION = 'lapp-v2-2026-10-07';
/**
 * Sent after the exchange, so the scorer reads the rubric with the turn in
 * front of it. `l` and `a` are judged against the partner turn the participant
 * answered, which is why that line has to be in the payload at all.
 */
const LAPP_RUBRIC = [
  'Use 0-5 integer scores for:',
  'l = listen/reflect the partner concern',
  'a = acknowledge emotion or values',
  'p = pivot with curiosity or a useful question',
  'pe = perspective/explains own view constructively',
  'tone must be one of constructive, warm, neutral, tense.',
  'Return shape: {"l":0,"a":0,"p":0,"pe":0,"tone":"neutral"}',
] as const;

// Gemini structured-output schema: forces valid {l,a,p,pe: int, tone: enum} so the
// scorer cannot return unparseable output (which previously triggered a fabricated
// heuristic score). Types use Gemini's uppercase Type enum values.
const LAPP_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    l: { type: 'INTEGER' },
    a: { type: 'INTEGER' },
    p: { type: 'INTEGER' },
    pe: { type: 'INTEGER' },
    tone: {
      type: 'STRING',
      enum: ['constructive', 'warm', 'neutral', 'tense'],
    },
  },
  required: ['l', 'a', 'p', 'pe', 'tone'],
  propertyOrdering: ['l', 'a', 'p', 'pe', 'tone'],
} as const;

const ASIDE_INSTRUCTIONS = `
When responding to an aside question (marked with [ASIDE QUESTION]):
- You are stepping out of the main coaching flow to answer a specific question
- Reference specific parts of the conversation when relevant
- Keep responses focused and concise
- Do not continue the main coaching narrative
- Start straight with your answer; never repeat the [ASIDE QUESTION] marker or any other label from this prompt
`;

function shouldFallbackFromGemini(errorMessage?: string, errorCode?: string): boolean {
  if (!errorMessage && !errorCode) return false;

  const normalizedMessage = errorMessage?.toLowerCase() ?? '';
  const normalizedCode = errorCode?.toUpperCase() ?? '';

  return (
    normalizedCode === 'HTTP_429' ||
    normalizedCode === 'HTTP_404' ||
    normalizedMessage.includes('quota') ||
    normalizedMessage.includes('not found') ||
    normalizedMessage.includes('google_ai_api_key') ||
    normalizedMessage.includes('api key') ||
    normalizedMessage.includes('api_key') ||
    normalizedMessage.includes('authentication') ||
    normalizedMessage.includes('permission denied') ||
    normalizedMessage.includes('forbidden') ||
    normalizedMessage.includes('unauthorized')
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function hasGoogleProvider(): boolean {
  return !!process.env.GOOGLE_CLOUD_PROJECT || !!process.env.GOOGLE_AI_API_KEY;
}

function hasAnthropicProvider(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

function currentProviders(): ProviderAvailability {
  return { anthropic: hasAnthropicProvider(), google: hasGoogleProvider() };
}

/**
 * Whether a partner turn that has run out of retries should be retried once
 * more on the emergency Claude model rather than surfacing an error. Coach
 * turns are excluded: a missing coach note degrades the session, a missing
 * partner reply ends it.
 */
function shouldEmergencyFallback(
  role: 'partner' | 'coach',
  currentModel: string,
  alreadyUsed: boolean,
  attempt: number
): boolean {
  return (
    role === 'partner' &&
    !alreadyUsed &&
    attempt < MAX_STREAM_ATTEMPTS - 1 &&
    hasAnthropicProvider() &&
    isAnthropicModel(currentModel) &&
    !currentModel.includes(EMERGENCY_PARTNER_MODEL)
  );
}

function resolveConfiguredModel(modelString: string, fallbackModel = DEFAULT_COACH_MODEL): string {
  return resolveConfiguredModelFor(modelString, fallbackModel, currentProviders());
}

function isLikelyIncompleteCoachMessage(content: string): boolean {
  const trimmed = content.trim();
  if (trimmed.length < 24) return true;
  return !/[.!?]"?$/.test(trimmed);
}

type LappTone = 'constructive' | 'warm' | 'neutral' | 'tense';
type LappScores = { l: number; a: number; p: number; pe: number };

function clampLappScore(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(5, Math.max(0, Math.round(parsed)));
}

function normalizeTone(value: unknown): LappTone {
  const tone = String(value ?? '').toLowerCase();
  if (tone === 'constructive' || tone === 'warm' || tone === 'tense') return tone;
  return 'neutral';
}

function parseJsonObject(content: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(content);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
}

/**
 * Whether a stored message belongs in the PARTNER's context. Only the spoken
 * conversation qualifies: private coach asides share role 'user' (the
 * aside-memory change pushes them onto session.messages so the coach can see
 * them in sequence), but the coach panel promises "[partner] can't see this
 * side of the room" and the PAP registers the aside channel as private, so
 * they must never reach the partner. They leaked into its context from 3 Oct
 * (aside memory) until the 14 Oct PAP-vs-code audit caught it.
 */
export function isSpokenToPartner(m: {
  role?: unknown;
  content?: unknown;
  messageType?: unknown;
}): boolean {
  return (
    (m.role === 'user' || m.role === 'partner') &&
    (m.messageType ?? 'main') !== 'aside' &&
    typeof m.content === 'string' &&
    m.content.trim().length > 0
  );
}

/**
 * Whether a turn is offered web search. It follows the scenario's flag for the
 * role and nothing else: the model decides per turn whether to actually search.
 * A keyword gate on the participant's message used to sit here and withheld
 * search from questions like "what do you think of the case at Cornell",
 * so the partner answered news questions from training memory.
 */
export function webSearchFor(
  role: 'partner' | 'coach',
  scenario: { partnerUseWebSearch?: unknown; coachUseWebSearch?: unknown } | null | undefined
): boolean {
  return (
    (role === 'partner' ? scenario?.partnerUseWebSearch : scenario?.coachUseWebSearch) === true
  );
}

/**
 * Search settings for a study session, which has no scenario attached: the
 * partner flag comes from the snapshot taken at creation, and the coach never
 * searches. A session created before the snapshot existed gets no search,
 * which is what it had when it was created.
 */
export function studySearchSettings(session: { studyPartnerUseWebSearch?: boolean | null }): {
  partnerUseWebSearch: boolean;
  coachUseWebSearch: boolean;
} {
  return {
    partnerUseWebSearch: session.studyPartnerUseWebSearch === true,
    coachUseWebSearch: false,
  };
}

// Added missing fields to the interface to resolve TS2339 and TS2551.
// `id` is widened because Firestore returns string document ids while the
// Prisma-derived ConversationSession still types it as number, so the base
// field is omitted rather than re-declared (a plain override is a TS2430).
interface SessionWithScenario extends Omit<ConversationSession, 'id'> {
  id: string | number;
  scenario: Scenario | null;
  invitation: Invitation | null;
  messages: Message[];
  invitationId: string | null;
  userId: string | null;
  customPartnerPersona: string | null;
  customScenarioName: string | null;
  customDescription: string | null;
  customPartnerPrompt: string | null;
  customCoachPrompt: string | null;
  /** Interpersonal personas (#319): the "Before you start" answers, once given. */
  interpersonalSetup?: PersonaSetup | null;
  /** The user's own description and the persona rewritten from it, if they wrote one. */
  interpersonalSituation?: string | null;
  interpersonalPartnerName?: string | null;
  interpersonalPartnerPrompt?: string | null;
  interpersonalCoachPrompt?: string | null;
  studySource?: string | null;
  studyTopic?: string | null;
  studyOwnTopic?: string | null;
  studyPartnerGender?: string | null;
  studyPartnerIdeology?: string | null;
  studyCondition?: number | null;
  studyCoachEnabled?: boolean | null;
  /** True when the partner opened with a fixed statement before the participant wrote. */
  studyPartnerOpens?: boolean | null;
  studyPartnerUseWebSearch?: boolean | null;
  studyConversationStartedAt?: Date | string | null;
  /**
   * Models snapshotted onto a study session at creation (study.enter). When
   * set they win over the live configuration, so a config change cannot move
   * an in-flight study session onto a different model.
   */
  studyPartnerModel?: string | null;
  studyCoachModel?: string | null;
  studyScorerModel?: string | null;
}

export class ConversationManager {
  private ws: WebSocket;
  private out: { send: (data: string) => void };
  private db: PrismaClient;
  private prisma: PrismaClient;
  private session: SessionWithScenario;
  private logger: FastifyBaseLogger;
  private isProcessing = false;
  private activeAsideController: AbortController | null = null;
  private activeAsideThreadId: string | null = null;
  /** Interpersonal sessions (#319): the latest coach/scorer job, which a replay waits for. */
  private postExchangeJob: Promise<void> | null = null;
  /** Interpersonal sessions (#319): what the user wrote before replaying the moment. */
  private replayedAttempt: string | null = null;

  constructor(
    ws: WebSocket,
    db: PrismaClient,
    session: SessionWithScenario,
    logger: FastifyBaseLogger
  ) {
    this.ws = ws;
    this.out = {
      // Messages go to the session's newest open socket once this one has
      // closed, so a reply that outlives a reconnect still arrives (liveSockets.ts).
      send: (data: string) => socketFor(String(this.session.id), this.ws).send(data),
    };
    this.db = db;
    this.prisma = db;
    this.session = session;
    this.logger = logger;
    // Interpersonal sessions (#319): a turn that paused the role-play (safety
    // layer) or that the user replaced (replay a moment) is never part of the
    // conversation the partner, coach or scorer see, and is not shown again.
    // Create Your Own sessions screen turns too (paused turns only).
    if (isSafetyScreenedSession(session)) {
      this.session.messages = session.messages.filter((m) => !isSetAside(m));
    }
  }

  /**
   * Seconds elapsed on the study conversation clock.
   *
   * The clock is anchored to the first time a participant opens the
   * conversation socket, and that anchor is persisted, so a page refresh or a
   * reconnect resumes the same countdown instead of restarting it. Sending
   * elapsed seconds rather than a timestamp keeps the client immune to a
   * skewed device clock.
   *
   * Fails soft: if the anchor cannot be persisted the conversation still runs,
   * it just falls back to per-connection timing as before.
   */
  private async resolveStudyElapsedSeconds(): Promise<number> {
    const existing = this.session.studyConversationStartedAt;
    if (existing) {
      const startedMs = new Date(toIsoString(existing)).getTime();
      if (Number.isFinite(startedMs)) {
        return Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
      }
    }

    const now = new Date();
    this.session.studyConversationStartedAt = now;
    try {
      await updateSession(String(this.session.id), {
        studyConversationStartedAt: now,
      } as unknown as Partial<ConversationSession>);
    } catch (error) {
      this.logger.warn(
        { err: error, sessionId: this.session.id },
        '[study] could not persist conversation clock anchor; timer will restart on refresh'
      );
    }
    return 0;
  }

  /**
   * The partner, coach and scorer models this session runs on: the snapshot
   * stored on a study session when present, else the live resolution. Each
   * snapshot field is used only when set, so sessions without one (every
   * non-study session, and study sessions created before the snapshot
   * existed) resolve exactly as before.
   */
  private sessionModels(): SessionModels {
    const live = resolveSessionModels({
      scenario: this.session.scenario,
      env: MODEL_ENV,
      providers: currentProviders(),
    });
    return {
      partner: this.session.studyPartnerModel || live.partner,
      coach: this.session.studyCoachModel || live.coach,
      scorer: this.session.studyScorerModel || live.scorer,
    };
  }

  async initialize(): Promise<void> {
    const scenario = this.session.scenario;

    let scenarioInfo: ScenarioInfo;
    if (scenario) {
      scenarioInfo = {
        id: scenario.id,
        name: scenario.name,
        description: scenario.description,
        partnerPersona: scenario.partnerPersona,
        ...(scenario.openingPrompts?.length ? { openingPrompts: scenario.openingPrompts } : {}),
      };
    } else if (this.session.customPartnerPersona) {
      scenarioInfo = {
        id: 0,
        name: this.session.customScenarioName ?? 'Custom Scenario',
        description: this.session.customDescription ?? 'User-defined conversation partner',
        partnerPersona: this.session.customPartnerPersona,
        isCustom: true,
      };
    } else {
      throw new Error('Session has neither scenario nor custom prompts');
    }

    const isStudySession = this.session.studySource === 'qualtrics_prolific';
    if (isStudySession) {
      const models = this.sessionModels();
      this.logger.info(
        {
          event: 'study_models_resolved',
          sessionId: this.session.id,
          partner: models.partner,
          coach: models.coach,
          scorer: models.scorer,
          fromSnapshot: !!this.session.studyPartnerModel,
        },
        '[study] session models resolved'
      );
    }
    const elapsedSecondsAtConnect = isStudySession ? await this.resolveStudyElapsedSeconds() : 0;

    // Scene-setting text for the empty conversation. Study sessions carry the
    // partner's gender, ideology and topic on the session; public-app sessions
    // recover gender and ideology from the partisan scenario slug and have no
    // topic. Other scenarios (angry uncle, custom) get none.
    const persona = isStudySession
      ? isIntroGender(this.session.studyPartnerGender) &&
        isIntroIdeology(this.session.studyPartnerIdeology)
        ? { gender: this.session.studyPartnerGender, ideology: this.session.studyPartnerIdeology }
        : null
      : personaFromScenarioSlug(scenario?.slug);
    if (persona) {
      scenarioInfo.intro = buildConversationIntro({
        partnerName: scenarioInfo.partnerPersona,
        ...persona,
        topic: isStudySession ? this.session.studyTopic : undefined,
        partnerOpens: this.session.studyPartnerOpens === true,
      });
    }

    // Interpersonal sessions (#319): the partner's first name and an intro
    // about opening the conversation, instead of the partisan scene-setting.
    if (isInterpersonalSession(this.session)) {
      const partnerName = this.partnerFirstName();
      scenarioInfo.interpersonal = true;
      // The user described their own situation: the persona's title no longer fits.
      // The user described their own situation: the persona's title and
      // description ("Riley, your 15-year-old") no longer fit; use the name only.
      if (this.session.interpersonalSituation) {
        scenarioInfo.name = OWN_SITUATION_TITLE;
        scenarioInfo.partnerPersona = partnerName ?? scenarioInfo.partnerPersona;
      }
      scenarioInfo.partnerName = partnerName;
      scenarioInfo.intro = interpersonalIntro(
        partnerName,
        partnerStarts(this.session.interpersonalSetup),
        this.session.interpersonalSituation ? undefined : scenario?.slug
      );
      scenarioInfo.setup = {
        done: !!this.session.interpersonalSetup || this.countParticipantTurns() > 0,
        questions: setupQuestions(scenario?.slug),
      };
    }

    send(this.out, {
      type: 'connected',
      sessionId: this.session.id,
      scenario: scenarioInfo,
      study: isStudySession
        ? {
            source: 'qualtrics_prolific',
            topic: this.session.studyTopic ?? '',
            condition: this.session.studyCondition === 1 ? 1 : 0,
            coachEnabled: this.isCoachEnabled(),
            // Which variant this session runs. The client needs it because the
            // partner's opener is already in `history`, so "no messages yet" no
            // longer means "the participant has not started".
            partnerOpens: this.session.studyPartnerOpens === true,
            participantTurnCount: this.countParticipantTurns(),
            // softCap is no longer a deadline: it is the earliest point where the
            // participant is free to finish, once they also have
            // minParticipantTurns replies (both are required since 24 Nov 2026).
            // They may keep talking until hardStop, the only enforced limit.
            softCapSeconds: 8 * 60,
            hardStopSeconds: 12 * 60,
            minParticipantTurns: 6,
            elapsedSecondsAtConnect,
          }
        : undefined,
    });

    // Fallback only: the opener is written by study.enter when the session is
    // created (trpc/routers/study.ts), and that stays the primary path. But
    // that write happens after createSession, so if it throws the participant
    // lands on a partner-opens session with no partner bubble and an intro
    // card asking how they respond to nothing. Seeding it here repairs that on
    // connect. Guarded on an empty transcript, which makes it idempotent
    // across reconnects and means it can never insert an opener into a
    // conversation that is already under way.
    if (this.session.studyPartnerOpens === true && this.session.messages.length === 0) {
      const ideology = this.session.studyPartnerIdeology;
      if (isIntroIdeology(ideology)) {
        const opener = await this.persistMessage(
          'partner',
          getPartnerOpener(this.session.studyTopic ?? '', ideology)
        );
        this.session.messages.push(opener);
        this.logger.info(
          { sessionId: this.session.id, event: 'partner_opener_seeded_on_connect' },
          '[study] partner opener was missing on connect and has been seeded'
        );
      } else {
        // Which opener to use is determined by the partner's ideology. Picking
        // one without it would assign the participant a partner position at
        // random, so the session runs without an opener instead.
        this.logger.warn(
          {
            sessionId: this.session.id,
            event: 'partner_opener_seed_skipped',
            studyPartnerIdeology: ideology ?? null,
          },
          '[study] partner-opens session has no opener and no usable partner ideology; not guessing one'
        );
      }
    }

    const historyMessages: HistoryMessage[] = this.session.messages.map((m) => ({
      id: m.id,
      role: m.role as 'user' | 'partner' | 'coach',
      content: m.content,
      timestamp: toIsoString(m.timestamp),
      messageType: (m.messageType as 'main' | 'aside') ?? 'main',
      asideThreadId: m.asideThreadId ?? undefined,
    }));

    send(this.out, { type: 'history', messages: historyMessages });

    // Replay persisted LAPP scores so the panel restores on re-open
    const keptIds = new Set(this.session.messages.map((m) => String(m.id)));
    const existingScores = (await getLappScoresForSession(String(this.session.id))).filter(
      // Interpersonal sessions: drop scores of replaced turns (#319).
      (score) => !isInterpersonalSession(this.session) || keptIds.has(String(score.userMessageId))
    );
    for (const score of existingScores) {
      const validTones = ['constructive', 'warm', 'neutral', 'tense'] as const;
      const tone = validTones.includes(score.tone as (typeof validTones)[number])
        ? (score.tone as (typeof validTones)[number])
        : ('neutral' as const);
      send(this.out, {
        type: 'score:update',
        userMessageId: score.userMessageId,
        turnNumber: score.turnNumber,
        scores: { l: score.l, a: score.a, p: score.p, pe: score.pe },
        tone,
      });
    }
  }

  /**
   * The per-turn safety screen for safety-screened sessions (personas and
   * Create Your Own), for a main turn and, since #329 (B27), a coach aside
   * question too. On a hit the stored message is marked, the client gets
   * safety:pause, and this returns true: the caller must not answer it.
   * Always false for other sessions (study, pilot, partisan scenarios).
   */
  private async pausedBySafetyScreen(
    content: string,
    userMessageId: string | number
  ): Promise<boolean> {
    if (!isSafetyScreenedSession(this.session)) return false;
    const screen = await screenUserTurn({
      sessionId: this.session.id,
      userMessage: content,
      history: this.session.messages
        .filter(isSpokenToPartner)
        .map((m) => ({ role: m.role, content: m.content })),
      partner:
        this.session.scenario?.partnerPersona ?? this.session.customPartnerPersona ?? undefined,
      logger: this.logger,
    });
    if (screen.usage) {
      await this.db.usageLog.create({
        data: {
          sessionId: this.session.id,
          userId: this.session.userId,
          invitationId: this.session.invitationId,
          model: safetyModel(),
          streamType: 'safety',
          inputTokens: screen.usage.inputTokens,
          outputTokens: screen.usage.outputTokens,
        } as never,
      });
    }
    if (!screen.paused || !screen.category) return false;
    await updateMessage(String(userMessageId), {
      metadata: { safetyPaused: screen.category },
    } as never);
    send(this.out, {
      type: 'safety:pause',
      category: screen.category,
      userMessageId,
    });
    return true;
  }

  async handleUserMessage(content: string): Promise<void> {
    if (this.isProcessing) {
      send(this.out, {
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'Please wait for the current response to complete',
        recoverable: true,
      });
      return;
    }

    this.isProcessing = true;

    try {
      if (this.session.invitationId) {
        const hasQuota = await this.checkQuotaAllowed();
        if (!hasQuota) {
          send(this.out, { type: 'quota:exhausted' });
          return;
        }
      }

      const userMsg = await this.persistMessage('user', content);

      // Interpersonal sessions only (#319): screen the turn before anyone
      // answers it. On a hit the partner does not reply and the client shows
      // the support screen. Fails open; see lib/interpersonal/turnSafety.ts.
      // Create Your Own sessions too, since 22 Dec 2026.
      if (await this.pausedBySafetyScreen(content, userMsg.id)) return;

      this.session.messages.push(userMsg);

      // Main-thread turns only. This used to count asides too, so a coaching-arm
      // participant who asked the coach a question before writing to the partner
      // had their real first turn numbered 2: the coach and scorer treated it as
      // a mid-conversation turn, and the stored LAPP turnNumber no longer lined
      // up with the client's walk over main user messages. countParticipantTurns
      // is the same rule the connected payload already reports.
      const turnNumber = this.countParticipantTurns();
      await track(
        this.prisma,
        TelemetryEvents.MESSAGE_SENT,
        { length: content.length, turnNumber },
        {
          userId: this.session.userId ?? undefined,
          sessionId: this.session.id,
        }
      );

      broadcast(this.session.id, {
        type: 'history',
        messages: [
          {
            id: userMsg.id,
            role: 'user',
            content: userMsg.content,
            timestamp: toIsoString(userMsg.timestamp),
          },
        ],
      });

      // Coach and scorer start now, beside the partner, rather than after its
      // reply: the note is about the participant's message, so it should
      // appear while the partner is still answering. First exchange skipped
      // unless the partner opened; see lib/postExchangeGate.ts.
      const partnerOpens =
        this.session.studyPartnerOpens === true || partnerStarts(this.interpersonalSetup());
      const runJobs = shouldRunPostExchangeJobs({ partnerOpens, participantTurnCount: turnNumber });
      // Interpersonal sessions coach the opener itself; the scorer still skips it (#319).
      const coachOpener =
        isInterpersonalSession(this.session) && interpersonalCoachesOpeningTurn(turnNumber);
      if (runJobs || coachOpener) {
        const retryOf = this.replayedAttempt ?? undefined;
        this.replayedAttempt = null;
        this.postExchangeJob = this.runPostExchangeJobs({
          skipScorer: !runJobs,
          retryOf,
          userMessageId: userMsg.id,
          userMessage: content,
          turnNumber,
          // The partner turn being answered is named on its own line: without
          // it they credit the participant with the partner's words (3 Oct
          // 2026). On turn 1 of the partner-opens variant this is the fixed
          // opener. The earlier conversation comes too, labelled by speaker,
          // so they can tell who raised what (6 Oct 2026).
          partnerTurnAnswered: precedingPartnerTurn(this.session.messages, userMsg.id),
          earlier: turnsBeforeExchange(this.session.messages, userMsg.id),
        });
      }

      const partnerStart = Date.now();
      const partnerResult = await this.streamResponse('partner');
      this.logTiming('partner', partnerStart, {
        turnNumber,
        completed: !!partnerResult,
      });
      if (!partnerResult) {
        this.isProcessing = false;
        return;
      }

      send(this.out, { type: 'exchange:complete' });
      await this.logUsage(partnerResult.usage, null);
      await this.checkQuotaWarning();
    } catch (error) {
      const message = errorMessage(error);
      this.logger.error(
        { sessionId: this.session.id, error, errorMsg: message },
        'Error handling user message'
      );
      Sentry.captureException(error, { extra: { sessionId: this.session.id } });
      send(this.out, {
        type: 'error',
        code: 'INTERNAL_ERROR',
        message,
        recoverable: true,
      });
    } finally {
      this.isProcessing = false;
    }
  }

  private logTiming(
    lane: 'partner' | 'coach' | 'lapp',
    startMs: number,
    extra: Record<string, unknown> = {}
  ): void {
    this.logger.info(
      {
        sessionId: this.session.id,
        lane,
        durationMs: Date.now() - startMs,
        ...extra,
      },
      '[timing] AI lane complete'
    );
  }

  private async runPostExchangeJobs(args: {
    /** Coach only: an interpersonal session's opening turn (#319). */
    skipScorer?: boolean;
    /** Interpersonal sessions: the attempt this turn replaces (replay a moment, #319). */
    retryOf?: string;
    userMessageId: string | number;
    userMessage: string;
    turnNumber: number;
    /** The partner turn the participant was replying to, for the coach and the scorer. */
    partnerTurnAnswered?: string;
    /** The conversation before that turn. */
    earlier?: readonly Message[];
  }): Promise<void> {
    const coachJob = this.isCoachEnabled()
      ? this.generateCoachInsight(args).catch((error: unknown) => {
          this.logger.warn(
            {
              sessionId: this.session.id,
              turnNumber: args.turnNumber,
              errorMsg: errorMessage(error),
            },
            '[coach] Isolated coach job failed'
          );
        })
      : Promise.resolve();
    const lappJob = (
      args.skipScorer
        ? Promise.resolve()
        : this.runLappScorer(
            args.userMessageId,
            args.userMessage,
            args.turnNumber,
            args.partnerTurnAnswered,
            args.earlier
          )
    ).catch((error: unknown) => {
      this.logger.warn(
        {
          sessionId: this.session.id,
          userMessageId: args.userMessageId,
          turnNumber: args.turnNumber,
          errorMsg: errorMessage(error),
        },
        '[lapp] Isolated LAPP job failed'
      );
    });

    await Promise.allSettled([coachJob, lappJob]);
  }

  private isCoachEnabled(): boolean {
    return this.session.studySource === 'qualtrics_prolific'
      ? this.session.studyCoachEnabled === true && this.session.studyCondition === 1
      : true;
  }

  private countParticipantTurns(): number {
    return this.session.messages.filter((m) => m.role === 'user' && m.messageType !== 'aside')
      .length;
  }

  /** The setup answers of an interpersonal session, or null (#319). */
  private interpersonalSetup(): PersonaSetup | null {
    return isInterpersonalSession(this.session) ? (this.session.interpersonalSetup ?? null) : null;
  }

  /** The coach's system prompt plus what the user said before starting (#319). */
  private withCoachSetup(base: string): string {
    const setup = this.interpersonalSetup();
    // The coach prompt written from the user's own description replaces the
    // persona's ready-made one (#319).
    const own = isInterpersonalSession(this.session) ? this.session.interpersonalCoachPrompt : null;
    const prompt = own || base;
    return setup ? `${prompt}\n\n${coachSetupBlock(setup)}` : prompt;
  }

  /**
   * "Before you start" (interpersonal sessions, #319): store the dropdown
   * answers that tailor this persona. Only before the first turn. When the
   * other person brings it up, the partner speaks first.
   */
  async handleSetup(
    answers: unknown,
    own?: { situation?: unknown; partnerName?: unknown }
  ): Promise<void> {
    if (!isInterpersonalSession(this.session)) return;
    if (this.isProcessing) {
      send(this.out, {
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'Please wait for the current response to complete',
        recoverable: true,
      });
      return;
    }
    const started =
      !!this.session.interpersonalSetup || this.session.messages.some((m) => isSpokenToPartner(m));
    if (started) {
      send(this.out, {
        type: 'error',
        code: 'INTERNAL_ERROR',
        message: 'This conversation has already started',
        recoverable: true,
      });
      return;
    }
    const scenario = this.session.scenario;
    const setup = parseSetup(answers, scenario?.slug);
    // "Yes, I have a conflict in mind": the user's own description, if usable.
    const wroteSomething = typeof own?.situation === 'string' && own.situation.trim().length > 0;
    const input = cleanSituation(own);
    if (wroteSomething && !input) {
      send(this.out, {
        type: 'setup:refused',
        reason: 'Please write a little more about what is going on (at least a sentence or two).',
      });
      return;
    }

    this.isProcessing = true;
    try {
      // B29 (#329): setup calls models (safety screen, persona rewrite, the
      // partner opener), so it is held to the quota like a turn, and the
      // attempts that do not end in a set-up conversation are capped per
      // session. The count is stored, so reconnecting does not reset it.
      if (this.session.invitationId && !(await this.checkQuotaAllowed())) {
        send(this.out, { type: 'quota:exhausted' });
        return;
      }
      const attempts = Number(this.session.interpersonalSetupAttempts ?? 0);
      if (attempts >= MAX_SETUP_ATTEMPTS) {
        send(this.out, { type: 'setup:refused', reason: SETUP_ATTEMPTS_REASON });
        return;
      }
      this.session.interpersonalSetupAttempts = attempts + 1;
      await updateSession(String(this.session.id), {
        interpersonalSetupAttempts: attempts + 1,
      } as unknown as Partial<ConversationSession>);

      let rewritten: { partnerPrompt: string; coachPrompt: string } | null = null;
      if (input && scenario) {
        let result: RewriteResult;
        try {
          result = await rewritePersonaFromSituation(
            { partnerPersona: scenario.partnerPersona, description: scenario.description },
            input,
            setup,
            {
              onSafetyError: (error) =>
                this.logger.warn(
                  {
                    event: 'safety_check_failed',
                    stage: 'intake',
                    behaviour: 'fail_closed',
                    sessionId: this.session.id,
                    errorMsg: errorMessage(error),
                  },
                  '[safety] situation check failed; asking the user to try again'
                ),
            }
          );
        } catch (error) {
          this.logger.warn(
            { sessionId: this.session.id, errorMsg: errorMessage(error) },
            '[setup] rewriting the persona failed'
          );
          if (error instanceof RewriteFailedError) {
            await this.logPrepUsage('safety', safetyModel(), error.usage.safety);
            await this.logPrepUsage('elaboration', rewriteModel(), error.usage.rewrite);
          }
          send(this.out, { type: 'setup:retry' });
          return;
        }
        if (result.status === 'retry') {
          send(this.out, { type: 'setup:retry' });
          return;
        }
        if (result.status === 'support') {
          await this.logPrepUsage('safety', safetyModel(), result.usage);
          this.logger.info(
            {
              event: 'safety_trigger',
              stage: 'intake',
              category: result.category,
              sessionId: this.session.id,
            },
            '[safety] situation not set up'
          );
          send(this.out, { type: 'setup:support', category: result.category });
          return;
        }
        if (result.status === 'refused') {
          await this.logPrepUsage('safety', safetyModel(), result.usage.safety);
          await this.logPrepUsage('elaboration', rewriteModel(), result.usage.rewrite);
          send(this.out, { type: 'setup:refused', reason: result.refusalReason });
          return;
        }
        await this.logPrepUsage('safety', safetyModel(), result.usage.safety);
        await this.logPrepUsage('elaboration', rewriteModel(), result.usage.rewrite);
        rewritten = { partnerPrompt: result.partnerPrompt, coachPrompt: result.coachPrompt };
      } else if (scenario) {
        // Ready-made situation, but "Something else" answers in the user's own
        // words: same safety check, also fail closed.
        const check = await checkSetupWords(
          { partnerPersona: scenario.partnerPersona, description: scenario.description },
          setup,
          {
            onSafetyError: (error) =>
              this.logger.warn(
                {
                  event: 'safety_check_failed',
                  stage: 'intake',
                  behaviour: 'fail_closed',
                  sessionId: this.session.id,
                  errorMsg: errorMessage(error),
                },
                '[safety] setup answers check failed; asking the user to try again'
              ),
          }
        );
        if (check.status === 'retry') {
          send(this.out, { type: 'setup:retry' });
          return;
        }
        if (check.usage) await this.logPrepUsage('safety', safetyModel(), check.usage);
        if (check.status === 'support') {
          this.logger.info(
            {
              event: 'safety_trigger',
              stage: 'intake',
              category: check.category,
              sessionId: this.session.id,
            },
            '[safety] setup answers not used'
          );
          send(this.out, { type: 'setup:support', category: check.category });
          return;
        }
      }

      const fields = {
        interpersonalSetup: setup,
        ...(rewritten && input
          ? {
              interpersonalSituation: input.situation,
              interpersonalPartnerName: input.partnerName ?? null,
              interpersonalPartnerPrompt: rewritten.partnerPrompt,
              interpersonalCoachPrompt: rewritten.coachPrompt,
            }
          : {}),
      };
      await updateSession(
        String(this.session.id),
        fields as unknown as Partial<ConversationSession>
      );
      // Only once stored: a failed write leaves the session not set up (B30).
      Object.assign(this.session, fields);
      this.logger.info(
        {
          event: 'persona_setup',
          sessionId: this.session.id,
          ownSituation: !!rewritten,
          // Choices only: the user's own words are never logged.
          ...Object.fromEntries(Object.entries(setup).filter(([key]) => key !== 'other')),
          ownWords: Object.keys(setup.other ?? {}),
        },
        '[setup] persona tailored'
      );
      const partnerName = this.partnerFirstName();
      send(this.out, {
        type: 'setup:done',
        setup,
        partnerName,
        ...(rewritten
          ? { name: OWN_SITUATION_TITLE, ...(partnerName ? { partnerPersona: partnerName } : {}) }
          : {}),
        intro: interpersonalIntro(
          partnerName,
          partnerStarts(setup),
          rewritten ? undefined : scenario?.slug
        ),
      });

      if (partnerStarts(setup)) {
        const opener = await this.streamResponse('partner', [
          { role: 'user', content: PARTNER_OPENER_CUE },
        ]);
        if (opener) {
          send(this.out, { type: 'exchange:complete' });
          await this.logUsage(opener.usage, null);
        }
      }
    } catch (error) {
      // B30 (#329): a Firestore or model failure must reach the client, not
      // become an unhandled rejection with the setup screen spinning.
      this.logger.error(
        { sessionId: this.session.id, errorMsg: errorMessage(error) },
        '[setup] failed'
      );
      Sentry.captureException(error, { extra: { sessionId: this.session.id } });
      if (this.session.interpersonalSetup) {
        // Already set up (setup:done sent); only the opener or its bookkeeping failed.
        send(this.out, {
          type: 'error',
          code: 'INTERNAL_ERROR',
          message: 'Something went wrong. Please try again.',
          recoverable: true,
        });
      } else {
        send(this.out, { type: 'setup:retry' });
      }
    } finally {
      this.isProcessing = false;
    }
  }

  /** The other person's first name: the user's own, else the persona's (#319). */
  private partnerFirstName(): string | undefined {
    return (
      this.session.interpersonalPartnerName ||
      interpersonalPartnerName(this.session.scenario?.partnerPersona)
    );
  }

  /** Usage of the setup calls, so they count against the invitation's quota. */
  private async logPrepUsage(streamType: string, model: string, usage: TokenUsage): Promise<void> {
    await this.db.usageLog.create({
      data: {
        sessionId: this.session.id,
        userId: this.session.userId,
        invitationId: this.session.invitationId,
        model,
        streamType,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      } as never,
    });
  }

  /**
   * Replay a moment (interpersonal sessions, #319): set aside the user's last
   * turn and the partner's reply so the user can try that moment again.
   *
   * The turns stay in Firestore, marked `metadata.replacedAt`, for research,
   * but leave the conversation the partner, coach and scorer see, and their
   * LAPP score is no longer replayed to the client. The coach's note about
   * the set-aside turn stays visible: it is the advice the user is acting on.
   * The next coach note is told what the user wrote the first time.
   */
  async handleReplay(): Promise<void> {
    if (!isInterpersonalSession(this.session)) {
      send(this.out, {
        type: 'error',
        code: 'INTERNAL_ERROR',
        message: 'Replay is not available in this conversation',
        recoverable: true,
      });
      return;
    }
    if (this.isProcessing) {
      send(this.out, {
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'Please wait for the current response to complete',
        recoverable: true,
      });
      return;
    }
    this.isProcessing = true;
    try {
      // The coach and scorer for the turn being set aside may still be
      // running; let them land first so they cannot attach to the retry.
      if (this.postExchangeJob) {
        await Promise.race([this.postExchangeJob, sleep(COACH_TIMEOUT_MS)]);
      }
      const messages = this.session.messages;
      const isMain = (m: Message) => (m.messageType ?? 'main') === 'main';
      let last = -1;
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].role === 'user' && isMain(messages[i])) {
          last = i;
          break;
        }
      }
      const answered = last >= 0 && messages.slice(last + 1).some((m) => m.role === 'partner');
      if (!answered) {
        send(this.out, {
          type: 'error',
          code: 'INTERNAL_ERROR',
          message: 'There is no reply to try again yet',
          recoverable: true,
        });
        return;
      }
      const setAside = messages
        .slice(last)
        .filter((m) => isMain(m) && (m.role === 'user' || m.role === 'partner'));
      const replacedAt = new Date().toISOString();
      // One Firestore batch (B30): either both turns are set aside or neither.
      await updateMessagesInBatch(
        setAside.map((m) => ({
          id: String(m.id),
          data: {
            metadata: { ...((m.metadata as Record<string, unknown> | null) ?? {}), replacedAt },
          },
        }))
      );
      this.session.messages = messages.filter((m) => !setAside.includes(m));
      this.replayedAttempt = messages[last].content;
      this.logger.info(
        { event: 'replay_moment', sessionId: this.session.id, setAside: setAside.length },
        '[replay] last exchange set aside'
      );
      send(this.out, {
        type: 'replay:done',
        removedIds: setAside.map((m) => m.id),
        attempt: messages[last].content,
      });
    } catch (error) {
      // B30 (#329): report the failure instead of leaving an unhandled rejection.
      this.logger.error(
        { sessionId: this.session.id, errorMsg: errorMessage(error) },
        '[replay] failed'
      );
      Sentry.captureException(error, { extra: { sessionId: this.session.id } });
      send(this.out, {
        type: 'error',
        code: 'INTERNAL_ERROR',
        message: 'Could not set that moment aside. Please try again.',
        recoverable: true,
      });
    } finally {
      this.isProcessing = false;
    }
  }

  async handleResume(afterMessageId?: string | number): Promise<void> {
    const allMessages = (await getMessagesForSession(String(this.session.id))).filter(
      (m) => !isSafetyScreenedSession(this.session) || !isSetAside(m)
    );
    const afterIndex =
      afterMessageId === undefined
        ? -1
        : allMessages.findIndex((m) => String(m.id) === String(afterMessageId));
    const messages = afterIndex >= 0 ? allMessages.slice(afterIndex + 1) : allMessages;

    const historyMessages: HistoryMessage[] = messages.map((m) => ({
      id: m.id,
      role: m.role as 'user' | 'partner' | 'coach',
      content: m.content,
      timestamp: toIsoString(m.timestamp),
      messageType: (m.messageType as 'main' | 'aside') ?? 'main',
      asideThreadId: m.asideThreadId ?? undefined,
    }));

    send(this.out, { type: 'history', messages: historyMessages });
  }

  private async streamResponse(
    role: 'partner' | 'coach',
    /** Interpersonal partner opener only (#319): the hidden cue instead of the transcript. */
    contextOverride?: LLMMessage[]
  ): Promise<{
    content: string;
    messageId: string | number;
    usage: TokenUsage;
  } | null> {
    const scenario = this.session.scenario;

    let modelString: string;
    let systemPrompt: string;

    // For a custom or study session (no scenario) the live resolution is the
    // plain default, exactly as the old `role === 'partner' ? DEFAULT_PARTNER_MODEL
    // : DEFAULT_COACH_MODEL` was: resolving a default against itself is a no-op.
    const models = this.sessionModels();
    if (scenario) {
      modelString = role === 'partner' ? models.partner : models.coach;
      systemPrompt =
        role === 'partner'
          ? (scenario.partnerSystemPrompt ?? scenario.description)
          : (scenario.coachSystemPrompt ?? scenario.description);
    } else if (this.session.customPartnerPrompt && this.session.customCoachPrompt) {
      modelString = role === 'partner' ? models.partner : models.coach;
      systemPrompt =
        role === 'partner' ? this.session.customPartnerPrompt : this.session.customCoachPrompt;
    } else {
      throw new Error('Session has neither scenario nor custom prompts');
    }

    // The partner written from the user's own description replaces the
    // persona's ready-made one (#319).
    if (role === 'partner' && isInterpersonalSession(this.session)) {
      systemPrompt = this.session.interpersonalPartnerPrompt || systemPrompt;
    }
    if (role === 'partner') {
      const setup = this.interpersonalSetup();
      if (setup) systemPrompt = `${systemPrompt}\n\n${partnerSetupBlock(setup)}`;
      systemPrompt = buildPartnerSystemPrompt(systemPrompt, new Date(), {
        scenarioSlug: scenario?.slug,
        // Create Your Own partners are mostly personal situations too, so
        // they get the persona rules: short replies, a question when it is
        // natural, no news talk (Hanna, 26 Dec 2026). Never a study session.
        interpersonal:
          isInterpersonalSession(this.session) || isCustomPracticeSession(this.session),
      });
    }
    if (role === 'coach') {
      systemPrompt +=
        '\n\nIMPORTANT: Keep coaching feedback SHORT. When the user is doing the right thing, give ONE complete brief sentence of acknowledgment and nothing else — no next steps, no examples, no elaboration. Only add a suggestion or example when the user makes a specific mistake or is clearly stuck. Two complete sentences absolute maximum in any case. Always finish the final sentence.';
    }

    const context = contextOverride ?? this.buildContext(role);
    const useWebSearch = webSearchFor(
      role,
      this.session.scenario ?? studySearchSettings(this.session)
    );
    return await this.tryStreamWithFallback(role, modelString, systemPrompt, context, useWebSearch);
  }

  /**
   * Tell the client to discard the current partial reply and go back to the
   * typing state, so a retry reads as the partner still thinking rather than
   * as a glitch. Deltas already sent are live in the participant's bubble,
   * so without this a retry appends its output to the failed attempt's text.
   */
  private sendRetrySignal(role: 'partner' | 'coach'): void {
    const type = role === 'partner' ? 'partner:retry' : 'coach:retry';
    send(this.out, { type });
    broadcast(this.session.id, { type });
  }

  private async tryStreamWithFallback(
    role: 'partner' | 'coach',
    modelString: string,
    systemPrompt: string,
    context: LLMMessage[],
    useWebSearch = false
  ): Promise<{
    content: string;
    messageId: string | number;
    usage: TokenUsage;
  } | null> {
    const isGeminiModel = modelString.startsWith('google:') || modelString.includes('gemini');
    let currentModel = modelString;
    let usedFallback = false;
    let usedEmergencyFallback = false;

    for (let attempt = 0; attempt < MAX_STREAM_ATTEMPTS; attempt++) {
      // On fallback attempt, signal frontend to clear partial content from first attempt
      if (attempt === 1 && role === 'partner') {
        send(this.out, { type: 'partner:retry' });
      }
      let fullContent = '';
      let usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
      let search: WebSearchTrace | undefined;
      let retries = 0;
      const maxRetries = 2;

      while (retries <= maxRetries) {
        try {
          fullContent = '';
          search = undefined;
          // Caps, not targets: prompts keep replies short, so non-thinking
          // models are unaffected. Thinking models (Gemini 3+) spend part of
          // this budget on reasoning — tight caps truncate their text
          // mid-sentence (bug F9).
          const maxTokens = role === 'coach' ? 512 : 1024;

          this.logger.info(
            {
              sessionId: this.session.id,
              role,
              model: currentModel,
              attempt,
              retries,
            },
            '[stream] Starting LLM stream'
          );

          for await (const chunk of streamCompletion(currentModel, {
            systemPrompt,
            messages: context,
            maxTokens,
            useWebSearch,
          })) {
            if (chunk.type === 'delta' && chunk.content) {
              fullContent += chunk.content;
              const deltaType = role === 'partner' ? 'partner:delta' : 'coach:delta';
              send(this.out, { type: deltaType, content: chunk.content });
              broadcast(this.session.id, {
                type: deltaType,
                content: chunk.content,
              });
            } else if (chunk.type === 'reset') {
              // The partner started a search: what it wrote so far is not its
              // reply. Clear the bubble back to typing dots; the reply follows.
              fullContent = '';
              this.sendRetrySignal(role);
            } else if (chunk.type === 'done' && chunk.usage) {
              usage = chunk.usage;
              search = chunk.search;
              this.logger.info(
                {
                  sessionId: this.session.id,
                  role,
                  model: currentModel,
                  inputTokens: chunk.usage.inputTokens,
                  outputTokens: chunk.usage.outputTokens,
                  // Verifies prompt caching is live: on an Anthropic lane
                  // these should be 0 on the first turn (a write) and then
                  // roughly the persona size on every later turn. Staying 0
                  // past turn 1 means something is invalidating the prefix.
                  cacheReadInputTokens: chunk.usage.cacheReadInputTokens,
                  cacheCreationInputTokens: chunk.usage.cacheCreationInputTokens,
                  contentLength: fullContent.length,
                },
                '[stream] LLM stream done'
              );
            } else if (chunk.type === 'error' && chunk.error) {
              this.logger.warn(
                {
                  sessionId: this.session.id,
                  role,
                  model: currentModel,
                  errorCode: chunk.error.code,
                  errorMsg: chunk.error.message,
                  retryable: chunk.error.retryable,
                },
                '[stream] LLM chunk error'
              );
              if (
                isGeminiModel &&
                shouldFallbackFromGemini(chunk.error.message, chunk.error.code) &&
                hasAnthropicProvider() &&
                !usedFallback
              ) {
                this.logger.info(
                  {
                    sessionId: this.session.id,
                    role,
                    fallbackModel: FALLBACK_PARTNER_MODEL,
                  },
                  '[stream] Gemini unavailable — switching to fallback model'
                );
                currentModel = FALLBACK_PARTNER_MODEL;
                useWebSearch = false;
                usedFallback = true;
                break;
              }
              if (chunk.error.retryable && retries < maxRetries) {
                retries++;
                const delayMs = retryBackoffMs(retries);
                this.logger.info(
                  {
                    sessionId: this.session.id,
                    role,
                    model: currentModel,
                    retries,
                    delayMs,
                  },
                  '[stream] Retryable error — retrying'
                );
                // Retry silently rather than surfacing the failure: ending a
                // session costs a participant (Hanna, 11 Aug). The retry signal
                // resets the bubble the same way a model fallback does, which
                // both discards partial text from the failed attempt (it would
                // otherwise be prefixed to the retry's output) and leaves the
                // bubble in its empty isStreaming state, so the participant sees
                // typing dots through the backoff rather than a frozen screen.
                this.sendRetrySignal(role);
                await sleep(delayMs);
                continue;
              }
              if (shouldEmergencyFallback(role, currentModel, usedEmergencyFallback, attempt)) {
                this.logger.warn(
                  {
                    sessionId: this.session.id,
                    role,
                    failedModel: currentModel,
                    emergencyModel: EMERGENCY_PARTNER_MODEL,
                    errorCode: chunk.error.code,
                  },
                  '[stream] Partner model exhausted retries — switching to emergency Claude model'
                );
                currentModel = EMERGENCY_PARTNER_MODEL;
                useWebSearch = false;
                usedEmergencyFallback = true;
                this.sendRetrySignal(role);
                break;
              }
              throw new Error(chunk.error.message);
            }
          }

          if (usedFallback && attempt === 0) break; // break while loop so for loop advances to attempt=1

          if (fullContent.trim().length === 0) {
            this.logger.warn(
              {
                sessionId: this.session.id,
                role,
                model: currentModel,
                attempt,
                retries,
              },
              '[stream] LLM stream completed with empty content'
            );
            // If Gemini returned empty and Anthropic is configured, try Claude as a fallback.
            if (isGeminiModel && hasAnthropicProvider() && !usedFallback) {
              this.logger.info(
                {
                  sessionId: this.session.id,
                  role,
                  fallbackModel: FALLBACK_PARTNER_MODEL,
                },
                '[stream] Empty response from Gemini — switching to fallback model'
              );
              currentModel = FALLBACK_PARTNER_MODEL;
              useWebSearch = false;
              usedFallback = true;
              break; // break while loop so for loop advances to attempt=1
            }
            send(this.out, {
              type: 'error',
              code: 'PROVIDER_ERROR',
              message: 'AI service returned an empty response. Please try again.',
              recoverable: true,
            });
            return null;
          }

          if (role === 'coach' && isLikelyIncompleteCoachMessage(fullContent)) {
            this.logger.warn(
              {
                sessionId: this.session.id,
                role,
                model: currentModel,
                attempt,
                retries,
                contentPreview: fullContent.trim().slice(0, 80),
              },
              '[stream] Coach response looked incomplete'
            );
            if (retries < maxRetries) {
              retries++;
              this.sendRetrySignal(role);
              await sleep(retryBackoffMs(retries));
              continue;
            }
            return null;
          }

          // Every partner reply records whether search was offered and what,
          // if anything, the model searched for, so search use can be
          // reported by arm. The emergency lane turns search off, which is
          // why `offered` is per message rather than per scenario.
          const message = await this.persistMessage(
            role,
            fullContent.trim(),
            role === 'partner'
              ? {
                  metadata: {
                    webSearch: {
                      offered: useWebSearch,
                      model: currentModel,
                      queries: search?.queries ?? [],
                      sources: search?.sources ?? [],
                    },
                  },
                }
              : undefined
          );
          this.session.messages.push(message);

          this.logger.info(
            {
              sessionId: this.session.id,
              role,
              model: currentModel,
              messageId: message.id,
              contentLength: fullContent.trim().length,
              webSearches: search?.queries.length ?? 0,
            },
            '[stream] Response persisted and sent'
          );

          const doneType = role === 'partner' ? 'partner:done' : 'coach:done';
          // Fix lint: noExplicitAny
          const doneMsg = {
            type: doneType as 'partner:done' | 'coach:done',
            messageId: message.id,
            usage,
            content: fullContent.trim(),
          };
          send(this.out, doneMsg);
          broadcast(this.session.id, doneMsg);

          await track(
            this.prisma,
            TelemetryEvents.STREAM_COMPLETED,
            {
              role,
              model: currentModel,
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
              contentLength: fullContent.trim().length,
              usedFallback,
            },
            {
              userId: this.session.userId ?? undefined,
              sessionId: this.session.id,
            }
          );

          return { content: fullContent, messageId: message.id, usage };
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          this.logger.error(
            {
              sessionId: this.session.id,
              role,
              model: currentModel,
              attempt,
              retries,
              errorMsg,
            },
            '[stream] Provider error in tryStreamWithFallback'
          );
          Sentry.captureException(error, {
            extra: {
              sessionId: this.session.id,
              role,
              model: currentModel,
              attempt,
              retries,
            },
          });
          if (
            isGeminiModel &&
            hasAnthropicProvider() &&
            shouldFallbackFromGemini(errorMsg) &&
            !usedFallback
          ) {
            currentModel = FALLBACK_PARTNER_MODEL;
            useWebSearch = false;
            usedFallback = true;
            break;
          }

          if (retries < maxRetries) {
            retries++;
            const delayMs = retryBackoffMs(retries);
            this.logger.info(
              {
                sessionId: this.session.id,
                role,
                model: currentModel,
                retries,
                delayMs,
              },
              '[stream] Provider error — retrying'
            );
            this.sendRetrySignal(role);
            await sleep(delayMs);
            continue;
          }

          if (shouldEmergencyFallback(role, currentModel, usedEmergencyFallback, attempt)) {
            this.logger.warn(
              {
                sessionId: this.session.id,
                role,
                failedModel: currentModel,
                emergencyModel: EMERGENCY_PARTNER_MODEL,
                errorMsg,
              },
              '[stream] Partner model exhausted retries — switching to emergency Claude model'
            );
            currentModel = EMERGENCY_PARTNER_MODEL;
            useWebSearch = false;
            usedEmergencyFallback = true;
            this.sendRetrySignal(role);
            break;
          }

          // Fixed the incorrect object literal syntax here (TS2353)
          if (role !== 'coach' && fullContent.length > 0) {
            await this.persistMessage(role, fullContent, {
              metadata: {
                complete: false,
                error: 'PROVIDER_ERROR',
              },
            });
          }

          send(this.out, {
            type: 'error',
            code: 'PROVIDER_ERROR',
            message: 'AI service temporarily unavailable',
            recoverable: true,
          });
          return null;
        }
      }
    }
    return null;
  }

  private async runLappScorer(
    userMessageId: string | number,
    userMessage: string,
    turnNumber: number,
    partnerTurnAnswered?: string,
    earlier?: readonly Message[]
  ): Promise<void> {
    const startMs = Date.now();
    const model = this.sessionModels().scorer;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), LAPP_SCORE_TIMEOUT_MS);
      let content = '';

      try {
        for await (const chunk of streamCompletion(model, {
          systemPrompt:
            'You are a JSON-only LAPP dialogue scorer. Score only the user message. Everything else is context: the earlier conversation, and the partner line the user is replying to. Never score the partner. Return exactly one JSON object and no prose.',
          messages: [
            {
              role: 'user',
              content: buildLappTranscript(
                { turnNumber, userMessage, partnerTurnAnswered, earlier },
                LAPP_RUBRIC
              ),
            },
          ],
          maxTokens: 256,
          responseMimeType: 'application/json',
          responseSchema: LAPP_RESPONSE_SCHEMA,
          temperature: 0,
          signal: controller.signal,
        })) {
          if (chunk.type === 'delta' && chunk.content) {
            content += chunk.content;
          } else if (chunk.type === 'error' && chunk.error) {
            throw new Error(chunk.error.message);
          }
        }
      } finally {
        clearTimeout(timeout);
      }

      const parsed = parseJsonObject(content);
      if (!parsed) {
        throw new Error(`LAPP scorer returned non-JSON output: ${content.slice(0, 120)}`);
      }

      const scores: LappScores = {
        l: clampLappScore(parsed.l),
        a: clampLappScore(parsed.a),
        p: clampLappScore(parsed.p),
        pe: clampLappScore(parsed.pe),
      };
      const tone = normalizeTone(parsed.tone);

      await this.persistLappScore(userMessageId, turnNumber, scores, tone, 'ai', model);
      this.logTiming('lapp', startMs, {
        userMessageId,
        turnNumber,
        model,
        scorer: 'ai',
        scores,
        tone,
      });
    } catch (error) {
      // Honesty over coverage: on genuine scorer failure we SKIP this turn
      // rather than fabricate a heuristic score the participant would act on.
      // A missing turn behaves like turn 1 (no score); the panel tolerates gaps.
      this.logger.warn(
        {
          sessionId: this.session.id,
          userMessageId,
          turnNumber,
          model,
          errorMsg: errorMessage(error),
        },
        '[lapp] AI scoring failed; skipping this turn (no fabricated fallback)'
      );
      this.logTiming('lapp', startMs, {
        userMessageId,
        turnNumber,
        model,
        scorer: 'skipped',
      });
    }
  }

  private async generateCoachInsight(args: {
    /** Interpersonal sessions: the attempt this turn replaces (replay a moment, #319). */
    retryOf?: string;
    userMessageId: string | number;
    userMessage: string;
    turnNumber: number;
    /** The partner turn the participant was replying to, when there is one. */
    partnerTurnAnswered?: string;
    /** The conversation before that turn. */
    earlier?: readonly Message[];
  }): Promise<void> {
    const startMs = Date.now();
    const scenario = this.session.scenario;
    const model = this.sessionModels().coach;
    const basePrompt = this.withCoachSetup(
      scenario?.coachSystemPrompt ??
        this.session.customCoachPrompt ??
        'You coach users on constructive difficult conversations.'
    );
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), COACH_TIMEOUT_MS);
    let content = '';
    let usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };

    try {
      for await (const chunk of streamCompletion(model, {
        systemPrompt: [
          basePrompt,
          buildFactContext(),
          'You are the coach only. You are not the partner character.',
          'Give one short, complete coaching insight to the user about the message labelled "User message" below.',
          'The partner lines are context only. Never credit the user with something the partner said, and never describe the partner reply as the user listening or acknowledging.',
          'Base any suggestion only on what the partner has actually said so far. Do not attribute to the partner a concern or view they have not voiced: check the earlier conversation for who raised a topic first.',
          'Moving to a new topic or asking a direct question is fine on its own. Flag it as a risk only when something specific in the wording is likely to put the partner on the defensive.',
          'Do not role-play the partner. Do not answer as the partner. Do not continue the partner conversation.',
          'If the user asked a factual aside, coach how that affected dialogue instead of answering as the partner.',
          'Use one or two complete sentences. Always finish the final sentence.',
          ...(args.retryOf
            ? [
                `The user is retrying this moment. What they wrote the first time, which the partner never heard, was: "${args.retryOf}". Say briefly what changed and whether it helped.`,
              ]
            : []),
        ].join('\n\n'),
        messages: [
          {
            role: 'user',
            content: buildCoachTranscript(args),
          },
        ],
        maxTokens: 220,
        signal: controller.signal,
      })) {
        if (chunk.type === 'delta' && chunk.content) {
          content += chunk.content;
        } else if (chunk.type === 'done' && chunk.usage) {
          usage = chunk.usage;
        } else if (chunk.type === 'error' && chunk.error) {
          throw new Error(chunk.error.message);
        }
      }
    } finally {
      clearTimeout(timeout);
    }

    let trimmed = content.trim();
    if (!trimmed || isLikelyIncompleteCoachMessage(trimmed)) {
      // Usually a maxTokens truncation mid-sentence. Salvage the complete
      // sentences instead of silently giving the user no coaching this turn.
      const lastStop = Math.max(
        trimmed.lastIndexOf('.'),
        trimmed.lastIndexOf('!'),
        trimmed.lastIndexOf('?')
      );
      const salvaged = lastStop >= 24 ? trimmed.slice(0, lastStop + 1) : '';
      if (!salvaged) {
        this.logger.warn(
          {
            sessionId: this.session.id,
            userMessageId: args.userMessageId,
            turnNumber: args.turnNumber,
            model,
            contentPreview: trimmed.slice(0, 120),
          },
          '[coach] Dropping incomplete coach insight'
        );
        this.logTiming('coach', startMs, {
          userMessageId: args.userMessageId,
          turnNumber: args.turnNumber,
          model,
          completed: false,
        });
        return;
      }
      this.logger.info(
        { sessionId: this.session.id, turnNumber: args.turnNumber, model },
        '[coach] Salvaged truncated coach insight to last complete sentence'
      );
      trimmed = salvaged;
    }

    const message = await this.persistMessage('coach', trimmed);
    this.session.messages.push(message);
    send(this.out, {
      type: 'coach:done',
      messageId: message.id,
      usage,
      content: trimmed,
    });
    broadcast(this.session.id, {
      type: 'coach:done',
      messageId: message.id,
      usage,
      content: trimmed,
    });
    this.logTiming('coach', startMs, {
      userMessageId: args.userMessageId,
      turnNumber: args.turnNumber,
      model,
      completed: true,
    });
  }

  private async persistLappScore(
    userMessageId: string | number,
    turnNumber: number,
    scores: LappScores,
    tone: LappTone,
    scorer: 'ai' | 'fallback',
    model: string
  ): Promise<void> {
    await createLappScore(String(this.session.id), {
      userMessageId,
      turnNumber,
      ...scores,
      tone,
      // Provenance for reproducibility/audit (Firestore is schemaless; these
      // extra fields ride through the existing cast). `source` is always "ai"
      // now that the fabricated fallback is gone, but kept for auditability.
      source: scorer,
      model,
      scorerVersion: LAPP_SCORER_VERSION,
    } as unknown as Parameters<typeof createLappScore>[1]);

    send(this.out, {
      type: 'score:update',
      userMessageId,
      turnNumber,
      scores,
      tone,
    });
    this.logger.info(
      {
        sessionId: this.session.id,
        userMessageId,
        turnNumber,
        scores,
        tone,
        scorer,
      },
      '[lapp] Score persisted and sent'
    );
  }

  private buildContext(role: 'partner' | 'coach'): LLMMessage[] {
    const messages = this.session.messages;
    if (role === 'partner') {
      // In the partner-opens variant this context starts with an assistant
      // message, which is intentional: verified against claude-sonnet-5 on the
      // dev stack, 23 Sep 2026 (session 2lpQMC8bduL2BgvfOxWU, attempt 0, no
      // retries). A provider that rejects a leading assistant message would
      // have to be handled here, not by inventing a synthetic user turn.
      return messages.filter(isSpokenToPartner).map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content.trim(),
      })) as LLMMessage[];
    }

    // For coach: group messages into exchanges (user + partner + optional coach)
    // and emit proper alternating user/assistant pairs.
    // This avoids consecutive assistant messages that confuse the model into
    // reproducing the partner's content.
    type Exchange = { user: string; partner: string; coach?: string };
    const exchanges: Exchange[] = [];
    let i = 0;
    while (i < messages.length) {
      const m = messages[i];
      if (m.role === 'user') {
        const exchange: Exchange = { user: m.content.trim(), partner: '' };
        i++;
        if (i < messages.length && messages[i].role === 'partner') {
          exchange.partner = messages[i].content.trim();
          i++;
        }
        if (i < messages.length && messages[i].role === 'coach') {
          exchange.coach = messages[i].content.trim();
          i++;
        }
        // Skip exchanges where the partner response is empty (e.g. from a previous failed stream)
        if (!exchange.partner) {
          continue;
        }
        exchanges.push(exchange);
      } else {
        i++;
      }
    }

    const result: LLMMessage[] = [];
    for (let j = 0; j < exchanges.length; j++) {
      const ex = exchanges[j];
      const isLast = j === exchanges.length - 1;
      const userContent = `The user said: "${ex.user}"\nThe partner responded: "${ex.partner}"`;
      result.push({ role: 'user' as const, content: userContent });
      if (ex.coach) {
        result.push({ role: 'assistant' as const, content: ex.coach });
      } else if (!isLast) {
        // First exchange had no coach — insert placeholder to maintain alternation
        result.push({
          role: 'assistant' as const,
          content: '[No feedback given for this exchange]',
        });
      }
    }
    return result;
  }

  private async persistMessage(
    role: string,
    content: string,
    options?: {
      metadata?: Record<string, unknown>;
      messageType?: 'main' | 'aside';
      asideThreadId?: string;
    }
  ): Promise<Message> {
    const id = await createMessage(String(this.session.id), {
      role,
      content,
      metadata: options?.metadata as unknown as Message['metadata'],
      messageType: options?.messageType ?? 'main',
      asideThreadId: options?.asideThreadId,
    } as unknown as Parameters<typeof createMessage>[1]);
    return {
      id: id as unknown as Message['id'],
      sessionId: this.session.id,
      role,
      content,
      timestamp: new Date(),
      metadata: options?.metadata as unknown as Message['metadata'],
      messageType: options?.messageType ?? 'main',
      asideThreadId: options?.asideThreadId ?? null,
      audioUrl: null,
    } as Message;
  }

  private async logUsage(partnerUsage: TokenUsage, coachUsage: TokenUsage | null): Promise<void> {
    const scenario = this.session.scenario;
    // The snapshot, when a study session has one, is what the streams ran on.
    // Otherwise unchanged. Note the live partner line resolves with the coach
    // default as its fallback, unlike streamResponse; left as it was.
    const partnerModel =
      this.session.studyPartnerModel ||
      resolveConfiguredModel(scenario?.partnerModel ?? DEFAULT_PARTNER_MODEL);
    const coachModel = this.sessionModels().coach;

    const partnerEntry = {
      sessionId: this.session.id,
      userId: this.session.userId,
      invitationId: this.session.invitationId,
      model: partnerModel,
      streamType: 'partner',
      inputTokens: partnerUsage.inputTokens,
      outputTokens: partnerUsage.outputTokens,
    };

    if (!coachUsage) {
      await this.db.usageLog.create({ data: partnerEntry });
      return;
    }

    await this.db.usageLog.createMany({
      data: [
        partnerEntry,
        {
          sessionId: this.session.id,
          userId: this.session.userId,
          invitationId: this.session.invitationId,
          model: coachModel,
          streamType: 'coach',
          inputTokens: coachUsage.inputTokens,
          outputTokens: coachUsage.outputTokens,
        },
      ],
    });
  }

  private async checkQuotaAllowed(): Promise<boolean> {
    if (!this.session.invitationId) return true;
    const invitation = await this.db.invitation.findUnique({
      where: { id: this.session.invitationId },
    });
    if (!invitation) return false;
    const quota = invitation.quota as unknown as Quota;
    const status = await getInvitationQuotaStatus(this.prisma, invitation.id, quota);
    return status.allowed;
  }

  private async checkQuotaWarning(): Promise<void> {
    if (!this.session.invitationId) return;
    const invitation = await this.db.invitation.findUnique({
      where: { id: this.session.invitationId },
    });
    if (!invitation) return;
    const quota = invitation.quota as unknown as Quota;
    if (!quota?.tokens) return;
    const status = await getInvitationQuotaStatus(this.prisma, invitation.id, quota);
    if (!status.allowed) {
      send(this.out, { type: 'quota:exhausted' });
    } else if (status.remaining < quota.tokens * 0.2) {
      send(this.out, {
        type: 'quota:warning',
        remaining: status.remaining,
        total: status.total,
      });
    }
  }

  async onClose(reason: 'idle_timeout' | 'disconnect'): Promise<void> {
    if (reason === 'disconnect') return;

    const now = new Date();
    const result = await completeSession(String(this.session.id), now);
    if (!result.completed) return;
    const durationMs = result.durationSeconds * 1000;

    await track(
      this.prisma,
      TelemetryEvents.CONVERSATION_ENDED,
      {
        reason,
        durationMs,
        totalMessages: this.session.messages.length,
        scenarioSlug:
          this.session.scenario?.slug ?? (this.session.customPartnerPersona ? 'custom' : null),
      },
      { userId: this.session.userId ?? undefined, sessionId: this.session.id }
    );
  }

  async handleAsideStart(threadId: string, question: string): Promise<void> {
    if (!this.isCoachEnabled()) {
      send(this.out, {
        type: 'aside:error',
        threadId,
        error: 'Coach is not available for this session.',
      });
      return;
    }

    if (this.isProcessing || this.activeAsideThreadId) {
      send(this.out, {
        type: 'aside:error',
        threadId,
        error: 'Response in progress',
      });
      return;
    }
    this.isProcessing = true;
    this.activeAsideThreadId = threadId;
    this.activeAsideController = new AbortController();

    try {
      // Same quota gate as a main turn (B48, #329), before any model call
      // (the safety screen included). quota:exhausted locks the conversation
      // as it does for a main turn; aside:error releases the aside box. A
      // session without an invitation (study, /pilot) passes, as its main
      // turns do.
      if (this.session.invitationId && !(await this.checkQuotaAllowed())) {
        send(this.out, { type: 'quota:exhausted' });
        send(this.out, {
          type: 'aside:error',
          threadId,
          error: 'This conversation has used up its allowance.',
        });
        return;
      }

      const userMsg = await this.persistMessage('user', question, {
        messageType: 'aside',
        asideThreadId: threadId,
      });
      // Same screen as a main turn (B27, #329): an aside question is the
      // user's own words too. On a hit the coach does not answer; the aside
      // error only releases the client's aside box behind the support screen.
      if (await this.pausedBySafetyScreen(question, userMsg.id)) {
        send(this.out, {
          type: 'aside:error',
          threadId,
          error: 'The coach has paused this conversation.',
        });
        return;
      }
      this.session.messages.push(userMsg);
      broadcast(this.session.id, {
        type: 'history',
        messages: [
          {
            id: userMsg.id,
            role: 'user',
            content: userMsg.content,
            timestamp: toIsoString(userMsg.timestamp),
            messageType: 'aside',
            asideThreadId: threadId,
          },
        ],
      });

      const context = this.buildAsideContext(question, threadId);
      const result = await this.streamAsideResponse(threadId, context);
      if (result) {
        await this.logAsideUsage(result.usage);
        await this.checkQuotaWarning();
      }
    } catch (error) {
      this.logger.error({ sessionId: this.session.id, threadId, error }, 'Error aside');
      send(this.out, {
        type: 'aside:error',
        threadId,
        error: 'Something went wrong. Please try again.',
      });
    } finally {
      this.isProcessing = false;
      this.activeAsideThreadId = null;
    }
  }

  handleAsideCancel(threadId: string): void {
    if (this.activeAsideThreadId === threadId && this.activeAsideController) {
      this.activeAsideController.abort();
    }
  }

  private buildAsideContext(question: string, threadId: string): LLMMessage[] {
    return [
      {
        role: 'user' as const,
        content: buildAsideTranscript(this.session.messages, question, threadId),
      },
    ];
  }

  private async streamAsideResponse(
    threadId: string,
    context: LLMMessage[]
  ): Promise<{
    content: string;
    messageId: string | number;
    usage: TokenUsage;
  } | null> {
    const scenario = this.session.scenario;
    // DEFAULT_COACH_MODEL, not DEFAULT_MODEL: an aside is the coach speaking, so
    // it has to land on the same model as its unprompted insights. Falling back
    // to the generic default put the two halves of one coach on two different
    // models, and left asides on Google after COACH_MODEL moved the insights.
    const modelString = this.sessionModels().coach;
    const systemPrompt =
      this.withCoachSetup(scenario?.coachSystemPrompt ?? this.session.customCoachPrompt ?? '') +
      ASIDE_INSTRUCTIONS;

    let fullContent = '';
    let usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };

    this.logger.info(
      { sessionId: this.session.id, threadId, model: modelString },
      '[aside] Starting aside stream'
    );

    // The coach sometimes echoes the prompt's [ASIDE QUESTION] label (#321).
    const markerStripper = new AsideMarkerStripper();
    const emitDelta = (content: string) => {
      if (!content) return;
      fullContent += content;
      send(this.out, { type: 'aside:delta', threadId, content });
      broadcast(this.session.id, { type: 'aside:delta', threadId, content });
    };

    try {
      for await (const chunk of streamCompletion(modelString, {
        systemPrompt,
        messages: context,
        maxTokens: 1024,
        signal: this.activeAsideController?.signal,
      })) {
        if (chunk.type === 'delta' && chunk.content) {
          emitDelta(markerStripper.push(chunk.content));
        } else if (chunk.type === 'done' && chunk.usage) {
          usage = chunk.usage;
          this.logger.info(
            {
              sessionId: this.session.id,
              threadId,
              model: modelString,
              inputTokens: chunk.usage.inputTokens,
              outputTokens: chunk.usage.outputTokens,
              contentLength: fullContent.length,
            },
            '[aside] Aside stream done'
          );
        } else if (chunk.type === 'error' && chunk.error) {
          this.logger.warn(
            {
              sessionId: this.session.id,
              threadId,
              errorCode: chunk.error.code,
              errorMsg: chunk.error.message,
            },
            '[aside] Chunk error'
          );
        }
      }

      emitDelta(markerStripper.flush());

      if (fullContent.trim().length === 0) {
        this.logger.warn(
          { sessionId: this.session.id, threadId },
          'Aside stream returned empty content'
        );
        send(this.out, {
          type: 'aside:error',
          threadId,
          error: 'AI service returned an empty response. Please try again.',
        });
        return null;
      }

      if (isLikelyIncompleteCoachMessage(fullContent)) {
        this.logger.warn(
          {
            sessionId: this.session.id,
            threadId,
            contentPreview: fullContent.trim().slice(0, 120),
          },
          '[aside] Dropping incomplete aside response'
        );
        send(this.out, {
          type: 'aside:error',
          threadId,
          error: 'Coach response was cut off. Please try again.',
        });
        return null;
      }

      const message = await this.persistMessage('coach', fullContent.trim(), {
        messageType: 'aside',
        asideThreadId: threadId,
      });
      this.session.messages.push(message);
      send(this.out, {
        type: 'aside:done',
        threadId,
        messageId: message.id,
        usage,
      });

      await track(
        this.prisma,
        TelemetryEvents.STREAM_COMPLETED,
        {
          role: 'aside',
          model: modelString,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          contentLength: fullContent.trim().length,
        },
        {
          userId: this.session.userId ?? undefined,
          sessionId: this.session.id,
        }
      );

      return { content: fullContent, messageId: message.id, usage };
    } catch (error) {
      this.logger.error(
        {
          sessionId: this.session.id,
          threadId,
          error,
          errorMsg: errorMessage(error),
        },
        'Aside stream error'
      );
      send(this.out, {
        type: 'aside:error',
        threadId,
        error: 'AI service temporarily unavailable.',
      });
      return null;
    }
  }

  private async logAsideUsage(usage: TokenUsage): Promise<void> {
    // Must match the resolution in streamAside above, or the usage row records
    // a model the aside never ran on.
    const coachModel = this.sessionModels().coach;
    await this.prisma.usageLog.create({
      data: {
        sessionId: this.session.id,
        userId: this.session.userId,
        invitationId: this.session.invitationId,
        model: coachModel,
        streamType: 'aside',
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      },
    });
  }
}

/**
 * Setup attempts per session that did not end in a set-up conversation
 * (refused, support, retry), each of which called a model (B29, #329).
 */
export const MAX_SETUP_ATTEMPTS = 5;
const SETUP_ATTEMPTS_REASON =
  'This conversation has had too many tries at setting up. Please start a new one from the home page.';

/** The conversation title when the user described their own situation (#319). */
const OWN_SITUATION_TITLE = 'Your own situation';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
