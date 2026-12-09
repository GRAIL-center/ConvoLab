# API Package

Fastify backend with tRPC, WebSocket, and Google OAuth.

## Stack

- Fastify 5 - Server
- tRPC 11 - Type-safe API
- @fastify/oauth2 - Google OAuth
- @fastify/secure-session - Encrypted cookies
- Anthropic SDK - AI streaming
- ws - WebSocket

## Structure

```
src/
├── server.ts       # Entry point
├── plugins/        # Fastify plugins (session, oauth)
├── routes/         # HTTP routes (auth callbacks)
├── trpc/           # tRPC setup
│   ├── context.ts
│   ├── procedures.ts
│   └── routers/
├── websockets/     # WebSocket handlers
└── lib/            # Utilities (quota, tokens)
```

## Running

**Docker (recommended):**
```bash
docker compose up
docker compose logs -f api
```

**Local:**
```bash
pnpm install
gcloud auth application-default login
pnpm -F @workspace/api dev
```

API: http://localhost:3000

## Environment

```env
FIRESTORE_PROJECT_ID=your-firebase-project-id
GOOGLE_CLOUD_PROJECT=your-firebase-project-id
GOOGLE_CLOUD_LOCATION=us-central1
PORT=3000
HOST=0.0.0.0
NODE_ENV=development
FRONTEND_URL=http://localhost:5173

# Session
SESSION_KEY=<64-char-hex>  # openssl rand -hex 32

# Firebase Auth Admin SDK (optional if it matches FIRESTORE_PROJECT_ID)
FIREBASE_AUTH_PROJECT_ID=your-firebase-auth-project-id
# Local ADC: gcloud auth application-default login
# Deployed runtimes: attach a service account with Firebase Auth verification access.

# Google OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://localhost:3000/api/auth/google/callback

# AI
ANTHROPIC_API_KEY=sk-ant-...
# Optional: fallback for Google AI Studio instead of Vertex AI
GOOGLE_AI_API_KEY=
```

For local Firestore access, the Google Cloud SDK must have Application Default
Credentials. The same credentials are used for Vertex AI when
`GOOGLE_CLOUD_PROJECT` is set:

```bash
gcloud auth application-default login
```

The Firebase Admin SDK verifies email/password ID tokens using Application
Default Credentials. It uses `FIREBASE_AUTH_PROJECT_ID`, falling back to
`FIRESTORE_PROJECT_ID`. Local Auth emulator mode sets
`FIREBASE_AUTH_EMULATOR_HOST` and does not use production Auth credentials.

Docker Compose mounts local gcloud credentials into the API container.

## Endpoints

### Health
```
GET /health → { status: "ok" }
```

### Auth
```
GET  /api/auth/google          → Redirect to Google
GET  /api/auth/google/callback → Handle OAuth callback
POST /api/auth/logout          → Clear session
GET  /api/auth/me              → Current user
```

### tRPC
```
/trpc/* → tRPC procedures
```

### WebSocket
```
ws://localhost:3000/ws/conversation/:sessionId
```

## Development

**Add package:**
```bash
pnpm -F @workspace/api add <package>
```

**View logs:**
```bash
docker compose logs -f api
```

## Implementation

See `docs/plans/` for phase-by-phase implementation guides.
