'use client';

import React, { useState } from 'react';
import { formatCurrency } from '@/lib/formatters';
import { BackgroundPattern } from '@/components/background-patterns';
import { BalanceGlobeArtwork } from '@/components/dashboard/DashboardArtwork';
import { GlassCard } from './GlassCard';
import { AppIcon } from './AppIcon';
import { Badge } from './Badge';
import { Modal } from './Modal';
import { Button } from './Button';
import { AmountDisplay, Typography } from './Typography';

interface ExecutiveBalanceCardProps {
  netBalance: number;
  totalOwed: number;
  totalLent: number;
  currency?: string;
  onPressExplain?: () => void;
  className?: string;
  compactLayout?: boolean;
}

export function ExecutiveBalanceCard({
  netBalance,
  totalOwed,
  totalLent,
  currency = 'INR',
  onPressExplain,
  className = '',
  compactLayout = false,
}: ExecutiveBalanceCardProps) {
  const [showCalculationModal, setShowCalculationModal] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);

  const isPositive = netBalance > 0.01;
  const isNegative = netBalance < -0.01;
  const isZero = !isPositive && !isNegative;

  const netColor = isZero
    ? 'var(--token-semantic-colors-text-primary)'
    : isPositive
      ? 'var(--token-semantic-colors-balance-owed-to-me-text)'
      : 'var(--token-semantic-colors-balance-i-owe-text)';

  const trendIcon = isZero
    ? 'check-circle'
    : isPositive
      ? 'trending-up'
      : 'trending-down';

  const statusText = isZero
    ? 'All group balances settled up'
    : isPositive
      ? 'Across all your trips'
      : 'You owe across all trips';

  const maskedPlaceholder = '•••••';

  return (
    <>
      <GlassCard
        variant="prominent"
        padding={compactLayout ? "sm" : "md"}
        className={`relative flex flex-col justify-between overflow-hidden ${className}`}
        style={{
          borderColor:
            'color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 24%, var(--token-semantic-colors-border-default))',
        }}
      >
        {/* Subtle theme-reactive radial glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 82% 28%, color-mix(in oklab, var(--token-semantic-colors-interaction-primary-default) 14%, transparent) 0%, transparent 60%), radial-gradient(circle at 12% 10%, color-mix(in oklab, var(--token-semantic-colors-aura-cool) 24%, transparent) 0%, transparent 52%)',
          }}
        />

        {/* Wireframe globe & flight arc artwork */}
        <BackgroundPattern
          variant="card"
          placement="corner-tl"
          density="subtle"
          className="absolute inset-0 z-0"
        />
        <BalanceGlobeArtwork animated={!compactLayout} className={compactLayout ? "opacity-45" : ""} />

        <div className={`relative z-10 flex flex-col ${compactLayout ? "gap-2.5" : "gap-4"}`}>
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="inline-flex items-center justify-center rounded-lg shrink-0"
                style={{
                  width: 'var(--token-primitive-spacing-6)',
                  height: 'var(--token-primitive-spacing-6)',
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-soft)',
                  color: 'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name="bar-chart-2" size={14} />
              </span>
              <Typography
                variant="bodySm"
                weight="semibold"
                color="textSecondary"
                truncate
              >
                Total Net Balance
              </Typography>
              <button
                type="button"
                onClick={() => setHideAmounts((prev) => !prev)}
                aria-label={hideAmounts ? 'Show balance amounts' : 'Hide balance amounts'}
                aria-pressed={hideAmounts}
                title={hideAmounts ? 'Show balance' : 'Hide balance'}
                className="inline-flex items-center justify-center rounded-lg p-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
                style={{
                  color: 'var(--token-semantic-colors-text-tertiary)',
                  outlineColor: 'var(--token-semantic-colors-focus-ring)',
                }}
              >
                <AppIcon name={hideAmounts ? 'eye' : 'eye-off'} size={15} />
              </button>
            </div>

            <Badge
              variant={isZero ? 'neutral' : isPositive ? 'success' : 'danger'}
              size="sm"
            >
              <AppIcon
                name={isZero ? 'check-circle' : isPositive ? 'arrow-up-right' : 'arrow-down-left'}
                size={12}
              />
              <span>{isZero ? 'Settled Up' : isPositive ? 'In Credit' : 'In Debt'}</span>
            </Badge>
          </div>

          {/* Compact desktop puts the net and its two reconciled balances on one row.
              Mobile and other consumers retain the established stacked presentation. */}
          <div className={compactLayout ? "contents xl:grid xl:min-w-0 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:items-center xl:gap-2" : "contents"}>
          <div className={`space-y-1.5 ${compactLayout ? "min-w-0 pr-0 xl:space-y-1" : "pr-16 sm:pr-28"}`}>
            {hideAmounts ? (
              <p
                className={`font-extrabold tracking-tight ${compactLayout ? "xl:!text-2xl" : ""}`}
                style={{
                  fontFamily: 'var(--token-semantic-typography-numeric-family)',
                  fontSize: 'var(--token-primitive-font-size-4xl)',
                  lineHeight: 'var(--token-primitive-line-height-tight)',
                  color: netColor,
                }}
              >
                {maskedPlaceholder}
              </p>
            ) : (
              <AmountDisplay
                amount={netBalance}
                currency={currency}
                size={compactLayout ? "xl" : "display"}
                showSign={!isZero}
                color={netColor}
                className={compactLayout ? "block [overflow-wrap:anywhere] xl:!text-2xl" : "block truncate"}
              />
            )}

            <div className="flex items-center gap-1.5">
              <AppIcon
                name={trendIcon}
                size={14}
                color={netColor}
              />
              <Typography variant="caption" color="textSecondary" weight="medium">
                {statusText}
              </Typography>
            </div>
          </div>

          {/* Nested Split Container: You Owe | Owed to You */}
          <div
            className="grid min-w-0 grid-cols-2 items-stretch border"
            style={{
              borderRadius: 'var(--token-semantic-radii-card)',
              backgroundColor:
                'color-mix(in oklab, var(--token-semantic-colors-surface-sunken) 82%, transparent)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
            }}
          >
            {/* Left: You Owe */}
            <div className={`flex items-center gap-2.5 min-w-0 ${compactLayout ? "p-2" : "p-3"}`}>
              <div
                aria-hidden="true"
                className={`inline-flex shrink-0 items-center justify-center rounded-full border ${compactLayout ? "xl:hidden" : ""}`}
                style={{
                  width: 'var(--token-semantic-sizes-control-sm)',
                  height: 'var(--token-semantic-sizes-control-sm)',
                  backgroundColor: 'var(--token-semantic-colors-balance-i-owe-background)',
                  borderColor:
                    'color-mix(in oklab, var(--token-semantic-colors-balance-i-owe) 32%, transparent)',
                  color: 'var(--token-semantic-colors-balance-i-owe-text)',
                }}
              >
                <AppIcon name="wallet" size={16} />
              </div>
              <div className="min-w-0">
                <Typography variant="caption" color="textSecondary" truncate>
                  You Owe
                </Typography>
                {hideAmounts ? (
                  <p
                    className={compactLayout ? "font-bold truncate xl:whitespace-normal xl:[overflow-wrap:anywhere]" : "font-bold truncate"}
                    style={{
                      fontFamily: 'var(--token-semantic-typography-numeric-family)',
                      fontSize: 'var(--token-primitive-font-size-lg)',
                      color: 'var(--token-semantic-colors-balance-i-owe-text)',
                    }}
                  >
                    ••••
                  </p>
                ) : (
                  <AmountDisplay
                    amount={totalOwed}
                    currency={currency}
                    size="md"
                    variant="negative"
                    className={compactLayout ? "block truncate xl:whitespace-normal xl:[overflow-wrap:anywhere] xl:overflow-visible" : "block truncate"}
                  />
                )}
              </div>
            </div>

            {/* Right: Owed to You */}
            <div
              className={`flex items-center gap-2.5 border-l min-w-0 ${compactLayout ? "p-2" : "p-3"}`}
              style={{
                borderColor: 'var(--token-semantic-colors-border-subtle)',
              }}
            >
              <div
                aria-hidden="true"
                className={`inline-flex shrink-0 items-center justify-center rounded-full border ${compactLayout ? "xl:hidden" : ""}`}
                style={{
                  width: 'var(--token-semantic-sizes-control-sm)',
                  height: 'var(--token-semantic-sizes-control-sm)',
                  backgroundColor:
                    'var(--token-semantic-colors-balance-owed-to-me-background)',
                  borderColor:
                    'color-mix(in oklab, var(--token-semantic-colors-balance-owed-to-me) 32%, transparent)',
                  color: 'var(--token-semantic-colors-balance-owed-to-me-text)',
                }}
              >
                <AppIcon name="wallet" size={16} />
              </div>
              <div className="min-w-0">
                <Typography variant="caption" color="textSecondary" truncate>
                  Owed to You
                </Typography>
                {hideAmounts ? (
                  <p
                    className={compactLayout ? "font-bold truncate xl:whitespace-normal xl:[overflow-wrap:anywhere]" : "font-bold truncate"}
                    style={{
                      fontFamily: 'var(--token-semantic-typography-numeric-family)',
                      fontSize: 'var(--token-primitive-font-size-lg)',
                      color: 'var(--token-semantic-colors-balance-owed-to-me-text)',
                    }}
                  >
                    ••••
                  </p>
                ) : (
                  <AmountDisplay
                    amount={totalLent}
                    currency={currency}
                    size="md"
                    variant="positive"
                    className={compactLayout ? "block truncate xl:whitespace-normal xl:[overflow-wrap:anywhere] xl:overflow-visible" : "block truncate"}
                  />
                )}
              </div>
            </div>
          </div>
          </div>

          {/* Footer: Calculation explainer */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <button
              type="button"
              onClick={onPressExplain || (() => setShowCalculationModal(true))}
              className="inline-flex items-center gap-1.5 font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 rounded-md"
              style={{
                color: 'var(--token-semantic-colors-text-link)',
                outlineColor: 'var(--token-semantic-colors-focus-ring)',
              }}
            >
              <AppIcon name="help-circle" size={14} />
              <span>How was this calculated?</span>
            </button>
            <span
              className="rounded-full border px-2 py-0.5 text-[11px] font-medium shrink-0"
              style={{
                backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              Auto-Simplified
            </span>
          </div>
        </div>
      </GlassCard>

      <Modal
        isOpen={showCalculationModal}
        onClose={() => setShowCalculationModal(false)}
        title="Balance Calculation Engine"
        maxWidth="lg"
        footer={
          <Button variant="primary" size="sm" onClick={() => setShowCalculationModal(false)}>
            Got It
          </Button>
        }
      >
        <div className="space-y-3 text-xs leading-relaxed" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
          <p>
            Wakeru calculates your financial status using an authoritative double-entry balance ledger combined with a greedy min-cash-flow optimization engine:
          </p>
          <div
            className="p-3 rounded-xl border font-mono text-xs space-y-1"
            style={{
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              borderColor: 'var(--token-semantic-colors-border-default)',
            }}
          >
            <div>Net Balance = Total Lent − Total Owed</div>
            <div style={{ color: 'var(--token-semantic-colors-balance-owed-to-me-text)' }}>
              Total Lent: {formatCurrency(totalLent, currency)}
            </div>
            <div style={{ color: 'var(--token-semantic-colors-balance-i-owe-text)' }}>
              Total Owed: {formatCurrency(totalOwed, currency)}
            </div>
            <div
              className="font-bold border-t pt-1"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            >
              Result: {netBalance >= 0 ? '+' : '−'}
              {formatCurrency(Math.abs(netBalance), currency)}
            </div>
          </div>
          <p>
            When multiple members incur overlapping debts, circular dependencies are simplified into the minimum number of direct peer transfers.
          </p>
        </div>
      </Modal>
    </>
  );
}

export default ExecutiveBalanceCard;
