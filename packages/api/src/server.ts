import './load-env.js';
import * as Sentry from '@sentry/node';

// Sentry must be initialized before anything else
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV ?? 'development',
    tracesSampleRate: 0.2, // capture 20% of transactions for performance monitoring
    // Credentials ride in these headers (the native app's bearer token, and
    // the websocket subprotocol list that carries it); never ship them to
    // Sentry. The default request-data integration attaches all headers.
    beforeSend(event) {
      const headers = event.request?.headers;
      if (headers) {
        for (const name of Object.keys(headers)) {
          const lower = name.toLowerCase();
          if (lower === 'authorization' || lower === 'sec-websocket-protocol') {
            headers[name] = '[redacted]';
          }
        }
      }
      return event;
    },
  });
}

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import { type FastifyTRPCPluginOptions, fastifyTRPCPlugin } from '@trpc/server/adapters/fastify';
import { isDatabaseEmpty, reconcileReferenceData, seedTestData } from '@workspace/database';
import Fastify from 'fastify';
import { selectWsProtocol } from './auth/resolveUser.js';
import { db as prisma } from './db/firestoreHelpers.js';
import { canonicalRedirectTarget } from './lib/canonicalHost.js';
import { corsOrigins } from './lib/corsOrigins.js';
import { serializeRequestForLog } from './lib/requestLogSerializer.js';
import { SECURITY_HEADERS } from './lib/securityHeaders.js';
import {
  getAIProviderSummary,
  getFirestoreTargetSummary,
  logStartupDiagnostics,
  runStartupChecks,
} from './lib/startup-checks.js';
import { runStartupSeedingOnce } from './lib/startupSeeding.js';
import oauthPlugin from './plugins/oauth.js';
import sessionPlugin from './plugins/session.js';
import authRoutes from './routes/auth.js';
import firebaseAuthRoutes from './routes/firebaseAuth.js';
import nativeAuthRoutes from './routes/nativeAuth.js';
import { createContext } from './trpc/context.js';
import { type AppRouter, appRouter } from './trpc/router.js';
import { registerWebSocketHandler } from './ws/handler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = process.env.NODE_ENV !== 'production';

const fastify = Fastify({
  logger: {
    level: isDev ? 'debug' : 'info',
    // No address in the request line (#357): see requestLogSerializer.ts.
    serializers: { req: serializeRequestForLog },
  },
});

fastify.addHook('onRequest', async (_request, reply) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    reply.header(name, value);
  }
});

if (process.env.SENTRY_DSN) {
  Sentry.setupFastifyErrorHandler(fastify);
}

// Run startup diagnostics (will exit if critical config missing)
logStartupDiagnostics(fastify.log);
fastify.log.info(`AI providers available: ${getAIProviderSummary()}`);
fastify.log.info(`Firestore target: ${getFirestoreTargetSummary()}`);

// Serve the app on one hostname only. www.convolab.us is mapped to this same
// service, and two live website origins would split the session cookie and
// fall outside the CORS allowlist below, so the www form is redirected here
// rather than served. Registered before every other route so it applies to
// static files, tRPC and the WebSocket upgrade alike.
fastify.addHook('onRequest', async (request, reply) => {
  const target = canonicalRedirectTarget(
    request.headers.host,
    request.url,
    process.env.FRONTEND_URL
  );
  if (target) {
    // 301: the canonical host is not expected to change, and a permanent
    // redirect stops the browser re-asking on every subsequent request.
    return reply.redirect(target, 301);
  }
});

// Register plugins
// The website's origin plus the installed app's two local origins (#238).
await fastify.register(cors, {
  origin: corsOrigins(process.env.FRONTEND_URL),
  credentials: true,
});

await fastify.register(websocket, {
  // Native app sockets offer ['convolab.v1', 'bearer.<token>'] (plan 18,
  // step 3). See selectWsProtocol for why; the website never offers
  // protocols and is untouched by this option.
  options: { handleProtocols: selectWsProtocol },
});

// WebSocket routes for real-time streaming
await registerWebSocketHandler(fastify);

// Session and OAuth (must be registered before routes that need auth)
if (process.env.SESSION_KEY) {
  await fastify.register(sessionPlugin);
  await fastify.register(oauthPlugin);
  await fastify.register(authRoutes);
  await fastify.register(firebaseAuthRoutes);
  await fastify.register(nativeAuthRoutes);

  // tRPC (requires session for context)
  await fastify.register(fastifyTRPCPlugin, {
    prefix: '/trpc',
    trpcOptions: {
      router: appRouter,
      createContext,
      onError({ path, error }) {
        fastify.log.error({ path, error: error.message }, 'tRPC error');
      },
    } satisfies FastifyTRPCPluginOptions<AppRouter>['trpcOptions'],
  });
} else if (isDev) {
  fastify.log.warn('SESSION_KEY not set - auth disabled for development');
}

// Health check
fastify.get('/health', async () => {
  return { status: 'healthy', timestamp: new Date().toISOString() };
});

// Setup status endpoint (dev-only, doesn't require auth)
// This is a plain REST endpoint so it works even when tRPC isn't registered
if (isDev) {
  fastify.get('/api/setup/status', async () => {
    const checks = runStartupChecks();

    // Load quickstart content
    let quickstartContent: string | null = null;
    const possiblePaths = [
      '/app/QUICKSTART.md', // Docker container path (most common)
      path.resolve(__dirname, '../../QUICKSTART.md'),
      path.resolve(__dirname, '../../../QUICKSTART.md'),
      path.resolve(__dirname, '../../../../QUICKSTART.md'),
    ];
    for (const p of possiblePaths) {
      try {
        const fs = await import('node:fs');
        if (fs.existsSync(p)) {
          quickstartContent = fs.readFileSync(p, 'utf-8');
          break;
        }
      } catch {
        // Continue to next path
      }
    }

    const googleOAuth = {
      clientId: !!process.env.GOOGLE_CLIENT_ID,
      clientSecret: !!process.env.GOOGLE_CLIENT_SECRET,
      callbackUrl: !!process.env.GOOGLE_CALLBACK_URL,
    };

    const aiKeys = {
      anthropic: !!process.env.ANTHROPIC_API_KEY,
      openai: !!process.env.OPENAI_API_KEY,
      googleAi: !!process.env.GOOGLE_CLOUD_PROJECT || !!process.env.GOOGLE_AI_API_KEY,
    };

    const hasAnyAiKey = Object.values(aiKeys).some(Boolean);
    const hasGoogleOAuth = googleOAuth.clientId && googleOAuth.clientSecret;

    return {
      complete: checks.canStart && hasGoogleOAuth && hasAnyAiKey,
      checks: {
        googleOAuth,
        aiKeys,
        sessionKey: !!process.env.SESSION_KEY,
        firestoreProjectId: !!process.env.FIRESTORE_PROJECT_ID,
      },
      missing: {
        googleOAuth: !hasGoogleOAuth,
        aiKey: !hasAnyAiKey,
        sessionKey: !process.env.SESSION_KEY,
      },
      errors: checks.errors,
      warnings: checks.warnings,
      quickstartContent,
    };
  });
}

// Serve static files in production (SPA with fallback to index.html)
if (!isDev) {
  const publicDir = path.join(__dirname, 'public');
  await fastify.register(fastifyStatic, {
    root: publicDir,
    prefix: '/',
    // The Docker build writes a .gz next to every text asset; serve it when
    // the client accepts gzip. The main JS bundle is ~690 KB raw and ~180 KB
    // gzipped, and nothing was compressed before (measured 15 Oct).
    preCompressed: true,
    // The plugin's own Cache-Control (default max-age=0) would override
    // setHeaders; disable it so the values below are what actually ships.
    cacheControl: false,
    setHeaders(res, filePath) {
      // Vite content-hashes everything under /assets, so those files never
      // change at their URL: cache them for a year. Everything else
      // (index.html above all) must revalidate on every load, or a deploy
      // leaves returning visitors on a stale bundle.
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('cache-control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('cache-control', 'no-cache');
      }
    },
  });

  // SPA fallback: serve index.html for non-API routes
  fastify.setNotFoundHandler(async (request, reply) => {
    const url = request.url;
    // Return JSON 404 for API routes, not index.html
    if (url.startsWith('/api') || url.startsWith('/trpc') || url.startsWith('/ws')) {
      reply.code(404);
      return { error: 'Not Found' };
    }
    return reply.sendFile('index.html');
  });
}

const start = async () => {
  try {
    // Reconcile reference data (quota presets, scenarios and their prompts)
    // on every start, so a deploy carries prompt changes. Writes only what
    // changed; never deletes; never fails startup. Waits a few seconds before
    // listening, then lets a slow run finish in the background. Test data is
    // still dev-only and empty-database-only. SEED_REFERENCE_ON_START=false
    // turns it off. See lib/startupSeeding.ts.
    await runStartupSeedingOnce({
      prisma,
      log: fastify.log,
      isDev,
      isDatabaseEmpty,
      reconcileReferenceData,
      seedTestData,
    });

    const port = parseInt(process.env.PORT || '3000', 10);
    const host = process.env.HOST || '0.0.0.0';

    await fastify.listen({ port, host });
    fastify.log.info(`API server listening on http://${host}:${port}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
