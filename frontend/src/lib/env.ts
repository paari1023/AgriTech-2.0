/**
 * Public Firebase web configuration.
 *
 * These values are designed to be shipped to browsers. They are not secrets.
 * Never add service-account credentials, Supabase keys, or database URLs here.
 */
const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() ?? '';
const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ?? '';
const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ?? '';
const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() ?? '';
const messagingSenderId = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() ?? '';
const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() ?? '';

export const firebaseConfig = {
  apiKey,
  authDomain,
  projectId,
  storageBucket,
  messagingSenderId,
  appId,
} as const;

export const isFirebaseConfigured = Boolean(apiKey && authDomain && projectId && appId);

export const sessionCookieNames = ['agri_session', '__Host-agri_session'] as const;
