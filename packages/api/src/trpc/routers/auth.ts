import { TRPCError } from '@trpc/server';
import { deleteAccountData } from '../../data/accountDeletion.js';
import { getFirebaseAdminAuth } from '../../lib/firebaseAdmin.js';
import { protectedProcedure, publicProcedure, router } from '../procedures.js';

export const authRouter = router({
  me: publicProcedure.query(async ({ ctx }) => {
    const mergedFrom = ctx.req.session.get('mergedFrom') ?? null;

    // Clear the merge notification after reading (one-time notification)
    if (mergedFrom) {
      ctx.req.session.set('mergedFrom', undefined);
    }

    if (!ctx.userId) {
      return { user: null, mergedFrom: null };
    }

    // The shim doesn't support Prisma's nested relation `select` or the
    // `_count: { select: { sessions: true } }` shorthand, so fetch the
    // scalar user fields and the two relations as separate follow-up calls
    // instead of one nested select (same pattern used in auth/handlers.ts).
    const user = await ctx.prisma.user.findUnique({
      where: { id: ctx.userId },
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        role: true,
      },
    });

    if (!user) {
      // User was deleted, clear session
      ctx.req.session.delete();
      return { user: null, mergedFrom: null };
    }

    const [externalIdentities, contactMethods, sessionCount] = await Promise.all([
      ctx.prisma.externalIdentity.findMany({
        where: { userId: user.id },
        select: { provider: true, email: true },
      }),
      ctx.prisma.contactMethod.findMany({
        where: { userId: user.id },
        select: { type: true, value: true, verified: true, primary: true },
      }),
      ctx.prisma.conversationSession.count({ where: { userId: user.id } }),
    ]);

    return {
      user: { ...user, externalIdentities, contactMethods, sessionCount },
      mergedFrom,
    };
  }),

  /**
   * In-app account deletion (#242; App Store guideline 5.1.1(v)). Deletes the
   * account and its practice conversations; see data/accountDeletion.ts for
   * exactly what goes and what is kept. Staff and admin accounts are refused:
   * they own invitations and observation notes other people depend on, and
   * are removed by hand.
   */
  deleteAccount: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role === 'ADMIN' || ctx.user.role === 'STAFF') {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'Staff accounts cannot be deleted here. Ask an administrator.',
      });
    }

    // Remove Firebase Auth first. If credentials are missing or Auth refuses
    // the deletion, leave the ConvoLab account and its data intact so the
    // operation can be retried instead of producing a half-deleted account.
    const firebaseIdentities = await ctx.prisma.externalIdentity.findMany({
      where: { userId: ctx.user.id, provider: 'firebase' },
      select: { externalId: true },
    });
    if (firebaseIdentities.length > 0) {
      let firebaseAuth: ReturnType<typeof getFirebaseAdminAuth>;
      try {
        firebaseAuth = getFirebaseAdminAuth();
      } catch (error) {
        ctx.req.log.error(
          { err: error },
          'Could not initialize Firebase Auth for account deletion'
        );
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message:
            'We could not delete your sign-in account. Your ConvoLab data is still intact; please try again or contact support.',
        });
      }

      for (const { externalId } of firebaseIdentities) {
        try {
          await firebaseAuth.deleteUser(externalId);
        } catch (error) {
          // A retry after a partial deletion should be safe and idempotent.
          if ((error as { code?: string })?.code !== 'auth/user-not-found') {
            ctx.req.log.error(
              { err: error, userId: ctx.user.id },
              'Could not delete Firebase Auth user'
            );
            throw new TRPCError({
              code: 'INTERNAL_SERVER_ERROR',
              message:
                'We could not delete your sign-in account. Your ConvoLab data is still intact; please try again or contact support.',
            });
          }
        }
      }
    }

    const result = await deleteAccountData(ctx.user.id, ctx.prisma, ctx.firestore);
    ctx.req.log.info({ userId: ctx.user.id, ...result }, 'account_deleted');
    ctx.req.session.delete();
    return { deleted: true as const };
  }),
});
