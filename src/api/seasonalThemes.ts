import apiClient, { type ApiResponse } from './client';

export type SeasonalThemeSurface = 'landing' | 'dashboard' | 'both';
export type SeasonalThemeStatus = 'draft' | 'scheduled' | 'active' | 'disabled';
export type SeasonalAccentPreset =
  | 'christmas'
  | 'festive-emerald'
  | 'winter-gold'
  | 'minimal-frost';
export type SeasonalPresetKey = 'christmas' | 'default';

export interface SeasonalCirclePatternConfig {
  enabled: boolean;
  style: 'geometric-orbit';
  opacity: number;
  density: 'minimal' | 'subtle' | 'balanced';
  ornamentCircles: boolean;
}

export const SEASONAL_EXPERIENCE_SCENES = ['none', 'snowfall', 'ice-skating', 'camping', 'fishing', 'resting'] as const;
export type SeasonalExperienceScene = typeof SEASONAL_EXPERIENCE_SCENES[number];

export interface SeasonalDecorationsConfig {
  treeEnabled: boolean;
  treeScale: 'sm' | 'md';
  ornamentCount: number;
  snowDots: boolean;
  scene?: SeasonalExperienceScene;
  dashboardIntensity: 'subtle' | 'minimal';
}

export interface SeasonalWallpaperMeta {
  mimeType?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  publicId?: string;
  blur?: number;
  opacity?: number;
}

export interface PublicSeasonalThemeDTO {
  id: string;
  slug: string;
  name: string;
  presetKey: SeasonalPresetKey;
  targetSurface: SeasonalThemeSurface;
  wallpaperKey: string | null;
  wallpaperUrl: string | null;
  wallpaperMeta: SeasonalWallpaperMeta | null;
  circlePattern: SeasonalCirclePatternConfig;
  accentPreset: SeasonalAccentPreset;
  decorations: SeasonalDecorationsConfig;
  startsAt: string | null;
  endsAt: string | null;
  version: number;
}

export interface AdminSeasonalThemeDTO extends PublicSeasonalThemeDTO {
  status: SeasonalThemeStatus;
  timezone: string;
  publishedAt: string | null;
  disabledAt: string | null;
  rollbackOfThemeId: string | null;
  createdBy: string | null;
  publishedBy: string | null;
  disabledBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SeasonalThemeAuditLogDTO {
  id: string;
  themeId: string;
  action: string;
  actorUserId: string | null;
  actorEmail: string | null;
  previousStatus: string | null;
  nextStatus: string | null;
  targetSurface: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface SeasonalPresetTemplate {
  presetKey: SeasonalPresetKey;
  label: string;
  description: string;
  defaultName: string;
  accentPreset: SeasonalAccentPreset;
  circlePattern: SeasonalCirclePatternConfig;
  decorations: SeasonalDecorationsConfig;
}

export interface SeasonalThemeAccentDescriptor {
  key: SeasonalAccentPreset;
  label: string;
  description: string;
  primaryHex: string;
  secondaryHex: string;
  goldHex: string;
}

export interface SeasonalCuratedWallpaper {
  id: string;
  label: string;
  previewHint: string;
}

export interface AdminSeasonalCatalogResponse {
  themes: AdminSeasonalThemeDTO[];
  auditLogs: SeasonalThemeAuditLogDTO[];
  presets: SeasonalPresetTemplate[];
  accents: SeasonalThemeAccentDescriptor[];
  curatedWallpapers: SeasonalCuratedWallpaper[];
  defaultTimezone: string;
}

export interface SeasonalThemeMutationInput {
  name: string;
  presetKey?: SeasonalPresetKey;
  targetSurface?: SeasonalThemeSurface;
  wallpaperKey?: string | null;
  wallpaperUrl?: string | null;
  wallpaperMeta?: SeasonalWallpaperMeta | null;
  circlePattern?: Partial<SeasonalCirclePatternConfig>;
  accentPreset?: SeasonalAccentPreset;
  decorations?: Partial<SeasonalDecorationsConfig>;
  timezone?: string;
  startsAt?: string | null;
  endsAt?: string | null;
  scheduleOnCreate?: boolean;
  status?: 'draft' | 'scheduled';
}

export const seasonalThemesApi = {
  getPublicLandingTheme: (): Promise<ApiResponse<{ theme: PublicSeasonalThemeDTO | null }>> =>
    apiClient.get('/config/seasonal-theme', { skipRetry: true, skipAuthRefresh: true }),

  getDashboardTheme: (): Promise<ApiResponse<{ theme: PublicSeasonalThemeDTO | null }>> =>
    apiClient.get('/config/seasonal-theme/dashboard', { skipRetry: true }),

  adminListCatalog: (): Promise<ApiResponse<AdminSeasonalCatalogResponse>> =>
    apiClient.get('/admin/seasonal-themes', { skipRetry: true }),

  adminCreate: (
    payload: SeasonalThemeMutationInput,
  ): Promise<ApiResponse<{ theme: AdminSeasonalThemeDTO }>> =>
    apiClient.post('/admin/seasonal-themes', payload, { skipRetry: true }),

  adminUpdate: (
    id: string,
    payload: Partial<SeasonalThemeMutationInput>,
  ): Promise<ApiResponse<{ theme: AdminSeasonalThemeDTO }>> =>
    apiClient.patch(`/admin/seasonal-themes/${encodeURIComponent(id)}`, payload, {
      skipRetry: true,
    }),

  adminUploadWallpaper: (
    file: File,
  ): Promise<
    ApiResponse<{
      wallpaperUrl: string;
      publicId: string;
      mimeType: string;
      sizeBytes: number;
      width: number | null;
      height: number | null;
    }>
  > => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient.upload('/admin/seasonal-themes/upload-wallpaper', formData);
  },

  adminPublish: (
    id: string,
    payload?: { startsAt?: string | null; endsAt?: string | null },
  ): Promise<ApiResponse<{ theme: AdminSeasonalThemeDTO }>> =>
    apiClient.post(`/admin/seasonal-themes/${encodeURIComponent(id)}/publish`, payload ?? {}, {
      skipRetry: true,
    }),

  adminDisable: (
    id: string,
  ): Promise<ApiResponse<{ theme: AdminSeasonalThemeDTO }>> =>
    apiClient.post(`/admin/seasonal-themes/${encodeURIComponent(id)}/disable`, {}, {
      skipRetry: true,
    }),

  adminRollback: (
    id: string,
    restoreThemeId?: string,
  ): Promise<
    ApiResponse<{
      disabled: AdminSeasonalThemeDTO;
      restored: AdminSeasonalThemeDTO | null;
    }>
  > =>
    apiClient.post(
      `/admin/seasonal-themes/${encodeURIComponent(id)}/rollback`,
      { ...(restoreThemeId ? { restoreThemeId } : {}) },
      { skipRetry: true },
    ),
};
