'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { IUser, UserActiveMode } from '@/types/user.types';
import { authApi } from '@/api/auth';
import { usersApi } from '@/api/users';
import {
  apiClient,
  APIError,
  getRegionCode,
  setLogoutInFlight,
  setRegionCode as setClientRegionCode,
  subscribeSessionExpired,
  type RegionCode,
} from '@/api/client';
import {
  createCodedAuthError,
  firebaseGetFreshIdToken,
  firebaseReauthenticateWithGoogle,
  firebaseReauthenticateWithPassword,
  firebaseReloadCurrentUser,
  firebaseSendPasswordReset,
  firebaseSendVerificationEmailCurrent,
  firebaseSignIn,
  firebaseSignInWithGoogle,
  firebaseSignOut,
  firebaseSignUp,
  isFirebaseConfigured,
} from '@/lib/firebaseAuthLazy';
import { normalizeApiError } from '@/lib/error';
import {
  clearPersistedActiveMode,
  readPersistedActiveMode,
  resolveStartupActiveMode,
  writePersistedActiveMode,
} from '@/lib/roleHelpers';
import { clearClientSessionData } from '@/lib/sessionCleanup';
import { useThemeStore, cancelThemePreferenceSync, type ThemeMode } from '@/stores/theme.store';
import { setActiveQueryRegion, setActiveQueryScope } from '@/lib/queryScope';
import { useRegionStore } from '@/stores/region.store';
import { useWishlistStore } from '@/stores/wishlist.store';
import {
  DEFAULT_STARTUP_TIMEOUTS,
  MANUAL_RETRY_TIMEOUTS,
  resolveStartupSession,
  type StartupFailedStep,
  type StartupPhase,
} from './startupSession';

export interface PendingTwoFactorState {
  token: string;
  email?: string;
  method?: string;
}

export interface TwoFactorVerifyOutcome {
  user?: IUser;
  usedBackupCode?: boolean;
  backupCodesRemaining?: number;
}

export interface RegisterStepResult {
  user?: IUser;
  requiresVerification?: boolean;
  requires2FA?: boolean;
  pending2faToken?: string;
  email?: string;
}

interface VendorContextData extends Record<string, unknown> {
  name?: string;
  email?: string;
  status?: string;
}

interface AuthContextValue {
  user: IUser | null;
  vendor: VendorContextData | null;
  hasVendorAccount: boolean;
  role: string | null;
  regionCode: RegionCode;
  pending2fa: PendingTwoFactorState | null;
  isAuthenticated: boolean;
  isInitialized: boolean;
  loading: boolean;
  isRetrying: boolean;
  startupPhase: StartupPhase;
  startupErrorStep: StartupFailedStep | null;
  error: string | null;
  setUser: (user: IUser | null) => void;
  clearError: () => void;
  login: (email: string, password?: string) => Promise<LoginStepResult | void>;
  loginWithGoogle: () => Promise<LoginStepResult | void>;
  registerWithGoogle: () => Promise<LoginStepResult | void>;
  verifyTwoFactor: (
    pending2faToken: string,
    code: string,
    isBackupCode?: boolean,
  ) => Promise<TwoFactorVerifyOutcome | void>;
  cancelPendingTwoFactor: () => void;
  register: (
    email: string,
    password: string,
    name: string,
    phone?: string,
  ) => Promise<RegisterStepResult | void>;
  forgotPassword: (email: string) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
    options?: { signOutOtherDevices?: boolean },
  ) => Promise<void>;
  setPassword: (
    password: string,
    options?: { signOutOtherDevices?: boolean; forceReauth?: boolean },
  ) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshUser: () => Promise<void>;
  beginSessionRecovery: () => void;
  updateProfile: (data: Partial<IUser>) => Promise<IUser | null>;
  switchActiveMode: (mode: UserActiveMode) => Promise<IUser | null>;
  setUpiId: (upiId: string) => Promise<IUser | null>;
  verifyUpi: () => Promise<boolean>;
  resendVerificationEmail: (email?: string) => Promise<void>;
  reloadFirebaseUser: () => Promise<void>;
  reauthenticateForSensitiveAction: (password?: string) => Promise<string>;
  switchToVendorSession: (phone?: string) => Promise<void>;
  setRegionCode: (region: RegionCode) => Promise<void>;
  switchRole: (newRole: 'user' | 'admin' | 'business') => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const PENDING_REG_KEY = 'wakeru_pending_registration';
const PENDING_REG_TTL_MS = 24 * 60 * 60 * 1000;

interface PendingRegistrationProfile {
  email: string;
  displayName?: string;
  phoneNumber?: string;
  savedAt: number;
}

function savePendingRegistration(profile: {
  email: string;
  displayName?: string;
  phoneNumber?: string;
}): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PendingRegistrationProfile = {
      email: profile.email.trim().toLowerCase(),
      displayName: profile.displayName?.trim() || undefined,
      phoneNumber: profile.phoneNumber?.trim() || undefined,
      savedAt: Date.now(),
    };
    window.sessionStorage.setItem(PENDING_REG_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage restriction
  }
}

function readPendingRegistration(email?: string): PendingRegistrationProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_REG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingRegistrationProfile>;
    if (
      typeof parsed.email !== 'string' ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > PENDING_REG_TTL_MS
    ) {
      window.sessionStorage.removeItem(PENDING_REG_KEY);
      return null;
    }
    if (email && parsed.email.toLowerCase() !== email.trim().toLowerCase()) {
      return null;
    }
    return parsed as PendingRegistrationProfile;
  } catch {
    return null;
  }
}

function clearPendingRegistration(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_REG_KEY);
  } catch {
    // Ignore storage restriction
  }
}

function getErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return '';
}

export interface LoginStepResult {
  user?: IUser;
  requires2FA?: boolean;
  pending2faToken?: string;
}

function hydrateUserMode(user: IUser): IUser {
  const persisted = readPersistedActiveMode();
  const resolved = resolveStartupActiveMode(user, persisted);
  if (resolved !== user.activeMode) {
    return { ...user, activeMode: resolved };
  }
  return user;
}

function normalizeBackendUser(value: unknown, firebaseUid?: string): IUser {
  if (!isRecord(value)) {
    throw new Error('Authentication response did not contain a backend user.');
  }

  const backendId =
    typeof value._id === 'string' && value._id
      ? value._id
      : typeof value.id === 'string' && value.id
        ? value.id
        : typeof value.userId === 'string' && value.userId
          ? value.userId
          : typeof value.mongoUserId === 'string' && value.mongoUserId
            ? value.mongoUserId
            : undefined;
  if (!backendId || typeof value.email !== 'string') {
    throw new Error(
      'Authentication response did not contain a valid backend user identity.',
    );
  }

  const displayName =
    typeof value.displayName === 'string'
      ? value.displayName
      : typeof value.name === 'string'
        ? value.name
        : value.email;
  const role =
    value.role === 'premium' ||
    value.role === 'business' ||
    value.role === 'admin'
      ? value.role
      : 'user';
  const returnedFirebaseUid =
    typeof value.firebaseUid === 'string' ? value.firebaseUid : firebaseUid;

  const baseUser: IUser = {
    ...(value as unknown as Partial<IUser>),
    _id: backendId,
    id: typeof value.id === 'string' ? value.id : undefined,
    displayName,
    email: value.email,
    role,
    ...(returnedFirebaseUid ? { firebaseUid: returnedFirebaseUid } : {}),
  } as IUser;

  return hydrateUserMode(baseUser);
}

function getPayload(response: unknown): Record<string, unknown> {
  if (!isRecord(response)) return {};
  return isRecord(response.data) ? response.data : response;
}

function normalizeVendor(value: unknown): VendorContextData | null {
  if (!isRecord(value)) return null;
  return {
    ...value,
    name: typeof value.name === 'string' ? value.name : undefined,
    email: typeof value.email === 'string' ? value.email : undefined,
    status: typeof value.status === 'string' ? value.status : undefined,
  };
}

function syncPreferencesFromBackend(
  userId: string,
  shouldApply: () => boolean,
) {
  void usersApi
    .getPreferences()
    .then((res) => {
      if (!shouldApply()) return;
      const payload = getPayload(res);
      const prefs = isRecord(payload.preferences) ? payload.preferences : payload;
      const appearance = isRecord(prefs.appearance) ? prefs.appearance : undefined;
      const themeMode =
        prefs.theme === 'light' ||
        prefs.theme === 'dark' ||
        prefs.theme === 'system'
          ? (prefs.theme as ThemeMode)
          : undefined;
      useThemeStore
        .getState()
        .hydrateFromBackend(appearance, themeMode, { userId });
      useRegionStore.getState().syncFromPreferences({
        currency:
          typeof prefs.defaultCurrency === 'string'
            ? prefs.defaultCurrency
            : typeof prefs.currency === 'string'
              ? prefs.currency
              : undefined,
        language: typeof prefs.language === 'string' ? prefs.language : undefined,
        timezone: typeof prefs.timezone === 'string' ? prefs.timezone : undefined,
        regionCode:
          typeof prefs.regionCode === 'string' ? prefs.regionCode : undefined,
      });
    })
    .catch(() => {
      // Keep local preferences when offline or unauthenticated
    });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const authEpochRef = useRef(0);
  const lastUserIdRef = useRef<string | null>(null);
  const startupControllerRef = useRef<AbortController | null>(null);
  const retryPromiseRef = useRef<Promise<void> | null>(null);
  const [user, setUserState] = useState<IUser | null>(null);
  const [vendor, setVendor] = useState<VendorContextData | null>(null);
  const [hasVendorAccount, setHasVendorAccount] = useState(false);
  const [regionCode, setRegionState] = useState<RegionCode>(() =>
    getRegionCode(),
  );
  const [loading, setLoading] = useState(true);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const [startupPhase, setStartupPhase] =
    useState<StartupPhase>('checking_session');
  const [startupErrorStep, setStartupErrorStep] =
    useState<StartupFailedStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingFirebaseUid, setPendingFirebaseUid] = useState<
    string | undefined
  >();
  const [pending2fa, setPending2fa] = useState<PendingTwoFactorState | null>(
    null,
  );

  const setUser = useCallback((nextUser: IUser | null) => {
    setUserState(nextUser);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const teardownLocalSession = useCallback(() => {
    authEpochRef.current += 1;
    lastUserIdRef.current = null;
    setActiveQueryScope(null);
    setUserState(null);
    setVendor(null);
    setHasVendorAccount(false);
    setPendingFirebaseUid(undefined);
    setPending2fa(null);
    cancelThemePreferenceSync();
    useThemeStore.getState().resetAccountPatternState();
    useWishlistStore.getState().clearFavorites();
    clearClientSessionData();
    clearPendingRegistration();
    void queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  // A refresh infrastructure failure is not an explicit logout. Hide private
  // account data, fence in-flight responses and let the user sign in again,
  // without revoking server sessions or deleting an unsent receipt draft.
  const beginSessionRecovery = useCallback(() => {
    startupControllerRef.current?.abort();
    authEpochRef.current += 1;
    setActiveQueryScope(null);
    setUserState(null);
    setVendor(null);
    setHasVendorAccount(false);
    setPendingFirebaseUid(undefined);
    setPending2fa(null);
    cancelThemePreferenceSync();
    void queryClient.cancelQueries();
    queryClient.clear();
    setError(null);
    setStartupErrorStep(null);
    setStartupPhase('reauthentication_required');
    setLoading(false);
    setIsInitialized(true);
    setIsRetrying(false);
  }, [queryClient]);

  const applyAuthenticatedPayload = useCallback(
    (payload: Record<string, unknown>, firebaseUid?: string) => {
      const resolvedUser = normalizeBackendUser(payload.user, firebaseUid);
      if (lastUserIdRef.current && lastUserIdRef.current !== resolvedUser._id) {
        cancelThemePreferenceSync();
        useThemeStore.getState().resetAccountPatternState();
        useWishlistStore.getState().clearFavorites();
        clearClientSessionData();
        void queryClient.cancelQueries();
        queryClient.clear();
      }
      lastUserIdRef.current = resolvedUser._id;
      setActiveQueryScope(
        resolvedUser._id,
        typeof payload.regionCode === 'string' ? payload.regionCode : getRegionCode(),
      );
      setUserState(resolvedUser);
      setVendor(normalizeVendor(payload.vendor));
      setHasVendorAccount(Boolean(payload.hasVendorAccount || payload.vendor));
      const userThemeMode =
        resolvedUser.preferences?.theme === 'light' ||
        resolvedUser.preferences?.theme === 'dark' ||
        resolvedUser.preferences?.theme === 'system'
          ? (resolvedUser.preferences.theme as ThemeMode)
          : undefined;
      useThemeStore
        .getState()
        .hydrateFromBackend(
          resolvedUser.preferences?.appearance,
          userThemeMode,
          { userId: resolvedUser._id },
        );
      if (resolvedUser.preferences) {
        useRegionStore.getState().syncFromPreferences({
          currency: resolvedUser.preferences.defaultCurrency,
          language: resolvedUser.preferences.language,
          timezone: resolvedUser.preferences.timezone,
          regionCode:
            typeof payload.regionCode === 'string'
              ? payload.regionCode
              : undefined,
        });
      }
      if (typeof payload.regionCode === 'string') {
        const code = payload.regionCode.toUpperCase();
        if (code === 'IN' || code === 'US' || code === 'EU' || code === 'SEA') {
          setRegionState(code);
        }
      }
      const capturedEpoch = authEpochRef.current;
      const capturedUserId = resolvedUser._id;
      setError(null);
      setStartupErrorStep(null);
      setStartupPhase('ready');
      if (!resolvedUser.preferences) {
        syncPreferencesFromBackend(
          capturedUserId,
          () =>
            authEpochRef.current === capturedEpoch &&
            lastUserIdRef.current === capturedUserId,
        );
      }
      return resolvedUser;
    },
    [queryClient],
  );

  const runStartupCheck = useCallback(
    async (
      mode: 'initial' | 'retry',
      isActive: () => boolean = () => true,
    ) => {
      startupControllerRef.current?.abort();
      const controller = new AbortController();
      startupControllerRef.current = controller;

      const startEpoch = authEpochRef.current;
      const isCurrent = () =>
        isActive() &&
        !controller.signal.aborted &&
        startEpoch === authEpochRef.current;

      try {
        const outcome = await resolveStartupSession({
          loadProfile: async (signal) =>
            getPayload(await authApi.getProfile({ signal })),
          probeReadiness: (signal) => authApi.checkReadiness({ signal }),
          onPhaseChange: (phase) => {
            if (isCurrent()) {
              setStartupPhase(phase);
            }
          },
          signal: controller.signal,
          timeouts:
            mode === 'retry' ? MANUAL_RETRY_TIMEOUTS : DEFAULT_STARTUP_TIMEOUTS,
        });

        if (!isCurrent() || outcome.kind === 'aborted') {
          return;
        }

        if (outcome.kind === 'authenticated') {
          if (!outcome.payload.user) {
            teardownLocalSession();
            setStartupErrorStep(null);
            setStartupPhase('unauthenticated');
            return;
          }
          applyAuthenticatedPayload(outcome.payload);
          return;
        }

        if (outcome.kind === 'unauthenticated') {
          teardownLocalSession();
          setStartupErrorStep(null);
          setStartupPhase('unauthenticated');
          return;
        }

        if (outcome.kind === 'reauthentication_required') {
          beginSessionRecovery();
          return;
        }

        setStartupPhase('error');
        setStartupErrorStep(outcome.failedStep);
        setError(outcome.message);
      } catch (authError) {
        if (!isCurrent()) return;
        if (authError instanceof APIError && (authError.status === 401 || authError.status === 403)) {
          teardownLocalSession();
          setStartupErrorStep(null);
          setStartupPhase('unauthenticated');
          return;
        }
        setStartupPhase('error');
        setStartupErrorStep('session');
        setError(
          authError instanceof Error
            ? authError.message
            : 'Unable to load the current session.',
        );
      } finally {
        const wasCurrentController = startupControllerRef.current === controller;
        if (wasCurrentController) {
          startupControllerRef.current = null;
        }
        if (isActive() && !controller.signal.aborted && wasCurrentController) {
          setLoading(false);
          setIsInitialized(true);
        }
      }
    },
    [applyAuthenticatedPayload, beginSessionRecovery, teardownLocalSession],
  );

  useEffect(() => {
    return subscribeSessionExpired(() => {
      startupControllerRef.current?.abort();
      teardownLocalSession();
      setStartupErrorStep(null);
      setStartupPhase('unauthenticated');
      setLoading(false);
      setIsInitialized(true);
      void authApi.logout().catch(() => {});
    });
  }, [teardownLocalSession]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() =>
      runStartupCheck('initial', () => !cancelled),
    );
    return () => {
      cancelled = true;
      startupControllerRef.current?.abort();
    };
  }, [runStartupCheck]);

  // The backend session supplies the authoritative user identifier and aliases.
  // Do not infer identity or permissions from an unrelated cached Firebase account.

  const completeFirebaseLogin = async (
    idToken: string,
    firebaseUid: string,
    fallbackProfile?: {
      email?: string;
      displayName?: string;
      phoneNumber?: string;
    },
  ): Promise<LoginStepResult> => {
    let response: Awaited<ReturnType<typeof authApi.login>>;
    try {
      response = await authApi.login(idToken);
    } catch (loginError) {
      if (!(loginError instanceof APIError) || loginError.status !== 404) {
        throw loginError;
      }

      const pending = readPendingRegistration(fallbackProfile?.email);
      const emailLocalPart = fallbackProfile?.email?.split('@')[0]?.trim();
      const displayName =
        fallbackProfile?.displayName?.trim() ||
        pending?.displayName?.trim() ||
        emailLocalPart ||
        'Traveler';
      const phoneNumber =
        fallbackProfile?.phoneNumber?.trim() || pending?.phoneNumber?.trim();

      response = await authApi.register(idToken, {
        displayName,
        ...(phoneNumber ? { phoneNumber } : {}),
      });
    }

    const payload = getPayload(response);
    clearPendingRegistration();
    if (payload.requires2FA && typeof payload.pending2faToken === 'string') {
      setPendingFirebaseUid(firebaseUid);
      setPending2fa({
        token: payload.pending2faToken,
        email:
          typeof payload.email === 'string'
            ? payload.email
            : fallbackProfile?.email,
        method:
          typeof payload.method === 'string'
            ? payload.method
            : 'totp',
      });
      return {
        requires2FA: true,
        pending2faToken: payload.pending2faToken,
      };
    }
    const resolvedUser = applyAuthenticatedPayload(payload, firebaseUid);
    return {
      user: resolvedUser ?? undefined,
      requires2FA: false,
    };
  };

  const registerGoogleAccount = async (
    firebaseResult: Awaited<ReturnType<typeof firebaseSignInWithGoogle>>,
  ) => {
    const displayName =
      firebaseResult.displayName?.trim() ||
      firebaseResult.email.split('@')[0] ||
      'Google user';
    await authApi.register(firebaseResult.idToken, {
      displayName,
    });
    return completeFirebaseLogin(
      firebaseResult.idToken,
      firebaseResult.firebaseUid,
      {
        email: firebaseResult.email,
        displayName,
      },
    );
  };

  const sendVerificationBestEffort = async (email: string): Promise<void> => {
    try {
      await authApi.sendVerificationEmail(email);
    } catch {
      await firebaseSendVerificationEmailCurrent();
    }
  };

  const login = async (
    email: string,
    password?: string,
  ): Promise<LoginStepResult | void> => {
    if (!email || !password) {
      throw new Error('Email and password are required to sign in.');
    }

    const trimmedEmail = email.trim();
    setLoading(true);
    setError(null);
    try {
      let firebaseResult: Awaited<ReturnType<typeof firebaseSignIn>> | null = null;
      let travelerRejected = false;
      if (isFirebaseConfigured()) {
        try {
          firebaseResult = await firebaseSignIn(trimmedEmail, password);
        } catch (firebaseError) {
          const code = getErrorCode(firebaseError);
          const isCredentialMiss =
            code === 'auth/invalid-credential' ||
            code === 'auth/user-not-found' ||
            code === 'auth/wrong-password';
          if (!isCredentialMiss) {
            throw firebaseError;
          }
          travelerRejected = true;
        }
      }

      if (!firebaseResult) {
        try {
          const vendorResponse = await apiClient.post<unknown>('/auth/login', {
            email: trimmedEmail,
            password,
          });
          applyAuthenticatedPayload(getPayload(vendorResponse));
          return;
        } catch (vendorErr) {
          if (vendorErr instanceof APIError && travelerRejected &&
              (vendorErr.status >= 500 || vendorErr.status === 0 || vendorErr.status === 408)) {
            throw createCodedAuthError(
              'The traveler email or password is incorrect. Vendor sign-in could not be checked. Please try again.',
              'TRAVELER_CREDENTIALS_REJECTED',
            );
          }
          if (vendorErr instanceof APIError && (vendorErr.status === 401 || vendorErr.status === 404)) {
            throw createCodedAuthError(
              'Invalid email or password.',
              'auth/invalid-credential',
            );
          }
          throw vendorErr;
        }
      }

      if (!firebaseResult.emailVerified) {
        await sendVerificationBestEffort(trimmedEmail).catch(() => {});
        await firebaseSignOut().catch(() => {});
        throw createCodedAuthError(
          'Please verify your email address before logging in. A verification link has been sent to your inbox.',
          'EMAIL_NOT_VERIFIED',
        );
      }

      return await completeFirebaseLogin(
        firebaseResult.idToken,
        firebaseResult.firebaseUid,
        {
          email: firebaseResult.email || trimmedEmail,
          displayName: firebaseResult.displayName,
        },
      );
    } catch (err) {
      const normalized = normalizeApiError(err);
      setError(normalized.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const loginWithGoogle = async (): Promise<LoginStepResult | void> => {
    setLoading(true);
    setError(null);
    try {
      const firebaseResult = await firebaseSignInWithGoogle();
      try {
        return await completeFirebaseLogin(
          firebaseResult.idToken,
          firebaseResult.firebaseUid,
          {
            email: firebaseResult.email,
            displayName: firebaseResult.displayName,
          },
        );
      } catch (loginError) {
        if (!(loginError instanceof APIError) || loginError.status !== 404) {
          throw loginError;
        }
        return await registerGoogleAccount(firebaseResult);
      }
    } catch (err) {
      const normalized = normalizeApiError(err);
      setError(normalized.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const registerWithGoogle = async (): Promise<LoginStepResult | void> => {
    setLoading(true);
    setError(null);
    try {
      const firebaseResult = await firebaseSignInWithGoogle();
      return await registerGoogleAccount(firebaseResult);
    } catch (err) {
      const normalized = normalizeApiError(err);
      setError(normalized.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const cancelPendingTwoFactor = useCallback(() => {
    setPending2fa(null);
    setPendingFirebaseUid(undefined);
  }, []);

  const verifyTwoFactor = async (
    pending2faToken: string,
    code: string,
    isBackupCode = false,
  ): Promise<TwoFactorVerifyOutcome | void> => {
    setLoading(true);
    setError(null);
    try {
      const response = await authApi.verify2FALogin({
        pending2faToken,
        code: code.trim(),
        isBackupCode,
      });
      const payload = getPayload(response);
      const resolvedUser = applyAuthenticatedPayload(payload, pendingFirebaseUid);
      setPendingFirebaseUid(undefined);
      setPending2fa(null);
      return {
        user: resolvedUser ?? undefined,
        usedBackupCode: Boolean(payload.usedBackupCode),
        backupCodesRemaining:
          typeof payload.backupCodesRemaining === 'number'
            ? payload.backupCodesRemaining
            : undefined,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '2FA verification failed.';
      setError(msg);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const register = async (
    email: string,
    password: string,
    name: string,
    phone?: string,
  ): Promise<RegisterStepResult | void> => {
    const normalizedEmail = email.trim().toLowerCase();
    const displayName = name.trim();
    const phoneNumber = phone?.trim() || undefined;

    setLoading(true);
    setError(null);
    try {
      savePendingRegistration({
        email: normalizedEmail,
        displayName,
        phoneNumber,
      });

      try {
        await firebaseSignUp(normalizedEmail, password, displayName);
        await sendVerificationBestEffort(normalizedEmail);
        await firebaseSignOut().catch(() => {});
        return {
          requiresVerification: true,
          email: normalizedEmail,
        };
      } catch (signUpErr) {
        if (getErrorCode(signUpErr) !== 'auth/email-already-in-use') {
          throw signUpErr;
        }

        // Recover unfinished registration when the caller proves ownership with the matching password
        let existingFirebase: Awaited<ReturnType<typeof firebaseSignIn>>;
        try {
          existingFirebase = await firebaseSignIn(normalizedEmail, password);
        } catch {
          throw createCodedAuthError(
            'An account with this email address already exists. Please log in or reset your password.',
            'auth/email-already-in-use',
          );
        }

        if (!existingFirebase.emailVerified) {
          await sendVerificationBestEffort(normalizedEmail);
          await firebaseSignOut().catch(() => {});
          return {
            requiresVerification: true,
            email: normalizedEmail,
          };
        }

        const loginOutcome = await completeFirebaseLogin(
          existingFirebase.idToken,
          existingFirebase.firebaseUid,
          {
            email: normalizedEmail,
            displayName,
            phoneNumber,
          },
        );
        return {
          user: loginOutcome.user,
          requires2FA: loginOutcome.requires2FA,
          pending2faToken: loginOutcome.pending2faToken,
          email: normalizedEmail,
        };
      }
    } catch (err) {
      const normalized = normalizeApiError(err);
      setError(normalized.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const forgotPassword = async (email: string) => {
    const trimmedEmail = email.trim();
    setLoading(true);
    setError(null);
    try {
      try {
        await authApi.forgotPassword(trimmedEmail);
      } catch (apiErr) {
        if (!isFirebaseConfigured()) {
          throw apiErr;
        }
        await firebaseSendPasswordReset(trimmedEmail);
      }
    } catch (err) {
      const normalized = normalizeApiError(err);
      setError(normalized.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const changePassword = async (
    currentPassword: string,
    newPassword: string,
    options?: { signOutOtherDevices?: boolean },
  ) => {
    setLoading(true);
    setError(null);
    try {
      const targetEmail = user?.email;
      if (!targetEmail) {
        throw new Error('No email address found for your account.');
      }
      if (currentPassword === newPassword) {
        throw new Error(
          'New password must be different from your current password.',
        );
      }
      const idToken = await firebaseReauthenticateWithPassword(
        targetEmail,
        currentPassword,
      );
      const response = await authApi.changePassword({
        idToken,
        newPassword,
        signOutOtherDevices: options?.signOutOtherDevices !== false,
      });
      if (!response.success || !response.data?.user) {
        throw new Error(response.message || 'Failed to update password.');
      }
      setUserState(
        hydrateUserMode({ ...response.data.user, hasPassword: true }),
      );
      await firebaseReloadCurrentUser().catch(() => {});
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to change password.';
      setError(msg);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const setPassword = async (
    password: string,
    options?: { signOutOtherDevices?: boolean; forceReauth?: boolean },
  ) => {
    setLoading(true);
    setError(null);
    try {
      const idToken = await firebaseGetFreshIdToken(
        Boolean(options?.forceReauth),
      );
      const response = await authApi.setPassword({
        idToken,
        newPassword: password,
        signOutOtherDevices: options?.signOutOtherDevices !== false,
      });
      if (!response.success || !response.data?.user) {
        throw new Error(response.message || 'Failed to set password.');
      }
      setUserState(
        hydrateUserMode({ ...response.data.user, hasPassword: true }),
      );
      await firebaseReloadCurrentUser().catch(() => {});
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to set password.';
      setError(msg);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const reauthenticateForSensitiveAction = async (password?: string) => {
    const targetEmail = user?.email;
    if (password && password.trim()) {
      if (!targetEmail) {
        throw new Error('No email address found for your account.');
      }
      return firebaseReauthenticateWithPassword(targetEmail, password);
    }
    return firebaseReauthenticateWithGoogle();
  };

  const logout = async () => {
    let logoutError: unknown;
    setLogoutInFlight(true);
    teardownLocalSession();
    try {
      try {
        await authApi.logout();
      } catch (caughtError) {
        logoutError = caughtError;
      }
      clearPersistedActiveMode();
      if (isFirebaseConfigured()) {
        try {
          await firebaseSignOut();
        } catch (caughtError) {
          logoutError ||= caughtError;
        }
      }
    } finally {
      teardownLocalSession();
      setLogoutInFlight(false);
    }
    if (logoutError) throw logoutError;
  };

  const logoutAll = async () => {
    setLogoutInFlight(true);
    teardownLocalSession();
    try {
      await Promise.allSettled([authApi.logoutAll(), firebaseSignOut()]);
    } finally {
      teardownLocalSession();
      setLogoutInFlight(false);
    }
  };

  const refreshUser = useCallback(async () => {
    if (retryPromiseRef.current) {
      return retryPromiseRef.current;
    }
    setIsRetrying(true);
    setError(null);
    setStartupErrorStep(null);
    const pending = runStartupCheck('retry').finally(() => {
      if (retryPromiseRef.current === pending) {
        retryPromiseRef.current = null;
      }
      setIsRetrying(false);
    });
    retryPromiseRef.current = pending;
    return pending;
  }, [runStartupCheck]);

  const updateProfile = async (data: Partial<IUser>) => {
    const response = await authApi.updateProfile(data);
    if (response.success && response.data?.user) {
      const updated = hydrateUserMode(response.data.user);
      setUserState(updated);
      return updated;
    }
    return null;
  };

  const switchActiveMode = async (mode: UserActiveMode) => {
    const prev = user;
    if (prev) {
      writePersistedActiveMode(mode);
      setUserState({ ...prev, activeMode: mode });
    }
    try {
      const shouldWarmVendor = mode === 'vendor' && !vendor;
      const [modeResult, vendorResult] = await Promise.all([
        authApi.switchActiveMode(mode),
        shouldWarmVendor
          ? apiClient.post('/vendor/session', {}).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (vendorResult) {
        const vsPayload = getPayload(vendorResult);
        if (vsPayload.hasVendorAccount === true || vsPayload.vendor) {
          setVendor(normalizeVendor(vsPayload.vendor));
          setHasVendorAccount(true);
        }
      }

      if (!modeResult.success || !modeResult.data?.user) {
        throw new Error(
          modeResult.error?.message ||
            modeResult.message ||
            'Could not change workspace mode. Please try again.',
        );
      }

      const updated = {
        ...(prev ?? {}),
        ...modeResult.data.user,
        activeMode: mode,
      };
      writePersistedActiveMode(mode);
      setUserState(updated);
      return updated;
    } catch (err) {
      writePersistedActiveMode(prev?.activeMode || 'customer');
      if (prev) {
        setUserState(prev);
      }
      throw err;
    }
  };

  const setUpiId = async (upiId: string) => {
    const response = await authApi.setUpiId(upiId);
    if (response.success && response.data?.user) {
      const updated = hydrateUserMode(response.data.user);
      setUserState(updated);
      return updated;
    }
    return null;
  };

  const verifyUpi = async () => {
    const response = await authApi.verifyUpi();
    if (response.success) {
      await runStartupCheck('retry');
      return Boolean(response.data?.upiVerified);
    }
    return false;
  };

  const resendVerificationEmail = async (email?: string) => {
    const targetEmail = email || user?.email;
    if (!targetEmail) {
      throw new Error(
        'No active user account or email found to send verification link.',
      );
    }
    try {
      await authApi.sendVerificationEmail(targetEmail);
    } catch (backendErr) {
      if (isFirebaseConfigured()) {
        await firebaseSendVerificationEmailCurrent();
      } else {
        throw backendErr;
      }
    }
  };

  const reloadFirebaseUser = async () => {
    await firebaseReloadCurrentUser();
  };

  const switchToVendorSession = async (phone?: string) => {
    const res = await apiClient.post('/vendor/session', phone ? { phone } : {});
    const payload = getPayload(res);
    setVendor(normalizeVendor(payload.vendor));
    setHasVendorAccount(true);
    writePersistedActiveMode('vendor');
    setUserState((current) => {
      if (!current) return current;
      const existingRoles = Array.isArray(current.roles) ? current.roles : [];
      const nextRoles = Array.from(
        new Set<typeof existingRoles[number]>([...existingRoles, 'vendor']),
      );
      const nextRole =
        current.role === 'user' || current.role === 'customer'
          ? 'business'
          : current.role;
      return {
        ...current,
        role: nextRole,
        roles: nextRoles,
        activeMode: 'vendor',
      };
    });
  };

  const setRegionCode = async (region: RegionCode) => {
    await setClientRegionCode(region);
    setActiveQueryRegion(region);
    setRegionState(region);
    void queryClient.cancelQueries();
    queryClient.clear();
  };

  const switchRole = async (newRole: 'user' | 'admin' | 'business') => {
    if (newRole === 'business') {
      await switchToVendorSession();
    } else {
      await refreshUser();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        vendor,
        hasVendorAccount,
        role: user?.role || null,
        regionCode,
        pending2fa,
        isAuthenticated: Boolean(user),
        isInitialized,
        loading,
        isRetrying,
        startupPhase,
        startupErrorStep,
        error,
        setUser,
        clearError,
        login,
        loginWithGoogle,
        registerWithGoogle,
        verifyTwoFactor,
        cancelPendingTwoFactor,
        register,
        forgotPassword,
        changePassword,
        setPassword,
        logout,
        logoutAll,
        refreshUser,
        beginSessionRecovery,
        updateProfile,
        switchActiveMode,
        setUpiId,
        verifyUpi,
        resendVerificationEmail,
        reloadFirebaseUser,
        reauthenticateForSensitiveAction,
        switchToVendorSession,
        setRegionCode,
        switchRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
