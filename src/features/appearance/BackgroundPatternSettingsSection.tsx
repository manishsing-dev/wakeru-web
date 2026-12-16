'use client';

import React, { useId, useState } from 'react';
import {
  BACKGROUND_PATTERN_STYLES,
  BackgroundPattern,
  useBackgroundPattern,
  type BackgroundPatternStyle,
} from '@/components/background-patterns';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Switch } from '@/design-system/components/Primitives';
import { Typography } from '@/design-system/components/Typography';
import { usersApi } from '@/api/users';
import { useThemeStore } from '@/stores/theme.store';
import { showToast } from '@/stores/toast.store';

type FailedAction =
  | { kind: 'toggle'; nextEnabled: boolean }
  | { kind: 'style'; nextStyle: BackgroundPatternStyle };

export function BackgroundPatternSettingsSection() {
  const switchId = useId();
  const seasonalSwitchId = useId();
  const headingId = useId();
  const { enabled, style, isSaving, setEnabled, setStyle } = useBackgroundPattern();
  const seasonalThemesEnabled = useThemeStore((s) => s.seasonalThemesEnabled);
  const setSeasonalThemesEnabled = useThemeStore((s) => s.setSeasonalThemesEnabled);
  const [savingSeasonal, setSavingSeasonal] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<FailedAction | null>(null);

  const styleMeta = BACKGROUND_PATTERN_STYLES[style];

  const handleToggle = async (nextEnabled: boolean) => {
    setLocalError(null);
    setLastFailedAction(null);
    try {
      await setEnabled(nextEnabled);
      showToast.success(
        nextEnabled ? 'Background Patterns Enabled' : 'Background Patterns Disabled',
        nextEnabled
          ? `${styleMeta.name} is now active across supported Wakeru surfaces.`
          : 'Surfaces restored to their clean default background.',
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not save your background pattern setting. Your previous setting was restored.';
      setLocalError(msg);
      setLastFailedAction({ kind: 'toggle', nextEnabled });
      showToast.error('Save Failed', msg);
    }
  };

  const handleStyleChange = async (nextStyle: BackgroundPatternStyle) => {
    if (nextStyle === style) return;
    setLocalError(null);
    setLastFailedAction(null);
    try {
      await setStyle(nextStyle);
      showToast.success(
        'Pattern Style Updated',
        `${BACKGROUND_PATTERN_STYLES[nextStyle].name} is now selected.`,
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not save your pattern style. Your previous setting was restored.';
      setLocalError(msg);
      setLastFailedAction({ kind: 'style', nextStyle });
      showToast.error('Save Failed', msg);
    }
  };

  const handleRetry = () => {
    if (!lastFailedAction) return;
    if (lastFailedAction.kind === 'toggle') {
      void handleToggle(lastFailedAction.nextEnabled);
    } else {
      void handleStyleChange(lastFailedAction.nextStyle);
    }
  };

  const handleToggleSeasonal = async (nextEnabled: boolean) => {
    const prev = seasonalThemesEnabled;
    setSavingSeasonal(true);
    setSeasonalThemesEnabled(nextEnabled, { sync: false });
    try {
      await usersApi.updatePreferences({
        appearance: { seasonalThemesEnabled: nextEnabled },
      });
      showToast.success(
        nextEnabled ? 'Seasonal Event Themes Enabled' : 'Seasonal Event Themes Disabled',
        nextEnabled
          ? 'Subtle holiday accents appear on your dashboard greeting when you have no personal wallpaper.'
          : 'Your dashboard greeting now always keeps Wakeru’s clean default look.',
      );
    } catch (err: unknown) {
      setSeasonalThemesEnabled(prev, { sync: false });
      const msg =
        err instanceof Error ? err.message : 'Unable to save seasonal decoration preference.';
      showToast.error('Save Failed', msg);
    } finally {
      setSavingSeasonal(false);
    }
  };

  return (
    <Card
      variant="outlined"
      padding="md"
      aria-labelledby={headingId}
      className="relative isolate overflow-hidden space-y-4"
    >
      <BackgroundPattern
        variant="section"
        patternStyle={style}
        density="subtle"
        className="absolute inset-0 -z-10"
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl space-y-1">
          <div className="flex items-center gap-2">
            <Typography
              variant="h3"
              weight="bold"
              color="textPrimary"
              id={headingId}
            >
              Background Patterns
            </Typography>
            <Badge variant={enabled ? 'success' : 'neutral'} size="sm">
              {enabled ? 'Enabled' : 'Disabled'}
            </Badge>
            {isSaving ? (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 text-xs font-medium"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                Saving…
              </span>
            ) : null}
          </div>
          <Typography variant="caption" color="textSecondary" className="block">
            Choose a token-driven pattern style for your Wakeru surfaces.
          </Typography>
        </div>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(16rem,0.95fr)]">
        {/* Controls Column */}
        <div className="flex flex-col justify-between gap-3">
          <div
            className="flex items-center justify-between gap-4 border p-3.5 transition-colors"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              borderColor: enabled
                ? 'var(--token-semantic-colors-interaction-primary-default)'
                : 'var(--token-semantic-colors-border-subtle)',
            }}
          >
            <label htmlFor={switchId} className="min-w-0 flex-1 cursor-pointer space-y-0.5">
              <span className="flex items-center gap-2">
                <AppIcon
                  name="sparkles"
                  size={16}
                  color={
                    enabled
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'var(--token-semantic-colors-text-tertiary)'
                  }
                />
                <span
                  className="text-sm font-semibold"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  Decorative Background Patterns
                </span>
              </span>
              <span
                className="block text-xs"
                style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
              >
                {enabled
                  ? 'Active across supported pages, heroes, overview cards, and portals.'
                  : 'Off by default. Choose a token-driven style, then turn patterns on when ready.'}
              </span>
            </label>

            <Switch
              id={switchId}
              checked={enabled}
              disabled={isSaving}
              label="Decorative Background Patterns"
              onChange={(next) => void handleToggle(next)}
            />
          </div>

          {/* Active Pattern Style Metadata */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border px-3.5 py-2.5"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
            }}
          >
            <div className="min-w-0 space-y-0.5">
              <Typography variant="caption" weight="semibold" color="textPrimary" className="block">
                Style: {styleMeta.name}
              </Typography>
              <Typography variant="caption" color="textSecondary" className="block">
                {styleMeta.accentSummary}
              </Typography>
              <Typography variant="caption" color="textTertiary" className="block">
                {styleMeta.description}
              </Typography>
            </div>
            <Badge variant={enabled ? 'info' : 'neutral'} size="sm">
              {enabled ? 'Theme-Adaptive' : 'Standby'}
            </Badge>
          </div>

          <div
            role="group"
            aria-label="Background pattern style"
            className="flex flex-wrap gap-2"
          >
            {Object.values(BACKGROUND_PATTERN_STYLES).map((patternStyle) => (
              <Button
                key={patternStyle.id}
                type="button"
                size="sm"
                variant={style === patternStyle.id ? 'primary' : 'outline'}
                aria-pressed={style === patternStyle.id}
                title={patternStyle.description}
                disabled={isSaving}
                onClick={() => void handleStyleChange(patternStyle.id)}
              >
                {patternStyle.name}
              </Button>
            ))}
          </div>

          {localError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 border px-3.5 py-2.5 text-xs"
              style={{
                borderRadius: 'var(--token-semantic-radii-control)',
                backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
                borderColor: 'var(--token-semantic-colors-feedback-error-border)',
                color: 'var(--token-semantic-colors-feedback-error-text)',
              }}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <AppIcon name="circle-alert" size={15} />
                <span>{localError}</span>
              </div>
              {lastFailedAction ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isSaving}
                  onClick={handleRetry}
                >
                  Retry
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Live Visual Preview */}
        <div
          aria-label="Background pattern preview"
          className="relative isolate flex min-h-40 flex-col justify-between overflow-hidden border p-4"
          style={{
            borderRadius: 'var(--token-semantic-radii-card)',
            backgroundColor: 'var(--token-semantic-colors-surface-raised)',
            borderColor: 'var(--token-semantic-colors-border-default)',
            boxShadow: 'var(--token-semantic-shadows-card)',
          }}
        >
          {enabled ? (
            <BackgroundPattern
              variant="card"
              patternStyle={style}
              forceVisible
              className="absolute inset-0 -z-10"
            />
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <span
              className="text-xs font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Live Surface Preview
            </span>
            <Badge variant={enabled ? 'success' : 'neutral'} size="sm">
              {enabled ? 'Pattern Active' : 'Clean Surface'}
            </Badge>
          </div>

          <div className="my-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span
                className="font-semibold"
                style={{ color: 'var(--token-semantic-colors-text-primary)' }}
              >
                Packing &amp; Docs Readiness
              </span>
              <span
                className="tabular-nums font-medium"
                style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
              >
                75%
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
            >
              <div
                className="h-full w-3/4 rounded-full"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              />
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {['Passports', 'Itinerary', 'Adapter'].map((chip) => (
                <span
                  key={chip}
                  className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  {chip}
                </span>
              ))}
            </div>
          </div>

          <Typography variant="caption" color="textTertiary">
            {enabled
              ? `${styleMeta.name} adapts automatically to your active color preset.`
              : 'Enable above to preview pattern accents in your current theme.'}
          </Typography>
        </div>
      </div>

      {/* Traveler Seasonal Event Opt-Out Switch */}
      <div
        className="flex items-center justify-between gap-4 border p-3.5 transition-colors"
        style={{
          borderRadius: 'var(--token-semantic-radii-control)',
          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
        }}
      >
        <label htmlFor={seasonalSwitchId} className="min-w-0 flex-1 cursor-pointer space-y-0.5">
          <span className="flex items-center gap-2">
            <AppIcon
              name="sparkles"
              size={16}
              color={
                seasonalThemesEnabled
                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                  : 'var(--token-semantic-colors-text-tertiary)'
              }
            />
            <span
              className="text-sm font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              Seasonal Event Decorations
            </span>
            <Badge variant={seasonalThemesEnabled ? 'info' : 'neutral'} size="sm">
              {seasonalThemesEnabled ? 'Allowed' : 'Opted Out'}
            </Badge>
          </span>
          <span
            className="block text-xs"
            style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
          >
            {seasonalThemesEnabled
              ? 'Display subtle active holiday backdrops on your dashboard greeting (personal wallpapers still win).'
              : 'Opted out — seasonal dashboard accents are hidden without changing your wallpaper.'}
          </span>
        </label>

        <Switch
          id={seasonalSwitchId}
          checked={seasonalThemesEnabled}
          disabled={savingSeasonal}
          label="Seasonal Event Decorations"
          onChange={(next) => void handleToggleSeasonal(next)}
        />
      </div>
    </Card>
  );
}


// 'use client';

// import React, { useId, useState } from 'react';
// import {
//   BACKGROUND_PATTERN_STYLES,
//   BackgroundPattern,
//   useBackgroundPattern,
// } from '@/components/background-patterns';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { Switch } from '@/design-system/components/Primitives';
// import { Typography } from '@/design-system/components/Typography';
// import { showToast } from '@/stores/toast.store';

// export function BackgroundPatternSettingsSection() {
//   const switchId = useId();
//   const { enabled, style, isSaving, setEnabled, setStyle } = useBackgroundPattern();
//   const [localError, setLocalError] = useState<string | null>(null);

//   const styleMeta = BACKGROUND_PATTERN_STYLES[style];

//   const handleToggle = async (nextEnabled: boolean) => {
//     setLocalError(null);
//     try {
//       await setEnabled(nextEnabled);
//       showToast.success(
//         nextEnabled ? 'Background Patterns Enabled' : 'Background Patterns Disabled',
//         nextEnabled
//           ? 'Subtle geometric patterns are now active across Wakeru surfaces.'
//           : 'Surfaces restored to their clean default background.',
//       );
//     } catch (err: unknown) {
//       const msg =
//         err instanceof Error
//           ? err.message
//           : 'Could not save your background pattern setting. Your previous setting was restored.';
//       setLocalError(msg);
//       showToast.error('Save Failed', msg);
//     }
//   };

//   const handleStyleChange = async (nextStyle: keyof typeof BACKGROUND_PATTERN_STYLES) => {
//     setLocalError(null);
//     try {
//       await setStyle(nextStyle);
//       showToast.success(
//         'Pattern Style Updated',
//         `${BACKGROUND_PATTERN_STYLES[nextStyle].name} is now selected.`,
//       );
//     } catch (err: unknown) {
//       const msg =
//         err instanceof Error
//           ? err.message
//           : 'Could not save your pattern style. Your previous setting was restored.';
//       setLocalError(msg);
//       showToast.error('Save Failed', msg);
//     }
//   };

//   return (
//     <Card
//       variant="outlined"
//       padding="md"
//       aria-labelledby="background-patterns-heading"
//       className="relative isolate overflow-hidden space-y-4"
//     >
//       <BackgroundPattern variant="section" density="subtle" className="absolute inset-0 -z-10" />

//       <div className="flex flex-wrap items-start justify-between gap-3">
//         <div className="space-y-1 max-w-2xl">
//           <div className="flex items-center gap-2">
//             <Typography
//               variant="h3"
//               weight="bold"
//               color="textPrimary"
//               id="background-patterns-heading"
//             >
//               Background Patterns
//             </Typography>
//             <Badge variant={enabled ? 'success' : 'neutral'} size="sm">
//               {enabled ? 'Enabled' : 'Disabled'}
//             </Badge>
//             {isSaving ? (
//               <span
//                 role="status"
//                 aria-live="polite"
//                 className="inline-flex items-center gap-1.5 text-xs font-medium"
//                 style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//               >
//                 <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
//                 Saving…
//               </span>
//             ) : null}
//           </div>
//           <Typography variant="caption" color="textSecondary" className="block">
//             Choose a token-driven pattern style for your Wakeru surfaces.
//           </Typography>
//         </div>
//       </div>

//       <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(16rem,0.95fr)] items-stretch">
//         {/* Controls Column */}
//         <div className="flex flex-col justify-between gap-3">
//           <div
//             className="flex items-center justify-between gap-4 rounded-xl border p-3.5"
//             style={{
//               backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//               borderColor: enabled
//                 ? 'var(--token-semantic-colors-interaction-primary-default)'
//                 : 'var(--token-semantic-colors-border-subtle)',
//             }}
//           >
//             <label htmlFor={switchId} className="min-w-0 flex-1 cursor-pointer space-y-0.5">
//               <span className="flex items-center gap-2">
//                 <AppIcon
//                   name="sparkles"
//                   size={16}
//                   color={
//                     enabled
//                       ? 'var(--token-semantic-colors-interaction-primary-default)'
//                       : 'var(--token-semantic-colors-text-tertiary)'
//                   }
//                 />
//                 <span
//                   className="text-sm font-semibold"
//                   style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//                 >
//                   Decorative Background Patterns
//                 </span>
//               </span>
//               <span
//                 className="block text-xs"
//                 style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//               >
//                 {enabled
//                   ? 'Active across supported pages, heroes, overview cards, and portals.'
//                   : 'Off by default. Choose a token-driven style, then turn patterns on when ready.'}
//               </span>
//             </label>

//             <Switch
//               id={switchId}
//               checked={enabled}
//               disabled={isSaving}
//               label="Decorative Background Patterns"
//               onChange={(next) => void handleToggle(next)}
//             />
//           </div>

//           {/* Active Pattern Style Metadata */}
//           <div
//             className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
//             style={{
//               borderColor: 'var(--token-semantic-colors-border-subtle)',
//               backgroundColor: 'var(--token-semantic-colors-surface-raised)',
//             }}
//           >
//             <div className="min-w-0">
//               <Typography variant="caption" weight="semibold" color="textPrimary" className="block">
//                 Style: {styleMeta.name}
//               </Typography>
//               <Typography variant="caption" color="textSecondary" className="block">
//                 {styleMeta.accentSummary}
//               </Typography>
//               <Typography variant="caption" color="textSecondary" className="block">
//                 {styleMeta.description}
//               </Typography>
//             </div>
//             <Badge variant={enabled ? 'info' : 'neutral'} size="sm">
//               {enabled ? 'Theme-Adaptive' : 'Standby'}
//             </Badge>
//           </div>

//           <div
//             role="group"
//             aria-label="Background pattern style"
//             className="flex flex-wrap gap-2"
//           >
//             {Object.values(BACKGROUND_PATTERN_STYLES).map((patternStyle) => (
//               <Button
//                 key={patternStyle.id}
//                 type="button"
//                 size="sm"
//                 variant={style === patternStyle.id ? 'primary' : 'outline'}
//                 aria-pressed={style === patternStyle.id}
//                 title={patternStyle.description}
//                 disabled={isSaving}
//                 onClick={() => void handleStyleChange(patternStyle.id)}
//               >
//                 {patternStyle.name}
//               </Button>
//             ))}
//           </div>

//           {localError ? (
//             <div
//               role="alert"
//               className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
//               style={{
//                 backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
//                 borderColor: 'var(--token-semantic-colors-feedback-error-border)',
//                 color: 'var(--token-semantic-colors-feedback-error-text)',
//               }}
//             >
//               <div className="flex items-center gap-2 min-w-0 flex-1">
//                 <AppIcon name="circle-alert" size={15} />
//                 <span>{localError}</span>
//               </div>
//               <Button
//                 type="button"
//                 size="sm"
//                 variant="outline"
//                 disabled={isSaving}
//                 onClick={() => void handleToggle(!enabled)}
//               >
//                 Retry
//               </Button>
//             </div>
//           ) : null}
//         </div>

//         {/* Live Visual Preview */}
//         <div
//           aria-label="Background pattern preview"
//           className="relative isolate flex min-h-40 flex-col justify-between overflow-hidden rounded-2xl border p-4"
//           style={{
//             backgroundColor: 'var(--token-semantic-colors-surface-raised)',
//             borderColor: 'var(--token-semantic-colors-border-default)',
//           }}
//         >
//           {enabled ? (
//             <BackgroundPattern
//               variant="card"
//               forceVisible
//               className="absolute inset-0 -z-10"
//             />
//           ) : null}

//           <div className="flex items-center justify-between gap-2">
//             <span
//               className="text-xs font-semibold"
//               style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//             >
//               Live Surface Preview
//             </span>
//             <Badge variant={enabled ? 'success' : 'neutral'} size="sm">
//               {enabled ? 'Pattern Active' : 'Clean Surface'}
//             </Badge>
//           </div>

//           <div className="my-3 space-y-2">
//             <div className="flex items-center justify-between text-xs">
//               <span
//                 className="font-semibold"
//                 style={{ color: 'var(--token-semantic-colors-text-primary)' }}
//               >
//                 Packing &amp; Docs Readiness
//               </span>
//               <span
//                 className="tabular-nums font-medium"
//                 style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
//               >
//                 75%
//               </span>
//             </div>
//             <div
//               className="h-2 w-full overflow-hidden rounded-full"
//               style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
//             >
//               <div
//                 className="h-full w-3/4 rounded-full"
//                 style={{
//                   backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
//                 }}
//               />
//             </div>
//             <div className="flex flex-wrap gap-1.5 pt-1">
//               {['Passports', 'Itinerary', 'Adapter'].map((chip) => (
//                 <span
//                   key={chip}
//                   className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
//                   style={{
//                     backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//                     borderColor: 'var(--token-semantic-colors-border-subtle)',
//                     color: 'var(--token-semantic-colors-text-secondary)',
//                   }}
//                 >
//                   {chip}
//                 </span>
//               ))}
//             </div>
//           </div>

//           <Typography variant="caption" color="textTertiary">
//             {enabled
//               ? 'Translucent concentric arcs adapt automatically to light & dark themes.'
//               : 'Enable above to preview geometric orbital accents in your current theme.'}
//           </Typography>
//         </div>
//       </div>
//     </Card>
//   );
// }
