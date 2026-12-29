import type { FastifyInstance } from 'fastify';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { handleFirebaseAuth } from '../auth/firebaseUser.js';
import { resolveUserId } from '../auth/resolveUser.js';
import { db as prisma } from '../db/firestoreHelpers.js';
import { issueAuthToken, verifyAuthTokenDetailed } from '../lib/authToken.js';
import { verifyFirebaseIdToken } from '../lib/firebaseAdmin.js';

const NATIVE_CLIENT_HEADER = 'x-convolab-client';

async function firebaseAuthRoutes(fastify: FastifyInstance) {
  fastify.post<{ Body: { idToken?: unknown } }>(
    '/api/auth/firebase/session',
    async (request, reply) => {
      const idToken = request.body?.idToken;
      if (typeof idToken !== 'string' || idToken.length === 0 || idToken.length > 16_384) {
        return reply.status(400).send({ error: 'invalid_request' });
      }

      const native = request.headers[NATIVE_CLIENT_HEADER] === 'native';
      let sessionUserId: string | undefined;
      if (native) {
        const bearer = request.headers.authorization;
        if (typeof bearer === 'string' && bearer.startsWith('Bearer ')) {
          const existing = verifyAuthTokenDetailed(bearer.slice('Bearer '.length).trim());
          if (!existing) return reply.status(401).send({ error: 'invalid_session' });
          if (existing.kind === 'guest') sessionUserId = existing.userId;
        }
      } else {
        sessionUserId = (await resolveUserId(request)) ?? undefined;
      }

      let decoded: DecodedIdToken;
      try {
        decoded = await verifyFirebaseIdToken(idToken);
      } catch (error) {
        const code = (error as { code?: unknown })?.code;
        request.log.error({ err: error }, 'Firebase ID token verification failed');
        if (typeof code === 'string' && code.startsWith('auth/')) {
          return reply.status(401).send({ error: 'invalid_firebase_token' });
        }
        return reply.status(503).send({ error: 'firebase_auth_unavailable' });
      }

      if (
        decoded.firebase?.sign_in_provider !== 'password' ||
        decoded.email_verified !== true ||
        typeof decoded.email !== 'string' ||
        !decoded.email.trim()
      ) {
        return reply.status(403).send({ error: 'verified_email_password_account_required' });
      }

      try {
        const result = await handleFirebaseAuth(
          {
            uid: decoded.uid,
            email: decoded.email,
            emailVerified: decoded.email_verified,
            name: typeof decoded.name === 'string' ? decoded.name : undefined,
            picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
          },
          sessionUserId,
          prisma
        );

        if (native) {
          return { authToken: issueAuthToken(result.user.id, 'account') };
        }

        request.session.set('userId', result.user.id);
        request.session.set('name', result.user.name);
        request.session.options({ maxAge: 90 * 24 * 60 * 60 });
        return { userId: result.user.id };
      } catch (error) {
        if (error instanceof Error && error.message === 'firebase_email_already_linked') {
          return reply.status(409).send({ error: 'email_uses_other_sign_in' });
        }
        request.log.error({ err: error }, 'Firebase account exchange failed');
        return reply.status(500).send({ error: 'firebase_account_exchange_failed' });
      }
    }
  );
}

export default firebaseAuthRoutes;
