import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { createSession, listSessions } from '../../data/index.js';
import { SafetyCheckUnavailableError, screenAndElaborate } from '../../lib/customScenarioSafety.js';
import { type ElaboratedPrompts, verifyElaboration } from '../../lib/elaborationSignature.js';
import { parseQuota } from '../../lib/quota.js';
import { TelemetryEvents, track } from '../../lib/telemetry.js';
import { generateToken } from '../../lib/tokens.js';
import { protectedProcedure, publicProcedure, router } from '../procedures.js';

type SessionSummarySource = {
  id: string | number;
  scenario?: unknown;
  scenarioId?: string | number | null;
  status?: string;
  totalMessages?: unknown;
  _count?: { messages?: unknown };
  messages?: unknown;
  startedAt?: unknown;
};

type ScenarioWhereUnique = { id: string | number };

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
  }
  if (typeof value === 'number') return new Date(value).toISOString();
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    typeof (value as { seconds?: unknown }).seconds === 'number'
  ) {
    return new Date((value as { seconds: number }).seconds * 1000).toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    typeof (value as { _seconds?: unknown })._seconds === 'number'
  ) {
    return new Date((value as { _seconds: number })._seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

function numericCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * The quota every non-staff conversation gets: the same preset the public
 * landing page's practice.start uses. Only STAFF and ADMIN may pick another
 * (#324); a presetName sent by anyone else is ignored rather than rejected, so
 * an old cached bundle that still sends one keeps working.
 */
export const PUBLIC_PRESET_NAME = 'public-practice';

function isStaffRole(role: unknown): boolean {
  return role === 'STAFF' || role === 'ADMIN';
}

/**
 * New conversations a non-staff user may start through startNew in 24 hours
 * (B28, #329). Each one mints a fresh public-practice invitation, i.e. a fresh
 * token quota, so without a cap the quota means nothing. Counts every session
 * the user started in the window, whatever started it. Deliberately minimal;
 * see open PR #277 for fuller practice limits.
 */
export const DAILY_START_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

function timeOf(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') return new Date(value).getTime();
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  return Number.NaN;
}

async function assertUnderDailyStartLimit(userId: string): Promise<void> {
  // Equality on userId only (single-field index, the same query /home's
  // history uses); the time window is applied here, not in Firestore.
  const sessions = await listSessions({ userId });
  const since = Date.now() - DAY_MS;
  const recent = sessions.filter((s) => timeOf(s.startedAt) >= since).length;
  if (recent >= DAILY_START_LIMIT) {
    throw new TRPCError({
      code: 'TOO_MANY_REQUESTS',
      message: 'You have started a lot of conversations today. Please come back tomorrow.',
    });
  }
}

/**
 * What a non-staff user may start by scenario id: what the public picker
 * lists (scenario.list: active, not a pilot persona). practice.start also
 * refuses inactive scenarios. Staff and admins may start any scenario, as
 * before.
 */
function mayStartScenario(
  scenario: { isActive?: unknown; audience?: unknown },
  isStaff: boolean
): boolean {
  if (isStaff) return true;
  return scenario.isActive === true && scenario.audience !== 'pilot';
}

/**
 * The prompts to store for a Create Your Own session (B28, #329). The client's
 * prompts are used only when they carry scenario.elaborate's signature over
 * exactly these prompts and this description. Otherwise (an old client that
 * drops the signature, or a forged request) the server screens the
 * description and writes the partner itself, ignoring the client's prompts.
 */
async function trustedCustomPrompts(
  description: string,
  elaborated: ElaboratedPrompts,
  signature: string | undefined,
  deps: Parameters<typeof screenAndElaborate>[1]
): Promise<ElaboratedPrompts> {
  if (verifyElaboration(signature, description, elaborated)) {
    return {
      name: elaborated.name,
      persona: elaborated.persona,
      partnerPrompt: elaborated.partnerPrompt,
      coachPrompt: elaborated.coachPrompt,
    };
  }
  let result: Awaited<ReturnType<typeof screenAndElaborate>>;
  try {
    result = await screenAndElaborate(description, deps);
  } catch (error) {
    if (error instanceof SafetyCheckUnavailableError) {
      throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: error.message });
    }
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'We could not set up this conversation just now. Please try again.',
    });
  }
  if (!result.success) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: result.refusalReason });
  }
  return {
    name: result.name,
    persona: result.persona,
    partnerPrompt: result.partnerPrompt,
    coachPrompt: result.coachPrompt,
  };
}

const scenarioIdSchema = z
  .union([z.number().int().positive(), z.string().trim().min(1)])
  .optional();

export const sessionRouter = router({
  /**
   * Start a new conversation session (any authenticated user, guests included).
   * Creates an auto-assigned invitation and session in one step. Staff pick
   * the quota preset; everyone else gets PUBLIC_PRESET_NAME.
   *
   * Supports two modes:
   * 1. Predefined scenario: provide scenarioId
   * 2. Custom scenario: provide customDescription + elaborated prompts
   */
  startNew: protectedProcedure
    .input(
      z
        .object({
          // Honoured for STAFF/ADMIN only; ignored for everyone else.
          presetName: z.string().optional(),
          // Option 1: Predefined scenario
          scenarioId: scenarioIdSchema,
          // Option 2: Custom scenario (provide elaborated result from preview)
          customDescription: z.string().min(10).max(2000).optional(),
          elaborated: z
            .object({
              name: z.string(),
              persona: z.string(),
              partnerPrompt: z.string(),
              coachPrompt: z.string(),
            })
            .optional(),
          // From scenario.elaborate; without a valid one the server rewrites
          // the prompts itself (B28).
          signature: z.string().max(200).optional(),
        })
        .refine((data) => data.scenarioId || (data.customDescription && data.elaborated), {
          message: 'Either scenarioId or customDescription+elaborated must be provided',
        })
    )
    .mutation(async ({ ctx, input }) => {
      const isStaff = isStaffRole(ctx.user.role);
      if (!isStaff) await assertUnderDailyStartLimit(String(ctx.user.id));

      const presetName = isStaff && input.presetName ? input.presetName : PUBLIC_PRESET_NAME;
      const preset = await ctx.prisma.quotaPreset.findUnique({
        where: { name: presetName },
      });

      if (!preset) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'Quota preset not found',
        });
      }

      const quota = parseQuota(preset.quota);

      // Predefined scenario path
      if (input.scenarioId) {
        const scenario = await ctx.prisma.scenario.findUnique({
          where: { id: input.scenarioId } as ScenarioWhereUnique,
          select: { id: true, name: true, slug: true, isActive: true, audience: true },
        });

        if (!scenario || !mayStartScenario(scenario, isStaff)) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'Scenario not found',
          });
        }

        const invitation = await ctx.prisma.invitation.create({
          data: {
            token: generateToken(),
            label: `Staff quick-start: ${scenario.name}`,
            scenarioId: scenario.id,
            quota: { tokens: quota.tokens, label: preset.label },
            usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
            expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year
            createdById: ctx.user.id,
            linkedUserId: ctx.user.id,
            claimedAt: new Date(),
          },
        });

        const sessionId = await createSession({
          scenarioId: scenario.id,
          userId: ctx.user.id,
          invitationId: invitation.id,
          status: 'ACTIVE',
        } as Parameters<typeof createSession>[0]);

        await track(
          ctx.prisma,
          TelemetryEvents.CONVERSATION_STARTED,
          {
            scenarioId: scenario.id,
            scenarioSlug: scenario.slug,
            isCustom: false,
            source: 'staff_quickstart',
          },
          { userId: ctx.user.id, sessionId }
        );

        return { sessionId };
      }

      // Custom scenario path
      const { customDescription } = input;
      if (!customDescription || !input.elaborated) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Custom scenario requires description and elaborated prompts',
        });
      }
      const elaborated = await trustedCustomPrompts(
        customDescription,
        input.elaborated,
        input.signature,
        { logger: ctx.req?.log }
      );

      const invitation = await ctx.prisma.invitation.create({
        data: {
          token: generateToken(),
          label: `Staff quick-start: ${elaborated.name}`,
          allowCustomScenario: true,
          quota: { tokens: quota.tokens, label: preset.label },
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year
          createdById: ctx.user.id,
          linkedUserId: ctx.user.id,
          claimedAt: new Date(),
        },
      });

      const sessionId = await createSession({
        userId: ctx.user.id,
        invitationId: invitation.id,
        status: 'ACTIVE',
        customDescription,
        customScenarioName: elaborated.name,
        customPartnerPersona: elaborated.persona,
        customPartnerPrompt: elaborated.partnerPrompt,
        customCoachPrompt: elaborated.coachPrompt,
      } as Parameters<typeof createSession>[0]);

      await track(
        ctx.prisma,
        TelemetryEvents.CONVERSATION_STARTED,
        {
          scenarioSlug: 'custom',
          isCustom: true,
          source: 'staff_quickstart',
        },
        { userId: ctx.user.id, sessionId }
      );

      return { sessionId };
    }),

  /**
   * List all conversation sessions for the current user.
   * Returns empty array if not authenticated.
   */
  listMine: publicProcedure.query(async ({ ctx }) => {
    if (!ctx.userId) return [];

    const sessions = await listSessions({ userId: ctx.userId });

    return Promise.all(
      (sessions as SessionSummarySource[]).map(async (s) => {
        const [scenario, fallbackMessageCount] = await Promise.all([
          s.scenario
            ? Promise.resolve(s.scenario)
            : s.scenarioId
              ? ctx.prisma.scenario.findUnique({
                  where: { id: s.scenarioId },
                  select: { id: true, name: true, partnerPersona: true },
                })
              : Promise.resolve(null),
          numericCount(s.totalMessages) === null && !s.messages && !s._count?.messages
            ? ctx.prisma.message.count({ where: { sessionId: String(s.id) } })
            : Promise.resolve(null),
        ]);

        return {
          id: s.id,
          scenario,
          status: s.status,
          messageCount:
            numericCount(s.totalMessages) ??
            numericCount(s._count?.messages) ??
            (Array.isArray(s.messages) ? s.messages.length : (fallbackMessageCount ?? 0)),
          startedAt: toIsoString(s.startedAt),
        };
      })
    );
  }),
});
