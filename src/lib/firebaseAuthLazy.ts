import { isFirebaseConfigured } from './firebaseAuthConfig';

export { createCodedAuthError, isFirebaseConfigured } from './firebaseAuthConfig';

type FirebaseAuthModule = typeof import('./firebaseAuth');
let pendingSdk: Promise<FirebaseAuthModule> | undefined;

/** This is the only SDK entry for the shared AuthProvider. A failed chunk can be retried. */
function loadFirebaseAuth(): Promise<FirebaseAuthModule> {
  if (!pendingSdk) {
    pendingSdk = import('./firebaseAuth').catch(error => {
      pendingSdk = undefined;
      throw error;
    });
  }
  return pendingSdk;
}

/** Explicit login/register routes can warm the code chunk, not sign in or initialize a session. */
export function prepareFirebaseAuth(): void {
  if (isFirebaseConfigured()) void loadFirebaseAuth().catch(() => {});
}

export async function firebaseSignIn(...args: Parameters<FirebaseAuthModule['firebaseSignIn']>) {
  return (await loadFirebaseAuth()).firebaseSignIn(...args);
}
export async function firebaseSignInWithGoogle() {
  return (await loadFirebaseAuth()).firebaseSignInWithGoogle();
}
export async function firebaseSignUp(...args: Parameters<FirebaseAuthModule['firebaseSignUp']>) {
  return (await loadFirebaseAuth()).firebaseSignUp(...args);
}
export async function firebaseSignOut() {
  if (!isFirebaseConfigured()) return;
  return (await loadFirebaseAuth()).firebaseSignOut();
}
export async function firebaseGetFreshIdToken(...args: Parameters<FirebaseAuthModule['firebaseGetFreshIdToken']>) {
  return (await loadFirebaseAuth()).firebaseGetFreshIdToken(...args);
}
export async function firebaseReauthenticateWithGoogle() {
  return (await loadFirebaseAuth()).firebaseReauthenticateWithGoogle();
}
export async function firebaseReauthenticateWithPassword(...args: Parameters<FirebaseAuthModule['firebaseReauthenticateWithPassword']>) {
  return (await loadFirebaseAuth()).firebaseReauthenticateWithPassword(...args);
}
export async function firebaseReloadCurrentUser() {
  if (!isFirebaseConfigured()) return;
  return (await loadFirebaseAuth()).firebaseReloadCurrentUser();
}
export async function firebaseSendPasswordReset(...args: Parameters<FirebaseAuthModule['firebaseSendPasswordReset']>) {
  return (await loadFirebaseAuth()).firebaseSendPasswordReset(...args);
}
export async function firebaseSendVerificationEmailCurrent() {
  return (await loadFirebaseAuth()).firebaseSendVerificationEmailCurrent();
}
