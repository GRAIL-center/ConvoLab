# App Package

React 19 frontend application for the Conversation Coach platform.

## Overview

This is the main user-facing application built with:
- **React 19**: Modern concurrent features for smooth AI streaming
- **Vite 7**: Fast build tool and dev server
- **TanStack Query 5**: Server state management
- **tRPC 11**: Type-safe API client
- **React Router 7**: Client-side routing
- **Tailwind CSS**: Utility-first styling

## Project Structure

```
packages/app/src/
├── main.tsx           # React entry point
├── App.tsx            # Root component
├── trpc.ts            # tRPC client setup
├── components/        # React components (TODO)
│   ├── ConversationView.tsx
│   ├── MessageList.tsx
│   ├── ScenarioSelector.tsx
│   └── ...
├── pages/             # Route components (TODO)
│   ├── Home.tsx
│   ├── Conversation.tsx
│   └── ...
├── hooks/             # Custom React hooks (TODO)
│   ├── useConversationWebSocket.ts
│   └── useAuth.ts
└── contexts/          # React contexts (TODO)
    └── AuthContext.tsx
```

## Running the App

### In Docker (Recommended)

```bash
# Start all services
docker compose up

# View app logs
docker compose logs -f app

# Restart after code changes
docker compose restart app
```

The app runs on **http://localhost:5173**

### Locally

```bash
# Install dependencies (from root)
pnpm install

# Start dev server
pnpm -F @workspace/app dev
```

Hot module replacement (HMR) is enabled - changes appear instantly!

## Environment Variables

Only variables prefixed with `VITE_` reach the browser. Vite bakes them into the
bundle at build time, so never put a secret in one, and rebuild (or restart the
dev server) after changing one.

### `VITE_API_URL` and `VITE_PUBLIC_URL`

| Variable | What it sets | Example |
|----------|--------------|---------|
| `VITE_API_URL` | Origin for API, sign-in and WebSocket calls | `https://convolab.us` |
| `VITE_PUBLIC_URL` | Origin for links people share (invites, QR codes) | `https://convolab.us` |

**Leave both unset on the web**, including local dev and Docker. Paths then stay
relative to the page and go through the Vite proxy in dev, or the same Cloud Run
service in production. Setting `VITE_API_URL=http://localhost:3000` locally
bypasses the proxy and breaks sign-in.

**Set both for the Capacitor build**, whose page origin is `capacitor://localhost`:

```bash
VITE_API_URL=https://convolab.us VITE_PUBLIC_URL=https://convolab.us \
  pnpm -F @workspace/app build
```

Don't read `import.meta.env.VITE_API_URL` directly. Build every URL with the
helpers in `src/lib/apiUrl.ts`:

```typescript
import { apiUrl, publicUrl, wsUrl } from '../lib/apiUrl';

fetch(apiUrl('/api/setup/status'));
new WebSocket(wsUrl(`/ws/conversation/${id}`));
const inviteLink = publicUrl(`/invite/${token}`);
```

### Firebase email/password authentication

Copy `packages/app/.env.example` to `packages/app/.env.local` and set the web
app values from Firebase Console. These `VITE_` values are public client config,
not service-account credentials. Never put a service-account JSON key in this
file. Restart Vite after changing them.

Enable **Email/Password** in Firebase Console → Authentication → Sign-in method.
Add the app domain (including `localhost` for local browser testing) to the
Firebase Auth authorized domains. New accounts must verify their email before
ConvoLab creates a user/session. Password-reset and verification links use the
Firebase action handler and return to `/login`.

Google sign-in remains the existing ConvoLab OAuth flow; the Firebase web config
does not replace its system-browser native flow.

For the Auth emulator, `pnpm dev:emulator` connects the app to port `9099` and
the API Admin SDK to the same emulator. Verification/reset emails are captured
by the emulator and can be opened from its UI or logs at `http://localhost:4000`.
The emulator uses a local demo config if web config values are absent, so it
does not need production Auth credentials. The normal dev command uses Firebase
Auth production and requires the web config plus backend Application Default
Credentials.

For a physical device, override the browser-facing emulator address with the
computer's LAN address (the API-side emulator address remains loopback):

```bash
VITE_FIREBASE_AUTH_EMULATOR_HOST=http://YOUR_COMPUTER_LAN_IP:9099 pnpm dev:emulator
```

Pointing `VITE_API_URL` at a different origin also needs API-side support: the
CORS allowlist (`FRONTEND_URL`), the `sameSite: 'lax'` session cookie and the
post-login redirect all assume a single origin.

## Development

### Using tRPC

tRPC provides type-safe API calls with zero boilerplate:

```typescript
import { trpc } from '~/trpc';

function ScenarioList() {
  // Fully typed query with automatic caching
  const { data: scenarios, isLoading, error } = trpc.scenarios.list.useQuery();

  if (isLoading) return <div>Loading...</div>;
  if (error) return <div>Error: {error.message}</div>;

  return (
    <div>
      {scenarios?.map((scenario) => (
        <div key={scenario.id}>
          {scenario.name}
          {/* TypeScript knows all fields! */}
        </div>
      ))}
    </div>
  );
}
```

No manual type definitions needed - types flow from the API automatically!

### Creating Components

```typescript
// src/components/ScenarioCard.tsx
import type { Scenario } from '@workspace/database';

interface ScenarioCardProps {
  scenario: Scenario;
  onSelect: (id: number) => void;
}

export function ScenarioCard({ scenario, onSelect }: ScenarioCardProps) {
  return (
    <div
      className="rounded-lg border p-4 hover:bg-gray-50 cursor-pointer"
      onClick={() => onSelect(scenario.id)}
    >
      <h3 className="text-lg font-semibold">{scenario.name}</h3>
      <p className="text-gray-600">{scenario.description}</p>
    </div>
  );
}
```

### WebSocket Connection (TODO)

For real-time AI streaming:

```typescript
// src/hooks/useConversationWebSocket.ts
import { useEffect, useState } from 'react';

export function useConversationWebSocket(sessionId: number) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [partnerStream, setPartnerStream] = useState('');
  const [coachStream, setCoachStream] = useState('');

  useEffect(() => {
    const ws = new WebSocket(`ws://localhost:3000/ws/conversation/${sessionId}`);

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'partner') {
        setPartnerStream((prev) => prev + data.content);
      } else if (data.type === 'coach') {
        setCoachStream((prev) => prev + data.content);
      }
    };

    return () => ws.close();
  }, [sessionId]);

  const sendMessage = (content: string) => {
    ws.send(JSON.stringify({ content }));
  };

  return { messages, partnerStream, coachStream, sendMessage };
}
```

### Routing (TODO)

```typescript
// src/App.tsx
import { BrowserRouter, Routes, Route } from 'react-router-dom';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/scenarios" element={<ScenarioList />} />
        <Route path="/conversation/:sessionId" element={<ConversationView />} />
      </Routes>
    </BrowserRouter>
  );
}
```

### Styling with Tailwind

This project uses Tailwind CSS. Common patterns:

```tsx
// Layout
<div className="container mx-auto px-4 py-8">

// Cards
<div className="rounded-lg border bg-white p-6 shadow-sm">

// Buttons
<button className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">

// Forms
<input
  className="rounded-md border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
/>
```

## Installing Packages

```bash
# From root
pnpm -F @workspace/app add <package>

# In Docker
docker compose exec app pnpm -F @workspace/app add <package>
docker compose restart app
```

## Building for Production

```bash
# Build optimized bundle
pnpm -F @workspace/app build

# Preview production build
pnpm -F @workspace/app preview
```

Output goes to `dist/` directory.

## Key Features to Implement (TODO)

### 1. Authentication Flow

- Login page
- Session management
- Protected routes
- Auth context

### 2. Scenario Selection

- Browse available scenarios
- View scenario details
- Start new conversation

### 3. Conversation View

- Real-time message streaming
- Dual AI display (partner + coach)
- Message input
- Session controls (end conversation)

### 4. Session History

- View past conversations
- Replay conversations
- Export transcripts

### 5. User Profile

- View/edit profile
- Change password (email auth)
- Manage settings

## The iPhone and Android App (Capacitor)

The installed app (#236) wraps this same React app with
[Capacitor](https://capacitorjs.com). The web build is bundled inside the app
rather than loaded from convolab.us, and it talks to the API at convolab.us.

- **App ID:** `edu.harvard.ethics.convolab` (in `capacitor.config.ts`). It is
  permanent once a build is uploaded to either store, so do not change it after
  that. Suggested by HUIT to mirror Harvard's host naming.
- **Native projects:** `ios/` (Xcode, Swift Package Manager, no CocoaPods) and
  `android/` (Android Studio, Gradle). Both are committed. The web build copied
  into them (`ios/App/App/public`, `android/app/src/main/assets/public`) is not.
- **Icons and splash screens:** generated from `assets/` (made from
  `public/convolab-logo.svg`). After changing a file there, run
  `pnpm -F @workspace/app app:assets`.

### You need

- A Mac with **Xcode** (for iOS) and/or **Android Studio** (for Android), both free.
- Node and pnpm as for the website.

### Build and run

```bash
# From the repo root, after pnpm install
pnpm -F @workspace/database generate && pnpm -F @workspace/database build   # after every pull
pnpm -F @workspace/app app:build     # web build for the app + copy into ios/ and android/
pnpm -F @workspace/app app:ios       # opens Xcode: pick an iPhone simulator, press Run
pnpm -F @workspace/app app:android   # opens Android Studio: pick an emulator, press Run
```

Always build with `app:build`, never plain `pnpm build`: it sets `VITE_NATIVE=1`
(token sign-in instead of cookies) and `VITE_API_URL=https://convolab.us`. To
point a test build at another server, set `VITE_API_URL` before running it.

Two things a store or test build needs that `app:build` does not do for you
(both found on the Android 1.0 (3) build, 31 Dec 2026):

- **Rebuild the shared database package after every pull** (the first line
  above). Otherwise `app:build` compiles against the files from before the pull
  and can fail.
- **Email sign-in needs the Firebase web config at build time.** Put the four
  `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`
  and `VITE_FIREBASE_APP_ID` values in `packages/app/.env.local` (not committed;
  names in `.env.example`; values from Firebase Console > Project settings >
  General > the Web app, or `firebase apps:sdkconfig WEB`). Without them the
  build works but offers Google sign-in only. See #373. The website build gets
  the same values from `cloudbuild.yaml` at deploy time.

`app:build` also rewrites `android/capacitor.settings.gradle`, whose paths
follow the installed Capacitor version; commit that change when it appears.

### What works yet

The app opens on the landing page. Requests to the server need #238 (the
server must accept the app's origin), sign-in needs #237, and the guest
"I'm not a robot" check needs #243. The pilot pages (`/pilot`, `/study`) are
not part of the app.

## Type Safety

React 19 + TypeScript + tRPC provides end-to-end type safety:

```typescript
// Backend defines the API
export const scenariosRouter = router({
  get: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return prisma.scenario.findUnique({ where: { id: input.id } });
    }),
});

// Frontend gets automatic types!
const { data } = trpc.scenarios.get.useQuery({ id: 1 });
//    ^? Scenario | null (TypeScript knows!)
```

Refactor the backend, frontend types update automatically!

## Performance Tips

### Code Splitting

Vite automatically splits code by route:

```typescript
import { lazy } from 'react';

const ConversationView = lazy(() => import('./pages/ConversationView'));
```

### React Query Caching

TanStack Query caches API responses automatically:

```typescript
// First call fetches from server
const { data } = trpc.scenarios.list.useQuery();

// Second call (within 5 minutes) uses cache
const { data } = trpc.scenarios.list.useQuery(); // Instant!
```

### Optimistic Updates

Update UI before server responds:

```typescript
const utils = trpc.useUtils();

const mutation = trpc.sessions.create.useMutation({
  onMutate: async (newSession) => {
    // Optimistically update cache
    utils.sessions.list.setData(undefined, (old) => [...old, newSession]);
  },
});
```

## Troubleshooting

### "Module not found" errors

Clear Vite cache:

```bash
rm -rf node_modules/.vite
docker compose restart app
```

### Changes not appearing

Check Vite dev server is running:

```bash
docker compose logs app
```

Restart if needed:

```bash
docker compose restart app
```

### Type errors after API changes

Regenerate Prisma client:

```bash
pnpm -F @workspace/database generate
docker compose restart app
```

### WebSocket connection failed

Ensure API server is running:

```bash
curl http://localhost:3000/health
```

## Testing (TODO)

```bash
# Run tests
pnpm -F @workspace/app test

# In Docker
docker compose exec app pnpm test
```

## Resources

- [React 19 Docs](https://react.dev/)
- [Vite Documentation](https://vite.dev/)
- [TanStack Query](https://tanstack.com/query/latest)
- [tRPC React](https://trpc.io/docs/client/react)
- [React Router](https://reactrouter.com/)
- [Tailwind CSS](https://tailwindcss.com/)

## UI/UX Considerations

### Conversation Design

- Show partner and coach responses side-by-side
- Stream text character-by-character for natural feel
- Indicate when AI is "thinking"
- Allow users to pause/resume conversation

### Accessibility

- Use semantic HTML
- Add ARIA labels for screen readers
- Ensure keyboard navigation works
- Maintain good color contrast

### Mobile Responsiveness

Tailwind makes responsive design easy:

```tsx
<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
  {/* Stacks on mobile, 2 columns on tablet, 3 on desktop */}
</div>
```

## Experiment & Iterate!

Don't be afraid to try different approaches:
- Multiple implementations of the same feature
- Different state management patterns
- Various UI layouts

**Disposable prototypes are valuable** - build quickly, learn, and iterate!

See [conversation-coach-architecture.md](../../conversation-coach-architecture.md) for overall system design.
