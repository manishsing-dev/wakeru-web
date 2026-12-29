'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AppIcon } from './AppIcon';
import { Button } from './Button';
import { Input } from './Input';

/**
 * A single compact toolbar for live-controlled filters. Desktop uses an anchored
 * top-layer dialog so scrollable cards cannot clip it; narrow screens use a
 * bottom sheet. Filter values belong to the caller, not the dialog.
 */
export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search…',
  searchLabel,
  activeFilterCount = 0,
  onResetFilters,
  children,
  trailing,
  sheetTitle = 'Filters',
}: {
  searchValue?: string;
  onSearchChange?: (next: string) => void;
  searchPlaceholder?: string;
  searchLabel?: string;
  activeFilterCount?: number;
  onResetFilters?: () => void;
  children?: React.ReactNode;
  trailing?: React.ReactNode;
  sheetTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pressedOutside = useRef(false);
  const titleId = useId();
  const dialogId = useId();
  const count = Math.max(0, activeFilterCount);

  const position = useCallback(() => {
    const anchor = trigger.current?.getBoundingClientRect();
    const panel = dialog.current;
    if (!anchor || !panel) return;

    const margin = 12;
    const gap = 8;
    const width = Math.min(440, window.innerWidth - margin * 2);
    const below = window.innerHeight - anchor.bottom - gap - margin;
    const above = anchor.top - gap - margin;
    // Prefer opening down. If the toolbar is near the bottom, use the larger
    // available area above. The panel scrolls instead of overflowing.
    const placeAbove = below < 300 && above > below;
    const maxHeight = Math.max(0, placeAbove ? above : below);
    const centered = maxHeight < 220;
    panel.style.setProperty('--filter-panel-left', `${Math.max(margin, Math.min(anchor.right - width, window.innerWidth - width - margin))}px`);
    panel.style.setProperty('--filter-panel-top', centered ? `${margin}px` : placeAbove ? 'auto' : `${anchor.bottom + gap}px`);
    panel.style.setProperty('--filter-panel-bottom', centered ? 'auto' : placeAbove ? `${window.innerHeight - anchor.top + gap}px` : 'auto');
    panel.style.setProperty('--filter-panel-height', `${centered ? window.innerHeight - margin * 2 : maxHeight}px`);
  }, []);

  useEffect(() => {
    if (!open) return;
    const panel = dialog.current;
    if (!panel) return;
    const onViewportChange = (event: Event) => {
      if (event.target instanceof Node && panel.contains(event.target)) return;
      position();
    };
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, position]);

  function showFilters() {
    const panel = dialog.current;
    if (!panel || panel.open) return;
    position();
    panel.showModal();
    setOpen(true);
  }

  function closeFilters() {
    dialog.current?.close();
  }

  function isOutside(event: React.PointerEvent<HTMLDialogElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom;
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="compact-filter-bar">
      <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-40">
        {onSearchChange !== undefined ? (
          <div className="min-w-0 flex-1">
            <Input
              type="search"
              value={searchValue ?? ''}
              onChangeText={onSearchChange}
              placeholder={searchPlaceholder}
              aria-label={searchLabel ?? searchPlaceholder}
              leftIcon={<AppIcon name="search" size={15} />}
            />
          </div>
        ) : null}
        {children ? (
          <button
            ref={trigger}
            type="button"
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-controls={dialogId}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap border px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{
              minHeight: 'var(--token-semantic-sizes-touch-target-min)',
              borderRadius: 'var(--token-semantic-radii-control)',
              color: count ? 'var(--token-semantic-colors-interaction-primary-default)' : 'var(--token-semantic-colors-text-primary)',
              borderColor: count ? 'var(--token-semantic-colors-interaction-primary-default)' : 'var(--token-semantic-colors-border-strong)',
              backgroundColor: count ? 'var(--token-semantic-colors-surface-muted)' : 'var(--token-semantic-colors-surface-raised)',
              outlineColor: 'var(--token-component-colors-input-focus)',
            }}
            onClick={showFilters}
          >
            <AppIcon name="sliders" size={15} />
            {sheetTitle}
            {count > 0 ? (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full px-1 py-0.5"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
                  color: 'var(--token-semantic-colors-interaction-on-primary)',
                }}>
                {count}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
      {trailing ? <div className="flex min-w-0 flex-wrap items-center gap-2">{trailing}</div> : null}

      {children ? (
        <dialog
          ref={dialog}
          id={dialogId}
          aria-labelledby={titleId}
          closedby="any"
          onClose={() => {
            setOpen(false);
            trigger.current?.focus({ preventScroll: true });
          }}
          onPointerDown={(event) => {
            pressedOutside.current = isOutside(event);
          }}
          onPointerUp={(event) => {
            if (pressedOutside.current && isOutside(event)) closeFilters();
            pressedOutside.current = false;
          }}
          onPointerCancel={() => { pressedOutside.current = false; }}
          className="filter-bar-dialog fixed m-0 overflow-hidden border p-0 open:flex open:flex-col"
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
            <div>
              <h2 id={titleId} className="text-sm font-bold">{sheetTitle}</h2>
              <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                {count > 0 ? `${count} active` : 'No active filters'}
              </p>
            </div>
            <Button type="button" size="sm" variant="ghost" aria-label="Close filters" onClick={closeFilters}>
              <AppIcon name="x" size={16} />
            </Button>
          </header>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
            {children}
          </div>
          <footer className="flex shrink-0 items-center justify-between gap-2 border-t px-4 py-3"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
            {onResetFilters ? (
              <Button type="button" variant="ghost" size="sm" onClick={onResetFilters}>
                Reset
              </Button>
            ) : <span />}
            <Button type="button" variant="primary" size="sm" onClick={closeFilters}>
              Done
            </Button>
          </footer>
        </dialog>
      ) : null}
    </div>
  );
}
