'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  type AdminSeasonalThemeDTO,
  type PublicSeasonalThemeDTO,
  type SeasonalAccentPreset,
  type SeasonalPresetKey,
  type SeasonalThemeStatus,
  type SeasonalThemeSurface,
  type SeasonalExperienceScene,
  SEASONAL_EXPERIENCE_SCENES,
} from '@/api/seasonalThemes';
import { BACKGROUND_IMAGE_MAP } from '@/constants/backgroundImages';
import { toScheduleLocal, fromScheduleLocal, validateScheduleWindow } from '@/features/appearance/seasonalSchedule';
import { ThemeBackdrop } from '@/components/theming/ThemeBackdrop';
import {
  useAdminSeasonalCatalog,
  useCreateSeasonalTheme,
  useDisableSeasonalTheme,
  usePublishSeasonalTheme,
  useRollbackSeasonalTheme,
  useUpdateSeasonalTheme,
  useUploadSeasonalWallpaper,
} from '@/hooks/useSeasonalThemes';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge, type BadgeVariant } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Skeleton } from '@/design-system/components/Feedback';
import { Switch } from '@/design-system/components/Primitives';
import { Typography } from '@/design-system/components/Typography';

function getStatusBadge(status: SeasonalThemeStatus): BadgeVariant {
  if (status === 'active') return 'success';
  if (status === 'scheduled') return 'info';
  if (status === 'draft') return 'warning';
  return 'neutral';
}

function formatInTimezone(iso: string | null | undefined, tz = 'Asia/Kolkata'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return `${d.toLocaleString('en-IN', {
      timeZone: tz,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })} (${tz === 'Asia/Kolkata' ? 'IST' : tz})`;
  } catch {
    return d.toISOString();
  }
}

export function SeasonalThemesAdminClient() {
  const catalogQuery = useAdminSeasonalCatalog();
  const createMutation = useCreateSeasonalTheme();
  const updateMutation = useUpdateSeasonalTheme();
  const uploadMutation = useUploadSeasonalWallpaper();
  const publishMutation = usePublishSeasonalTheme();
  const disableMutation = useDisableSeasonalTheme();
  const rollbackMutation = useRollbackSeasonalTheme();

  const expiryInputRef = useRef<HTMLInputElement>(null);
  const [expiryError, setExpiryError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('Christmas 2026 Holiday Theme');
  const [presetKey, setPresetKey] = useState<SeasonalPresetKey>('christmas');
  const [accentPreset, setAccentPreset] = useState<SeasonalAccentPreset>('christmas');
  const [targetSurface, setTargetSurface] = useState<SeasonalThemeSurface>('both');
  const [wallpaperKey, setWallpaperKey] = useState<string | null>(null);
  const [wallpaperUrl, setWallpaperUrl] = useState<string | null>(null);
  const [circleEnabled, setCircleEnabled] = useState(true);
  const [circleDensity, setCircleDensity] = useState<'minimal' | 'subtle' | 'balanced'>('balanced');
  const [ornamentCircles, setOrnamentCircles] = useState(true);
  const [treeEnabled, setTreeEnabled] = useState(true);
  const [treeScale, setTreeScale] = useState<'sm' | 'md'>('md');
  const [ornamentCount, setOrnamentCount] = useState(5);
  const [snowDots, setSnowDots] = useState(true);
  const [scene, setScene] = useState<SeasonalExperienceScene>('none');
  const [startsAtLocal, setStartsAtLocal] = useState('');
  const [endsAtLocal, setEndsAtLocal] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [actionError, setActionError] = useState<string | null>(null);

  // Live non-live Preview controls
  const [previewSurface, setPreviewSurface] = useState<'landing' | 'dashboard'>('landing');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewDarkMode, setPreviewDarkMode] = useState(false);

  const catalog = catalogQuery.data;
  const adminTz = timezone || catalog?.defaultTimezone || 'Asia/Kolkata';

  const loadThemeIntoEditor = (theme: AdminSeasonalThemeDTO) => {
    setActionError(null);
    setExpiryError(null);
    setEditingId(theme.id);
    setName(theme.name);
    setPresetKey(theme.presetKey);
    setAccentPreset(theme.accentPreset);
    setTargetSurface(theme.targetSurface);
    setWallpaperKey(theme.wallpaperKey);
    setWallpaperUrl(theme.wallpaperUrl);
    setCircleEnabled(theme.circlePattern.enabled);
    setCircleDensity(theme.circlePattern.density);
    setOrnamentCircles(theme.circlePattern.ornamentCircles);
    setTreeEnabled(theme.decorations.treeEnabled);
    setTreeScale(theme.decorations.treeScale);
    setOrnamentCount(theme.decorations.ornamentCount);
    setSnowDots(theme.decorations.snowDots);
    setScene(theme.decorations.scene ?? 'none');
    setStartsAtLocal(toScheduleLocal(theme.startsAt, theme.timezone || 'Asia/Kolkata'));
    setEndsAtLocal(toScheduleLocal(theme.endsAt, theme.timezone || 'Asia/Kolkata'));
    setTimezone(theme.timezone || 'Asia/Kolkata');
  };

  const resetForNewTheme = () => {
    setActionError(null);
    setExpiryError(null);
    setEditingId(null);
    setName('Christmas 2026 Holiday Theme');
    setPresetKey('christmas');
    setAccentPreset('christmas');
    setTargetSurface('both');
    setWallpaperKey(null);
    setWallpaperUrl(null);
    setCircleEnabled(true);
    setCircleDensity('balanced');
    setOrnamentCircles(true);
    setTreeEnabled(true);
    setTreeScale('md');
    setOrnamentCount(5);
    setSnowDots(true);
    setScene('none');
    setStartsAtLocal('');
    setEndsAtLocal('');
    setTimezone(catalog?.defaultTimezone || 'Asia/Kolkata');
  };

  const applyPresetTemplate = (nextPreset: SeasonalPresetKey) => {
    setPresetKey(nextPreset);
    const tpl = catalog?.presets.find((p) => p.presetKey === nextPreset);
    if (!tpl) return;
    setAccentPreset(tpl.accentPreset);
    setCircleEnabled(tpl.circlePattern.enabled);
    setCircleDensity(tpl.circlePattern.density);
    setOrnamentCircles(tpl.circlePattern.ornamentCircles);
    setTreeEnabled(tpl.decorations.treeEnabled);
    setTreeScale(tpl.decorations.treeScale);
    setOrnamentCount(tpl.decorations.ornamentCount);
    setSnowDots(tpl.decorations.snowDots);
    setScene(tpl.decorations.scene ?? 'none');
  };

  const previewThemeDto: PublicSeasonalThemeDTO = useMemo(
    () => ({
      id: editingId || 'preview_draft',
      slug: 'preview',
      name: name || 'Christmas Preview',
      presetKey,
      targetSurface: 'both', // Allow previewing both Landing & Dashboard without going live
      wallpaperKey,
      wallpaperUrl,
      wallpaperMeta: null,
      circlePattern: {
        enabled: circleEnabled,
        style: 'geometric-orbit',
        opacity: 0.72,
        density: circleDensity,
        ornamentCircles,
      },
      accentPreset,
      decorations: {
        treeEnabled,
        treeScale,
        ornamentCount,
        snowDots,
        scene,
        dashboardIntensity: 'subtle',
      },
      startsAt: null,
      endsAt: null,
      version: 1,
    }),
    [
      editingId,
      name,
      presetKey,
      wallpaperKey,
      wallpaperUrl,
      circleEnabled,
      circleDensity,
      ornamentCircles,
      accentPreset,
      treeEnabled,
      treeScale,
      ornamentCount,
      snowDots,
      scene,
    ],
  );

  const selectedTheme = useMemo(
    () => catalog?.themes.find((t) => t.id === editingId) || null,
    [catalog?.themes, editingId],
  );

  const buildPayload = (scheduleOnCreate = false) => ({
    name: name.trim(),
    presetKey,
    accentPreset,
    targetSurface,
    wallpaperKey,
    wallpaperUrl,
    circlePattern: {
      enabled: circleEnabled,
      style: 'geometric-orbit' as const,
      opacity: 0.72,
      density: circleDensity,
      ornamentCircles,
    },
    decorations: {
      treeEnabled,
      treeScale,
      ornamentCount,
      snowDots,
      scene,
      dashboardIntensity: 'subtle' as const,
    },
    timezone: adminTz,
    startsAt: fromScheduleLocal(startsAtLocal, adminTz),
    endsAt: fromScheduleLocal(endsAtLocal, adminTz),
    ...(scheduleOnCreate ? { scheduleOnCreate: true } : {}),
  });

  const handleUploadFile = async (file: File | undefined) => {
    if (!file) return;
    setActionError(null);
    try {
      const res = await uploadMutation.mutateAsync(file);
      if (res.data?.wallpaperUrl) {
        setWallpaperKey(null);
        setWallpaperUrl(res.data.wallpaperUrl);
        showToast.success(
          'Wallpaper Uploaded',
          `Optimized (${Math.round((res.data.sizeBytes || 0) / 1024)} KB WebP). Save or Publish to apply.`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Wallpaper upload failed.';
      setActionError(msg);
    }
  };

  const handleSaveDraftOrSchedule = async (schedule: boolean) => {
    setActionError(null);
    const start = fromScheduleLocal(startsAtLocal, adminTz);
    const end = fromScheduleLocal(endsAtLocal, adminTz);
    const invalid = (startsAtLocal && !start) || (endsAtLocal && !end);
    const error = invalid ? 'Choose an unambiguous date and time in the displayed timezone.' : schedule ? validateScheduleWindow(start, end, true) : null;
    if (error) { setActionError(error); return; }

    try {
      if (editingId) {
        const res = await updateMutation.mutateAsync({
          id: editingId,
          payload: {
            ...buildPayload(false),
            ...(schedule ? { status: 'scheduled' } : { status: 'draft' }),
          },
        });
        if (res.data?.theme) loadThemeIntoEditor(res.data.theme);
      } else {
        const res = await createMutation.mutateAsync(buildPayload(schedule));
        if (res.data?.theme) loadThemeIntoEditor(res.data.theme);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save theme.';
      setActionError(msg);
    }
  };

  const confirmPublishNow = () => {
    setActionError(null);
    const error = validateScheduleWindow(null, fromScheduleLocal(endsAtLocal, adminTz), false);
    setExpiryError(error);
    if (error) {
      expiryInputRef.current?.focus();
      return;
    }
    showConfirmDialog({
      title: 'Publish seasonal default?',
      message: 'This will activate the theme for eligible users until its expiry. Personal wallpapers are not changed.',
      confirmLabel: 'Confirm publish',
      cancelLabel: 'Cancel',
      onConfirm: handlePublishNow,
    });
  };

  const handlePublishNow = async () => {
    setActionError(null);
    const error = validateScheduleWindow(null, fromScheduleLocal(endsAtLocal, adminTz), false);
    if (error) {
      setExpiryError(error);
      expiryInputRef.current?.focus();
      return;
    }
    if (!editingId) {
      try {
        const created = await createMutation.mutateAsync(buildPayload(false));
        const newId = created.data?.theme?.id;
        if (!newId) return;
        const pub = await publishMutation.mutateAsync({
          id: newId,
          startsAt: null,
          endsAt: fromScheduleLocal(endsAtLocal, adminTz),
        });
        if (pub.data?.theme) loadThemeIntoEditor(pub.data.theme);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to publish theme.');
      }
      return;
    }

    try {
      await updateMutation.mutateAsync({
        id: editingId,
        payload: buildPayload(false),
      });
      const pub = await publishMutation.mutateAsync({
        id: editingId,
        startsAt: null,
        endsAt: fromScheduleLocal(endsAtLocal, adminTz),
      });
      if (pub.data?.theme) loadThemeIntoEditor(pub.data.theme);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Publish failed.');
    }
  };

  const handleDisable = () => {
    if (!editingId) return;
    showConfirmDialog({
      title: 'Disable Seasonal Theme?',
      message:
        'Targeted surfaces will immediately fall back to the default Wakeru look. Saved user preferences remain untouched.',
      confirmLabel: 'Disable Theme',
      cancelLabel: 'Cancel',
      destructive: true,
      tone: 'destructive',
      onConfirm: async () => {
        setActionError(null);
        try {
          const res = await disableMutation.mutateAsync(editingId);
          if (res.data?.theme) loadThemeIntoEditor(res.data.theme);
        } catch (err) {
          setActionError(err instanceof Error ? err.message : 'Disable failed.');
        }
      },
    });
  };

  const handleRollback = (restoreThemeId?: string) => {
    if (!editingId) return;
    showConfirmDialog({
      title: restoreThemeId ? 'Roll Back to Previous Theme?' : 'Roll Back to Default Theme?',
      message: restoreThemeId
        ? 'The current theme will be disabled cleanly and the selected previous theme will be reactivated.'
        : 'The current theme will be disabled immediately and surfaces will revert to the normal default look.',
      confirmLabel: 'Confirm Rollback',
      cancelLabel: 'Cancel',
      destructive: true,
      tone: 'destructive',
      onConfirm: async () => {
        setActionError(null);
        try {
          const res = await rollbackMutation.mutateAsync({ id: editingId, restoreThemeId });
          if (res.data?.restored) {
            loadThemeIntoEditor(res.data.restored);
          } else if (res.data?.disabled) {
            loadThemeIntoEditor(res.data.disabled);
          }
        } catch (err) {
          setActionError(err instanceof Error ? err.message : 'Rollback failed.');
        }
      },
    });
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-6 pb-28">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography variant="overline" color="textTertiary" weight="bold">
            ADMIN → APPEARANCE
          </Typography>
          <Typography variant="h2" weight="bold" color="textPrimary">
            Seasonal Event Themes
          </Typography>
          <Typography variant="caption" color="textSecondary" className="block">
            Configure Christmas and seasonal backdrops for Landing Hero &amp; Dashboard Greeting. Saved user preferences and core light/dark tokens remain untouched.
          </Typography>
        </div>

        <div className="flex flex-wrap gap-2">
          <Badge variant="info" label={`Timezone: ${adminTz === 'Asia/Kolkata' ? 'IST (Asia/Kolkata)' : adminTz}`} />
          <Button size="sm" variant="primary" leftIcon={<AppIcon name="plus" size={14} />} onClick={resetForNewTheme}>
            New Seasonal Theme
          </Button>
        </div>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm"
          style={{
            backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
            borderColor: 'var(--token-semantic-colors-feedback-error-border)',
            color: 'var(--token-semantic-colors-feedback-error-text)',
          }}
        >
          <AppIcon name="circle-alert" size={16} />
          <span>{actionError}</span>
        </div>
      ) : null}

      {catalogQuery.isLoading ? (
        <Skeleton height={340} />
      ) : catalogQuery.isError ? (
        <Card variant="outlined" padding="md" className="space-y-3">
          <p role="alert">Could not load seasonal themes or publication history.</p>
          <Button size="sm" variant="outline" isLoading={catalogQuery.isFetching} onClick={() => void catalogQuery.refetch()}>
            Retry
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left column: Saved Themes & Audit History */}
          <div className="min-w-0 space-y-4 lg:col-span-4">
            <Card variant="outlined" padding="md" className="space-y-3">
              <div className="flex items-center justify-between">
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  Saved Seasonal Themes ({catalog?.themes.length ?? 0})
                </Typography>
                <Button size="sm" variant="outline" onClick={() => void catalogQuery.refetch()}>
                  Refresh
                </Button>
              </div>

              {(catalog?.themes.length ?? 0) === 0 ? (
                <Typography variant="caption" color="textSecondary">
                  No seasonal themes created yet. Configure the Christmas preset on the right and save as draft or schedule.
                </Typography>
              ) : (
                <div className="space-y-2.5">
                  {catalog!.themes.map((t) => {
                    const isSelected = t.id === editingId;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => loadThemeIntoEditor(t)}
                        className="w-full rounded-xl border p-3 text-left transition-colors"
                        style={{
                          borderColor: isSelected
                            ? 'var(--token-semantic-colors-interaction-primary-default)'
                            : 'var(--token-semantic-colors-border-default)',
                          backgroundColor: isSelected
                            ? 'var(--token-semantic-colors-interaction-primary-soft)'
                            : 'var(--token-semantic-colors-surface-sunken)',
                        }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className="truncate text-sm font-semibold"
                            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                          >
                            {t.name}
                          </span>
                          <Badge size="sm" variant={getStatusBadge(t.status)} label={t.status.toUpperCase()} />
                        </div>
                        <div
                          className="mt-1 flex flex-wrap gap-2 text-[11px]"
                          style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                        >
                          <span>Surface: {t.targetSurface}</span>
                          <span>· Accent: {t.accentPreset}</span>
                        </div>
                        <div
                          className="mt-1 text-[11px]"
                          style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                        >
                          {t.startsAt ? `Start: ${formatInTimezone(t.startsAt, t.timezone)}` : 'No start date'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Audit log card */}
            <Card variant="outlined" padding="md" className="space-y-2.5">
              <Typography variant="bodySm" weight="bold" color="textPrimary">
                Publish &amp; Rollback Log
              </Typography>
              {(catalog?.auditLogs.length ?? 0) === 0 ? (
                <Typography variant="caption" color="textSecondary">
                  No publish or rollback activity yet.
                </Typography>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1 text-xs">
                  {catalog!.auditLogs.slice(0, 15).map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg border p-2.5"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge size="sm" variant={log.action === 'rolled_back' || log.action === 'disabled' ? 'warning' : 'info'} label={log.action} />
                        <span style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                          {formatInTimezone(log.createdAt, adminTz)}
                        </span>
                      </div>
                      <div className="mt-1" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                        Actor: {log.actorEmail || log.actorUserId || 'System'} · {log.targetSurface || 'both'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Right column: Editor + Desktop/Mobile Non-Live Preview */}
          <div className="min-w-0 space-y-5 lg:col-span-8">
            {/* Live Interactive Non-Live Preview Card */}
            <Card variant="outlined" padding="md" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Typography variant="bodySm" weight="bold" color="textPrimary">
                    Safe Non-Live Preview ({previewSurface === 'landing' ? 'Landing Hero' : 'Dashboard Greeting'})
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    Preview exact desktop &amp; 390px mobile appearance in Light or Dark mode before publishing.
                  </Typography>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant={previewSurface === 'landing' ? 'primary' : 'outline'}
                    onClick={() => setPreviewSurface('landing')}
                  >
                    Landing Hero
                  </Button>
                  <Button
                    size="sm"
                    variant={previewSurface === 'dashboard' ? 'primary' : 'outline'}
                    onClick={() => setPreviewSurface('dashboard')}
                  >
                    Dashboard Greeting
                  </Button>
                  <Button
                    size="sm"
                    variant={previewViewport === 'desktop' ? 'primary' : 'outline'}
                    onClick={() => setPreviewViewport('desktop')}
                  >
                    Desktop
                  </Button>
                  <Button
                    size="sm"
                    variant={previewViewport === 'mobile' ? 'primary' : 'outline'}
                    onClick={() => setPreviewViewport('mobile')}
                  >
                    Mobile (390px)
                  </Button>
                  <Button
                    size="sm"
                    variant={previewDarkMode ? 'primary' : 'outline'}
                    onClick={() => setPreviewDarkMode((v) => !v)}
                  >
                    {previewDarkMode ? 'Dark Preview' : 'Light Preview'}
                  </Button>
                </div>
              </div>

              {/* Preview Stage */}
              <div className="flex justify-center overflow-x-auto rounded-xl border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)', backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}>
                <div
                  className="relative isolate overflow-hidden rounded-2xl border shadow-sm transition-all"
                  style={{
                    width: previewViewport === 'mobile' ? '390px' : '100%',
                    maxWidth: '100%',
                    minHeight: previewSurface === 'landing' ? '260px' : '155px',
                    backgroundColor: previewDarkMode && previewSurface === 'dashboard' ? '#0b1117' : '#ffffff',
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: previewDarkMode && previewSurface === 'dashboard' ? '#f8fafc' : '#0f172a',
                  }}
                >
                  <ThemeBackdrop
                    surface={previewSurface}
                    theme={previewThemeDto}
                    isDarkSurface={previewDarkMode}
                  />

                  <div className="relative z-10 flex h-full flex-col justify-center p-6">
                    {previewSurface === 'landing' ? (
                      <div className="max-w-md space-y-2">
                        <span className="inline-flex items-center rounded-full border border-emerald-700/20 bg-white/85 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                          Wakeru Travel &amp; Expense OS
                        </span>
                        <h3 className="text-2xl font-extrabold tracking-tight text-slate-900">
                          Plan every trip together. Split without friction.
                        </h3>
                        <p className="text-xs text-slate-700">
                          Cards, CTAs, and core forms retain full legibility over seasonal accents.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-xs" style={{ color: previewDarkMode ? '#cbd5e1' : '#475569' }}>Good Afternoon,</p>
                          <h3 className="text-2xl font-extrabold tracking-tight" style={{ color: previewDarkMode ? '#f8fafc' : '#0f172a' }}>Manish</h3>
                          <p className="text-xs" style={{ color: previewDarkMode ? '#cbd5e1' : '#475569' }}>Plan trips. Split bills. Travel better.</p>
                        </div>
                        <span className="rounded-lg border px-3 py-1 text-xs font-semibold" style={{ color: previewDarkMode ? '#f8fafc' : '#0f172a', borderColor: previewDarkMode ? '#64748b' : '#cbd5e1' }}>
                          Search Trips
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </Card>

            {/* Theme Configuration Form */}
            <Card variant="outlined" padding="lg" className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-xs">
                  <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    Theme Name
                  </span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Christmas 2026"
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  />
                </label>

                <label className="space-y-1.5 text-xs">
                  <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    Target Surface
                  </span>
                  <select
                    aria-label="Target Surface"
                    value={targetSurface}
                    onChange={(e) => setTargetSurface(e.target.value as SeasonalThemeSurface)}
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    <option value="both">Landing Hero + Dashboard Greeting</option>
                    <option value="landing">Public Landing Hero Only</option>
                    <option value="dashboard">Signed-in Dashboard Only</option>
                  </select>
                </label>
              </div>

              {/* Preset & Accent */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Typography variant="caption" weight="bold" color="textPrimary">
                    Theme Preset
                  </Typography>
                  <div className="flex flex-wrap gap-2">
                    {(catalog?.presets || []).map((p) => (
                      <Button
                        key={p.presetKey}
                        size="sm"
                        variant={presetKey === p.presetKey ? 'primary' : 'outline'}
                        onClick={() => applyPresetTemplate(p.presetKey)}
                      >
                        {p.label}
                      </Button>
                    ))}
                  </div>
                </div>

                <label className="space-y-1.5 text-xs">
                  <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    Accent Palette Preset
                  </span>
                  <select
                    aria-label="Accent Palette Preset"
                    value={accentPreset}
                    onChange={(e) => setAccentPreset(e.target.value as SeasonalAccentPreset)}
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    {(catalog?.accents || []).map((acc) => (
                      <option key={acc.key} value={acc.key}>
                        {acc.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Wallpaper Selection & Safe Asset Upload */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Typography variant="caption" weight="bold" color="textPrimary">
                    Backdrop Wallpaper (Optional — PNG/JPEG/WebP, max 5 MB)
                  </Typography>
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void handleUploadFile(e.target.files?.[0])}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      isLoading={uploadMutation.isPending}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Upload Wallpaper
                    </Button>
                    {(wallpaperKey || wallpaperUrl) ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setWallpaperKey(null);
                          setWallpaperUrl(null);
                        }}
                      >
                        Clear Wallpaper
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                  <button
                    type="button"
                    onClick={() => {
                      setWallpaperKey(null);
                      setWallpaperUrl(null);
                    }}
                    className="flex h-16 items-center justify-center rounded-lg border p-2 text-center text-xs font-semibold"
                    style={{
                      borderColor:
                        !wallpaperKey && !wallpaperUrl
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-default)',
                    }}
                  >
                    Gradient Only
                  </button>
                  {(catalog?.curatedWallpapers || []).map((wp) => {
                    const src = BACKGROUND_IMAGE_MAP[wp.id];
                    const selected = wallpaperKey === wp.id && !wallpaperUrl;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        onClick={() => {
                          setWallpaperKey(wp.id);
                          setWallpaperUrl(null);
                        }}
                        className="relative h-16 overflow-hidden rounded-lg border"
                        style={{
                          borderColor: selected
                            ? 'var(--token-semantic-colors-interaction-primary-default)'
                            : 'var(--token-semantic-colors-border-default)',
                          boxShadow: selected
                            ? '0 0 0 1px var(--token-semantic-colors-interaction-primary-default)'
                            : undefined,
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt={wp.label} className="h-full w-full object-cover" />
                        <span className="absolute inset-x-0 bottom-0 bg-black/55 px-1 py-0.5 text-[10px] font-medium text-white truncate">
                          {wp.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {wallpaperUrl ? (
                  <Typography variant="caption" color="textSecondary" className="block truncate">
                    Uploaded asset URL: {wallpaperUrl}
                  </Typography>
                ) : null}
              </div>

              {/* Circle Pattern & Decoration Toggles */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div
                  className="flex items-center justify-between rounded-xl border p-3"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  <div>
                    <Typography variant="bodySm" weight="semibold" color="textPrimary">
                      Orbital &amp; Ornament Circles
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      Shared circle backdrop + festive rings
                    </Typography>
                  </div>
                  <Switch
                    checked={circleEnabled && ornamentCircles}
                    label="Orbital & Ornament Circles"
                    onChange={(next) => {
                      setCircleEnabled(next);
                      setOrnamentCircles(next);
                    }}
                  />
                </div>

                <div
                  className="flex items-center justify-between rounded-xl border p-3"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  <div>
                    <Typography variant="bodySm" weight="semibold" color="textPrimary">
                      Small Christmas Tree
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      Full hero treatment; subtler on dashboard
                    </Typography>
                  </div>
                  <Switch
                    checked={treeEnabled}
                    label="Small Christmas Tree"
                    onChange={setTreeEnabled}
                  />
                </div>
              </div>

              <section className="space-y-3 rounded-xl border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                <Typography variant="bodySm" weight="semibold" color="textPrimary">
                  Seasonal experiences
                </Typography>
                <Typography variant="caption" color="textSecondary" className="block">
                  Choose a small original travel scene. Preview before publishing. Visitors who prefer reduced motion see a still illustration.
                </Typography>
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold">Travel scene</span>
                  <select
                    aria-label="Travel scene"
                    value={scene}
                    onChange={event => {
                      const next = SEASONAL_EXPERIENCE_SCENES.find(key => key === event.target.value);
                      if (next) setScene(next);
                    }}
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: 'var(--token-semantic-colors-border-default)', backgroundColor: 'var(--token-semantic-colors-surface-raised)', color: 'var(--token-semantic-colors-text-primary)' }}
                  >
                    <option value="none">None · no animated scene</option>
                    <option value="snowfall">Gentle snowfall</option>
                    <option value="ice-skating">Winter ice skating</option>
                    <option value="camping">Camping under the stars</option>
                    <option value="fishing">Lakeside fishing</option>
                    <option value="resting">Rest by the trail</option>
                  </select>
                </label>
                <div className="flex items-center justify-between gap-2">
                  <Typography variant="caption" color="textSecondary">Static frost dots (independent of the Christmas tree)</Typography>
                  <Switch checked={snowDots} label="Static frost dots" onChange={setSnowDots} />
                </div>
              </section>

              {/* Schedule Window */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-xs">
                  <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    Schedule Start ({adminTz})
                  </span>
                  <input
                    type="datetime-local"
                    value={startsAtLocal}
                    onChange={(e) => setStartsAtLocal(e.target.value)}
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  />
                </label>

                <label className="space-y-1.5 text-xs">
                  <span className="font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    Auto-Expiry End ({adminTz}, required to publish or schedule)
                  </span>
                  <input
                    type="datetime-local"
                    ref={expiryInputRef}
                    value={endsAtLocal}
                    aria-invalid={Boolean(expiryError)}
                    aria-describedby={expiryError ? 'seasonal-expiry-error' : undefined}
                    onChange={(e) => {
                      setEndsAtLocal(e.target.value);
                      setExpiryError(null);
                    }}
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                    style={{
                      borderColor: 'var(--token-semantic-colors-border-default)',
                      backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  />
                  {expiryError && (
                    <span id="seasonal-expiry-error" role="alert" className="block" style={{ color: 'var(--token-semantic-colors-feedback-error-text)' }}>
                      {expiryError}
                    </span>
                  )}
                </label>
              </div>

              {/* Action Buttons */}
              <div
                className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
              >
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    isLoading={createMutation.isPending || updateMutation.isPending}
                    onClick={() => void handleSaveDraftOrSchedule(false)}
                  >
                    Save Draft
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    isLoading={createMutation.isPending || updateMutation.isPending}
                    onClick={() => void handleSaveDraftOrSchedule(true)}
                  >
                    Schedule Window
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    isLoading={publishMutation.isPending}
                    onClick={confirmPublishNow}
                  >
                    Publish Now
                  </Button>
                </div>

                {selectedTheme ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedTheme.status !== 'disabled' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        isLoading={disableMutation.isPending}
                        onClick={handleDisable}
                      >
                        Disable
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="danger"
                      isLoading={rollbackMutation.isPending}
                      onClick={() => handleRollback()}
                    >
                      Roll Back
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
