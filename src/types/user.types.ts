import type { BackgroundPatternStyle } from '@/components/background-patterns/PatternConfig';

export interface IUserPreferences {
  defaultCurrency: string;
  language: string;
  theme: 'light' | 'dark' | 'system';
  timezone: string;
  notifications: {
    push: boolean;
    email: boolean;
    sms: boolean;
    expenseAdded: boolean;
    settlementReminder: boolean;
    monthlyReport: boolean;
  };
  appearance?: {
    themePreset?: string;
    fontPreset?: string;
    cardStyle?: 'solid' | 'glass' | 'soft' | 'outlined';
    cardSurfaceStyle?: 'solid' | 'glass' | 'soft' | 'outlined';
    backgroundType: 'color' | 'image' | 'video';
    backgroundColor: string | null;
    backgroundImage: string | null;
    backgroundVideo?: string | null;
    fontColor?: string | null;
    backgroundBlur: number;
    backgroundImagePosition: { x: number; y: number; scale: number };
    backgroundPattern?: {
      enabled: boolean;
      style: BackgroundPatternStyle;
    };
    seasonalThemesEnabled?: boolean;
  };
}

export interface IBankingDetails {
  upiId?: string;
  upiVerified?: boolean;
  bankAccount?: {
    accountNumber: string;
    ifscCode: string;
    bankName: string;
    accountHolderName: string;
  };
  walletDetails?: {
    provider: 'paytm' | 'phonepe' | 'googlepay' | 'amazonpay';
    walletId: string;
  };
}

export interface IUserStats {
  totalGroups: number;
  totalExpenses: number;
  totalSettled: number;
  totalPending: number;
  lastActiveAt: string;
  accountCreatedAt: string;
}

export type CanonicalUserRole = 'customer' | 'vendor' | 'admin';
export type UserActiveMode = 'customer' | 'vendor';

export interface IUser {
  _id: string;
  id?: string;
  firebaseUid?: string;
  email: string;
  displayName: string;
  name?: string;
  photoURL?: string;
  avatar?: string;
  phoneNumber?: string;
  bio?: string;
  role:
    | 'user'
    | 'premium'
    | 'business'
    | 'admin'
    | 'superadmin'
    | 'customer'
    | 'vendor';
  roles?: CanonicalUserRole[];
  activeMode?: UserActiveMode;
  totalOwedAcrossTrips?: number;
  totalLentAcrossTrips?: number;
  totalPaidAcrossTrips?: number;
  settlementPercentage?: number;
  friendIds?: string[];
  preferredLanguage?: string;
  defaultCurrency?: string;
  upiId?: string;
  upiVerified?: boolean;
  preferences?: IUserPreferences;
  bankingDetails?: IBankingDetails;
  stats?: IUserStats;
  isActive?: boolean;
  isEmailVerified?: boolean;
  subscription?: {
    planKey?: string;
    status?: string;
  };
  hasPassword?: boolean;
  passwordUpdatedAt?: string | null;
  twoFactorEnabled?: boolean;
  twoFactorEnabledAt?: string | null;
  twoFactorBackupCodesRemaining?: number;
  onboardingCompleted?: boolean;
  lastLoginAt?: string;
  createdAt?: string;
  updatedAt?: string;
}
