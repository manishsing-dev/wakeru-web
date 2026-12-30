'use client';

import React, { useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BACKGROUND_IMAGE_MAP } from '@/constants/backgroundImages';
import { themePresets, type ThemePreset } from '@/design-system/tokens/generated';
import { LANDING_ACCENTS } from '@/features/appearance/landingAccents';
import { WallpaperGallery } from '@/features/appearance/WallpaperGallery';
import { BackgroundPatternSettingsSection } from '@/features/appearance/BackgroundPatternSettingsSection';
import type { IContrastValidationResult, ICustomThemeData } from '@/api/users';
import {
  useApplyCustomTheme,
  useCreateCustomTheme,
  useDeleteCustomTheme,
  useUpdateCustomTheme,
  useUserPreferences,
  useValidateContrast,
} from '@/hooks/useUsers';
import { showConfirmDialog } from '@/stores/dialog.store';
import {
  THEME_PRESET_META,
  useThemeStore,
  type CardStyle,
  type FontPreset,
  type ThemeMode,
} from '@/stores/theme.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';
import { WorkspaceHeaderPattern } from '@/design-system/components/WorkspaceHeaderPattern';

type AppearanceTab = 'theme' | 'custom' | 'canvas' | 'typography';

const CARD_STYLES: Array<{ key: CardStyle; label: string; description: string }> = [
  { key: 'solid', label: 'Solid', description: 'Opaque crisp elevated surfaces' },
  { key: 'glass', label: 'Frosted Glass', description: 'Translucent blur layer' },
  { key: 'soft', label: 'Soft Tint', description: 'Warm subtle tinted fill' },
  { key: 'outlined', label: 'Outlined', description: 'Clear, defined card edges' },
];

const FONT_PRESETS: Array<{
  key: FontPreset;
  label: string;
  sample: string;
  previewText: string;
  fontFamily: string;
}> = [
  {
    key: 'system',
    label: 'System Sans',
    sample: 'Clean & sharp default',
    previewText: 'Tokyo & Kyoto · ¥48,500',
    fontFamily: 'var(--token-primitive-font-family-sans)',
  },
  {
    key: 'rounded',
    label: 'Rounded UI',
    sample: 'Friendly geometric cadence',
    previewText: 'Tokyo & Kyoto · ¥48,500',
    fontFamily: 'ui-rounded, "Hiragino Maru Gothic ProN", Quicksand, sans-serif',
  },
  {
    key: 'serif',
    label: 'Editorial Serif',
    sample: 'Warm magazine contrast',
    previewText: 'Tokyo & Kyoto · ¥48,500',
    fontFamily: 'Georgia, Cambria, "Times New Roman", Times, serif',
  },
  {
    key: 'mono',
    label: 'Monospace',
    sample: 'Tabular fintech precision',
    previewText: 'Tokyo & Kyoto · ¥48,500',
    fontFamily: 'var(--token-primitive-font-family-mono)',
  },
];

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

/**
 * Lightweight, illustrative workspace specimen. Its colours are the real
 * scoped Wakeru preset tokens, not invented hex values or personal trip data.
 * No image/animation/fetch is needed for any of the fourteen previews.
 */
function WorkspaceSpecimen({
  theme,
  material = 'solid',
  large = false,
}: {
  theme?: ThemePreset;
  material?: CardStyle;
  large?: boolean;
}) {
  const primary = 'var(--token-semantic-colors-interaction-primary-default)';
  const raised = 'var(--token-semantic-colors-surface-raised)';
  const sunken = 'var(--token-semantic-colors-surface-sunken)';
  const muted = 'var(--token-semantic-colors-text-tertiary)';
  const border = 'var(--token-semantic-colors-border-subtle)';
  const surface = material === 'glass'
    ? `color-mix(in oklab, ${raised} 74%, transparent)`
    : material === 'soft' ? sunken : raised;

  return (
    <div
      aria-hidden="true"
      data-theme={theme}
      data-studio-preview={large ? 'active' : 'preset'}
      className={`relative min-w-0 overflow-hidden rounded-xl border p-1.5 sm:p-2 ${large ? 'h-24' : 'h-[88px]'}`}
      style={{
        backgroundColor: 'var(--token-semantic-colors-surface-background)',
        borderColor: border,
        color: 'var(--token-semantic-colors-text-primary)',
      }}
    >
      <div className="grid h-full min-h-0 grid-cols-[minmax(1.25rem,24%)_minmax(0,1fr)] gap-1.5">
        <div className="flex min-h-0 min-w-0 flex-col gap-1 rounded-md border p-1.5" style={{ backgroundColor: raised, borderColor: border }}>
          <span className="h-2 w-full max-w-7 rounded" style={{ backgroundColor: primary }} />
          <span className="h-1.5 rounded" style={{ backgroundColor: sunken }} />
          <span className="h-1.5 w-3/4 rounded" style={{ backgroundColor: muted, opacity: 0.5 }} />
          <span className="h-1.5 w-2/3 rounded" style={{ backgroundColor: muted, opacity: 0.35 }} />
        </div>
        <div className="flex min-h-0 min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center justify-between gap-1">
            <span className="truncate text-[9px] font-bold">Your trips</span>
            <span className="h-3 w-5 shrink-0 rounded-full" style={{ backgroundColor: primary }} />
          </div>
          <div
            className="relative flex min-h-0 flex-1 flex-col justify-center overflow-hidden rounded-md border p-1.5"
            style={{
              backgroundImage: `linear-gradient(125deg, ${primary}, var(--token-semantic-colors-interaction-secondary-default))`,
              borderColor: border,
            }}
          >
            <div
              className="relative w-4/5 max-w-48 rounded-sm border p-1"
              style={{
                backgroundColor: surface,
                borderColor: material === 'outlined' ? 'var(--token-semantic-colors-border-strong)' : border,
                borderWidth: material === 'outlined' ? 2 : 1,
              }}
            >
              <span className="block h-1.5 w-3/4 rounded-full" style={{ backgroundColor: primary }} />
              <span className="mt-1 block h-1 w-1/2 rounded-full" style={{ backgroundColor: muted }} />
            </div>
          </div>
          <div className="flex gap-1">
            <span className="h-2 flex-1 rounded" style={{ backgroundColor: raised, border: `1px solid ${border}` }} />
            <span className="h-2 flex-1 rounded" style={{ backgroundColor: sunken }} />
            <span className="h-2 flex-1 rounded" style={{ backgroundColor: primary }} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppearanceClient() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const blurSliderId = useId();
  const zoomSliderId = useId();

  const {
    mode,
    preset,
    landingAccent,
    fontPreset,
    cardStyle,
    backgroundType,
    backgroundImage,
    backgroundBlur,
    backgroundImagePosition,
    setMode,
    setPreset,
    setLandingAccent,
    setFontPreset,
    setCardStyle,
    setBackgroundType,
    setBackgroundImage,
    setBackgroundBlur,
    setBackgroundImagePosition,
    resetToDefaults,
  } = useThemeStore();

  const [activeTab, setActiveTab] = useState<AppearanceTab>('theme');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [repositionOpen, setRepositionOpen] = useState(false);

  const preferencesQuery = useUserPreferences();
  const createCustomTheme = useCreateCustomTheme();
  const updateCustomTheme = useUpdateCustomTheme();
  const deleteCustomTheme = useDeleteCustomTheme();
  const applyCustomTheme = useApplyCustomTheme();
  const validateContrast = useValidateContrast();

  const savedPrefs = preferencesQuery.data as
    | {
        customThemes?: ICustomThemeData[];
        activeCustomThemeId?: string;
        appearance?: {
          customThemes?: ICustomThemeData[];
          activeCustomThemeId?: string;
        };
      }
    | null
    | undefined;
  const customThemes = useMemo(() => {
    const nested = savedPrefs?.appearance?.customThemes;
    if (Array.isArray(nested)) return nested;
    return Array.isArray(savedPrefs?.customThemes) ? savedPrefs.customThemes : [];
  }, [savedPrefs]);
  const activeCustomThemeId =
    savedPrefs?.appearance?.activeCustomThemeId ?? savedPrefs?.activeCustomThemeId;

  const [editingThemeId, setEditingThemeId] = useState<string | null>(null);
  const [applyingThemeId, setApplyingThemeId] = useState<string | null>(null);
  const [deletingThemeId, setDeletingThemeId] = useState<string | null>(null);

  const [themeName, setThemeName] = useState('');
  const [themeDescription, setThemeDescription] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#2563EB');
  const [secondaryColor, setSecondaryColor] = useState('#0F766E');
  const [accentColor, setAccentColor] = useState('#F59E0B');
  const [neutralLight, setNeutralLight] = useState('#F8FAFC');
  const [neutralDark, setNeutralDark] = useState('#0F172A');
  const [contrastResult, setContrastResult] = useState<IContrastValidationResult | null>(null);

  const [dragPos, setDragPos] = useState<{ x: number; y: number; scale: number }>(
    () => backgroundImagePosition ?? { x: 0, y: 0, scale: 1 },
  );
  const dragStartRef = useRef<{ clientX: number; clientY: number; x: number; y: number } | null>(
    null,
  );

  const presetKeys = themePresets;

  const resolvedPreviewUrl = useMemo(() => {
    if (!backgroundImage) return '';
    if (backgroundImage.startsWith('http') || backgroundImage.startsWith('data:')) return backgroundImage;
    return BACKGROUND_IMAGE_MAP[backgroundImage] || '';
  }, [backgroundImage]);

  const handleUploadWallpaper = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast.warning('Invalid File', 'Please pick an image file for wallpaper.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      showToast.warning('Image Too Large', 'Keep custom wallpapers under 4 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl) {
        setBackgroundImage(dataUrl);
        setBackgroundType('image');
        showToast.success('Wallpaper Applied', 'Custom background image saved.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApplyUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      showToast.warning('Invalid URL', 'Enter a valid http(s) image URL.');
      return;
    }
    setBackgroundImage(trimmed);
    setBackgroundType('image');
    setImageUrlInput('');
    showToast.success('Wallpaper Updated', 'Remote wallpaper URL applied.');
  };

  const handleOpenReposition = () => {
    setDragPos(backgroundImagePosition ?? { x: 0, y: 0, scale: 1 });
    setRepositionOpen(true);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      x: dragPos.x,
      y: dragPos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.clientX;
    const dy = e.clientY - start.clientY;
    setDragPos((prev) => ({
      ...prev,
      x: Math.max(-180, Math.min(180, Math.round(start.x + dx))),
      y: Math.max(-180, Math.min(180, Math.round(start.y + dy))),
    }));
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
  };

  const handleSaveReposition = () => {
    setBackgroundImagePosition(dragPos);
    setRepositionOpen(false);
    showToast.success('Saved', 'Background focal alignment updated.');
  };

  const handleReset = () => {
    showConfirmDialog({
      title: 'Reset Appearance?',
      message: 'Restore the default theme, landing-page color, typography, cards, and canvas.',
      confirmLabel: 'Reset Defaults',
      destructive: true,
      onConfirm: () => {
        resetToDefaults();
        showToast.info('Reset Complete', 'Restored default appearance settings.');
      },
    });
  };

  const resetThemeEditor = () => {
    setEditingThemeId(null);
    setThemeName('');
    setThemeDescription('');
    setPrimaryColor('#2563EB');
    setSecondaryColor('#0F766E');
    setAccentColor('#F59E0B');
    setNeutralLight('#F8FAFC');
    setNeutralDark('#0F172A');
    setContrastResult(null);
  };

  const handleLoadThemeIntoEditor = (theme: ICustomThemeData) => {
    setEditingThemeId(theme.id);
    setThemeName(theme.name);
    setThemeDescription(theme.description || '');
    const colors = theme.tokens?.colors || {};
    setPrimaryColor(colors.primary || '#2563EB');
    setSecondaryColor(colors.secondary || '#0F766E');
    setAccentColor(colors.accent || '#F59E0B');
    setNeutralLight(colors.neutralLight || '#F8FAFC');
    setNeutralDark(colors.neutralDark || '#0F172A');
    setContrastResult(null);
  };

  const handleCheckContrast = async () => {
    try {
      const result = await validateContrast.mutateAsync({
        color1: primaryColor,
        color2: neutralLight,
      });
      if (result) {
        setContrastResult(result);
        showToast.info(
          `WCAG ${result.wcagLevel}`,
          `Contrast ratio between Primary and Surface Light is ${result.ratio}:1.`,
        );
      }
    } catch (err: unknown) {
      showToast.error(
        'Contrast Check Failed',
        err instanceof Error ? err.message : 'Unable to validate colors.',
      );
    }
  };

  const handleSaveCustomTheme = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = themeName.trim();
    if (!trimmedName) {
      showToast.warning('Theme Name Required', 'Give your custom theme a name.');
      return;
    }

    const payload = {
      name: trimmedName,
      description: themeDescription.trim() || 'Custom studio palette',
      tokens: {
        colors: {
          primary: primaryColor,
          secondary: secondaryColor,
          accent: accentColor,
          neutralLight,
          neutralDark,
        },
      },
    };

    try {
      if (editingThemeId) {
        await updateCustomTheme.mutateAsync({ themeId: editingThemeId, payload });
        showToast.success('Custom Theme Updated', `"${trimmedName}" saved.`);
      } else {
        await createCustomTheme.mutateAsync(payload);
        showToast.success('Custom Theme Created', `"${trimmedName}" added to your themes.`);
      }
      resetThemeEditor();
    } catch (err: unknown) {
      showToast.error(
        'Save Failed',
        err instanceof Error ? err.message : 'Unable to save custom theme.',
      );
    }
  };

  const handleApplySavedCustomTheme = async (themeId: string, name: string) => {
    setApplyingThemeId(themeId);
    try {
      await applyCustomTheme.mutateAsync(themeId);
      showToast.success('Custom Theme Applied', `Active custom theme: ${name}.`);
    } catch (err: unknown) {
      showToast.error(
        'Apply Failed',
        err instanceof Error ? err.message : 'Unable to apply custom theme.',
      );
    } finally {
      setApplyingThemeId(null);
    }
  };

  const handleDeleteSavedCustomTheme = (themeId: string, name: string) => {
    showConfirmDialog({
      title: `Delete "${name}"?`,
      message: 'This removes the custom theme palette from your account.',
      confirmLabel: 'Delete Theme',
      destructive: true,
      onConfirm: async () => {
        setDeletingThemeId(themeId);
        try {
          await deleteCustomTheme.mutateAsync(themeId);
          if (editingThemeId === themeId) {
            resetThemeEditor();
          }
          showToast.info('Deleted', `Removed custom theme "${name}".`);
        } catch (err: unknown) {
          showToast.error(
            'Delete Failed',
            err instanceof Error ? err.message : 'Unable to delete custom theme.',
          );
        } finally {
          setDeletingThemeId(null);
        }
      },
    });
  };

  const activeMeta = THEME_PRESET_META[preset];

  return (
    <div className="workspace-page w-full min-w-0 space-y-5">
      {/* Studio header: compact, readable on any wallpaper */}
      <Card variant="solid" padding="md" data-workspace-pattern-header="" className="grid min-w-0 items-center gap-4 xl:grid-cols-[minmax(0,0.65fr)_minmax(0,1.35fr)]">
        <WorkspaceHeaderPattern side="left" />
        <header className="min-w-0 space-y-3">
          <div className="min-w-0">
            <Typography variant="caption" weight="bold" color="textSecondary" className="block uppercase tracking-wide">
              Personalization
            </Typography>
            <Typography variant="h2" weight="bold" color="textPrimary">
              Appearance Studio
            </Typography>
            <Typography variant="caption" color="textSecondary" className="block">
              Make Wakeru feel like yours, from palette to canvas.
            </Typography>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.back()}
              leftIcon={<AppIcon name="arrow-left" size={16} />}
            >
              Back
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleReset}
              leftIcon={<AppIcon name="refresh-cw" size={14} />}
            >
              Reset Defaults
            </Button>
          </div>
        </header>

        {/* Current preferences, not a separate editor; all existing setters are unchanged. */}
        <div
          className="grid min-w-0 items-center gap-4 rounded-xl border p-3.5 md:grid-cols-[minmax(0,1fr)_minmax(10rem,0.55fr)]"
          style={{
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
          }}
        >
          <div className="min-w-0 space-y-3">
            <div>
              <Typography variant="caption" color="textSecondary" weight="bold" className="block">
                Current appearance
              </Typography>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Typography variant="h3" weight="bold" color="textPrimary">
                  {activeMeta?.name || preset}
                </Typography>
                <Badge variant="success" size="sm">Active preset</Badge>
              </div>
              <Typography variant="caption" color="textSecondary" className="block">
                {activeMeta?.description}
              </Typography>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2" aria-label="Current appearance settings">
              <span className="text-xs font-medium" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                <span className="font-bold text-primary">Cards:</span> {CARD_STYLES.find(item => item.key === cardStyle)?.label}
              </span>
              <span className="text-xs font-medium" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                <span className="font-bold text-primary">Type:</span> {FONT_PRESETS.find(item => item.key === fontPreset)?.label}
              </span>
              <span className="text-xs font-medium" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                <span className="font-bold text-primary">Canvas:</span> {backgroundType === 'image' ? 'Wallpaper' : backgroundType === 'video' ? 'Video' : 'Solid'}
              </span>
            </div>
            <div
              role="group"
              aria-label="Color mode"
              className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-full border p-1"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)', backgroundColor: 'var(--token-semantic-colors-surface-raised)' }}
            >
              {([
                { key: 'system', label: 'System', icon: 'sliders' as const },
                { key: 'light', label: 'Light', icon: 'sun' as const },
                { key: 'dark', label: 'Dark', icon: 'moon' as const },
              ] as const).map((item) => {
                const selected = mode === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setMode(item.key as ThemeMode)}
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{
                      backgroundColor: selected ? 'var(--token-semantic-colors-interaction-primary-default)' : 'transparent',
                      color: selected ? 'var(--token-semantic-colors-interaction-on-primary)' : 'var(--token-semantic-colors-text-secondary)',
                      outlineColor: 'var(--token-semantic-colors-focus-ring)',
                    }}
                  >
                    <AppIcon name={item.icon} size={13} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="hidden min-w-0 space-y-1.5 md:block">
            <Typography variant="caption" color="textSecondary" weight="bold" className="block">Workspace preview</Typography>
            <WorkspaceSpecimen material={cardStyle} large />
            <Typography variant="caption" color="textSecondary" className="block">Illustrative palette and card treatment</Typography>
          </div>
        </div>
      </Card>

      <SegmentedTabs<AppearanceTab>
        tabs={[
          { key: 'theme', label: `${presetKeys.length} Theme Presets`, icon: 'palette' },
          { key: 'custom', label: `Custom Themes (${customThemes.length})`, icon: 'sliders' },
          { key: 'canvas', label: 'Backdrop & Wallpaper', icon: 'image' },
          { key: 'typography', label: 'Cards & Typography', icon: 'layout-grid' },
        ]}
        activeKey={activeTab}
        onChange={setActiveTab}
        ariaLabel="Appearance sections"
        className="grid! grid-cols-2 sm:flex! [&>button]:min-w-0 [&>button]:whitespace-normal!"
      />

      {/* TAB 1: CURATED THEME PRESETS + LANDING ACCENT */}
      {activeTab === 'theme' ? (
        <div className="space-y-5">
          <Card variant="solid" padding="md" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Typography variant="h3" weight="bold" color="textPrimary">Theme collection</Typography>
                <Typography variant="caption" color="textSecondary" className="block">
                  Choose from {presetKeys.length} curated palettes. Each miniature shows the preset’s canvas, cards and accents.
                </Typography>
              </div>
              <Badge variant="neutral" size="sm">Tap to apply</Badge>
            </div>
            <div className="grid grid-cols-1 items-stretch gap-3 min-[360px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {presetKeys.map((presetKey) => {
                const meta = THEME_PRESET_META[presetKey];
                const selected = preset === presetKey;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    data-theme={presetKey}
                    data-theme-tile={presetKey}
                    aria-pressed={selected}
                    onClick={() => setPreset(presetKey)}
                    className="group flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl border p-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-3"
                    style={{
                      backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                      borderColor: selected ? 'var(--token-semantic-colors-interaction-primary-default)' : 'var(--token-semantic-colors-border-subtle)',
                      outlineColor: 'var(--token-semantic-colors-focus-ring)',
                      boxShadow: selected ? 'inset 0 0 0 1px var(--token-semantic-colors-interaction-primary-default)' : 'var(--token-semantic-shadows-card)',
                    }}
                  >
                    <WorkspaceSpecimen theme={presetKey} />
                    <div className="flex min-w-0 items-start justify-between gap-1.5">
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span aria-hidden="true" className="shrink-0 text-sm leading-none">{meta.emoji}</span>
                          <span className="break-words text-xs font-bold sm:text-sm" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                            {meta.name}
                          </span>
                        </div>
                        <span className="block text-[10px] font-medium" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                          {meta.isDark ? 'Dark palette' : 'Light palette'}
                        </span>
                      </div>
                      {selected ? (
                        <AppIcon name="check-circle" size={17} className="shrink-0" color="var(--token-semantic-colors-interaction-primary-default)" />
                      ) : null}
                    </div>
                    <p className="line-clamp-2 flex-1 text-[11px] leading-relaxed" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                      {meta.description}
                    </p>
                    <div className="flex items-center justify-between gap-1.5">
                      <div aria-hidden="true" className="flex flex-wrap gap-1">
                        {[
                          'var(--token-semantic-colors-interaction-primary-default)',
                          'var(--token-semantic-colors-interaction-secondary-default)',
                          'var(--token-semantic-colors-interaction-info-default)',
                          'var(--token-semantic-colors-surface-sunken)',
                        ].map(color => <span key={color} className="h-3 w-3 rounded-full border" style={{ backgroundColor: color, borderColor: 'var(--token-semantic-colors-border-subtle)' }} />)}
                      </div>
                      {selected ? <span className="text-[10px] font-bold" style={{ color: 'var(--token-semantic-colors-interaction-primary-default)' }}>Active</span> : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card variant="solid" padding="md" className="space-y-4">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Landing Page Accent
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Change the public landing page buttons and highlights without changing your workspace theme.
              </Typography>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {LANDING_ACCENTS.map((accent) => {
                const selected = landingAccent === accent.key;
                return (
                  <button
                    key={accent.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setLandingAccent(accent.key)}
                    className="flex min-h-14 cursor-pointer items-center justify-between gap-3 border p-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: selected
                        ? accent.primary
                        : 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: selected
                        ? `color-mix(in srgb, ${accent.primary} 8%, var(--token-semantic-colors-surface-raised))`
                        : 'var(--token-semantic-colors-surface-raised)',
                      outlineColor: accent.primary,
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="h-7 w-7 shrink-0 rounded-full border"
                        style={{
                          backgroundColor: accent.primary,
                          borderColor: 'var(--token-semantic-colors-border-subtle)',
                        }}
                      />
                      <span className="min-w-0 truncate">
                        <Typography variant="bodySm" weight="semibold" color="textPrimary" truncate>
                          {accent.label}
                        </Typography>
                        {accent.key === 'teal' ? (
                          <Typography variant="caption" color="textSecondary" className="block">
                            Default
                          </Typography>
                        ) : null}
                      </span>
                    </span>
                    {selected ? (
                      <AppIcon name="check-circle" size={17} color={accent.primary} />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      ) : null}

      {/* TAB 2: CUSTOM THEMES */}
      {activeTab === 'custom' ? (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <Card variant="solid" padding="md" className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Typography variant="h3" weight="bold" color="textPrimary">
                  {editingThemeId ? 'Edit Custom Theme' : 'Create Custom Theme'}
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Design your own palette and verify WCAG AA/AAA readability contrast.
                </Typography>
              </div>
              {editingThemeId ? (
                <Button size="sm" variant="outline" onClick={resetThemeEditor}>
                  New Theme
                </Button>
              ) : null}
            </div>

            <form onSubmit={(e) => void handleSaveCustomTheme(e)} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Theme Name"
                  placeholder="Kyoto Sunset"
                  value={themeName}
                  onChangeText={setThemeName}
                  required
                />
                <Input
                  label="Description"
                  placeholder="Warm slate & amber accents"
                  value={themeDescription}
                  onChangeText={setThemeDescription}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {[
                  { label: 'Primary', value: primaryColor, setter: setPrimaryColor },
                  { label: 'Secondary', value: secondaryColor, setter: setSecondaryColor },
                  { label: 'Accent', value: accentColor, setter: setAccentColor },
                  { label: 'Surface Light', value: neutralLight, setter: setNeutralLight },
                  { label: 'Surface Dark', value: neutralDark, setter: setNeutralDark },
                ].map((swatch) => (
                  <label key={swatch.label} className="space-y-1 text-xs">
                    <span
                      className="block font-semibold"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      {swatch.label}
                    </span>
                    <div
                      className="flex items-center gap-2 border px-2.5 py-1.5"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: 'var(--token-component-colors-input-border)',
                        backgroundColor: 'var(--token-component-colors-input-background)',
                      }}
                    >
                      <input
                        type="color"
                        value={swatch.value}
                        onChange={(e) => {
                          swatch.setter(e.target.value.toUpperCase());
                          setContrastResult(null);
                        }}
                        className="h-6 w-7 shrink-0 cursor-pointer border-0 bg-transparent p-0"
                      />
                      <span
                        className="truncate font-mono text-xs font-semibold"
                        style={{ color: 'var(--token-component-colors-input-text)' }}
                      >
                        {swatch.value.toUpperCase()}
                      </span>
                    </div>
                  </label>
                ))}
              </div>

              {/* Live Custom Palette Specimen */}
              <div
                className="space-y-2.5 border p-3.5"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: neutralLight,
                  color: neutralDark,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">
                    {themeName.trim() || 'Live Palette Preview'}
                  </span>
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{
                      backgroundColor: accentColor,
                      color: neutralDark,
                    }}
                  >
                    Accent Tag
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-semibold"
                    style={{
                      backgroundColor: primaryColor,
                      color: neutralLight,
                    }}
                  >
                    Primary Action
                  </span>
                  <span
                    className="inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-semibold"
                    style={{
                      backgroundColor: secondaryColor,
                      color: neutralLight,
                    }}
                  >
                    Secondary Action
                  </span>
                </div>
              </div>

              {/* WCAG Contrast Validator */}
              <div
                className="flex flex-wrap items-center justify-between gap-3 border p-3"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <div className="min-w-0">
                  <Typography variant="caption" weight="bold" color="textPrimary" className="block">
                    Contrast Check (Primary vs Surface Light)
                  </Typography>
                  <Typography variant="caption" color="textSecondary" className="block">
                    {contrastResult
                      ? `Ratio ${contrastResult.ratio}:1 · WCAG ${contrastResult.wcagLevel}`
                      : 'Verify readability contrast before saving.'}
                  </Typography>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {contrastResult ? (
                    <Badge
                      variant={
                        contrastResult.wcagLevel === 'FAIL'
                          ? 'danger'
                          : contrastResult.wcagLevel === 'AA'
                            ? 'warning'
                            : 'success'
                      }
                      size="sm"
                    >
                      {contrastResult.wcagLevel}
                    </Badge>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    isLoading={validateContrast.isPending}
                    onClick={() => void handleCheckContrast()}
                  >
                    Validate Contrast
                  </Button>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                {editingThemeId ? (
                  <Button type="button" variant="outline" size="sm" onClick={resetThemeEditor}>
                    Cancel
                  </Button>
                ) : null}
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={createCustomTheme.isPending || updateCustomTheme.isPending}
                  leftIcon={<AppIcon name="check" size={14} />}
                >
                  {editingThemeId ? 'Save Changes' : 'Create Custom Theme'}
                </Button>
              </div>
            </form>
          </Card>

          <Card variant="solid" padding="md" className="space-y-3 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Saved Custom Themes
              </Typography>
              <Badge variant="neutral" size="sm">
                {customThemes.length}
              </Badge>
            </div>

            {customThemes.length === 0 ? (
              <div
                className="border border-dashed px-4 py-8 text-center text-xs"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                You have not saved any custom themes yet. Create one on the left to build your library.
              </div>
            ) : (
              <div className="space-y-2.5">
                {customThemes.map((ct) => {
                  const isActive =
                    Boolean(ct.isActive) || activeCustomThemeId === ct.id;
                  const colors = ct.tokens?.colors || {};
                  const isApplyingThis = applyingThemeId === ct.id;
                  const isDeletingThis = deletingThemeId === ct.id;

                  return (
                    <div
                      key={ct.id}
                      className="space-y-3 border p-3.5 transition-colors"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        borderColor: isActive
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-subtle)',
                        backgroundColor: isActive
                          ? 'var(--token-semantic-colors-interaction-primary-soft)'
                          : 'var(--token-semantic-colors-surface-sunken)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Typography variant="bodySm" weight="bold" color="textPrimary" truncate>
                              {ct.name}
                            </Typography>
                            {isActive ? (
                              <Badge variant="success" size="sm">
                                ACTIVE
                              </Badge>
                            ) : null}
                          </div>
                          {ct.description ? (
                            <Typography variant="caption" color="textSecondary" className="block">
                              {ct.description}
                            </Typography>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 gap-1">
                          {Object.entries(colors)
                            .slice(0, 5)
                            .map(([k, hex]) => (
                              <span
                                key={k}
                                title={`${k}: ${hex}`}
                                className="inline-block h-4 w-4 rounded-full border"
                                style={{
                                  borderColor: 'var(--token-semantic-colors-border-default)',
                                  backgroundColor: String(hex),
                                }}
                              />
                            ))}
                        </div>
                      </div>

                      <div
                        className="flex flex-wrap items-center gap-1.5 border-t pt-2.5"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        <Button
                          size="sm"
                          variant={isActive ? 'secondary' : 'primary'}
                          isLoading={isApplyingThis}
                          disabled={
                            (applyingThemeId !== null && !isApplyingThis) || isDeletingThis
                          }
                          onClick={() => void handleApplySavedCustomTheme(ct.id, ct.name)}
                        >
                          {isActive ? 'Applied' : 'Apply'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isApplyingThis || isDeletingThis}
                          onClick={() => handleLoadThemeIntoEditor(ct)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          isLoading={isDeletingThis}
                          disabled={
                            isApplyingThis || (deletingThemeId !== null && !isDeletingThis)
                          }
                          onClick={() => handleDeleteSavedCustomTheme(ct.id, ct.name)}
                          leftIcon={<AppIcon name="trash-2" size={13} />}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* TAB 3: BACKDROP & WALLPAPER */}
      {activeTab === 'canvas' ? (
        <Card variant="solid" padding="md" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Background Mode
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Switch between a clean solid theme canvas or ambient cover photography.
              </Typography>
            </div>

            <div
              role="group"
              aria-label="Background mode"
              className="flex shrink-0 items-center gap-1 border p-1"
              style={{
                borderRadius: 'var(--token-semantic-radii-pill)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              }}
            >
              <button
                type="button"
                aria-pressed={backgroundType === 'color'}
                onClick={() => setBackgroundType('color')}
                className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor:
                    backgroundType === 'color'
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'transparent',
                  color:
                    backgroundType === 'color'
                      ? 'var(--token-semantic-colors-interaction-on-primary)'
                      : 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                Solid Canvas
              </button>
              <button
                type="button"
                aria-pressed={backgroundType === 'image'}
                onClick={() => setBackgroundType('image')}
                className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor:
                    backgroundType === 'image'
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'transparent',
                  color:
                    backgroundType === 'image'
                      ? 'var(--token-semantic-colors-interaction-on-primary)'
                      : 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                Wallpaper Image
              </button>
            </div>
          </div>

          {backgroundType === 'image' ? (
            <div
              className="space-y-4 border-t pt-4"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadWallpaper}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  leftIcon={<AppIcon name="upload" size={15} />}
                >
                  Upload Custom Image
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleOpenReposition}
                  leftIcon={<AppIcon name="move" size={15} />}
                >
                  Reposition &amp; Zoom
                </Button>
              </div>

              <div
                className="flex flex-col gap-2 sm:flex-row sm:items-end"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplyUrl();
                  }
                }}
              >
                <div className="min-w-0 flex-1">
                  <Input
                    label="Custom Image URL"
                    placeholder="https://images.example.com/wallpaper.jpg"
                    value={imageUrlInput}
                    onChangeText={setImageUrlInput}
                  />
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleApplyUrl}
                  className="self-start sm:shrink-0 sm:self-auto"
                >
                  Apply URL
                </Button>
              </div>

              <div
                className="space-y-1.5 border p-3"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <label
                    htmlFor={blurSliderId}
                    className="font-semibold"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    Backdrop Blur &amp; Dimming
                  </label>
                  <span
                    className="font-bold tabular-nums"
                    style={{
                      ...NUMERIC_STYLE,
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    {backgroundBlur === 0 ? '0% · Transparent (no shade)' : `${backgroundBlur}%`}
                  </span>
                </div>
                <input
                  id={blurSliderId}
                  type="range"
                  min={0}
                  max={100}
                  value={backgroundBlur}
                  onChange={(e) => setBackgroundBlur(Number(e.target.value))}
                  className="w-full cursor-pointer"
                />
                <div
                  className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]"
                  style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                >
                  <span>
                    {cardStyle === 'glass'
                      ? 'Frosted Glass cards are active — wallpaper shines softly through panels.'
                      : 'Cards are currently opaque. Switch to Frosted Glass for translucent panels.'}
                  </span>
                  {cardStyle !== 'glass' ? (
                    <button
                      type="button"
                      onClick={() => setCardStyle('glass')}
                      className="cursor-pointer rounded-full px-2.5 py-0.5 font-semibold transition-colors"
                      style={{
                        backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                        color: 'var(--token-semantic-colors-interaction-primary-default)',
                      }}
                    >
                      Use Frosted Glass
                    </button>
                  ) : null}
                </div>
              </div>

              <WallpaperGallery
                selected={backgroundImage}
                active={backgroundType === 'image'}
                onApply={(id) => { setBackgroundImage(id); setBackgroundType('image'); }}
                onReset={() => setBackgroundType('color')}
              />
            </div>
          ) : (
            <WallpaperGallery selected={backgroundImage} active={false}
              onApply={(id) => { setBackgroundImage(id); setBackgroundType('image'); }}
              onReset={() => setBackgroundType('color')} />
          )}
        </Card>
      ) : null}

      {/* TAB 4: CARDS & TYPOGRAPHY */}
      {activeTab === 'typography' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card variant="solid" padding="md" className="space-y-3">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Card Surface Treatment
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Choose how containers separate from the page background.
              </Typography>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {CARD_STYLES.map((styleOpt) => {
                const selected = cardStyle === styleOpt.key;
                return (
                  <button
                    key={styleOpt.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCardStyle(styleOpt.key)}
                    className="flex min-w-0 w-full cursor-pointer flex-col gap-2.5 border p-2.5 text-left transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: selected
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: selected
                        ? 'var(--token-semantic-colors-interaction-primary-soft)'
                        : 'var(--token-semantic-colors-surface-sunken)',
                    }}
                  >
                    <WorkspaceSpecimen material={styleOpt.key} />
                    <div className="flex w-full items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Typography variant="bodySm" weight="bold" color="textPrimary">
                        {styleOpt.label}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {styleOpt.description}
                      </Typography>
                    </div>
                    {selected ? (
                      <AppIcon
                        name="check"
                        size={16}
                        className="shrink-0"
                        color="var(--token-semantic-colors-interaction-primary-default)"
                      />
                    ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card variant="solid" padding="md" className="space-y-3">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                Typography Family
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Adjust the font cadence used across headings, itineraries, and ledgers.
              </Typography>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {FONT_PRESETS.map((font) => {
                const selected = fontPreset === font.key;
                return (
                  <button
                    key={font.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setFontPreset(font.key)}
                    className="flex min-w-0 w-full cursor-pointer flex-col gap-2.5 border p-2.5 text-left transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{
                      borderRadius: 'var(--token-semantic-radii-control)',
                      borderColor: selected
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: selected
                        ? 'var(--token-semantic-colors-interaction-primary-soft)'
                        : 'var(--token-semantic-colors-surface-sunken)',
                    }}
                  >
                    <span
                      className="flex min-h-[88px] w-full min-w-0 flex-col justify-center rounded-lg border px-3 py-2"
                      style={{ fontFamily: font.fontFamily, borderColor: 'var(--token-semantic-colors-border-subtle)', backgroundColor: 'var(--token-semantic-colors-surface-raised)', color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      <span className="text-3xl font-bold leading-none" aria-hidden="true">Aa</span>
                      <span className="mt-1 break-words text-xs font-medium">{font.previewText}</span>
                    </span>
                    <div className="flex w-full items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Typography variant="bodySm" weight="bold" color="textPrimary">
                          {font.label}
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          {font.sample}
                        </Typography>
                      </div>
                      {selected ? (
                        <AppIcon name="check" size={16} className="shrink-0" color="var(--token-semantic-colors-interaction-primary-default)" />
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      ) : null}

      {/* Persistent atmosphere controls stay available from every studio tab. */}
      <section aria-label="Workspace atmosphere" className="min-w-0">
        <BackgroundPatternSettingsSection />
      </section>

      {/* Drag & Zoom Wallpaper Reposition Modal */}
      <Modal
        isOpen={repositionOpen}
        onClose={() => setRepositionOpen(false)}
        title="Reposition & Zoom Wallpaper"
        description="Drag inside the preview frame to adjust focal crop, then adjust zoom."
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDragPos({ x: 0, y: 0, scale: 1 })}
            >
              Reset Position
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setRepositionOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleSaveReposition}>
                Save Position
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="relative h-64 w-full cursor-move overflow-hidden border select-none"
            style={{
              borderRadius: 'var(--token-semantic-radii-card)',
              borderColor: 'var(--token-semantic-colors-border-default)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            {resolvedPreviewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolvedPreviewUrl}
                alt="Wallpaper crop preview"
                draggable={false}
                className="h-full w-full object-cover"
                style={{
                  transform: `translate(${dragPos.x}px, ${dragPos.y}px) scale(${dragPos.scale})`,
                }}
              />
            ) : null}
            {/* Subtle Center Focal Crosshair */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <span
                className="h-6 w-6 rounded-full border"
                style={{
                  borderColor: 'color-mix(in oklab, var(--token-semantic-colors-interaction-on-primary) 65%, transparent)',
                  boxShadow: 'var(--token-semantic-shadows-raised)',
                }}
              />
            </div>
          </div>

          <div
            className="space-y-1.5 border p-3"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor={zoomSliderId}
                className="font-semibold"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                Zoom Scale · Offset ({dragPos.x}px, {dragPos.y}px)
              </label>
              <span
                className="font-bold tabular-nums"
                style={{
                  ...NUMERIC_STYLE,
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {dragPos.scale.toFixed(2)}x
              </span>
            </div>
            <input
              id={zoomSliderId}
              type="range"
              min={1}
              max={2.4}
              step={0.05}
              value={dragPos.scale}
              onChange={(e) =>
                setDragPos((prev) => ({ ...prev, scale: Number(e.target.value) }))
              }
              className="w-full cursor-pointer"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
// 'use client';

// import React, { useMemo, useRef, useState } from 'react';
// import { useRouter } from 'next/navigation';
// import { BACKGROUND_IMAGE_MAP } from '@/constants/backgroundImages';
// import { themePresets } from '@/design-system/tokens/generated';
// import { LANDING_ACCENTS } from '@/features/appearance/landingAccents';
// import { BackgroundPatternSettingsSection } from '@/features/appearance/BackgroundPatternSettingsSection';
// import { BackgroundPattern } from '@/components/background-patterns';
// import type { IContrastValidationResult, ICustomThemeData } from '@/api/users';
// import {
//   useApplyCustomTheme,
//   useCreateCustomTheme,
//   useDeleteCustomTheme,
//   useUpdateCustomTheme,
//   useUserPreferences,
//   useValidateContrast,
// } from '@/hooks/useUsers';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import {
//   THEME_PRESET_META,
//   useThemeStore,
//   type CardStyle,
//   type FontPreset,
//   type ThemeMode,
// } from '@/stores/theme.store';
// import { showToast } from '@/stores/toast.store';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Input } from '@/design-system/components/Input';
// import { Modal } from '@/design-system/components/Modal';
// import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
// import { Typography } from '@/design-system/components/Typography';

// type AppearanceTab = 'theme' | 'custom' | 'canvas' | 'typography';

// const CARD_STYLES: Array<{ key: CardStyle; label: string; description: string }> = [
//   { key: 'solid', label: 'Solid', description: 'Opaque crisp elevated surfaces' },
//   { key: 'glass', label: 'Frosted Glass', description: 'Translucent blur layer' },
//   { key: 'soft', label: 'Soft Tint', description: 'Warm subtle tinted fill' },
//   { key: 'outlined', label: 'Outlined', description: 'Minimal 1px bordered container' },
// ];

// const FONT_PRESETS: Array<{ key: FontPreset; label: string; sample: string }> = [
//   { key: 'system', label: 'System Sans', sample: 'Clean & sharp default' },
//   { key: 'rounded', label: 'Rounded UI', sample: 'Friendly geometric cadence' },
//   { key: 'serif', label: 'Editorial Serif', sample: 'Warm magazine contrast' },
//   { key: 'mono', label: 'Monospace', sample: 'Tabular fintech precision' },
// ];

// export function AppearanceClient() {
//   const router = useRouter();
//   const fileInputRef = useRef<HTMLInputElement>(null);

//   const {
//     mode,
//     preset,
//     landingAccent,
//     fontPreset,
//     cardStyle,
//     backgroundType,
//     backgroundImage,
//     backgroundBlur,
//     backgroundImagePosition,
//     setMode,
//     setPreset,
//     setLandingAccent,
//     setFontPreset,
//     setCardStyle,
//     setBackgroundType,
//     setBackgroundImage,
//     setBackgroundBlur,
//     setBackgroundImagePosition,
//     resetToDefaults,
//   } = useThemeStore();

//   const [activeTab, setActiveTab] = useState<AppearanceTab>('theme');
//   const [imageUrlInput, setImageUrlInput] = useState('');
//   const [repositionOpen, setRepositionOpen] = useState(false);

//   const preferencesQuery = useUserPreferences();
//   const createCustomTheme = useCreateCustomTheme();
//   const updateCustomTheme = useUpdateCustomTheme();
//   const deleteCustomTheme = useDeleteCustomTheme();
//   const applyCustomTheme = useApplyCustomTheme();
//   const validateContrast = useValidateContrast();

//   const savedPrefs = preferencesQuery.data as
//     | { customThemes?: ICustomThemeData[]; activeCustomThemeId?: string }
//     | null
//     | undefined;
//   const customThemes = useMemo(
//     () => (Array.isArray(savedPrefs?.customThemes) ? savedPrefs.customThemes : []),
//     [savedPrefs],
//   );
//   const [editingThemeId, setEditingThemeId] = useState<string | null>(null);
//   const [themeName, setThemeName] = useState('');
//   const [themeDescription, setThemeDescription] = useState('');
//   const [primaryColor, setPrimaryColor] = useState('#2563EB');
//   const [secondaryColor, setSecondaryColor] = useState('#0F766E');
//   const [accentColor, setAccentColor] = useState('#F59E0B');
//   const [neutralLight, setNeutralLight] = useState('#F8FAFC');
//   const [neutralDark, setNeutralDark] = useState('#0F172A');
//   const [contrastResult, setContrastResult] = useState<IContrastValidationResult | null>(null);

//   const [dragPos, setDragPos] = useState<{ x: number; y: number; scale: number }>(
//     () => backgroundImagePosition,
//   );
//   const dragStartRef = useRef<{ clientX: number; clientY: number; x: number; y: number } | null>(
//     null,
//   );

//   const presetKeys = themePresets;

//   const coverEntries = useMemo(
//     () => {
//       const allEntries = Object.entries(BACKGROUND_IMAGE_MAP).map(([id, url]) => ({
//         id,
//         url,
//       }));
//       const visibleEntries = allEntries.slice(0, 12);
//       const selectedEntry = allEntries.find((entry) => entry.id === backgroundImage);

//       return selectedEntry && !visibleEntries.some((entry) => entry.id === selectedEntry.id)
//         ? [...visibleEntries.slice(0, 11), selectedEntry]
//         : visibleEntries;
//     },
//     [backgroundImage],
//   );

//   const resolvedPreviewUrl = useMemo(() => {
//     if (!backgroundImage) return coverEntries[0]?.url || '';
//     if (backgroundImage.startsWith('http') || backgroundImage.startsWith('data:')) {
//       return backgroundImage;
//     }
//     return BACKGROUND_IMAGE_MAP[backgroundImage] || coverEntries[0]?.url || '';
//   }, [backgroundImage, coverEntries]);

//   const handleUploadWallpaper = (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     if (!file.type.startsWith('image/')) {
//       showToast.warning('Invalid File', 'Please pick an image file for wallpaper.');
//       return;
//     }
//     if (file.size > 4 * 1024 * 1024) {
//       showToast.warning('Image Too Large', 'Keep custom wallpapers under 4 MB.');
//       return;
//     }

//     const reader = new FileReader();
//     reader.onload = () => {
//       const dataUrl = String(reader.result || '');
//       if (dataUrl) {
//         setBackgroundImage(dataUrl);
//         setBackgroundType('image');
//         showToast.success('Wallpaper Applied', 'Custom background image saved.');
//       }
//     };
//     reader.readAsDataURL(file);
//   };

//   const handleApplyUrl = () => {
//     const trimmed = imageUrlInput.trim();
//     if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
//       showToast.warning('Invalid URL', 'Enter a valid http(s) image URL.');
//       return;
//     }
//     setBackgroundImage(trimmed);
//     setBackgroundType('image');
//     setImageUrlInput('');
//     showToast.success('Wallpaper Updated', 'Remote wallpaper URL applied.');
//   };

//   const handleOpenReposition = () => {
//     setDragPos(backgroundImagePosition);
//     setRepositionOpen(true);
//   };

//   const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
//     e.currentTarget.setPointerCapture(e.pointerId);
//     dragStartRef.current = {
//       clientX: e.clientX,
//       clientY: e.clientY,
//       x: dragPos.x,
//       y: dragPos.y,
//     };
//   };

//   const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
//     const start = dragStartRef.current;
//     if (!start) return;
//     const dx = e.clientX - start.clientX;
//     const dy = e.clientY - start.clientY;
//     setDragPos((prev) => ({
//       ...prev,
//       x: Math.max(-180, Math.min(180, Math.round(start.x + dx))),
//       y: Math.max(-180, Math.min(180, Math.round(start.y + dy))),
//     }));
//   };

//   const handlePointerUp = () => {
//     dragStartRef.current = null;
//   };

//   const handleSaveReposition = () => {
//     setBackgroundImagePosition(dragPos);
//     setRepositionOpen(false);
//     showToast.success('Saved', 'Background focal alignment updated.');
//   };

//   const handleReset = () => {
//     showConfirmDialog({
//       title: 'Reset Appearance?',
//       message: 'Restore the default theme, landing-page color, typography, cards, and canvas.',
//       confirmLabel: 'Reset Defaults',
//       destructive: true,
//       onConfirm: () => {
//         resetToDefaults();
//         showToast.info('Reset Complete', 'Restored default appearance settings.');
//       },
//     });
//   };

//   const resetThemeEditor = () => {
//     setEditingThemeId(null);
//     setThemeName('');
//     setThemeDescription('');
//     setPrimaryColor('#2563EB');
//     setSecondaryColor('#0F766E');
//     setAccentColor('#F59E0B');
//     setNeutralLight('#F8FAFC');
//     setNeutralDark('#0F172A');
//     setContrastResult(null);
//   };

//   const handleLoadThemeIntoEditor = (theme: ICustomThemeData) => {
//     setEditingThemeId(theme.id);
//     setThemeName(theme.name);
//     setThemeDescription(theme.description || '');
//     const colors = theme.tokens?.colors || {};
//     setPrimaryColor(colors.primary || '#2563EB');
//     setSecondaryColor(colors.secondary || '#0F766E');
//     setAccentColor(colors.accent || '#F59E0B');
//     setNeutralLight(colors.neutralLight || '#F8FAFC');
//     setNeutralDark(colors.neutralDark || '#0F172A');
//     setContrastResult(null);
//   };

//   const handleCheckContrast = async () => {
//     try {
//       const result = await validateContrast.mutateAsync({
//         color1: primaryColor,
//         color2: neutralLight,
//       });
//       if (result) {
//         setContrastResult(result);
//         showToast.info(
//           `WCAG ${result.wcagLevel}`,
//           `Contrast ratio between Primary and Surface Light is ${result.ratio}:1.`,
//         );
//       }
//     } catch (err: unknown) {
//       showToast.error(
//         'Contrast Check Failed',
//         err instanceof Error ? err.message : 'Unable to validate colors.',
//       );
//     }
//   };

//   const handleSaveCustomTheme = async (e: React.FormEvent) => {
//     e.preventDefault();
//     const trimmedName = themeName.trim();
//     if (!trimmedName) {
//       showToast.warning('Theme Name Required', 'Give your custom theme a name.');
//       return;
//     }

//     const payload = {
//       name: trimmedName,
//       description: themeDescription.trim() || 'Custom studio palette',
//       tokens: {
//         colors: {
//           primary: primaryColor,
//           secondary: secondaryColor,
//           accent: accentColor,
//           neutralLight,
//           neutralDark,
//         },
//       },
//     };

//     try {
//       if (editingThemeId) {
//         await updateCustomTheme.mutateAsync({ themeId: editingThemeId, payload });
//         showToast.success('Custom Theme Updated', `"${trimmedName}" saved.`);
//       } else {
//         await createCustomTheme.mutateAsync(payload);
//         showToast.success('Custom Theme Created', `"${trimmedName}" added to your themes.`);
//       }
//       resetThemeEditor();
//     } catch (err: unknown) {
//       showToast.error(
//         'Save Failed',
//         err instanceof Error ? err.message : 'Unable to save custom theme.',
//       );
//     }
//   };

//   const handleApplySavedCustomTheme = async (themeId: string, name: string) => {
//     try {
//       await applyCustomTheme.mutateAsync(themeId);
//       showToast.success('Custom Theme Applied', `Active custom theme: ${name}.`);
//     } catch (err: unknown) {
//       showToast.error(
//         'Apply Failed',
//         err instanceof Error ? err.message : 'Unable to apply custom theme.',
//       );
//     }
//   };

//   const handleDeleteSavedCustomTheme = (themeId: string, name: string) => {
//     showConfirmDialog({
//       title: `Delete "${name}"?`,
//       message: 'This removes the custom theme palette from your account.',
//       confirmLabel: 'Delete Theme',
//       destructive: true,
//       onConfirm: async () => {
//         try {
//           await deleteCustomTheme.mutateAsync(themeId);
//           if (editingThemeId === themeId) {
//             resetThemeEditor();
//           }
//           showToast.info('Deleted', `Removed custom theme "${name}".`);
//         } catch (err: unknown) {
//           showToast.error(
//             'Delete Failed',
//             err instanceof Error ? err.message : 'Unable to delete custom theme.',
//           );
//         }
//       },
//     });
//   };

//   return (
//     <div className="mx-auto w-full max-w-6xl space-y-5">
//       {/* Header */}
//       <div className="flex flex-wrap items-center justify-between gap-3">
//         <div className="flex items-center gap-3">
//           <Button
//             variant="ghost"
//             size="sm"
//             onClick={() => router.back()}
//             leftIcon={<AppIcon name="arrow-left" size={18} />}
//           >
//             Back
//           </Button>
//           <div>
//             <Typography variant="h1" weight="bold" color="textPrimary">
//               Appearance Studio
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               Customize curated themes, landing-page colors, cards, typography, and backdrop art.
//             </Typography>
//           </div>
//         </div>

//         <Button variant="outline" size="sm" onClick={handleReset}>
//           Reset Defaults
//         </Button>
//       </div>

//       {/* Live Preview Banner */}
//       <GlassCard variant="prominent" padding="md" className="relative isolate overflow-hidden">
//         <BackgroundPattern variant="hero" className="absolute inset-0 -z-10" />
//         <div className="flex flex-wrap items-center justify-between gap-4">
//           <div>
//             <Badge variant="info" size="sm">
//               ACTIVE PRESET
//             </Badge>
//             <Typography variant="h3" weight="bold" color="textPrimary" className="mt-1">
//               {THEME_PRESET_META[preset]?.name || preset}
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               {THEME_PRESET_META[preset]?.description} · Mode: {mode.toUpperCase()} · Card:{' '}
//               {cardStyle.toUpperCase()}
//             </Typography>
//           </div>

//           <div className="flex gap-2">
//             {(['system', 'light', 'dark'] as ThemeMode[]).map((m) => (
//               <Button
//                 key={m}
//                 size="sm"
//                 variant={mode === m ? 'primary' : 'outline'}
//                 onClick={() => setMode(m)}
//               >
//                 {m.charAt(0).toUpperCase() + m.slice(1)}
//               </Button>
//             ))}
//           </div>
//         </div>
//       </GlassCard>

//       <SegmentedTabs<AppearanceTab>
//         tabs={[
//           { key: 'theme', label: `${presetKeys.length} Theme Presets` },
//           { key: 'custom', label: `Custom Themes (${customThemes.length})` },
//           { key: 'canvas', label: 'Backdrop & Wallpaper' },
//           { key: 'typography', label: 'Cards & Typography' },
//         ]}
//         activeKey={activeTab}
//         onChange={setActiveTab}
//       />

//       {activeTab === 'custom' && (
//         <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
//           <Card variant="outlined" padding="md" className="space-y-4">
//             <div className="flex items-center justify-between">
//               <div>
//                 <Typography variant="h3" weight="bold" color="textPrimary">
//                   {editingThemeId ? 'Edit Custom Theme' : 'Create Custom Theme'}
//                 </Typography>
//                 <Typography variant="caption" color="textSecondary">
//                   Design your own palette and verify WCAG AA/AAA readability contrast.
//                 </Typography>
//               </div>
//               {editingThemeId ? (
//                 <Button size="sm" variant="ghost" onClick={resetThemeEditor}>
//                   New Theme
//                 </Button>
//               ) : null}
//             </div>

//             <form onSubmit={(e) => void handleSaveCustomTheme(e)} className="space-y-3">
//               <Input
//                 label="Theme Name"
//                 placeholder="Kyoto Sunset"
//                 value={themeName}
//                 onChangeText={setThemeName}
//                 required
//               />
//               <Input
//                 label="Description"
//                 placeholder="Warm slate & amber accents"
//                 value={themeDescription}
//                 onChangeText={setThemeDescription}
//               />

//               <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
//                 {[
//                   { label: 'Primary', value: primaryColor, setter: setPrimaryColor },
//                   { label: 'Secondary', value: secondaryColor, setter: setSecondaryColor },
//                   { label: 'Accent', value: accentColor, setter: setAccentColor },
//                   { label: 'Surface Light', value: neutralLight, setter: setNeutralLight },
//                   { label: 'Surface Dark', value: neutralDark, setter: setNeutralDark },
//                 ].map((swatch) => (
//                   <label key={swatch.label} className="space-y-1 text-xs">
//                     <span className="block font-semibold text-secondary">{swatch.label}</span>
//                     <div className="flex items-center gap-2 rounded-lg border border-default px-2 py-1.5">
//                       <input
//                         type="color"
//                         value={swatch.value}
//                         onChange={(e) => swatch.setter(e.target.value)}
//                         className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0"
//                       />
//                       <span className="font-mono text-xs text-primary">{swatch.value}</span>
//                     </div>
//                   </label>
//                 ))}
//               </div>

//               <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-default p-3">
//                 <div>
//                   <Typography variant="caption" weight="bold" color="textPrimary">
//                     Contrast Check (Primary vs Light Surface)
//                   </Typography>
//                   <Typography variant="caption" color="textSecondary" className="block">
//                     {contrastResult
//                       ? `Ratio ${contrastResult.ratio}:1 · WCAG ${contrastResult.wcagLevel}`
//                       : 'Check readability score before applying.'}
//                   </Typography>
//                 </div>
//                 <div className="flex items-center gap-2">
//                   {contrastResult ? (
//                     <Badge
//                       variant={
//                         contrastResult.wcagLevel === 'FAIL'
//                           ? 'danger'
//                           : contrastResult.wcagLevel === 'AA'
//                             ? 'warning'
//                             : 'success'
//                       }
//                       size="sm"
//                     >
//                       {contrastResult.wcagLevel}
//                     </Badge>
//                   ) : null}
//                   <Button
//                     type="button"
//                     size="sm"
//                     variant="outline"
//                     loading={validateContrast.isPending}
//                     onClick={() => void handleCheckContrast()}
//                   >
//                     Validate Contrast
//                   </Button>
//                 </div>
//               </div>

//               <div className="flex justify-end gap-2">
//                 <Button
//                   type="submit"
//                   variant="primary"
//                   size="md"
//                   loading={createCustomTheme.isPending || updateCustomTheme.isPending}
//                 >
//                   {editingThemeId ? 'Save Changes' : 'Create Custom Theme'}
//                 </Button>
//               </div>
//             </form>
//           </Card>

//           <Card variant="outlined" padding="md" className="space-y-3">
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               Saved Custom Themes
//             </Typography>
//             {customThemes.length === 0 ? (
//               <Typography variant="bodySm" color="textSecondary">
//                 You have not saved any custom themes yet. Create one on the left.
//               </Typography>
//             ) : (
//               <div className="space-y-2.5">
//                 {customThemes.map((ct) => {
//                   const isActive =
//                     Boolean(ct.isActive) || savedPrefs?.activeCustomThemeId === ct.id;
//                   const colors = ct.tokens?.colors || {};
//                   return (
//                     <div
//                       key={ct.id}
//                       className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
//                       style={{
//                         borderColor: isActive
//                           ? 'var(--token-semantic-colors-interaction-primary-default)'
//                           : 'var(--token-semantic-colors-border-default)',
//                       }}
//                     >
//                       <div className="min-w-0 space-y-1">
//                         <div className="flex items-center gap-2">
//                           <Typography variant="bodySm" weight="bold" color="textPrimary">
//                             {ct.name}
//                           </Typography>
//                           {isActive ? (
//                             <Badge variant="success" size="sm">
//                               ACTIVE
//                             </Badge>
//                           ) : null}
//                         </div>
//                         {ct.description ? (
//                           <Typography variant="caption" color="textSecondary" className="block">
//                             {ct.description}
//                           </Typography>
//                         ) : null}
//                         <div className="flex gap-1.5 pt-0.5">
//                           {Object.entries(colors)
//                             .slice(0, 5)
//                             .map(([k, hex]) => (
//                               <span
//                                 key={k}
//                                 title={`${k}: ${hex}`}
//                                 className="inline-block h-4 w-4 rounded-full border border-default"
//                                 style={{ backgroundColor: String(hex) }}
//                               />
//                             ))}
//                         </div>
//                       </div>

//                       <div className="flex flex-wrap gap-1.5">
//                         <Button
//                           size="sm"
//                           variant={isActive ? 'secondary' : 'primary'}
//                           loading={applyCustomTheme.isPending}
//                           onClick={() => void handleApplySavedCustomTheme(ct.id, ct.name)}
//                         >
//                           {isActive ? 'Applied' : 'Apply'}
//                         </Button>
//                         <Button
//                           size="sm"
//                           variant="outline"
//                           onClick={() => handleLoadThemeIntoEditor(ct)}
//                         >
//                           Edit
//                         </Button>
//                         <Button
//                           size="sm"
//                           variant="danger"
//                           onClick={() => handleDeleteSavedCustomTheme(ct.id, ct.name)}
//                         >
//                           Delete
//                         </Button>
//                       </div>
//                     </div>
//                   );
//                 })}
//               </div>
//             )}
//           </Card>
//         </div>
//       )}

//       {activeTab === 'theme' && (
//         <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
//           {presetKeys.map((presetKey) => {
//             const meta = THEME_PRESET_META[presetKey];
//             const selected = preset === presetKey;
//             return (
//               <button
//                 key={presetKey}
//                 type="button"
//                 data-theme={presetKey}
//                 aria-pressed={selected}
//                 onClick={() => setPreset(presetKey)}
//                 className="flex min-h-24 w-full flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
//                 style={{
//                   backgroundColor: 'var(--token-semantic-colors-surface-raised)',
//                   borderColor: selected
//                     ? 'var(--token-semantic-colors-interaction-primary-default)'
//                     : 'var(--token-semantic-colors-border-subtle)',
//                   outlineColor: 'var(--token-semantic-colors-focus-ring)',
//                   boxShadow: selected ? 'var(--token-semantic-shadows-card)' : undefined,
//                 }}
//               >
//                 <div className="flex w-full items-start justify-between gap-3">
//                   <div className="min-w-0 space-y-1">
//                     <div className="flex items-center gap-2">
//                       <span aria-hidden="true" className="text-base leading-none">
//                         {meta.emoji}
//                       </span>
//                       <span
//                         className="text-sm font-bold"
//                         style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//                       >
//                         {meta.name}
//                       </span>
//                     </div>
//                     <p
//                       className="text-xs"
//                       style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//                     >
//                       {meta.description}
//                     </p>
//                   </div>
//                   {selected && (
//                     <AppIcon
//                       name="check-circle"
//                       size={18}
//                       color="var(--token-semantic-colors-interaction-primary-default)"
//                     />
//                   )}
//                 </div>
//                 <div aria-hidden="true" className="mt-3 flex gap-1.5">
//                   <span
//                     className="h-1.5 w-8 rounded-full"
//                     style={{
//                       backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
//                     }}
//                   />
//                   <span
//                     className="h-1.5 w-5 rounded-full"
//                     style={{
//                       backgroundColor: 'var(--token-semantic-colors-interaction-secondary-default)',
//                     }}
//                   />
//                   <span
//                     className="h-1.5 w-3 rounded-full"
//                     style={{
//                       backgroundColor: 'var(--token-semantic-colors-interaction-info-default)',
//                     }}
//                   />
//                 </div>
//               </button>
//             );
//           })}
//         </div>
//       )}

//       {activeTab === 'theme' && (
//         <Card variant="soft" padding="md" className="space-y-4">
//           <div>
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               Landing Page Accent
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               Change the landing page buttons and highlights without changing your app theme.
//             </Typography>
//           </div>
//           <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
//             {LANDING_ACCENTS.map((accent) => {
//               const selected = landingAccent === accent.key;
//               return (
//                 <button
//                   key={accent.key}
//                   type="button"
//                   aria-pressed={selected}
//                   onClick={() => setLandingAccent(accent.key)}
//                   className="flex min-h-14 items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
//                   style={{
//                     borderColor: selected
//                       ? accent.primary
//                       : 'var(--token-semantic-colors-border-subtle)',
//                     backgroundColor: selected
//                       ? `color-mix(in srgb, ${accent.primary} 8%, var(--token-semantic-colors-surface-raised))`
//                       : 'var(--token-semantic-colors-surface-raised)',
//                     outlineColor: accent.primary,
//                   }}
//                 >
//                   <span className="flex min-w-0 items-center gap-2.5">
//                     <span
//                       aria-hidden="true"
//                       className="h-7 w-7 shrink-0 rounded-full shadow-sm"
//                       style={{ backgroundColor: accent.primary }}
//                     />
//                     <span className="truncate">
//                       <Typography variant="bodySm" weight="semibold" color="textPrimary">
//                         {accent.label}
//                       </Typography>
//                       {accent.key === 'teal' && (
//                         <Typography variant="caption" color="textSecondary">
//                           Default
//                         </Typography>
//                       )}
//                     </span>
//                   </span>
//                   {selected && (
//                     <AppIcon name="check-circle" size={17} color={accent.primary} />
//                   )}
//                 </button>
//               );
//             })}
//           </div>
//         </Card>
//       )}

//       {activeTab === 'canvas' && (
//         <div className="space-y-5">
//           <Card variant="soft" padding="md" className="space-y-4">
//             <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
//               <div>
//                 <Typography variant="h3" weight="bold" color="textPrimary">
//                   Background Mode
//                 </Typography>
//                 <Typography variant="caption" color="textSecondary">
//                   Switch between clean solid theme canvas or ambient cover photography.
//                 </Typography>
//               </div>

//               <div className="flex gap-2">
//                 <Button
//                   size="sm"
//                   variant={backgroundType === 'color' ? 'primary' : 'outline'}
//                   onClick={() => setBackgroundType('color')}
//                 >
//                   Solid Canvas
//                 </Button>
//                 <Button
//                   size="sm"
//                   variant={backgroundType === 'image' ? 'primary' : 'outline'}
//                   onClick={() => setBackgroundType('image')}
//                 >
//                   Wallpaper Image
//                 </Button>
//               </div>
//             </div>

//             {backgroundType === 'image' && (
//               <div className="space-y-4">
//                 <div className="flex flex-wrap items-center gap-3">
//                   <input
//                     ref={fileInputRef}
//                     type="file"
//                     accept="image/*"
//                     className="hidden"
//                     onChange={handleUploadWallpaper}
//                   />
//                   <Button
//                     variant="outline"
//                     size="sm"
//                     onClick={() => fileInputRef.current?.click()}
//                     leftIcon={<AppIcon name="upload" size={16} />}
//                   >
//                     Upload Custom Image
//                   </Button>
//                   <Button
//                     variant="outline"
//                     size="sm"
//                     onClick={handleOpenReposition}
//                     leftIcon={<AppIcon name="move" size={16} />}
//                   >
//                     Reposition & Zoom
//                   </Button>
//                 </div>

//                 <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
//                   <div className="flex-1">
//                     <Input
//                       label="Custom Image URL"
//                       placeholder="https://..."
//                       value={imageUrlInput}
//                       onChangeText={setImageUrlInput}
//                     />
//                   </div>
//                   <Button variant="primary" size="sm" onClick={handleApplyUrl} className="sm:shrink-0">
//                     Apply URL
//                   </Button>
//                 </div>

//                 <div className="space-y-1.5">
//                   <div className="flex justify-between text-xs">
//                     <Typography variant="caption" color="textSecondary">
//                       Backdrop Blur / Dimming
//                     </Typography>
//                     <Typography variant="caption" weight="bold" color="textPrimary" className="tabular-nums">
//                       {backgroundBlur}%
//                     </Typography>
//                   </div>
//                   <input
//                     type="range"
//                     min={0}
//                     max={100}
//                     value={backgroundBlur}
//                     onChange={(e) => setBackgroundBlur(Number(e.target.value))}
//                     className="w-full"
//                   />
//                 </div>

//                 <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
//                   {coverEntries.map((item) => {
//                     const active = backgroundImage === item.id;
//                     return (
//                       <button
//                         key={item.id}
//                         type="button"
//                         onClick={() => {
//                           setBackgroundImage(item.id);
//                           setBackgroundType('image');
//                         }}
//                         className="overflow-hidden rounded-xl border p-0.5"
//                         style={{
//                           borderColor: active
//                             ? 'var(--token-semantic-colors-interaction-primary-default)'
//                             : 'var(--token-semantic-colors-border-subtle)',
//                         }}
//                       >
//                         {/* eslint-disable-next-line @next/next/no-img-element */}
//                         <img
//                           src={item.url}
//                           alt={item.id}
//                           className="h-16 w-full rounded-lg object-cover"
//                         />
//                       </button>
//                     );
//                   })}
//                 </div>
//               </div>
//             )}
//           </Card>
//         </div>
//       )}

//       {activeTab === 'typography' && (
//         <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
//           <Card variant="soft" padding="md" className="space-y-3">
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               Card Surface Treatment
//             </Typography>
//             <div className="space-y-2">
//               {CARD_STYLES.map((styleOpt) => {
//                 const selected = cardStyle === styleOpt.key;
//                 return (
//                   <button
//                     key={styleOpt.key}
//                     type="button"
//                     onClick={() => setCardStyle(styleOpt.key)}
//                     className="flex w-full items-center justify-between rounded-xl border p-3 text-left"
//                     style={{
//                       borderColor: selected
//                         ? 'var(--token-semantic-colors-interaction-primary-default)'
//                         : 'var(--token-semantic-colors-border-subtle)',
//                       backgroundColor: selected
//                         ? 'var(--token-semantic-colors-interaction-primary-soft)'
//                         : 'var(--token-semantic-colors-surface-raised)',
//                     }}
//                   >
//                     <div>
//                       <Typography variant="body" weight="semibold" color="textPrimary">
//                         {styleOpt.label}
//                       </Typography>
//                       <Typography variant="caption" color="textSecondary">
//                         {styleOpt.description}
//                       </Typography>
//                     </div>
//                     {selected && (
//                       <AppIcon
//                         name="check"
//                         size={16}
//                         color="var(--token-semantic-colors-interaction-primary-default)"
//                       />
//                     )}
//                   </button>
//                 );
//               })}
//             </div>
//           </Card>

//           <Card variant="soft" padding="md" className="space-y-3">
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               Typography Family
//             </Typography>
//             <div className="space-y-2">
//               {FONT_PRESETS.map((font) => {
//                 const selected = fontPreset === font.key;
//                 return (
//                   <button
//                     key={font.key}
//                     type="button"
//                     onClick={() => setFontPreset(font.key)}
//                     className="flex w-full items-center justify-between rounded-xl border p-3 text-left"
//                     style={{
//                       borderColor: selected
//                         ? 'var(--token-semantic-colors-interaction-primary-default)'
//                         : 'var(--token-semantic-colors-border-subtle)',
//                       backgroundColor: selected
//                         ? 'var(--token-semantic-colors-interaction-primary-soft)'
//                         : 'var(--token-semantic-colors-surface-raised)',
//                     }}
//                   >
//                     <div>
//                       <Typography variant="body" weight="semibold" color="textPrimary">
//                         {font.label}
//                       </Typography>
//                       <Typography variant="caption" color="textSecondary">
//                         {font.sample}
//                       </Typography>
//                     </div>
//                     {selected && (
//                       <AppIcon
//                         name="check"
//                         size={16}
//                         color="var(--token-semantic-colors-interaction-primary-default)"
//                       />
//                     )}
//                   </button>
//                 );
//               })}
//             </div>
//           </Card>
//         </div>
//       )}

//       {/* Persistent Background Patterns Section */}
//       <BackgroundPatternSettingsSection />

//       {/* Drag & Zoom Wallpaper Reposition Modal */}
//       <Modal
//         isOpen={repositionOpen}
//         onClose={() => setRepositionOpen(false)}
//         title="Reposition & Zoom Wallpaper"
//         description="Drag inside the preview frame to adjust focal crop, then adjust zoom."
//       >
//         <div className="space-y-4">
//           <div
//             onPointerDown={handlePointerDown}
//             onPointerMove={handlePointerMove}
//             onPointerUp={handlePointerUp}
//             className="relative h-64 w-full cursor-move overflow-hidden rounded-xl border select-none"
//             style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
//           >
//             {resolvedPreviewUrl && (
//               // eslint-disable-next-line @next/next/no-img-element
//               <img
//                 src={resolvedPreviewUrl}
//                 alt="Wallpaper crop preview"
//                 draggable={false}
//                 className="h-full w-full object-cover"
//                 style={{
//                   transform: `translate(${dragPos.x}px, ${dragPos.y}px) scale(${dragPos.scale})`,
//                 }}
//               />
//             )}
//           </div>

//           <div className="space-y-1">
//             <div className="flex justify-between text-xs">
//               <Typography variant="caption" color="textSecondary">
//                 Zoom Scale
//               </Typography>
//               <Typography variant="caption" weight="bold" color="textPrimary" className="tabular-nums">
//                 {dragPos.scale.toFixed(2)}x
//               </Typography>
//             </div>
//             <input
//               type="range"
//               min={1}
//               max={2.4}
//               step={0.05}
//               value={dragPos.scale}
//               onChange={(e) =>
//                 setDragPos((prev) => ({ ...prev, scale: Number(e.target.value) }))
//               }
//               className="w-full"
//             />
//           </div>

//           <div className="flex justify-between gap-2">
//             <Button
//               variant="ghost"
//               size="sm"
//               onClick={() => setDragPos({ x: 0, y: 0, scale: 1 })}
//             >
//               Reset Position
//             </Button>
//             <div className="flex gap-2">
//               <Button variant="outline" size="sm" onClick={() => setRepositionOpen(false)}>
//                 Cancel
//               </Button>
//               <Button variant="primary" size="sm" onClick={handleSaveReposition}>
//                 Save Position
//               </Button>
//             </div>
//           </div>
//         </div>
//       </Modal>
//     </div>
//   );
// }
