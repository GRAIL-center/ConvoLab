import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';

const emulatorHost = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST?.trim();
const projectId =
  import.meta.env.VITE_FIREBASE_AUTH_PROJECT_ID ||
  import.meta.env.VITE_FIREBASE_PROJECT_ID ||
  (emulatorHost ? 'convolab-dev' : undefined);
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || (emulatorHost ? 'demo-api-key' : undefined),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || (emulatorHost ? 'localhost' : undefined),
  projectId,
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    (emulatorHost ? '1:123456789012:web:convolab-local' : undefined),
};

export const firebaseAuthConfigured = Object.values(config).every(
  (value) => typeof value === 'string' && value.length > 0
);

export const firebaseAuth = (() => {
  if (!firebaseAuthConfigured) return null;

  const name = 'convolab-email-auth';
  const app = getApps().some((candidate) => candidate.name === name)
    ? getApp(name)
    : initializeApp(config, name);
  const auth = getAuth(app);
  if (emulatorHost) {
    const url = emulatorHost.includes('://') ? emulatorHost : `http://${emulatorHost}`;
    connectAuthEmulator(auth, url, { disableWarnings: true });
  }
  return auth;
})();
