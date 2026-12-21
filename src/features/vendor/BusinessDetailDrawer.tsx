'use client';

import React, { useEffect, useId, useRef } from 'react';
import { AppIcon } from '@/design-system/components/AppIcon';

interface BusinessDetailDrawerProps {
  eyebrow: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  headerActions?: React.ReactNode;
}

export function BusinessDetailDrawer({
  eyebrow,
  title,
  subtitle,
  onClose,
  children,
  footer,
  headerActions,
}: BusinessDetailDrawerProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !panel.contains(document.activeElement)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
      if (event.key !== 'Tab') return;
      const controls = Array.from(panel.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, [tabindex]',
      )).filter(element =>
        element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0,
      );
      const first = controls[0];
      const last = controls.at(-1);
      if (!first || (event.shiftKey && document.activeElement === first) ||
          (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last ?? panel : first ?? panel).focus();
      }
    };

    document.body.style.overflow = 'hidden';
    (closeRef.current ?? panel).focus();
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0"
      style={{ zIndex: 'var(--token-semantic-z-index-modal)' }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close details"
        onClick={onClose}
        className="vendor-detail-drawer-backdrop absolute inset-0 cursor-default"
      />
      <aside
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="vendor-detail-drawer-panel absolute inset-0 flex w-full flex-col overflow-hidden border sm:inset-y-4 sm:left-4 sm:right-4 sm:w-auto sm:rounded-2xl lg:left-auto lg:right-4 lg:w-[min(1080px,76vw)]"
        style={{
          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
          borderColor: 'var(--token-semantic-colors-border-default)',
        }}
      >
        <header
          className="flex items-start justify-between gap-3 border-b px-4 py-3 sm:px-5 sm:py-4"
          style={{
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            backgroundColor: 'var(--token-semantic-colors-surface-background)',
          }}
        >
          <div className="min-w-0">
            <p
              className="font-mono font-bold uppercase text-accent"
              style={{
                fontSize: 'var(--token-semantic-typography-overline-size)',
                letterSpacing: 'var(--token-primitive-letter-spacing-label)',
              }}
            >
              {eyebrow}
            </p>
            <h2 id={titleId} className="mt-1 truncate text-lg font-bold text-primary">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-0.5 truncate text-xs text-secondary">{subtitle}</p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerActions}
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close details"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border cursor-pointer"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              <AppIcon name="x" size={18} />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>

        {footer ? (
          <footer
            className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-5"
            style={{
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            {footer}
          </footer>
        ) : null}
      </aside>
    </div>
  );
}
