'use client';

import React, { useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  BackgroundPattern,
  type BackgroundPatternStyle,
  type PatternDensity,
} from '@/components/background-patterns';
import { AppIcon } from './AppIcon';
import { Badge } from './Badge';
import { Button } from './Button';
import { EmptyState, RetryErrorState, Skeleton } from './Feedback';
import { Modal } from './Modal';
import { ScrollableTabs } from './SegmentedControl';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './Table';

export interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  backLabel?: string;
  onBack?: () => void;
  pattern?: boolean;
  patternStyle?: BackgroundPatternStyle;
  patternDensity?: PatternDensity;
  className?: string;
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  backLabel,
  onBack,
  pattern = true,
  patternStyle,
  patternDensity = 'subtle',
  className = '',
}: PageHeaderProps) {
  return (
    <header
      className={`relative isolate flex flex-col gap-2 overflow-hidden sm:flex-row sm:items-center sm:justify-between ${
        pattern ? 'rounded-2xl border px-4 py-3.5 sm:px-5 sm:py-4' : ''
      } ${className}`}
      style={
        pattern
          ? {
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-raised)',
            }
          : undefined
      }
    >
      {pattern ? (
        <BackgroundPattern
          variant="header"
          density={patternDensity}
          patternStyle={patternStyle}
          className="absolute inset-0 -z-10"
        />
      ) : null}
      <div className="min-w-0 flex-1">
        {onBack && backLabel ? (
          <button
            type="button"
            onClick={onBack}
            className="mb-1 inline-flex items-center font-semibold cursor-pointer"
            style={{
              minHeight: 'var(--token-semantic-sizes-touch-target-min)',
              gap: 'var(--token-primitive-spacing-1-5)',
              fontSize: 'var(--token-semantic-typography-caption-size)',
              color: 'var(--token-semantic-colors-text-link)',
            }}
          >
            <AppIcon name="chevron-left" size={14} />
            <span>{backLabel}</span>
          </button>
        ) : null}
        {eyebrow ? (
          <p
            className="truncate font-semibold uppercase"
            style={{
              fontSize: 'var(--token-semantic-typography-overline-size)',
              letterSpacing: 'var(--token-primitive-letter-spacing-label)',
              color: 'var(--token-semantic-colors-text-tertiary)',
            }}
          >
            {eyebrow}
          </p>
        ) : null}
        <h1
          className="compact-title break-words font-bold leading-tight"
          style={{ color: 'var(--token-semantic-colors-text-primary)' }}
        >
          {title}
        </h1>
        {subtitle ? (
          <p
            className="break-words leading-snug"
            style={{
              fontSize: 'var(--token-semantic-typography-caption-size)',
              color: 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            {subtitle}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div
          className="flex flex-wrap items-center shrink-0"
          style={{ gap: 'var(--token-primitive-spacing-2)' }}
        >
          {actions}
        </div>
      ) : null}
    </header>
  );
}

export interface ChipFilterOption<K extends string = string> {
  key: K;
  label: string;
  count?: number;
}

export function ChipFilterStrip<K extends string = string>({
  options,
  activeKey,
  onChange,
  ariaLabel = 'Filter options',
  className = '',
}: {
  options: ChipFilterOption<K>[];
  activeKey: K;
  onChange: (key: K) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <ScrollableTabs
      tabs={options}
      activeKey={activeKey}
      onChange={onChange}
      ariaLabel={ariaLabel}
      size="sm"
      className={className}
    />
  );
}

export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search…',
  activeFilterCount = 0,
  onResetFilters,
  children,
  trailing,
  sheetTitle = 'Filters',
}: {
  searchValue?: string;
  onSearchChange?: (next: string) => void;
  searchPlaceholder?: string;
  activeFilterCount?: number;
  onResetFilters?: () => void;
  children?: React.ReactNode;
  trailing?: React.ReactNode;
  sheetTitle?: string;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <div
      className="flex flex-col"
      style={{ gap: 'var(--token-primitive-spacing-2)' }}
    >
      <div
        className="flex flex-wrap items-center"
        style={{ gap: 'var(--token-primitive-spacing-2)' }}
      >
        {onSearchChange !== undefined ? (
          <label
            className="flex min-w-44 flex-1 items-center border"
            style={{
              minHeight: 'var(--token-semantic-sizes-touch-target-min)',
              paddingInline: 'var(--token-primitive-spacing-3)',
              gap: 'var(--token-primitive-spacing-2)',
              borderRadius: 'var(--token-semantic-radii-control)',
              backgroundColor: 'var(--token-component-colors-input-background)',
              borderColor: 'var(--token-component-colors-input-border)',
              color: 'var(--token-semantic-colors-text-tertiary)',
            }}
          >
            <AppIcon name="search" size={15} />
            <input
              type="search"
              value={searchValue ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="min-w-0 flex-1 self-stretch bg-transparent outline-none"
              style={{
                minHeight: 'var(--token-semantic-sizes-touch-target-min)',
                fontSize: 'var(--token-semantic-typography-body-size)',
                color: 'var(--token-component-colors-input-text)',
              }}
            />
          </label>
        ) : null}

        {children ? (
          <>
            <div
              className="hidden md:flex flex-wrap items-center"
              style={{ gap: 'var(--token-primitive-spacing-2)' }}
            >
              {children}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="md:hidden"
              onClick={() => setSheetOpen(true)}
              leftIcon={<AppIcon name="sliders" size={14} />}
            >
              {sheetTitle}
              {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Button>
          </>
        ) : null}

        {trailing}
      </div>

      {children ? (
        <Modal
          isOpen={sheetOpen}
          onClose={() => setSheetOpen(false)}
          variant="sheet"
          size="md"
          title={sheetTitle}
          footer={
            <div className="flex w-full items-center justify-between" style={{ gap: 'var(--token-primitive-spacing-2)' }}>
              {onResetFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onResetFilters();
                    setSheetOpen(false);
                  }}
                >
                  Reset
                </Button>
              ) : (
                <span />
              )}
              <Button type="button" variant="primary" size="sm" onClick={() => setSheetOpen(false)}>
                Apply filters
              </Button>
            </div>
          }
        >
          <div className="flex flex-col" style={{ gap: 'var(--token-primitive-spacing-3)' }}>
            {children}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

export interface ResponsiveColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  hideBelowLg?: boolean;
  renderCell: (row: T) => React.ReactNode;
}

export interface MobileRowSummary {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  status?: React.ReactNode;
  actions?: React.ReactNode;
}

export interface ResponsivePagination {
  page: number;
  totalPages: number;
  totalItems?: number;
  onPageChange: (nextPage: number) => void;
}

function VirtualizedTableBody<T>({
  scrollRef,
  items,
  getRowKey,
  columns,
  onRowClick,
}: {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  items: T[];
  getRowKey: (row: T) => string;
  columns: ResponsiveColumn<T>[];
  onRowClick?: (row: T) => void;
}) {
  'use no memo';
  // eslint-disable-next-line react-hooks/incompatible-library
  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 52,
    overscan: 8,
  });

  const virtualRows = rowVirtualizer.getVirtualItems();

  return (
    <TableBody>
      {virtualRows.map((vRow) => {
        const row = items[vRow.index];
        return (
          <TableRow
            key={getRowKey(row)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className={onRowClick ? 'cursor-pointer' : ''}
          >
            {columns.map((col) => (
              <TableCell
                key={col.key}
                className={`${col.align === 'right' ? 'text-right' : ''} ${
                  col.hideBelowLg ? 'hidden lg:table-cell' : ''
                }`}
              >
                {col.renderCell(row)}
              </TableCell>
            ))}
          </TableRow>
        );
      })}
    </TableBody>
  );
}

export function ResponsiveDataView<T>({
  items,
  getRowKey,
  columns,
  renderMobileRow,
  onRowClick,
  isLoading = false,
  error = null,
  onRetry,
  emptyState,
  pagination,
  tableAriaLabel = 'Data table',
  virtualizeThreshold = 50,
}: {
  items: T[];
  getRowKey: (row: T) => string;
  columns: ResponsiveColumn<T>[];
  renderMobileRow: (row: T) => MobileRowSummary;
  onRowClick?: (row: T) => void;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyState: {
    icon?: string;
    title: string;
    description: string;
    actionLabel?: string;
    onAction?: () => void;
  };
  pagination?: ResponsivePagination;
  tableAriaLabel?: string;
  virtualizeThreshold?: number;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const shouldVirtualize = items.length > virtualizeThreshold;

  if (isLoading && items.length === 0) {
    return (
      <div className="space-y-2">
        <Skeleton height={44} />
        <Skeleton height={44} />
        <Skeleton height={44} />
      </div>
    );
  }

  if (error) {
    return <RetryErrorState title="Could not load records" message={error} onRetry={onRetry} />;
  }

  if (items.length === 0) {
    return (
      <div
        className="border"
        style={{
          borderRadius: 'var(--token-semantic-radii-card)',
          borderColor: 'var(--token-semantic-colors-border-subtle)',
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
        }}
      >
        <EmptyState
          compact
          contained={false}
          icon={emptyState.icon}
          title={emptyState.title}
          description={emptyState.description}
          actionLabel={emptyState.actionLabel}
          onAction={emptyState.onAction}
        />
      </div>
    );
  }

  const renderDesktopRow = (row: T) => (
    <TableRow
      key={getRowKey(row)}
      onClick={onRowClick ? () => onRowClick(row) : undefined}
      className={onRowClick ? 'cursor-pointer' : ''}
    >
      {columns.map((col) => (
        <TableCell
          key={col.key}
          className={`${col.align === 'right' ? 'text-right' : ''} ${
            col.hideBelowLg ? 'hidden lg:table-cell' : ''
          }`}
        >
          {col.renderCell(row)}
        </TableCell>
      ))}
    </TableRow>
  );

  return (
    <div className="space-y-2">
      {/* Mobile (<768px): compact Android-first card rows, zero horizontal overflow */}
      <div
        className="flex flex-col md:hidden"
        style={{ gap: 'var(--token-primitive-spacing-2)' }}
      >
        {items.map((row) => {
          const summary = renderMobileRow(row);
          return (
            <div
              key={getRowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`border ${onRowClick ? 'cursor-pointer' : ''}`}
              style={{
                borderRadius: 'var(--token-semantic-radii-card)',
                borderColor: 'var(--token-semantic-colors-border-subtle)',
                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                padding: 'var(--token-semantic-spacing-card-padding)',
              }}
            >
              <div className="flex items-start justify-between" style={{ gap: 'var(--token-primitive-spacing-2)' }}>
                <div className="min-w-0 flex-1">
                  <div
                    className="truncate font-semibold"
                    style={{
                      fontSize: 'var(--token-semantic-typography-body-size)',
                      color: 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    {summary.title}
                  </div>
                  {summary.subtitle ? (
                    <div
                      className="truncate"
                      style={{
                        marginTop: 'var(--token-primitive-spacing-0-5)',
                        fontSize: 'var(--token-semantic-typography-caption-size)',
                        color: 'var(--token-semantic-colors-text-secondary)',
                      }}
                    >
                      {summary.subtitle}
                    </div>
                  ) : null}
                </div>
                {summary.status ? <div className="shrink-0">{summary.status}</div> : null}
              </div>

              {summary.meta || summary.actions ? (
                <div
                  className="mt-2 flex flex-wrap items-center justify-between border-t pt-2"
                  style={{
                    gap: 'var(--token-primitive-spacing-2)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                  }}
                >
                  <div
                    className="min-w-0 flex-1"
                    style={{
                      fontSize: 'var(--token-semantic-typography-caption-size)',
                      color: 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    {summary.meta}
                  </div>
                  {summary.actions ? (
                    <div
                      className="flex items-center shrink-0"
                      style={{ gap: 'var(--token-primitive-spacing-1-5)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {summary.actions}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Tablet & Desktop (>=768px): dense sticky table */}
      <div
        ref={scrollRef}
        className={`hidden md:block ${shouldVirtualize ? 'overflow-y-auto' : ''}`}
        style={shouldVirtualize ? { maxHeight: '65dvh' } : undefined}
      >
        <Table aria-label={tableAriaLabel}>
          <TableHeader>
            <TableRow>
              {columns.map((col) => (
                <TableHead
                  key={col.key}
                  className={`${col.align === 'right' ? 'text-right' : ''} ${
                    col.hideBelowLg ? 'hidden lg:table-cell' : ''
                  }`}
                >
                  {col.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          {shouldVirtualize ? (
            <VirtualizedTableBody
              scrollRef={scrollRef}
              items={items}
              getRowKey={getRowKey}
              columns={columns}
              onRowClick={onRowClick}
            />
          ) : (
            <TableBody>{items.map(renderDesktopRow)}</TableBody>
          )}
        </Table>
      </div>

      {pagination && (pagination.totalPages > 1 || (pagination.totalItems ?? 0) > 0) ? (
        <div
          className="flex flex-wrap items-center justify-between"
          style={{
            gap: 'var(--token-primitive-spacing-2)',
            fontSize: 'var(--token-semantic-typography-caption-size)',
            color: 'var(--token-semantic-colors-text-secondary)',
          }}
        >
          <span>
            Page {pagination.page} of {Math.max(1, pagination.totalPages)}
            {pagination.totalItems !== undefined ? ` · ${pagination.totalItems} total` : ''}
          </span>
          {pagination.totalPages > 1 ? (
            <div className="flex items-center" style={{ gap: 'var(--token-primitive-spacing-1-5)' }}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => pagination.onPageChange(pagination.page - 1)}
              >
                Prev
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => pagination.onPageChange(pagination.page + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function StatusPill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}) {
  return (
    <Badge variant={tone} size="sm">
      {label}
    </Badge>
  );
}
