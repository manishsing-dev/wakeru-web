export interface CodedAuthError extends Error {
  code?: string;
}

/** Shared configuration and error helpers must remain independent of the Firebase SDK. */
export function createCodedAuthError(message: string, code?: string): CodedAuthError {
  const err = new Error(message) as CodedAuthError;
  if (code) err.code = code;
  return err;
}

// This is only a synchronous presence check, never an identity or authorization check.
// Full public-env and Firebase config validation still runs in the lazy SDK module.
// Keep the shared provider from importing the schema validator on anonymous landing pages.
export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  );
}
