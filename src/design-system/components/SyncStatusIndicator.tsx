'use client';

import React, { useSyncExternalStore } from 'react';

export interface SyncStatusIndicatorProps {
  className?: string;
}

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

export function SyncStatusIndicator({ className = '' }: SyncStatusIndicatorProps) {
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    () => (typeof navigator !== 'undefined' ? navigator.onLine : true),
    () => true,
  );

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full text-xs font-semibold border transition-colors ${className}`}
      style={{
        paddingInline: 'var(--token-primitive-spacing-2-5)',
        paddingBlock: 'var(--token-primitive-spacing-1)',
        backgroundColor: isOnline
          ? 'var(--token-semantic-colors-feedback-success-background)'
          : 'var(--token-semantic-colors-feedback-error-background)',
        color: isOnline
          ? 'var(--token-semantic-colors-feedback-success-text)'
          : 'var(--token-semantic-colors-feedback-error-text)',
        borderColor: isOnline
          ? 'var(--token-semantic-colors-feedback-success-border)'
          : 'var(--token-semantic-colors-feedback-error-border)',
      }}
      title={
        isOnline
          ? 'Network connection detected; synchronization status is not verified'
          : 'Network offline — waiting for connection'
      }
    >
      <span
        className="inline-flex rounded-full"
        style={{
          width: 'var(--token-primitive-spacing-2)',
          height: 'var(--token-primitive-spacing-2)',
          backgroundColor: isOnline
            ? 'var(--token-semantic-colors-feedback-success)'
            : 'var(--token-semantic-colors-feedback-danger)',
        }}
      />
      <span>{isOnline ? 'Online' : 'Offline'}</span>
    </div>
  );
}

export default SyncStatusIndicator;
