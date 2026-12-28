import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  applyActionCode,
  browserLocalPersistence,
  checkActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type ActionCodeSettings,
  type Auth,
} from 'firebase/auth';
import { getFirebaseWebConfig, publicEnv } from '@/env/public';
import { createCodedAuthError, isFirebaseConfigured, type CodedAuthError } from './firebaseAuthConfig';
export { createCodedAuthError, isFirebaseConfigured, type CodedAuthError } from './firebaseAuthConfig';

export interface FirebaseSignInResult {
  idToken: string;
  email: string;
  firebaseUid: string;
  emailVerified: boolean;
  displayName?: string;
}

let authInstance: Auth | undefined;

export function getFirebaseAuth(): Auth {
  if (typeof window === 'undefined') {
    throw new Error('Firebase Authentication is only available in the browser.');
  }
  if (authInstance) return authInstance;

  const app =
    getApps().length > 0 ? getApp() : initializeApp(getFirebaseWebConfig());
  authInstance = getAuth(app);
  return authInstance;
}

async function getPersistentAuth(): Promise<Auth> {
  const auth = getFirebaseAuth();
  await setPersistence(auth, browserLocalPersistence);
  return auth;
}

function normalizeFirebaseAuthError(error: unknown, fallback: string): CodedAuthError {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String(error.code)
      : '';
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/user-not-found' ||
    code === 'auth/wrong-password' ||
    code === 'auth/invalid-email'
  ) {
    return createCodedAuthError('Invalid email or password.', code);
  }
  if (code === 'auth/user-disabled') {
    return createCodedAuthError('This account has been disabled.', code);
  }
  if (code === 'auth/email-already-in-use') {
    return createCodedAuthError('An account with this email address already exists.', code);
  }
  if (code === 'auth/weak-password') {
    return createCodedAuthError('Password must be at least 6 characters.', code);
  }
  if (code === 'auth/too-many-requests') {
    return createCodedAuthError(
      'Too many attempts. Please wait a few minutes before trying again.',
      code,
    );
  }
  if (code === 'auth/expired-action-code') {
    return createCodedAuthError('This verification or reset link has expired. Request a new one.', code);
  }
  if (code === 'auth/invalid-action-code') {
    return createCodedAuthError('This verification or reset link is invalid or has already been used.', code);
  }
  if (code === 'auth/popup-closed-by-user') {
    return createCodedAuthError('Google sign-in popup was closed before completing.', code);
  }
  const message = error instanceof Error ? error.message : fallback;
  return createCodedAuthError(message || fallback, code || undefined);
}

export async function firebaseSignIn(
  email: string,
  password: string,
): Promise<FirebaseSignInResult> {
  try {
    const auth = await getPersistentAuth();
    const credential = await signInWithEmailAndPassword(auth, email, password);
    await credential.user.reload().catch(() => {});
    return {
      idToken: await credential.user.getIdToken(true),
      email: credential.user.email || email,
      firebaseUid: credential.user.uid,
      emailVerified: credential.user.emailVerified,
      displayName: credential.user.displayName || undefined,
    };
  } catch (error) {
    throw normalizeFirebaseAuthError(
      error,
      'Failed to sign in with email and password.',
    );
  }
}

export async function firebaseSignInWithGoogle(): Promise<FirebaseSignInResult> {
  try {
    const auth = await getPersistentAuth();
    const provider = new GoogleAuthProvider();
    const credential = await signInWithPopup(auth, provider);
    return {
      idToken: await credential.user.getIdToken(true),
      email: credential.user.email || '',
      firebaseUid: credential.user.uid,
      emailVerified: credential.user.emailVerified,
      displayName: credential.user.displayName || undefined,
    };
  } catch (error) {
    throw normalizeFirebaseAuthError(error, 'Google sign-in failed.');
  }
}

export async function firebaseSignUp(
  email: string,
  password: string,
  displayName?: string,
): Promise<FirebaseSignInResult> {
  try {
    const auth = await getPersistentAuth();
    const credential = await createUserWithEmailAndPassword(
      auth,
      email,
      password,
    );
    if (displayName?.trim()) {
      await updateProfile(credential.user, {
        displayName: displayName.trim(),
      }).catch(() => {});
    }
    return {
      idToken: await credential.user.getIdToken(true),
      email: credential.user.email || email,
      firebaseUid: credential.user.uid,
      emailVerified: credential.user.emailVerified,
      displayName: displayName?.trim() || credential.user.displayName || undefined,
    };
  } catch (error) {
    throw normalizeFirebaseAuthError(error, 'Failed to create account.');
  }
}

export async function firebaseReauthenticateWithPassword(
  targetEmail: string,
  password: string,
): Promise<string> {
  const auth = await getPersistentAuth();
  const currentUser = auth.currentUser;

  if (
    currentUser &&
    currentUser.email &&
    currentUser.email.toLowerCase() === targetEmail.toLowerCase()
  ) {
    const cred = EmailAuthProvider.credential(targetEmail, password);
    try {
      const res = await reauthenticateWithCredential(currentUser, cred);
      return await res.user.getIdToken(true);
    } catch {
      const signInRes = await signInWithEmailAndPassword(
        auth,
        targetEmail,
        password,
      );
      return await signInRes.user.getIdToken(true);
    }
  }

  const signInRes = await signInWithEmailAndPassword(
    auth,
    targetEmail,
    password,
  );
  return await signInRes.user.getIdToken(true);
}

export async function firebaseReauthenticateWithGoogle(): Promise<string> {
  const auth = await getPersistentAuth();
  const provider = new GoogleAuthProvider();
  const currentUser = auth.currentUser;
  if (currentUser) {
    const res = await reauthenticateWithPopup(currentUser, provider);
    return await res.user.getIdToken(true);
  }
  const res = await signInWithPopup(auth, provider);
  return await res.user.getIdToken(true);
}

export async function firebaseGetFreshIdToken(
  forceReauth = false,
): Promise<string> {
  const auth = await getPersistentAuth();
  const currentUser = auth.currentUser;
  if (!forceReauth && currentUser) {
    try {
      const tokenResult = await currentUser.getIdTokenResult();
      const authTimeMs = tokenResult?.authTime
        ? Date.parse(tokenResult.authTime)
        : 0;
      if (
        Number.isFinite(authTimeMs) &&
        Date.now() - authTimeMs <= 4 * 60 * 1000
      ) {
        return await currentUser.getIdToken(true);
      }
    } catch {
      // fall through to popup reauth
    }
  }
  return firebaseReauthenticateWithGoogle();
}

function getWebAuthActionSettings(): ActionCodeSettings {
  const fallbackBase = publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    const host = window.location.hostname.toLowerCase();
    const isAuthorizedOrigin =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('wakeru.net') ||
      host.endsWith('firebaseapp.com') ||
      host.endsWith('web.app');
    const origin = isAuthorizedOrigin ? window.location.origin : fallbackBase;
    return {
      url: `${origin}/auth/action`,
      handleCodeInApp: false,
    };
  }
  return {
    url: `${fallbackBase}/auth/action`,
    handleCodeInApp: false,
  };
}

export async function firebaseSendPasswordReset(email: string): Promise<void> {
  try {
    const auth = await getPersistentAuth();
    const actionSettings = getWebAuthActionSettings();
    try {
      await sendPasswordResetEmail(auth, email, actionSettings);
    } catch (innerErr) {
      const code =
        innerErr && typeof innerErr === 'object' && 'code' in innerErr
          ? String(innerErr.code)
          : '';
      if (
        code === 'auth/unauthorized-continue-uri' ||
        code === 'auth/invalid-continue-uri'
      ) {
        await sendPasswordResetEmail(auth, email);
      } else {
        throw innerErr;
      }
    }
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : '';
    if (code === 'auth/user-not-found') {
      throw createCodedAuthError('No account found with this email address.', code);
    }
    throw normalizeFirebaseAuthError(
      error,
      'Failed to send password reset email.',
    );
  }
}

export async function firebaseVerifyEmailActionCode(oobCode: string): Promise<void> {
  try {
    const auth = await getPersistentAuth();
    await applyActionCode(auth, oobCode);
    if (auth.currentUser) {
      await auth.currentUser.reload().catch(() => {});
    }
  } catch (error) {
    throw normalizeFirebaseAuthError(
      error,
      'Failed to verify email address.',
    );
  }
}

export async function firebaseVerifyPasswordResetCode(oobCode: string): Promise<string> {
  try {
    const auth = await getPersistentAuth();
    return await verifyPasswordResetCode(auth, oobCode);
  } catch (error) {
    throw normalizeFirebaseAuthError(
      error,
      'This password reset link is invalid or has expired.',
    );
  }
}

export async function firebaseConfirmPasswordReset(
  oobCode: string,
  newPassword: string,
): Promise<void> {
  try {
    const auth = await getPersistentAuth();
    await confirmPasswordReset(auth, oobCode, newPassword);
  } catch (error) {
    throw normalizeFirebaseAuthError(
      error,
      'Failed to reset password.',
    );
  }
}

export async function firebaseApplyRecoverEmailCode(oobCode: string): Promise<string | undefined> {
  try {
    const auth = await getPersistentAuth();
    const info = await checkActionCode(auth, oobCode);
    await applyActionCode(auth, oobCode);
    return info.data.email || undefined;
  } catch (error) {
    throw normalizeFirebaseAuthError(
      error,
      'Failed to recover email address.',
    );
  }
}

export async function firebaseSendVerificationEmailCurrent(): Promise<void> {
  const auth = await getPersistentAuth();
  if (auth.currentUser) {
    const actionSettings = getWebAuthActionSettings();
    try {
      await sendEmailVerification(auth.currentUser, actionSettings);
    } catch (innerErr) {
      const code =
        innerErr && typeof innerErr === 'object' && 'code' in innerErr
          ? String(innerErr.code)
          : '';
      if (
        code === 'auth/unauthorized-continue-uri' ||
        code === 'auth/invalid-continue-uri'
      ) {
        await sendEmailVerification(auth.currentUser);
      } else {
        throw innerErr;
      }
    }
  } else {
    throw new Error('No active signed-in Firebase user.');
  }
}

export async function firebaseReloadCurrentUser(): Promise<void> {
  if (!isFirebaseConfigured()) return;
  const auth = getFirebaseAuth();
  if (auth.currentUser) {
    await auth.currentUser.reload();
  }
}

export async function firebaseSignOut(): Promise<void> {
  if (!isFirebaseConfigured()) return;
  await signOut(getFirebaseAuth());
}
