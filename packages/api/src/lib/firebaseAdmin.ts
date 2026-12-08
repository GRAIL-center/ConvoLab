import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const APP_NAME = 'convolab-firebase-auth';

/**
 * Firebase Admin uses Application Default Credentials by default. Locally this
 * can come from `gcloud auth application-default login` or
 * GOOGLE_APPLICATION_CREDENTIALS; deployed runtimes should use their attached
 * service account. The Auth emulator intentionally needs no production creds.
 */
export function getFirebaseAdminAuth() {
  const projectId =
    process.env.FIREBASE_AUTH_PROJECT_ID ||
    process.env.FIRESTORE_PROJECT_ID ||
    process.env.GCLOUD_PROJECT;
  if (!projectId) throw new Error('FIREBASE_AUTH_PROJECT_ID is required for Firebase Auth');

  const existing = getApps().find((app) => app.name === APP_NAME);
  if (existing) return getAuth(existing);

  const options = process.env.FIREBASE_AUTH_EMULATOR_HOST
    ? { projectId }
    : { projectId, credential: applicationDefault() };
  return getAuth(initializeApp(options, APP_NAME));
}

export async function verifyFirebaseIdToken(idToken: string) {
  return getFirebaseAdminAuth().verifyIdToken(idToken, true);
}
