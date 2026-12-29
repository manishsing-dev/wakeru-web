'use client';

import React, { type CSSProperties } from 'react';
import { BackgroundPattern } from '@/components/background-patterns';
import { AppIcon } from './AppIcon';
import { Button } from './Button';
import { Card } from './Card';
import { Typography } from './Typography';
import { stripInternalErrorTraces } from '@/lib/error';
import { formatCurrency } from '@/lib/formatters';

export function Skeleton({
  width = '100%',
  height = 16,
  className = '',
  style,
}: {
  width?: string | number;
  height?: number | string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse motion-reduce:animate-none ${className}`}
      style={{
        width: typeof width === 'number' ? `${width}px` : width,
        maxWidth: '100%',
        height: typeof height === 'number' ? `${height}px` : height,
        borderRadius: 'var(--token-semantic-radii-control)',
        backgroundColor: 'var(--token-semantic-colors-skeleton-base)',
        border: 'var(--token-semantic-borders-default) solid var(--token-semantic-colors-border-subtle)',
        ...style,
      }}
    />
  );
}

/** Loading placeholders retain the shape and spacing of the actual record list. */
export function SkeletonList({
  label = 'Loading records…',
  kind = 'person',
  rows = 4,
  announce = true,
}: {
  label?: string;
  kind?: 'person' | 'expense' | 'table';
  rows?: number;
  announce?: boolean;
}) {
  return (
    <div
      role={announce ? 'status' : undefined}
      aria-label={announce ? label : undefined}
      aria-busy={announce || undefined}
      className="min-w-0 space-y-2.5"
      data-testid="skeleton-list"
    >
      {announce ? <p className="px-1 text-xs font-semibold text-secondary">{label}</p> : null}
      {kind === 'table' ? (
        <div aria-hidden="true" className="flex items-center justify-between gap-3 border-b px-3 py-2 border-default">
          {[22, 34, 21, 14].map((w, i) => <Skeleton key={i} width={`${w}%`} height={12} />)}
        </div>
      ) : kind === 'expense' ? <Skeleton width="30%" height={12} /> : null}
      {Array.from({length: rows}, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex min-w-0 items-center gap-3 border p-3 sm:gap-4"
          style={{
            borderRadius: 'var(--token-semantic-radii-control)',
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          }}
        >
          {kind === 'table' ? <Skeleton width="16%" height={14} /> : (
            <Skeleton width={kind === 'person' ? 38 : 42} height={kind === 'person' ? 38 : 42} className="shrink-0" style={kind === 'person' ? {borderRadius: '50%'} : undefined} />
          )}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton width={i % 2 === 0 ? '66%' : '52%'} height={14} />
            <Skeleton width={i % 2 === 0 ? '42%' : '56%'} height={10} />
          </div>
          {kind === 'table' ? <div className="hidden flex-1 gap-4 sm:flex"><Skeleton width="46%" height={12} /><Skeleton width="42%" height={18} /></div> : null}
          <div className="flex w-16 shrink-0 flex-col items-end gap-2 sm:w-24">
            <Skeleton width="85%" height={15} />
            <Skeleton width="60%" height={10} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ProgressBar({
  progress,
  variant = 'default',
  showLabel = false,
  label,
  className = '',
}: {
  progress: number;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'accent';
  showLabel?: boolean;
  label?: string;
  className?: string;
}) {
  const clamped = Math.min(Math.max(progress, 0), 1);
  const fillColor =
    variant === 'success'
      ? 'var(--token-semantic-colors-feedback-success)'
      : variant === 'warning'
        ? 'var(--token-semantic-colors-feedback-warning)'
        : variant === 'danger'
          ? 'var(--token-semantic-colors-feedback-danger)'
          : 'var(--token-semantic-colors-interaction-primary-default)';

  return (
    <div className={`w-full ${className}`} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-1-5)' }}>
      {label || showLabel ? (
        <div className="flex items-center justify-between text-xs">
          {label ? <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>{label}</span> : <span />}
          {showLabel ? (
            <span
              className="font-bold"
              style={{
                color: 'var(--token-semantic-colors-text-tertiary)',
                fontVariantNumeric: 'var(--token-domain-typography-currency-variant)',
              }}
            >
              {Math.round(clamped * 100)}%
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuenow={Math.round(clamped * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="w-full overflow-hidden"
        style={{
          height: 'var(--token-primitive-spacing-2)',
          borderRadius: 'var(--token-semantic-radii-pill)',
          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
        }}
      >
        <div
          className="h-full transition-all"
          style={{
            width: `${clamped * 100}%`,
            backgroundColor: fillColor,
            borderRadius: 'var(--token-semantic-radii-pill)',
            transitionDuration: 'var(--token-semantic-motion-duration-normal)',
          }}
        />
      </div>
    </div>
  );
}

export function BudgetRing({
  spent,
  budget,
  size = 120,
  strokeWidth = 10,
  currency = 'INR',
  label = 'Budget',
  showPercentage = true,
}: {
  spent: number;
  budget: number;
  size?: number;
  strokeWidth?: number;
  currency?: string;
  label?: string;
  showPercentage?: boolean;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = budget > 0 ? Math.min((spent / budget) * 100, 100) : 0;
  const dashOffset = circumference - (pct / 100) * circumference;

  const strokeColor =
    pct > 90
      ? 'var(--token-semantic-colors-feedback-danger)'
      : pct > 70
        ? 'var(--token-semantic-colors-feedback-warning)'
        : pct > 40
          ? 'var(--token-semantic-colors-interaction-primary-default)'
          : 'var(--token-semantic-colors-feedback-success)';

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--token-semantic-colors-border-default)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <span
          className="font-bold text-sm"
          style={{
            color: 'var(--token-semantic-colors-text-primary)',
            fontVariantNumeric: 'var(--token-domain-typography-currency-variant)',
          }}
        >
          {showPercentage ? `${Math.round(pct)}%` : formatCurrency(spent, currency)}
        </span>
        <span
          className="text-xs truncate max-w-full"
          style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
        >
          {label}
        </span>
      </div>
    </div>
  );
}

export function EmptyState({
  icon = 'sparkles',
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  contained = false,
  compact = false,
  pattern = true,
  className = '',
}: {
  icon?: string;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  contained?: boolean;
  compact?: boolean;
  pattern?: boolean;
  className?: string;
}) {
  const isEmoji = icon && !/^[a-z0-9-]+$/i.test(icon);
  const avatarSize = compact
    ? 'var(--token-semantic-sizes-avatar-md)'
    : 'var(--token-semantic-sizes-avatar-lg)';

  const body = (
    <div
      className={`relative isolate flex w-full flex-col items-center justify-center overflow-hidden text-center ${className}`}
      style={{
        borderRadius: contained ? undefined : 'var(--token-semantic-radii-card)',
        paddingBlock: compact ? 'var(--token-primitive-spacing-5)' : 'var(--token-primitive-spacing-8)',
        paddingInline: 'var(--token-semantic-spacing-card-padding)',
        gap: 'var(--token-primitive-spacing-2-5)',
      }}
    >
      {pattern ? (
        <BackgroundPattern
          variant="empty"
          density="subtle"
          className="absolute inset-0 -z-10"
        />
      ) : null}
      <div
        className="inline-flex items-center justify-center rounded-full border"
        style={{
          width: avatarSize,
          height: avatarSize,
          backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          color: 'var(--token-semantic-colors-interaction-primary-default)',
        }}
      >
        {isEmoji ? (
          <span style={{ fontSize: 'var(--token-primitive-font-size-lg)' }}>{icon}</span>
        ) : (
          <AppIcon name={icon} size={compact ? 18 : 22} />
        )}
      </div>

      <div className="max-w-lg" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--token-primitive-spacing-1)' }}>
        <Typography variant="h3" weight="bold" color="textPrimary" align="center">
          {title}
        </Typography>
        <Typography variant="caption" color="textSecondary" align="center">
          {description}
        </Typography>
      </div>

      {actionLabel || secondaryActionLabel ? (
        <div
          className="flex flex-wrap items-center justify-center"
          style={{
            paddingTop: 'var(--token-primitive-spacing-1)',
            gap: 'var(--token-primitive-spacing-2)',
          }}
        >
          {actionLabel && onAction ? (
            <Button variant="primary" size={compact ? 'sm' : 'md'} onClick={onAction}>
              {actionLabel}
            </Button>
          ) : null}
          {secondaryActionLabel && onSecondaryAction ? (
            <Button variant="outline" size={compact ? 'sm' : 'md'} onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  if (!contained) {
    return body;
  }

  return (
    <Card variant="outlined" padding={compact ? 'sm' : 'md'} className="w-full text-center">
      {body}
    </Card>
  );
}

export function RetryErrorState({
  title = 'Unable to load data',
  message = 'Check your connection and try again.',
  onRetry,
  isRetrying = false,
  retryLabel = 'Try Again',
  className = '',
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  isRetrying?: boolean;
  retryLabel?: string;
  className?: string;
}) {
  const safeMessage =
    stripInternalErrorTraces(message) || 'Check your connection and try again.';

  return (
    <Card variant="outlined" padding="xl" className={`text-center ${className}`}>
      <div className="flex flex-col items-center mx-auto max-w-md" style={{ gap: 'var(--token-primitive-spacing-3)' }}>
        <div
          className="inline-flex items-center justify-center rounded-full border"
          style={{
            width: 'var(--token-semantic-sizes-avatar-xl)',
            height: 'var(--token-semantic-sizes-avatar-xl)',
            backgroundColor: 'var(--token-semantic-colors-feedback-error-background)',
            borderColor: 'var(--token-semantic-colors-feedback-error-border)',
            color: 'var(--token-semantic-colors-feedback-error-text)',
          }}
        >
          <AppIcon name="circle-alert" size={28} />
        </div>
        <Typography variant="h3" weight="bold" color="textPrimary" align="center">
          {title}
        </Typography>
        <Typography variant="bodySm" color="textSecondary" align="center">
          {safeMessage}
        </Typography>
        {onRetry ? (
          <Button variant="primary" size="md" isLoading={isRetrying} onClick={onRetry}>
            {isRetrying ? 'Retrying...' : retryLabel}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

export function GlobalLoader({ message = 'Loading...' }: { message?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center py-12"
      style={{ gap: 'var(--token-primitive-spacing-3)' }}
    >
      <span
        aria-hidden="true"
        className="inline-block animate-spin rounded-full border-4 border-t-transparent"
        style={{
          width: 'var(--token-semantic-sizes-control-md)',
          height: 'var(--token-semantic-sizes-control-md)',
          borderColor: 'var(--token-semantic-colors-interaction-primary-default)',
          borderTopColor: 'transparent',
        }}
      />
      <Typography variant="bodySm" color="textSecondary">
        {message}
      </Typography>
    </div>
  );
}
