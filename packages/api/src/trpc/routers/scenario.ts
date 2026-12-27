import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { SafetyCheckUnavailableError, screenAndElaborate } from '../../lib/customScenarioSafety.js';
import { signElaboration } from '../../lib/elaborationSignature.js';
import { TelemetryEvents, track } from '../../lib/telemetry.js';
import { publicProcedure, router } from '../procedures.js';

export const scenarioRouter = router({
  list: publicProcedure
    .input(z.object({ includePilot: z.boolean().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const scenarios = await ctx.prisma.scenario.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          description: true,
          slug: true,
          partnerPersona: true,
          audience: true,
        },
        orderBy: { name: 'asc' },
      });
      // The four pilot personas share matched names by design (see the seed) and
      // are reached through the study flow, not the picker. Research views that
      // need them (invitations) ask explicitly. Filtered here rather than in the
      // query so scenario records created before the field existed still list.
      // Interpersonal personas (#319, audience 'interpersonal') list for
      // everyone, guests included (Hanna, 21 Dec 2026); pickers show them in
      // their own section.
      return input?.includePilot ? scenarios : scenarios.filter((s) => s.audience !== 'pilot');
    }),

  get: publicProcedure.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const scenario = await ctx.prisma.scenario.findUnique({
      where: { id: input.id },
      select: {
        id: true,
        name: true,
        description: true,
        slug: true,
        partnerPersona: true,
      },
    });
    if (!scenario) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Scenario not found' });
    }
    return scenario;
  }),

  /**
   * Elaborate a user's description into full system prompts.
   * Used when claiming an invitation with allowCustomScenario=true.
   */
  elaborate: publicProcedure
    .input(
      z.object({
        description: z
          .string()
          .min(10, 'Description must be at least 10 characters')
          .max(2000, 'Description must be at most 2000 characters'),
      })
    )
    .mutation(async ({ ctx, input }) => {
      try {
        // Safety screen first (fails closed), then the partner is written.
        const result = await screenAndElaborate(input.description, { logger: ctx.req?.log });

        // Track AI refusals for visibility into what users are trying. A
        // safety hit is logged by category only, never with the text.
        if (!result.success && !('safetyCategory' in result)) {
          await track(
            ctx.prisma,
            TelemetryEvents.AI_REFUSAL,
            {
              source: 'scenario_elaborate',
              refusalReason: result.refusalReason,
              // Truncate description for privacy but keep enough for debugging
              descriptionPreview: input.description.slice(0, 200),
            },
            { userId: ctx.userId ?? undefined }
          );
        }

        if (result.success) {
          // startNew stores client-sent prompts only with this signature (B28).
          const signature = signElaboration(input.description, result);
          return signature ? { ...result, signature } : result;
        }
        return result;
      } catch (error) {
        const err = error as Error;
        if (error instanceof SafetyCheckUnavailableError) {
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: err.message });
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `Failed to elaborate scenario: ${err.message}`,
        });
      }
    }),
});
