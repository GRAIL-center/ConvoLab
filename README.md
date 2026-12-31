# ConvoLab

**ConvoLab** is an AI-powered platform for practicing conversations. Developed by the [GRAIL Center](https://github.com/GRAIL-center), it allows users to engage in realistic dialogue simulations while receiving real-time coaching feedback.

## New to the team? Start here

1. **Try it.** Open [convolab.us](https://convolab.us), pick a partner and have a short conversation, so you know what the product does before you read its code.
2. **Run it locally.** Follow [Quick Start](#quick-start) below. Local development uses an emulator, so nothing you do reaches the live site or its data.
3. **See who is doing what.** The [project board](https://github.com/orgs/GRAIL-center/projects/1) is the one place that shows it. Columns: Backlog, Ready for dev, In progress, Done.
4. **Claim before you code.** Pick an issue from Ready for dev, assign yourself, move the card to In progress, and open a draft PR on your first push. The steps are in [CONTRIBUTING.md](./CONTRIBUTING.md#before-you-start-claim-it-on-the-board). If you code with an AI assistant, it reads the same steps from `CLAUDE.md` or `AGENTS.md`.
5. **Know the two rules that protect the study.** Code under `packages/api` runs the live site that study participants use, so say so in your PR. Nobody deploys except through Hanna.

Useful background: [docs/study-changelog.md](./docs/study-changelog.md) (every change that affects what participants see), [docs/bugs.md](./docs/bugs.md) (the bug log), and [docs/phase2-app-roadmap.md](./docs/phase2-app-roadmap.md) (the phone app).

## What is ConvoLab?

Many social skills—like having difficult conversations across political divides—are hard to practice in real life. ConvoLab creates a safe space to rehearse these interactions with AI.

The platform runs **three AI roles simultaneously**:

1. **Conversation Partner** – Plays the other person in your scenario (e.g., a MAGA-aligned relative, a progressive colleague, a friend who has not paid back a loan)
2. **Coach** – Observes the conversation and provides supportive guidance after each of your messages
3. **LAPP Scorer** – Rates each of your turns on four communication skills (Listen, Acknowledge, Pivot, Perspective) plus conversational tone, shown live as a radar chart

Think of it like a flight simulator for communication skills.

## Who is it for?

ConvoLab was designed with researchers and practitioners in mind:

- **Social scientists** studying communication, conflict resolution, or interpersonal dynamics
- **Trainers and educators** teaching negotiation, counseling, or difficult conversations

ConvoLab is also built as a **public good**. Our hope is to make this platform freely available to anyone who wants to become a better communicator. The overarching goal is to improve societal dialogue and reduce affective polarization—helping people engage more constructively across difference.

### Built for Research

ConvoLab includes features specifically designed for research contexts:

- **Custom scenarios** – Define your own conversation setups (roles, contexts, goals)
- **Observation mode** – Researchers can watch sessions in real time
- **QR code access** – Easily onboard study participants
- **LAPP skill scoring** – Real-time per-exchange scores on Listen, Acknowledge, Pivot, Perspective
- **Session data & telemetry** – Collect interaction data and conversation lifecycle events for analysis
- **Token quotas** – Control usage per participant
- **Feedback collection** – In-app 5-star ratings with admin view
- **Admin dashboard** – Manage users, scenarios, and access

## How It Works

ConvoLab started with **cross-partisan political conversations**: practicing how to talk with someone who holds opposing political views. That is still the subject of the research study. The public site also offers **everyday difficult conversations**, such as a roommate who skips chores, a boss who keeps adding work, or a friend who keeps canceling. For these, a short "Before you start" step asks what the situation is and what a good outcome would be, and the coach uses the answers.

When you start a practice session:

1. You pick a **scenario**—a specific person and political context to practice with
2. The AI partner takes on that role and responds the way a real person might
3. You converse naturally via text
4. The **coach watches in real time**. From your second message on, it comments on each message as soon as you send it, while the partner is still replying: noticing when you're getting defensive, missing a chance to connect, or doing something well. You can also ask the coach a private question mid-conversation (the "coach aside")
5. Your **LAPP score** updates live, showing how your communication skills develop across the conversation

The partner and coach see different views of the conversation by design. The partner sees only its own dialogue. The coach sees the conversation so far, with every line labelled by speaker (including its own earlier notes), so it can tell who raised what and never credits you with something the partner said.

The partner can look things up on the web when you raise a recent event (at most two searches per reply); when it does, the reply is written in a second step from what it found, so it sounds like a person rather than a news report. The partner runs on Anthropic's Claude; the coach and the live scorer run on Google's Gemini (via Vertex AI). Model choices are configurable per scenario, with an emergency fallback model if the partner's provider fails.

## Quick Start

Docker local development uses the Firestore emulator by default, so it does not write to production Firestore.

```bash
cp .env.example .env   # add ANTHROPIC_API_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
docker compose up --build
```

Then open http://localhost:5173. The API auto-seeds an empty emulator with sample scenarios, and emulator data persists locally in `.firestore-emulator-data/`. If scenarios are missing, manually seed the emulator:

```bash
docker compose exec api sh -c "cd packages/database && pnpm seed"
```

Notes:
- The api container talks to `firestore-emulator:8080` for local data. `~/.config/gcloud` is still mounted for Google/Vertex flows when configured.
- Source is bind-mounted for hot reload, but changes in `packages/database` need `docker compose restart api`.
- After pulling new changes, use `docker compose up --build -V` to rebuild and reset volumes.
- [Task](https://taskfile.dev) (`brew install go-task/tap/go-task`) wraps common commands: `task --list`.

<details>
<summary>Google OAuth setup</summary>

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create/select a project
2. Navigate to **APIs & Services > Credentials**, click **Create Credentials > OAuth client ID**
3. If prompted, configure the OAuth consent screen first (External user type; add your email to test users)
4. Select **Web application** and configure:
   - **Authorized JavaScript origins:** `http://localhost:5173`
   - **Authorized redirect URIs:** `http://localhost:5173/api/auth/google/callback`
5. Copy the Client ID and Client Secret into `.env`

</details>

### Authentication

ConvoLab combines guest access with sign-in by Google or by email. Visitors to the public site can start practicing as a guest (protected by reCAPTCHA) or sign in to keep their conversations. Researchers can generate invite links (or QR codes) to onboard participants without manual account setup. Guests start as anonymous users and can link an account later without losing session data. The phone app signs in with a token alongside the website's cookie, as specified in [docs/plans/18-native-sign-in.md](./docs/plans/18-native-sign-in.md); the code is merged and is being tested on real phones.

## Technical Details

<details>
<summary>Click to expand for developers</summary>

### Architecture

See [conversation-coach-architecture.md](./conversation-coach-architecture.md) for details.

**Stack:**
- **Backend:** Fastify 5 + tRPC 11 + WebSocket
- **Database:** Cloud Firestore, accessed through a Prisma-shaped compatibility shim in `packages/database` (call sites still read like Prisma)
- **Frontend:** Vite 7 + React 19 + TanStack Query 5
- **Landing:** Astro 5
- **Auth:** Google OAuth + invitation links
- **Monitoring:** Sentry error tracking (in the code; active only where `SENTRY_DSN` is set)
- **Hosting:** Firebase / Cloud Run; Cloud Functions in `functions/`
- **Monorepo:** pnpm workspaces
- **Linting:** Biome

### Project Structure

```
packages/
├── database/    # Firestore client + Prisma-shaped shim + shared types
├── api/         # Fastify server (tRPC + WebSocket)
├── app/         # React SPA
└── landing/     # Astro pages
functions/       # Firebase Cloud Functions (plain JS, outside the workspace)
docs/
└── plans/       # Implementation phases
```

### Where to look

- **App UI:** `packages/app/src`. Public pages live in `src/pages` (`PracticeLanding`, `PilotLanding`, `Study`, `Conversation`); admin screens live in `src/pages/admin` and `src/pages/research`.
- **API procedures:** `packages/api/src/trpc/routers`. `publicProcedure` is open, `protectedProcedure` requires a signed-in user, and `staffProcedure` / `adminProcedure` check the role on the server.
- **Who can open a conversation:** `packages/api/src/ws/handler.ts` allows the socket only when `session.userId` matches the cookie or bearer user. A React route is not authorization; hiding `/admin` in the client does not protect the data.
- **How queries run:** `packages/database/index.ts` turns Prisma-shaped `where` objects into Firestore filters. User text is a value in those filters, not a query string. There is no SQL database.
- **Survey webhook:** `functions/index.js` accepts Qualtrics posts only when the `x-webhook-secret` header matches `QUALTRICS_WEBHOOK_SECRET`.

### Testing

Tests run against an in-memory `FakeFirestore` double—never against a real Firestore project:

```bash
pnpm -F @workspace/api test
```

CI runs the `vitest.safe` and `vitest.atomic` configs only.

</details>

## Current Status (December 2026)

- **Live at [convolab.us](https://convolab.us).** A public practice site with 14 AI partners: six for political conversations (from an uncle at the holiday table to a contrarian coworker) and eight for everyday ones (a loan, chores, a group project, a teenager's phone, a boss's workload). Start as a guest or sign in, and practice with the coach beside you. The site explains the LAPP method, the team, and how conversations are stored.
- **Research pilot (Phase 1).** A randomized pilot comparing practice with and without the coach, run through Qualtrics and Prolific at `/pilot` and `/study`. Laptop and desktop only. IRB-approved. The study flow is live on the site and is being tested end to end; the pre-analysis plan is being finalised before recruitment opens. Every change that touches it is recorded in [docs/study-changelog.md](./docs/study-changelog.md).
- **Phone app (in testing).** ConvoLab is packaged as an iPhone and Android app with Capacitor. The iPhone app is on TestFlight and the Android app is with a first group of testers. Still open before the stores: sign-in tested on real phones, Sign in with Apple, and the store listings (see [docs/phase2-app-roadmap.md](./docs/phase2-app-roadmap.md)). Voice conversations are being explored for later.

## Implementation Status

### Done
- [x] Full-stack foundation (Docker, tRPC, Google OAuth, local Firestore emulator)
- [x] Firestore migration (Prisma-shaped shim, fake-Firestore test suite)
- [x] Multi-provider LLM streaming (Anthropic, Google via WebSocket, with fallback)
- [x] Partner web search: model-decided, capped at two searches per reply, replies rewritten in the persona's voice, every search logged
- [x] Invitation system (magic links with token quotas)
- [x] Public practice site with guest access (reCAPTCHA) and per-guest token quota
- [x] Conversation practice (partner + coach, custom scenarios)
- [x] Everyday-conversation partners with a "Before you start" setup step
- [x] Email sign-in alongside Google
- [x] iPhone and Android test builds (Capacitor)
- [x] Coach that starts on send and sees the labelled conversation so far
- [x] LAPP real-time skill scoring panel (Listen, Acknowledge, Pivot, Perspective)
- [x] Coach aside (private Q&A with coach mid-conversation)
- [x] Research study flow (Qualtrics entry and exit, randomized coaching arm, partner-opens variant, model snapshot per session, one conversation per participant, transcript export)
- [x] Persona prompts versioned as text files, applied to the database automatically on deploy
- [x] In-app feedback collection (5-star rating + admin view)
- [x] Research tools (QR codes, live observation, notes, admin UI, telemetry)
- [x] Sentry error monitoring (code in place)

### Roadmap
- [ ] Phone app: sign-in tested on real phones, Sign in with Apple, store listings and review, native feel, payments (see [the roadmap](./docs/phase2-app-roadmap.md))
- [ ] Voice conversations
- [ ] Prompt management and opacity (researcher-configurable prompts)
- [ ] Firestore-native data layer (retire the Prisma shim)

## Contributing

Use AI assistants freely. Rapid prototyping > perfect code. Multiple experimental implementations are welcome.

- [CONTRIBUTING.md](./CONTRIBUTING.md) - Dev workflow
- [docs/plans/](./docs/plans/) - Implementation phases
