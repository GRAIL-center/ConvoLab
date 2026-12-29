import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth';
import { isNativeApp } from './authToken';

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
  // Inside the installed app, getAuth()'s default setup never settles in the
  // web view: the account was created but createUserWithEmailAndPassword did
  // not resolve, so "Create account" sat on "Please wait…" for good (iPhone
  // simulator, 29 Dec 2026). Firebase's setup for app wrappers is
  // initializeAuth with an explicit persistence. The website keeps getAuth().
  const auth = isNativeApp()
    ? initializeAuth(app, { persistence: indexedDBLocalPersistence })
    : getAuth(app);
  if (emulatorHost) {
    const url = emulatorHost.includes('://') ? emulatorHost : `http://${emulatorHost}`;
    connectAuthEmulator(auth, url, { disableWarnings: true });
  }
  return auth;
})();
