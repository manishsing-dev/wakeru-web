import { publicEnv } from '@/env/public';

export interface CodedAuthError extends Error {
  code?: string;
}

/** Shared configuration and error helpers must remain independent of the Firebase SDK. */
export function createCodedAuthError(message: string, code?: string): CodedAuthError {
  const err = new Error(message) as CodedAuthError;
  if (code) err.code = code;
  return err;
}

export function isFirebaseConfigured(): boolean {
  return Boolean(
    publicEnv.NEXT_PUBLIC_FIREBASE_API_KEY &&
      publicEnv.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
      publicEnv.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
      publicEnv.NEXT_PUBLIC_FIREBASE_APP_ID,
  );
}
