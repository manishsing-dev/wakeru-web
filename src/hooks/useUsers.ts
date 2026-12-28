import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  usersApi,
  type IUpdateUserConsentPayload,
} from '@/api/users';
import {
  normalizeBackgroundPattern,
  type BackgroundPatternPreferences,
} from '@/components/background-patterns/PatternConfig';
import { useAuth } from '@/features/auth/AuthContext';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { captureConsentAuthority, requireConsentReceipt } from '@/lib/consentAuthority';
import { cancelThemePreferenceSync, useThemeStore } from '@/stores/theme.store';
import type { IBankingDetails, IUser, IUserPreferences } from '@/types/user.types';
import { queryKeys } from './queryKeys';

export function useSearchUsers(query: string, delayMs = 300) {
  const debouncedQuery = useDebouncedValue(query.trim(), delayMs);
  return useQuery({
    queryKey: ['users', 'search', debouncedQuery],
    queryFn: async ({ signal }) => {
      if (debouncedQuery.length < 2) return [];
      const response = await usersApi.searchUsers(debouncedQuery, 1, 10, signal);
      const data = response.data as
        | { users?: IUser[]; items?: IUser[] }
        | undefined;
      return data?.users || data?.items || [];
    },
    enabled: debouncedQuery.length >= 2,
    staleTime: 1000 * 60 * 5,
  });
}

export function useUpdateBankingDetails() {
  const queryClient = useQueryClient();
  const { setUser } = useAuth();

  return useMutation({
    mutationFn: async (data: IBankingDetails) => {
      const response = await usersApi.updateBankingDetails(data);
      if (!response.success || !response.data?.user) {
        throw new Error(
          response.message || 'Could not update banking details.',
        );
      }
      return response.data.user;
    },
    onSuccess: (user) => {
      setUser(user);
      queryClient.setQueryData(queryKeys.auth.profile, user);
    },
  });
}

export function useReactivateAccount() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const response = await usersApi.reactivateAccount();
      return response.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.profile });
      void queryClient.invalidateQueries({ queryKey: queryKeys.auth.profile });
    },
  });
}

export function useLinkedAccounts() {
  return useQuery({
    queryKey: ['users', 'linked-accounts'],
    queryFn: async () => {
      const response = await usersApi.getLinkedAccounts();
      return response.data?.linkedAccounts ?? null;
    },
  });
}

export function useUserPreferences() {
  return useQuery({
    queryKey: ['users', 'preferences'],
    queryFn: async () => {
      const response = await usersApi.getPreferences();
      return response.data?.preferences ?? null;
    },
  });
}

export function useDeactivateAccount() {
  return useMutation({
    mutationFn: async (reason?: string) => {
      return usersApi.deactivateAccount(reason);
    },
  });
}

export function useDeleteUserAccount() {
  return useMutation({
    mutationFn: async () => {
      return usersApi.deleteAccount();
    },
  });
}

export function useRegisterFcmToken() {
  return useMutation({
    mutationFn: async (token: string) => {
      return usersApi.registerFCMToken(token);
    },
  });
}

export function useUserStats() {
  return useQuery({
    queryKey: queryKeys.users.stats,
    queryFn: async () => {
      const response = await usersApi.getStats();
      return response.data?.stats ?? response.data;
    },
  });
}

export function usePublicProfile(userId: string) {
  return useQuery({
    queryKey: queryKeys.users.publicProfile(userId),
    queryFn: async () => {
      if (!userId) return null;
      const response = await usersApi.getPublicProfile(userId);
      const data = response.data as
        | { profile?: IUser; user?: IUser }
        | undefined;
      return data?.profile || data?.user || null;
    },
    enabled: Boolean(userId),
  });
}

export function useUpgradeRole() {
  return useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: string }) => {
      const response = await usersApi.upgradeRole(userId, { role });
      return response.data;
    },
  });
}

export function useUserProfile() {
  return useQuery({
    queryKey: queryKeys.users.profile,
    queryFn: async () => {
      const response = await usersApi.getProfile();
      return response.data?.user ?? null;
    },
  });
}

export function useUpdateUserPreferences() {
  const queryClient = useQueryClient();
  const { setUser } = useAuth();

  return useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const response = await usersApi.updatePreferences(data);
      return response.data?.user ?? null;
    },
    onSuccess: (user) => {
      if (user) {
        setUser(user);
        queryClient.setQueryData(queryKeys.users.profile, user);
        queryClient.setQueryData(queryKeys.auth.profile, user);
      }
      void queryClient.invalidateQueries({ queryKey: ['users', 'preferences'] });
    },
  });
}

export function useUpdateBackgroundPatternPreference() {
  const queryClient = useQueryClient();
  const { user, setUser } = useAuth();

  return useMutation({
    mutationFn: async (nextPattern: BackgroundPatternPreferences) => {
      const normalized = normalizeBackgroundPattern(nextPattern);
      const response = await usersApi.updatePreferences({
        appearance: {
          backgroundPattern: normalized,
        },
      });
      if (!response.success || !response.data?.user) {
        throw new Error(
          response.message || 'Could not update background pattern preference.',
        );
      }
      return response.data.user;
    },
    onMutate: async (nextPattern) => {
      cancelThemePreferenceSync();
      const normalized = normalizeBackgroundPattern(nextPattern);
      const themeState = useThemeStore.getState();
      const prevPattern = themeState.backgroundPattern;
      const prevPrefs = queryClient.getQueryData<IUserPreferences | null>([
        'users',
        'preferences',
      ]);
      const prevProfile = queryClient.getQueryData<IUser | null>(
        queryKeys.users.profile,
      );
      const prevAuthProfile = queryClient.getQueryData<IUser | null>(
        queryKeys.auth.profile,
      );

      await queryClient.cancelQueries({ queryKey: ['users', 'preferences'] });

      themeState.setBackgroundPattern(normalized, {
        sync: false,
        userId: user?._id ?? themeState.backgroundPatternOwnerId,
      });

      if (prevPrefs) {
        queryClient.setQueryData<IUserPreferences>(['users', 'preferences'], {
          ...prevPrefs,
          appearance: {
            ...(prevPrefs.appearance ?? {
              backgroundType: 'color',
              backgroundColor: null,
              backgroundImage: null,
              backgroundBlur: 50,
              backgroundImagePosition: { x: 0, y: 0, scale: 1 },
            }),
            backgroundPattern: normalized,
          },
        });
      }

      return { prevPattern, prevPrefs, prevProfile, prevAuthProfile };
    },
    onError: (_err, _vars, context) => {
      if (context?.prevPattern) {
        useThemeStore.getState().setBackgroundPattern(context.prevPattern, {
          sync: false,
          userId: user?._id ?? null,
        });
      }
      if (context?.prevPrefs !== undefined) {
        queryClient.setQueryData(['users', 'preferences'], context.prevPrefs);
      }
      if (context?.prevProfile !== undefined) {
        queryClient.setQueryData(queryKeys.users.profile, context.prevProfile);
      }
      if (context?.prevAuthProfile !== undefined) {
        queryClient.setQueryData(
          queryKeys.auth.profile,
          context.prevAuthProfile,
        );
      }
    },
    onSuccess: (updatedUser, variables) => {
      const serverPattern = normalizeBackgroundPattern(
        updatedUser?.preferences?.appearance?.backgroundPattern ?? variables,
      );
      useThemeStore.getState().setBackgroundPattern(serverPattern, {
        sync: false,
        userId: updatedUser._id,
      });
      setUser(updatedUser);
      queryClient.setQueryData(queryKeys.users.profile, updatedUser);
      queryClient.setQueryData(queryKeys.auth.profile, updatedUser);
      if (updatedUser.preferences) {
        queryClient.setQueryData(
          ['users', 'preferences'],
          updatedUser.preferences,
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['users', 'preferences'] });
    },
  });
}

export const useUpdateUserProfile = useUpdateUserPreferences;

export function useCreateCustomTheme() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      name: string;
      description?: string;
      tokens: { colors: Record<string, string> };
    }) => {
      const response = await usersApi.createCustomTheme(payload);
      return response.data?.theme;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users', 'preferences'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.profile });
    },
  });
}

export function useUpdateCustomTheme() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      themeId,
      payload,
    }: {
      themeId: string;
      payload: {
        name?: string;
        description?: string;
        tokens?: { colors: Record<string, string> };
      };
    }) => {
      const response = await usersApi.updateCustomTheme(themeId, payload);
      return response.data?.theme;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users', 'preferences'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.profile });
    },
  });
}

export function useDeleteCustomTheme() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (themeId: string) => {
      return usersApi.deleteCustomTheme(themeId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users', 'preferences'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.profile });
    },
  });
}

export function useApplyCustomTheme() {
  const queryClient = useQueryClient();
  const { setUser } = useAuth();

  return useMutation({
    mutationFn: async (themeId: string) => {
      const response = await usersApi.applyCustomTheme(themeId);
      return response.data?.user ?? null;
    },
    onSuccess: (user) => {
      if (user) {
        setUser(user);
        queryClient.setQueryData(queryKeys.users.profile, user);
        queryClient.setQueryData(queryKeys.auth.profile, user);
      }
      void queryClient.invalidateQueries({ queryKey: ['users', 'preferences'] });
    },
  });
}

export function useValidateContrast() {
  return useMutation({
    mutationFn: async ({
      color1,
      color2,
    }: {
      color1: string;
      color2: string;
    }) => {
      const response = await usersApi.validateContrast(color1, color2);
      return response.data ?? null;
    },
  });
}

export function useUserConsent(enabled = true) {
  const { user } = useAuth();
  const authority = captureConsentAuthority(user?._id);
  return useQuery({
    queryKey: [...queryKeys.users.consent(), authority.revision],
    enabled: enabled && authority.ready,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      authority.assertCurrent();
      const response = await usersApi.getConsent(signal);
      authority.assertCurrent();
      if (!response.success) throw new Error('Could not load consent settings.');
      return requireConsentReceipt(response.data?.consent);
    },
  });
}

export function useUpdateUserConsent() {
  const { user } = useAuth();
  const authority = captureConsentAuthority(user?._id);
  const queryClient = useQueryClient();
  const queryKey = [...queryKeys.users.consent(), authority.revision];
  return useMutation({
    mutationFn: async (payload: IUpdateUserConsentPayload) => {
      authority.assertCurrent();
      const response = await usersApi.updateConsent(payload);
      authority.assertCurrent();
      if (!response.success) throw new Error('Could not save consent settings.');
      const consent = requireConsentReceipt(response.data?.consent, payload);
      queryClient.setQueryData(queryKey, consent);
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['users', 'preferences'] });
      return consent;
    },
  });
}

export function useExportUserData() {
  return useMutation({
    mutationFn: async () => {
      const response = await usersApi.exportMyData();
      return response.data?.archive ?? null;
    },
  });
}
