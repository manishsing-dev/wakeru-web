'use client';

import React, { type CSSProperties, type KeyboardEvent } from 'react';
import {
  BackgroundPattern,
  type PatternDensity,
  type PatternPlacement,
  type PatternSurfaceVariant,
} from '@/components/background-patterns';
import { useThemeStore } from '@/stores/theme.store';

export type GlassCardVariant =
  | 'subtle'
  | 'medium'
  | 'prominent'
  | 'soft'
  | 'warm'
  | 'solid'
  | 'outlined';

export type GlassCardPadding = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface GlassCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'style'> {
  variant?: GlassCardVariant;
  padding?: GlassCardPadding | number;
  interactive?: boolean;
  pressable?: boolean;
  solid?: boolean;
  softMode?: boolean;
  onPress?: () => void;
  pattern?: PatternSurfaceVariant | boolean;
  patternDensity?: PatternDensity;
  patternPlacement?: PatternPlacement;
  style?: CSSProperties;
  children?: React.ReactNode;
}

const PADDING_MAP: Record<GlassCardPadding, string> = {
  none: 'var(--token-primitive-spacing-0)',
  xs: 'var(--token-primitive-spacing-2)',
  sm: 'var(--token-primitive-spacing-3)',
  md: 'var(--token-primitive-spacing-4)',
  lg: 'var(--token-primitive-spacing-6)',
  xl: 'var(--token-primitive-spacing-8)',
};

// Browser preferences are read during store creation. Use the server's solid
// surface during hydration, then subscribe to the resolved preference.
function getCardSurface() {
  const { backgroundType, cardStyle, cardStyleExplicit } = useThemeStore.getState();
  const hasWallpaperBackdrop = backgroundType === 'image' || backgroundType === 'video';
  return cardStyle === 'solid' && hasWallpaperBackdrop && !cardStyleExplicit ? 'glass' : cardStyle;
}
const serverSurface = () => 'solid' as const;

// Use the same resolver for semantic HTML sections that cannot be wrapped in a div.
export function useCardSurfaceClass(variant: GlassCardVariant = 'medium', solid = false, softMode = false): string {
  const storeCardStyle = React.useSyncExternalStore(useThemeStore.subscribe, getCardSurface, serverSurface);
  if (solid || variant === 'solid') {
    return 'card-solid';
  }
  // Ordinary card variants express hierarchy, not a competing material.
  // Only an explicit override can force a material against Appearance.
  if (softMode) {
    return 'card-soft';
  }
  if (storeCardStyle === 'solid') {
    return variant === 'prominent' ? 'card-solid-elevated' : 'card-solid';
  }
  if (storeCardStyle === 'soft') {
    return 'card-soft';
  }
  if (storeCardStyle === 'outlined') {
    return 'card-outlined';
  }

  switch (variant) {
    case 'subtle':
    case 'soft':
      return 'glass-panel-subtle';
    case 'outlined':
      return 'glass-panel';
    case 'prominent':
      return 'glass-panel-prominent card-sheen';
    case 'warm':
      return 'glass-panel-warm';
    case 'medium':
    default:
      return 'glass-panel';
  }
}

export function GlassCard({
  variant = 'medium',
  padding = 'md',
  interactive = false,
  pressable = false,
  solid = false,
  softMode = false,
  className = '',
  children,
  onClick,
  onPress,
  pattern = false,
  patternDensity = 'subtle',
  patternPlacement,
  style,
  ...rest
}: GlassCardProps) {
  const surfaceClass = useCardSurfaceClass(variant, solid, softMode);
  const isInteractive = Boolean(interactive || pressable || onClick || onPress);
  const resolvedPatternVariant: PatternSurfaceVariant | null =
    pattern === true ? 'card' : pattern || null;

  const resolvedPadding =
    typeof padding === 'number'
      ? `calc(var(--token-primitive-spacing-1) * ${padding / 4})`
      : PADDING_MAP[padding] || PADDING_MAP.md;

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    onClick?.(e);
    onPress?.();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onClick && !onPress) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick?.(e as unknown as React.MouseEvent<HTMLDivElement>);
      onPress?.();
    }
  };

  const interactiveClasses = isInteractive
    ? 'cursor-pointer transition-transform hover:-translate-y-0.5 active:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2'
    : 'transition-colors';

  return (
    <div
      role={onClick || onPress ? 'button' : rest.role}
      tabIndex={onClick || onPress ? 0 : rest.tabIndex}
      onClick={onClick || onPress ? handleClick : undefined}
      onKeyDown={onClick || onPress ? handleKeyDown : rest.onKeyDown}
      className={`relative isolate overflow-hidden ${surfaceClass} ${variant === 'outlined' ? 'appearance-border-emphasis' : ''} ${interactiveClasses} ${className}`}
      style={{
        borderRadius: 'var(--token-semantic-radii-card)',
        padding: resolvedPadding,
        transitionDuration: 'var(--token-semantic-motion-duration-fast)',
        outlineColor: 'var(--token-semantic-colors-focus-ring)',
        ...style,
      }}
      {...rest}
    >
      {resolvedPatternVariant ? (
        <BackgroundPattern
          variant={resolvedPatternVariant}
          density={patternDensity}
          placement={patternPlacement}
          className="absolute inset-0 -z-10"
        />
      ) : null}
      {children}
    </div>
  );
}

export const GlassPanel = GlassCard;
export default GlassCard;
