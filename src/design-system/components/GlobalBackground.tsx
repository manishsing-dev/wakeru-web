'use client';

import React, { useMemo, useSyncExternalStore, type CSSProperties } from 'react';
import Image from 'next/image';
import { BACKGROUND_IMAGE_MAP } from '@/constants/backgroundImages';
import { useThemeStore } from '@/stores/theme.store';
import { BackgroundPattern } from '@/components/background-patterns';

const emptySubscribe = () => () => {};

export { BACKGROUND_IMAGE_MAP } from '@/constants/backgroundImages';

export const BACKGROUND_VIDEO_MAP: Record<string, string> = {
  video_1: 'https://videos.pexels.com/video-files/853879/853879-hd_1920_1080_25fps.mp4',
  video_2: 'https://videos.pexels.com/video-files/3209828/3209828-hd_1920_1080_25fps.mp4',
  video_3: 'https://videos.pexels.com/video-files/3831349/3831349-hd_1920_1080_25fps.mp4',
  video_4: 'https://videos.pexels.com/video-files/853879/853879-hd_1920_1080_25fps.mp4',
  video_5: 'https://videos.pexels.com/video-files/3209828/3209828-hd_1920_1080_25fps.mp4',
};

interface GlobalBackgroundProps {
  children?: React.ReactNode;
  intensity?: 'subtle' | 'medium' | 'strong';
  disableWallpaper?: boolean;
  className?: string;
}

export function GlobalBackground({
  children,
  intensity = 'subtle',
  disableWallpaper = false,
  className = '',
}: GlobalBackgroundProps) {
  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const backgroundType = useThemeStore((s) => s.backgroundType);
  const customBackgroundColor = useThemeStore((s) => s.backgroundColor);
  const backgroundImage = useThemeStore((s) => s.backgroundImage);
  const backgroundVideo = useThemeStore((s) => s.backgroundVideo);
  const backgroundBlur = useThemeStore((s) => s.backgroundBlur);
  const backgroundImagePosition = useThemeStore((s) => s.backgroundImagePosition);

  const activeBackgroundType = isHydrated ? backgroundType : 'default';

  const resolvedImageUri = useMemo(() => {
    if (
      !isHydrated ||
      disableWallpaper ||
      activeBackgroundType !== 'image' ||
      !backgroundImage
    ) {
      return null;
    }
    return BACKGROUND_IMAGE_MAP[backgroundImage] || backgroundImage;
  }, [isHydrated, disableWallpaper, activeBackgroundType, backgroundImage]);

  const isDark = useThemeStore((s) => s.isDark);

  const compatibleCustomBg = useMemo(() => {
    if (
      !isHydrated ||
      disableWallpaper ||
      activeBackgroundType !== 'color' ||
      !customBackgroundColor
    ) {
      return null;
    }
    const clean = customBackgroundColor.trim().replace('#', '');
    if (!/^[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(clean)) return null;
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean;
    const r = parseInt(full.slice(0, 2), 16) / 255;
    const g = parseInt(full.slice(2, 4), 16) / 255;
    const b = parseInt(full.slice(4, 6), 16) / 255;
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // Prevent stale light colors (e.g. #FFFFFF) from washing out dark presets, or dark colors over light presets
    if (isDark && luminance > 0.45) return null;
    if (!isDark && luminance < 0.25) return null;
    return customBackgroundColor;
  }, [isHydrated, disableWallpaper, activeBackgroundType, customBackgroundColor, isDark]);

  const resolvedVideoUri = useMemo(() => {
    if (
      !isHydrated ||
      disableWallpaper ||
      activeBackgroundType !== 'video' ||
      !backgroundVideo
    ) {
      return null;
    }
    return BACKGROUND_VIDEO_MAP[backgroundVideo] || backgroundVideo;
  }, [isHydrated, disableWallpaper, activeBackgroundType, backgroundVideo]);

  const opacityByIntensity: Record<NonNullable<GlobalBackgroundProps['intensity']>, string> = {
    subtle: 'var(--token-semantic-opacity-muted)',
    medium: 'var(--token-primitive-opacity-opaque)',
    strong: 'var(--token-primitive-opacity-opaque)',
  };

  const auraStyle: CSSProperties = {
    opacity: opacityByIntensity[intensity],
    backgroundImage:
      'radial-gradient(circle at 12% 18%, var(--token-semantic-colors-aura-warm) 0%, transparent 44%), radial-gradient(circle at 88% 82%, var(--token-semantic-colors-aura-cool) 0%, transparent 44%), radial-gradient(circle at 50% 50%, var(--token-semantic-colors-aura-ambient) 0%, transparent 62%)',
  };

  const clampedBlur = Math.max(
    0,
    Math.min(100, Number.isFinite(backgroundBlur) ? backgroundBlur : 0),
  );

  const blurPx =
    clampedBlur > 0
      ? `calc(var(--token-primitive-blur-lg) * ${(clampedBlur / 100).toFixed(2)})`
      : '0px';

  const dimPercent =
    clampedBlur > 0 ? Math.round((clampedBlur / 100) * 48) : 0;

  const imgTransform = `translate(${backgroundImagePosition?.x ?? 0}px, ${backgroundImagePosition?.y ?? 0}px) scale(${backgroundImagePosition?.scale ?? 1})`;

  return (
    <div
      className={`relative min-h-dvh w-full transition-colors ${className}`}
      style={{
        backgroundColor:
          compatibleCustomBg || 'var(--token-semantic-colors-surface-background)',
        transitionDuration: 'var(--token-semantic-motion-duration-normal)',
      }}
    >
      {resolvedImageUri ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden"
          style={{ zIndex: 'var(--token-primitive-z-index-base)' }}
        >
          <Image
            src={resolvedImageUri}
            alt=""
            fill
            unoptimized
            priority={false}
            className="object-cover"
            style={{
              filter: `blur(${blurPx})`,
              transform: imgTransform,
              transition: 'filter 150ms ease',
            }}
          />
          {dimPercent > 0 ? (
            <div
              className="absolute inset-0 transition-colors duration-150"
              style={{
                backgroundColor: `color-mix(in oklab, var(--token-semantic-colors-surface-background) ${dimPercent}%, transparent)`,
              }}
            />
          ) : null}
        </div>
      ) : resolvedVideoUri ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden"
          style={{ zIndex: 'var(--token-primitive-z-index-base)' }}
        >
          <video
            src={resolvedVideoUri}
            autoPlay
            loop
            muted
            playsInline
            className="h-full w-full object-cover"
            style={{
              filter: `blur(${blurPx})`,
              transition: 'filter 150ms ease',
            }}
          />
          {dimPercent > 0 ? (
            <div
              className="absolute inset-0 transition-colors duration-150"
              style={{
                backgroundColor: `color-mix(in oklab, var(--token-semantic-colors-surface-background) ${dimPercent}%, transparent)`,
              }}
            />
          ) : null}
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 transition-opacity"
          style={{
            zIndex: 'var(--token-primitive-z-index-base)',
            transitionDuration: 'var(--token-semantic-motion-duration-slow)',
            ...auraStyle,
          }}
        />
      )}

      {!disableWallpaper && !resolvedImageUri && !resolvedVideoUri ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0"
          style={{ zIndex: 'var(--token-primitive-z-index-base)' }}
        >
          <BackgroundPattern
            variant="canvas"
            density="balanced"
            className="h-full w-full"
          />
        </div>
      ) : null}

      <div
        className="relative flex min-h-dvh flex-col w-full min-w-0"
        style={{ zIndex: 'var(--token-primitive-z-index-raised)' }}
      >
        {children}
      </div>
    </div>
  );
}

export const GradientBackground = GlobalBackground;
export default GlobalBackground;
