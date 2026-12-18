import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { intakeSchema } from '../../lib/interpersonal/intake.js';
import { elaborationModel, prepareInterpersonalScenario } from '../../lib/interpersonal/prepare.js';
import { safetyModel } from '../../lib/interpersonal/safety.js';
import { TelemetryEvents, track } from '../../lib/telemetry.js';
import { publicProcedure, router } from '../procedures.js';

/**
 * Interpersonal practice v1 (#319). Who may prepare a scenario:
 * - STAFF and ADMIN (the staff quick-start), or
 * - the holder of a custom-scenario invitation (allowCustomScenario, no fixed
 *   scenario, not expired, not claimed by someone else).
 * Public guests (practice.start) cannot reach this: decision 1, 18 Dec 2026.
 */
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid token format');

export const interpersonalRouter = router({
  prepare: publicProcedure
    .input(z.object({ intake: intakeSchema, invitationToken: tokenSchema.optional() }))
    .mutation(async ({ ctx, input }) => {
      const user = ctx.userId
        ? await ctx.prisma.user.findUnique({ where: { id: ctx.userId }, select: { role: true } })
        : null;
      const isStaff = user?.role === 'ADMIN' || user?.role === 'STAFF';

      let invitationId: string | undefined;
      if (!isStaff) {
        const invitation = input.invitationToken
          ? await ctx.prisma.invitation.findUnique({ where: { token: input.invitationToken } })
          : null;
        const usable =
          invitation &&
          invitation.allowCustomScenario &&
          !invitation.scenarioId &&
          invitation.expiresAt > new Date() &&
          (!invitation.linkedUserId || invitation.linkedUserId === ctx.userId);
        if (!usable) {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: 'Creating your own scenario needs a custom-scenario invitation.',
          });
        }
        invitationId = String(invitation.id);
      }

      const source = isStaff ? 'staff_quickstart' : 'invitation';
      let result: Awaited<ReturnType<typeof prepareInterpersonalScenario>>;
      try {
        result = await prepareInterpersonalScenario(input.intake, {
          onSafetyTrigger: (category) => {
            // Category and stage only. The intake text is never logged.
            console.info(
              JSON.stringify({ event: 'safety_trigger', stage: 'intake', category, source })
            );
            void track(
              ctx.prisma,
              TelemetryEvents.SAFETY_TRIGGER,
              { stage: 'intake', category, source },
              { userId: ctx.userId ?? undefined }
            );
          },
          onSafetyError: (error) => {
            console.warn(
              JSON.stringify({
                event: 'safety_check_failed',
                stage: 'intake',
                behaviour: 'fail_closed',
                error: error instanceof Error ? error.message : String(error),
              })
            );
          },
        });
      } catch (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `Could not prepare the scenario: ${(error as Error).message}`,
        });
      }

      if (result.status === 'ready') {
        // Preparation counts against the invitation's quota like any other
        // model call, which also bounds repeated attempts on one invitation.
        await ctx.prisma.usageLog.createMany({
          data: [
            {
              userId: ctx.userId ?? null,
              invitationId: invitationId ?? null,
              model: safetyModel(),
              streamType: 'safety',
              ...result.usage.safety,
            },
            {
              userId: ctx.userId ?? null,
              invitationId: invitationId ?? null,
              model: elaborationModel(),
              streamType: 'elaboration',
              ...result.usage.elaboration,
            },
          ] as never,
        });
        return {
          status: 'ready' as const,
          name: result.name,
          persona: result.persona,
          draft: result.draft,
        };
      }
      return result;
    }),
});
