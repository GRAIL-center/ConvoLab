import { db as prisma } from '../db/firestoreHelpers.js';
import { resolveWsUserId } from '../auth/resolveUser.js';
import { getSession, getMessagesForSession } from '../data/index.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { WebSocket } from 'ws';
import { ConversationManager } from './conversation.js';
import { registerSocket, unregisterSocket } from './liveSockets.js';
import { ObserverManager, verifyObserverAccess } from './observer.js';
import { parseClientMessage, send } from './protocol.js';

const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Register WebSocket routes for conversation streaming.
 */
export async function registerWebSocketHandler(fastify: FastifyInstance): Promise<void> {
  // WebSocket route for conversations
  fastify.get(
    '/ws/conversation/:sessionId',
    { websocket: true },
    async (socket: WebSocket, request: FastifyRequest<{ Params: { sessionId: string } }>) => {
      const sessionIdStr = request.params.sessionId;
      const sessionId = sessionIdStr;

      // Get user from the bearer subprotocol (native app) or the session
      // cookie (website); an invalid bearer means signed out, not cookie.
      const userId = await resolveWsUserId(request);

      // Load session with scenario and messages
      const session = await getSession(sessionIdStr);

      if (!session) {
        send(socket, {
          type: 'error',
          code: 'SESSION_NOT_FOUND',
          message: 'Session not found',
          recoverable: false,
        });
        socket.close(1008, 'Session not found');
        return;
      }

      if (!(session as any).messages) {
        (session as any).messages = await getMessagesForSession(sessionIdStr);
      }

      // Auth check: must have valid session cookie and session must belong to that user
      if (!userId || session.userId !== userId) {
        fastify.log.warn(
          {
            event: 'ws_auth_failed',
            sessionId,
            reason: userId ? 'not_owner' : 'signed_out',
          },
          'WebSocket auth failed'
        );
        send(socket, {
          type: 'error',
          code: 'AUTH_FAILED',
          message: 'Not authorized to access this session',
          recoverable: false,
        });
        socket.close(1008, 'Unauthorized');
        return;
      }

      // Session must have either a scenario OR custom prompts
      if (!(session as any).scenario && !session.customPartnerPrompt) {
        send(socket, {
          type: 'error',
          code: 'NO_SCENARIO',
          message: 'Session has no scenario configured',
          recoverable: false,
        });
        socket.close(1008, 'No scenario');
        return;
      }

      // Create conversation manager
      const manager = new ConversationManager(
        socket,
        prisma,
        // biome-ignore lint/suspicious/noExplicitAny: legacy code
        { ...session, scenario: (session as any).scenario, userId: userId as string } as any,
        fastify.log
      );

      // Newest socket for this session, so a reply that outlives a reconnect
      // is delivered here (ws/liveSockets.ts).
      registerSocket(String(sessionId), socket);

      // Initialize (send connected + history)
      await manager.initialize();

      // Set up idle timeout
      let wasIdleTimeout = false;
      let idleTimer = setTimeout(() => {
        wasIdleTimeout = true;
        socket.close(1000, 'Idle timeout');
      }, IDLE_TIMEOUT_MS);

      const resetIdleTimer = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          wasIdleTimeout = true;
          socket.close(1000, 'Idle timeout');
        }, IDLE_TIMEOUT_MS);
      };

      // Handle incoming messages
      socket.on('message', async (data: Buffer) => {
        resetIdleTimer();

        const message = parseClientMessage(data.toString());
        if (!message) {
          send(socket, {
            type: 'error',
            code: 'INTERNAL_ERROR',
            message: "Invalid message format: expected JSON with 'type' field",
            recoverable: true,
          });
          return;
        }

        // B30 (#329): a failure in any handler (a Firestore write, say) is
        // logged and reported to the client as recoverable, never left as an
        // unhandled rejection with the client waiting for a reply.
        try {
          switch (message.type) {
            case 'message':
              if (typeof message.content === 'string' && message.content.trim()) {
                const content = message.content.trim();
                const MAX_MESSAGE_LENGTH = 10000;
                if (content.length > MAX_MESSAGE_LENGTH) {
                  send(socket, {
                    type: 'error',
                    code: 'RATE_LIMITED',
                    message: `Message too long (max ${MAX_MESSAGE_LENGTH} characters)`,
                    recoverable: true,
                  });
                  return;
                }
                await manager.handleUserMessage(content);
              }
              break;

            case 'ping':
              // Just reset idle timer, already done above
              break;

            case 'resume':
              await manager.handleResume(message.afterMessageId);
              break;

            case 'aside:start':
              if (
                typeof message.content === 'string' &&
                message.content.trim() &&
                message.threadId
              ) {
                const content = message.content.trim();
                const MAX_ASIDE_LENGTH = 2000;
                if (content.length > MAX_ASIDE_LENGTH) {
                  send(socket, {
                    type: 'aside:error',
                    threadId: message.threadId,
                    error: `Question too long (max ${MAX_ASIDE_LENGTH} characters)`,
                  });
                  return;
                }
                await manager.handleAsideStart(message.threadId, content);
              }
              break;

            case 'aside:cancel':
              if (message.threadId) {
                manager.handleAsideCancel(message.threadId);
              }
              break;

            case 'replay':
              await manager.handleReplay();
              break;

            case 'setup':
              await manager.handleSetup(message.answers, {
                situation: message.situation,
                partnerName: message.partnerName,
              });
              break;

            default:
              send(socket, {
                type: 'error',
                code: 'INTERNAL_ERROR',
                message: 'Unknown message type',
                recoverable: true,
              });
          }
        } catch (error) {
          fastify.log.error(
            {
              sessionId,
              type: message.type,
              errorMsg: error instanceof Error ? error.message : String(error),
            },
            'WebSocket message handler failed'
          );
          send(socket, {
            type: 'error',
            code: 'INTERNAL_ERROR',
            message: 'Something went wrong. Please try again.',
            recoverable: true,
          });
        }
      });

      socket.on('close', () => {
        unregisterSocket(String(sessionId), socket);
        clearTimeout(idleTimer);
        manager.onClose(wasIdleTimeout ? 'idle_timeout' : 'disconnect').catch((err) => {
          fastify.log.error({ sessionId, err }, 'Failed to record session close');
        });
        fastify.log.info({ sessionId }, 'WebSocket closed');
      });

      socket.on('error', (error) => {
        fastify.log.error({ sessionId, error }, 'WebSocket error');
        clearTimeout(idleTimer);
      });

      fastify.log.info({ sessionId, userId }, 'WebSocket connected');
    }
  );

  // WebSocket route for observers (read-only, STAFF+ only)
  fastify.get(
    '/ws/observe/:sessionId',
    { websocket: true },
    async (socket: WebSocket, request: FastifyRequest<{ Params: { sessionId: string } }>) => {
      const sessionId = request.params.sessionId;

      if (!sessionId) {
        send(socket, {
          type: 'error',
          code: 'SESSION_NOT_FOUND',
          message: 'Invalid session ID',
          recoverable: false,
        });
        socket.close(1008, 'Invalid session ID');
        return;
      }

      // Verify STAFF+ role
      const userId = (await resolveWsUserId(request)) ?? undefined;
      const access = await verifyObserverAccess(prisma, userId);

      if (!access.allowed) {
        fastify.log.warn(
          {
            event: 'ws_auth_failed',
            sessionId,
            reason: 'observer_forbidden',
          },
          'Observer WebSocket auth failed'
        );
        send(socket, {
          type: 'error',
          code: 'AUTH_FAILED',
          message: access.reason ?? 'Not authorized to observe sessions',
          recoverable: false,
        });
        socket.close(1008, 'Unauthorized');
        return;
      }

      // Create observer manager
      const observer = new ObserverManager(socket, prisma, sessionId, fastify.log);

      // Initialize (loads session, sends history, subscribes to broadcasts)
      await observer.initialize();

      // Set up idle timeout
      let idleTimer = setTimeout(() => {
        socket.close(1000, 'Idle timeout');
      }, IDLE_TIMEOUT_MS);

      const resetIdleTimer = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          socket.close(1000, 'Idle timeout');
        }, IDLE_TIMEOUT_MS);
      };

      // Handle incoming messages (only ping supported)
      socket.on('message', (data: Buffer) => {
        resetIdleTimer();

        const message = parseClientMessage(data.toString());
        if (message?.type === 'ping') {
          // Just reset idle timer, already done above
        }
        // Observers can't send other message types
      });

      socket.on('close', () => {
        clearTimeout(idleTimer);
        observer.cleanup();
        fastify.log.info({ sessionId, userId }, 'Observer WebSocket closed');
      });

      socket.on('error', (error) => {
        fastify.log.error({ sessionId, error }, 'Observer WebSocket error');
        clearTimeout(idleTimer);
        observer.cleanup();
      });

      fastify.log.info({ sessionId, userId }, 'Observer WebSocket connected');
    }
  );
}
