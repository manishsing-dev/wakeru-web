'use client';

import React, { useEffect, useRef } from 'react';
import { AppIcon } from './AppIcon';

export interface SegmentedTabItem<K extends string = string> {
  key: K;
  label: string;
  count?: number | string;
  icon?: string;
  accentColor?: string;
}

export type SegmentedTabsAppearance = 'primary' | 'neutral' | 'colorful';

export interface SegmentedTabsProps<K extends string = string> {
  tabs: SegmentedTabItem<K>[];
  activeKey: K;
  onChange: (key: K) => void;
  moreLabel?: string;
  onMorePress?: () => void;
  size?: 'sm' | 'md' | 'lg';
  compact?: boolean;
  appearance?: SegmentedTabsAppearance;
  ariaLabel?: string;
  className?: string;
}

interface TabRailProps<K extends string> extends SegmentedTabsProps<K> {
  stretch: boolean;
}

function TabRail<K extends string>({
  tabs,
  activeKey,
  onChange,
  moreLabel = 'More',
  onMorePress,
  size = 'md',
  compact = false,
  appearance = 'primary',
  ariaLabel = 'Tabs',
  className = '',
  stretch,
}: TabRailProps<K>) {
  const listRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const container = listRef.current;
    const activeEl = tabRefs.current[String(activeKey)];
    if (!container || !activeEl) return;
    if (container.scrollWidth <= container.clientWidth) return;

    const elLeft = activeEl.offsetLeft;
    const elRight = elLeft + activeEl.offsetWidth;
    const viewLeft = container.scrollLeft;
    const viewRight = viewLeft + container.clientWidth;

    if (elLeft < viewLeft) {
      container.scrollLeft = elLeft;
    } else if (elRight > viewRight) {
      container.scrollLeft = elRight - container.clientWidth;
    }
  }, [activeKey]);

  const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (tabs.length < 2) return;

    let nextIndex: number | undefined;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex === undefined) return;

    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (nextTab) {
      onChange(nextTab.key);
      tabRefs.current[String(nextTab.key)]?.focus();
    }
  };

  const minHeight =
    compact
      ? 'var(--token-semantic-sizes-control-sm)'
      : size === 'lg'
      ? 'var(--token-semantic-sizes-control-lg)'
      : size === 'sm'
        ? 'var(--token-semantic-sizes-control-md)'
        : 'var(--token-semantic-sizes-touch-target-min)';
  const isNeutral = appearance === 'neutral';
  const activeTabAccent =
    appearance === 'colorful'
      ? tabs.find((tab) => tab.key === activeKey)?.accentColor ||
        'var(--token-semantic-colors-interaction-primary-default)'
      : undefined;

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`flex max-w-full items-center overflow-x-auto border backdrop-blur-md scrollbar-none ${compact ? 'segmented-tabs-compact gap-0.5 p-0.5' : isNeutral ? 'gap-1 p-1' : 'gap-1 p-1.5'} ${isNeutral ? 'rounded-full' : 'rounded-2xl'} ${stretch ? 'w-full' : 'w-fit'} ${className}`}
      style={{
        borderColor: isNeutral
          ? 'var(--token-semantic-colors-border-default)'
          : activeTabAccent
            ? `color-mix(in srgb, ${activeTabAccent} 24%, var(--token-semantic-colors-border-subtle))`
            : 'var(--token-semantic-colors-border-subtle)',
        background: isNeutral
          ? 'color-mix(in oklab, var(--token-semantic-colors-surface-background) 74%, transparent)'
          : activeTabAccent
            ? `color-mix(in srgb, ${activeTabAccent} 4%, color-mix(in oklab, var(--token-semantic-colors-surface-sunken) 72%, transparent))`
            : 'color-mix(in oklab, var(--token-semantic-colors-surface-sunken) 72%, transparent)',
        boxShadow: isNeutral
          ? 'var(--token-semantic-shadows-card)'
          : activeTabAccent
            ? `0 2px 8px color-mix(in oklab, ${activeTabAccent} 12%, transparent), var(--token-semantic-shadows-card)`
            : 'var(--token-semantic-shadows-card)',
      }}
    >
      {tabs.map((tab, index) => {
        const isActive = tab.key === activeKey;
        const activeColor =
          appearance === 'neutral'
            ? 'var(--token-semantic-colors-surface-inverse)'
            : appearance === 'colorful'
              ? tab.accentColor || activeTabAccent
              : 'var(--token-semantic-colors-interaction-primary-default)';
        return (
          <button
            key={String(tab.key)}
            ref={(element) => {
              tabRefs.current[String(tab.key)] = element;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap border font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 ${compact ? 'gap-1 px-1.5' : 'gap-2 px-3'} ${isNeutral ? 'rounded-full' : 'rounded-xl'} ${stretch ? 'flex-1' : ''} ${isActive ? 'shadow-sm' : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'}`}
            style={{
              minHeight,
              borderColor: isActive
                ? activeColor
                : 'transparent',
              backgroundColor: isActive
                ? activeColor
                : 'transparent',
              color: isActive
                ? isNeutral
                  ? 'var(--token-semantic-colors-text-on-fixed-dark)'
                  : 'var(--token-semantic-colors-interaction-on-primary)'
                : 'var(--token-semantic-colors-text-secondary)',
              fontSize:
                size === 'lg'
                  ? 'var(--token-primitive-font-size-sm)'
                  : 'var(--token-primitive-font-size-xs)',
              outlineColor: 'var(--token-semantic-colors-focus-ring)',
              boxShadow: isActive
                ? 'var(--token-semantic-shadows-raised)'
                : undefined,
            }}
          >
            {tab.icon ? <AppIcon name={tab.icon} size={compact ? 12 : 15} /> : null}
            <span>{tab.label}</span>
            {tab.count !== undefined ? (
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] leading-none"
                style={{
                  backgroundColor: isActive
                    ? 'color-mix(in oklab, var(--token-semantic-colors-interaction-on-primary) 16%, transparent)'
                    : 'var(--token-semantic-colors-surface-overlay)',
                  color: isActive
                    ? isNeutral
                      ? 'var(--token-semantic-colors-text-on-fixed-dark)'
                      : 'var(--token-semantic-colors-interaction-on-primary)'
                    : 'var(--token-semantic-colors-text-tertiary)',
                  fontVariantNumeric: 'var(--token-domain-typography-currency-variant)',
                }}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}

      {onMorePress ? (
        <button
          type="button"
          onClick={onMorePress}
          className="shrink-0 rounded-xl px-3 font-semibold transition-colors hover:bg-black/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 dark:hover:bg-white/[0.06]"
          style={{
            minHeight,
            color: 'var(--token-semantic-colors-text-link)',
            fontSize: 'var(--token-primitive-font-size-xs)',
            outlineColor: 'var(--token-semantic-colors-focus-ring)',
          }}
        >
          {moreLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ScrollableTabs<K extends string = string>(
  props: SegmentedTabsProps<K>,
) {
  return <TabRail {...props} stretch={false} />;
}

export function SegmentedTabs<K extends string = string>(
  props: SegmentedTabsProps<K>,
) {
  if (props.tabs.length > 4 || props.onMorePress) {
    return <ScrollableTabs {...props} />;
  }
  return <TabRail {...props} stretch />;
}

export function SegmentedControl({
  options,
  selectedValue,
  onChange,
  className = '',
}: {
  options: string[];
  selectedValue: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const tabs = options.map((option) => ({ key: option, label: option }));
  return (
    <SegmentedTabs
      tabs={tabs}
      activeKey={selectedValue}
      onChange={onChange}
      size="sm"
      className={className}
    />
  );
}

export const TabBar = ScrollableTabs;
export default SegmentedControl;
