'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { achievementsApi } from '@/api/achievements';
import { formatDate } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';
import { FilterBar } from '@/design-system/components/FilterBar';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

interface AchievementItem {
  id?: string;
  _id?: string;
  achievementId?: string;
  key?: string;
  name?: string;
  title?: string;
  description?: string;
  category?: string;
  tier?: string;
  unlocked?: boolean;
  isUnlocked?: boolean;
  unlockedAt?: string;
  progress?: number;
  currentValue?: number;
  target?: number;
  targetValue?: number;
  points?: number;
  pointsValue?: number;
}

type StatusFilter = 'all' | 'unlocked' | 'locked';

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

function getAchievementIcon(ach: AchievementItem): AppIconName {
  const cat = (ach.category || '').toLowerCase();
  const title = (ach.name || ach.title || '').toLowerCase();
  if (cat.includes('streak') || title.includes('streak')) return 'flame';
  if (cat.includes('travel') || cat.includes('trip') || title.includes('explorer') || title.includes('trip')) return 'plane';
  if (cat.includes('social') || cat.includes('friend') || title.includes('team') || title.includes('social')) return 'users';
  if (cat.includes('settle') || title.includes('settl')) return 'check-circle';
  if (cat.includes('budget') || title.includes('budget') || title.includes('ninja')) return 'bar-chart-2';
  if (cat.includes('expense') || title.includes('expense') || title.includes('spender') || title.includes('accountant')) return 'wallet';
  if (cat.includes('special') || title.includes('legend') || title.includes('master')) return 'sparkles';
  return 'award';
}

export function AchievementsClient() {
  const queryClient = useQueryClient();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showAllAlerts, setShowAllAlerts] = useState<boolean>(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['achievements'],
    queryFn: () => achievementsApi.getAchievements(),
  });

  const notificationsQuery = useQuery({
    queryKey: ['achievements', 'notifications'],
    queryFn: async () => {
      const res = await achievementsApi.getNotifications();
      const raw = res?.data as unknown;
      if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
      if (raw && typeof raw === 'object' && 'notifications' in raw) {
        const inner = (raw as { notifications?: unknown }).notifications;
        return Array.isArray(inner) ? (inner as Array<Record<string, unknown>>) : [];
      }
      return [];
    },
  });

  const markNotificationsReadMutation = useMutation({
    mutationFn: (ids?: string[]) => achievementsApi.markNotificationsRead(ids),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['achievements', 'notifications'] });
      showToast.success('Updated', 'Achievement alerts marked as read.');
    },
    onError: (err: unknown) => {
      showToast.fromError(err, 'Could not mark notifications read');
    },
  });

  const achievementAlerts = useMemo(
    () => (notificationsQuery.data ?? []).filter((n) => !n.read && !n.isRead),
    [notificationsQuery.data],
  );

  const payload = data as
    | {
        data?: { achievements?: AchievementItem[]; stats?: { totalPoints?: number; level?: number } };
        achievements?: AchievementItem[];
        stats?: { totalPoints?: number; level?: number };
      }
    | undefined;

  const achievements = useMemo<AchievementItem[]>(
    () => payload?.data?.achievements ?? payload?.achievements ?? [],
    [payload],
  );

  const stats = payload?.data?.stats ?? payload?.stats;

  const categories = useMemo(() => {
    const set = new Set<string>(['all']);
    achievements.forEach((a) => {
      if (a.category) set.add(a.category.toLowerCase());
    });
    return Array.from(set).map((key) => ({
      key,
      label: key === 'all' ? 'All Categories' : key.charAt(0).toUpperCase() + key.slice(1),
    }));
  }, [achievements]);

  const unlockedCount = useMemo(
    () => achievements.filter((a) => a.unlocked || a.isUnlocked).length,
    [achievements],
  );

  const completionPct =
    achievements.length > 0 ? Math.round((unlockedCount / achievements.length) * 100) : 0;

  const totalPoints = stats?.totalPoints ?? unlockedCount * 100;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return achievements.filter((a) => {
      const isUnlocked = Boolean(a.unlocked || a.isUnlocked);
      if (statusFilter === 'unlocked' && !isUnlocked) return false;
      if (statusFilter === 'locked' && isUnlocked) return false;

      const matchesCat =
        selectedCategory === 'all' ||
        (a.category || 'general').toLowerCase() === selectedCategory;
      if (!matchesCat) return false;

      if (!q) return true;
      const title = (a.name || a.title || '').toLowerCase();
      const desc = (a.description || '').toLowerCase();
      const cat = (a.category || '').toLowerCase();
      return title.includes(q) || desc.includes(q) || cat.includes(q);
    });
  }, [achievements, selectedCategory, statusFilter, searchQuery]);

  const badgeById = useMemo(() => {
    const map = new Map<string, AchievementItem>();
    for (const a of achievements) {
      const idKey = a.achievementId || a._id || a.id || a.key;
      if (idKey) map.set(String(idKey), a);
    }
    return map;
  }, [achievements]);

  const hasActiveFilters =
    selectedCategory !== 'all' || statusFilter !== 'all' || searchQuery.trim().length > 0;

  const hasCached = Boolean(data);

  if (isLoading && !hasCached) {
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <Skeleton height={96} />
        <Skeleton height={132} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton height={184} />
          <Skeleton height={184} />
          <Skeleton height={184} />
          <Skeleton height={184} />
          <Skeleton height={184} />
          <Skeleton height={184} />
        </div>
      </div>
    );
  }

  if (isError && !data) {
    return (
      <RetryErrorState
        title="Unable to Load Achievements"
        message="Could not retrieve your milestone badges right now."
        onRetry={() => void refetch()}
      />
    );
  }

  const visibleAlerts = showAllAlerts
    ? achievementAlerts
    : achievementAlerts.slice(0, 3);
  const hiddenAlertsCount = Math.max(0, achievementAlerts.length - 3);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeroBanner
        eyebrow="MILESTONES"
        title="Achievements & Milestones"
        subtitle="Unlock badges as you plan trips, split expenses, and settle balances."
      />

      {/* New Unlock Alerts */}
      {achievementAlerts.length > 0 ? (
        <Card
          variant="outlined"
          padding="md"
          className="space-y-3"
          style={{
            borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="grid h-8 w-8 shrink-0 place-items-center border"
                style={{
                  borderRadius: 'var(--token-semantic-radii-control)',
                  borderColor: 'var(--token-semantic-colors-feedback-warning-border)',
                  backgroundColor: 'var(--token-semantic-colors-feedback-warning-background)',
                  color: 'var(--token-semantic-colors-feedback-warning-text)',
                }}
              >
                <AppIcon name="award" size={16} />
              </span>
              <div>
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  New Unlock Alerts
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {achievementAlerts.length}{' '}
                  {achievementAlerts.length === 1 ? 'recent milestone' : 'recent milestones'}
                </Typography>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hiddenAlertsCount > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowAllAlerts((prev) => !prev)}
                >
                  {showAllAlerts ? 'Show less' : `+${hiddenAlertsCount} more`}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                isLoading={markNotificationsReadMutation.isPending}
                onClick={() => {
                  const ids = achievementAlerts
                    .map((a) => String(a._id || a.id || '').trim())
                    .filter(Boolean);
                  markNotificationsReadMutation.mutate(ids.length > 0 ? ids : undefined);
                }}
                leftIcon={<AppIcon name="check" size={14} />}
              >
                Mark Alerts Read
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            {visibleAlerts.map((alert, idx) => {
              const alertData =
                alert.data && typeof alert.data === 'object'
                  ? (alert.data as Record<string, unknown>)
                  : undefined;
              const matchedBadge = alertData?.achievementId
                ? badgeById.get(String(alertData.achievementId))
                : undefined;
              const badgeName =
                matchedBadge?.name ||
                matchedBadge?.title ||
                (typeof alert.achievementName === 'string' && alert.achievementName) ||
                (typeof alert.message === 'string' && alert.message) ||
                (typeof alert.title === 'string' && alert.title) ||
                'Achievement unlocked';
              const pointsRaw =
                alertData?.pointsValue ??
                matchedBadge?.pointsValue ??
                matchedBadge?.points;
              const alertIcon = matchedBadge ? getAchievementIcon(matchedBadge) : 'award';

              return (
                <div
                  key={String(alert._id || alert.id || idx)}
                  className="flex items-center justify-between gap-3 border px-3 py-2 text-xs"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <AppIcon
                      name={alertIcon}
                      size={14}
                      color="var(--token-semantic-colors-feedback-warning-text)"
                      className="shrink-0"
                    />
                    <span
                      className="truncate font-semibold"
                      style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                    >
                      {matchedBadge ? `${badgeName} unlocked` : badgeName}
                    </span>
                    {typeof pointsRaw === 'number' && pointsRaw > 0 ? (
                      <Badge variant="warning" size="sm">
                        +{pointsRaw} pts
                      </Badge>
                    ) : null}
                  </span>
                  {alert.createdAt ? (
                    <span className="shrink-0 tabular-nums">
                      {formatDate(String(alert.createdAt))}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {/* Overall Progress Summary Card */}
      <Card variant="outlined" padding="md" className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div
            className="border px-3.5 py-3"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-mono font-bold uppercase"
                style={{
                  fontSize: 'var(--token-semantic-typography-overline-size)',
                  letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                  color: 'var(--token-semantic-colors-text-tertiary)',
                }}
              >
                BADGES UNLOCKED
              </span>
              <AppIcon
                name="award"
                size={15}
                color="var(--token-semantic-colors-interaction-primary-default)"
              />
            </div>
            <p
              className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums"
              style={{
                ...NUMERIC_STYLE,
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              {unlockedCount}{' '}
              <span
                className="text-sm font-semibold"
                style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
              >
                / {achievements.length}
              </span>
            </p>
          </div>

          <div
            className="border px-3.5 py-3"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-mono font-bold uppercase"
                style={{
                  fontSize: 'var(--token-semantic-typography-overline-size)',
                  letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                  color: 'var(--token-semantic-colors-text-tertiary)',
                }}
              >
                COMPLETION
              </span>
              <AppIcon
                name="check-circle"
                size={15}
                color="var(--token-semantic-colors-feedback-success-text)"
              />
            </div>
            <p
              className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums"
              style={{
                ...NUMERIC_STYLE,
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              {completionPct}%
            </p>
          </div>

          <div
            className="border px-3.5 py-3"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-mono font-bold uppercase"
                style={{
                  fontSize: 'var(--token-semantic-typography-overline-size)',
                  letterSpacing: 'var(--token-primitive-letter-spacing-label)',
                  color: 'var(--token-semantic-colors-text-tertiary)',
                }}
              >
                POINTS{typeof stats?.level === 'number' ? ` · LEVEL ${stats.level}` : ''}
              </span>
              <AppIcon
                name="sparkles"
                size={15}
                color="var(--token-semantic-colors-feedback-warning-text)"
              />
            </div>
            <p
              className="mt-1 text-2xl font-extrabold tracking-tight tabular-nums"
              style={{
                ...NUMERIC_STYLE,
                color: 'var(--token-semantic-colors-text-primary)',
              }}
            >
              {totalPoints.toLocaleString()} pts
            </p>
          </div>
        </div>

        {/* Overall Progress Track */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
              Overall milestone progress
            </span>
            <span
              className="font-semibold tabular-nums"
              style={{ color: 'var(--token-semantic-colors-text-primary)' }}
            >
              {achievements.length - unlockedCount} remaining
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Overall milestone completion"
            aria-valuenow={completionPct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
          >
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${completionPct}%`,
                backgroundColor: 'var(--token-semantic-colors-interaction-primary-default)',
              }}
            />
          </div>
        </div>
      </Card>

      {/* Search, Status Filter & Category Tabs */}
      <Card variant="outlined" padding="sm" className="space-y-3">
        <FilterBar
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search achievements by name, category, or goal..."
          activeFilterCount={Number(selectedCategory !== 'all') + Number(statusFilter !== 'all')}
          onResetFilters={() => {
            setSelectedCategory('all');
            setStatusFilter('all');
          }}
        >
          <div
            role="tablist"
            aria-label="Filter by unlock status"
            className="flex shrink-0 items-center gap-1 border p-1"
            style={{
              borderRadius: 'var(--token-semantic-radii-pill)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            }}
          >
            {(
              [
                { key: 'all', label: 'All', count: achievements.length },
                { key: 'unlocked', label: 'Unlocked', count: unlockedCount },
                {
                  key: 'locked',
                  label: 'In Progress',
                  count: Math.max(0, achievements.length - unlockedCount),
                },
              ] as const
            ).map((item) => {
              const selected = statusFilter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setStatusFilter(item.key)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: selected
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'transparent',
                    color: selected
                      ? 'var(--token-semantic-colors-interaction-on-primary)'
                      : 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  <span>{item.label}</span>
                  <span className="opacity-80 tabular-nums">{item.count}</span>
                </button>
              );
            })}
          </div>

        {categories.length > 1 ? (
          <ScrollableTabs<string>
            tabs={categories}
            activeKey={selectedCategory}
            onChange={setSelectedCategory}
          />
        ) : null}
        </FilterBar>
      </Card>

      {/* Achievement Grid */}
      {filtered.length === 0 ? (
        <Card variant="outlined" padding="lg">
          <EmptyState
            icon="award"
            title="No Matching Achievements"
            description={
              hasActiveFilters
                ? 'No badges match your current search or filter selection.'
                : 'Complete trips and group expenses to unlock milestone badges.'
            }
            actionLabel={hasActiveFilters ? 'Clear Filters' : undefined}
            onAction={
              hasActiveFilters
                ? () => {
                    setSelectedCategory('all');
                    setStatusFilter('all');
                    setSearchQuery('');
                  }
                : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ach, idx) => {
            const isUnlocked = Boolean(ach.unlocked || ach.isUnlocked);
            const title = ach.name || ach.title || 'Milestone';
            const key = ach.achievementId || ach._id || ach.id || ach.key || String(idx);
            const targetVal = ach.targetValue ?? ach.target;
            const currentVal = ach.currentValue;
            const pct = isUnlocked
              ? 100
              : typeof currentVal === 'number' && typeof targetVal === 'number' && targetVal > 0
                ? Math.min(100, Math.max(0, Math.round((currentVal / targetVal) * 100)))
                : typeof ach.progress === 'number'
                  ? Math.min(100, Math.max(0, Math.round(ach.progress)))
                  : 0;
            const badgePoints = ach.pointsValue ?? ach.points;
            const iconName = getAchievementIcon(ach);

            return (
              <Card
                key={key}
                variant="outlined"
                padding="md"
                className={`flex flex-col justify-between gap-4 transition-opacity ${
                  isUnlocked ? '' : 'opacity-85'
                }`}
                style={{
                  borderColor: isUnlocked
                    ? 'var(--token-semantic-colors-feedback-warning-border)'
                    : 'var(--token-semantic-colors-border-subtle)',
                }}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center border"
                      style={{
                        borderRadius: 'var(--token-semantic-radii-control)',
                        backgroundColor: isUnlocked
                          ? 'var(--token-semantic-colors-feedback-warning-background)'
                          : 'var(--token-semantic-colors-surface-sunken)',
                        borderColor: isUnlocked
                          ? 'var(--token-semantic-colors-feedback-warning-border)'
                          : 'var(--token-semantic-colors-border-subtle)',
                        color: isUnlocked
                          ? 'var(--token-semantic-colors-feedback-warning-text)'
                          : 'var(--token-semantic-colors-text-tertiary)',
                      }}
                    >
                      <AppIcon name={iconName} size={20} />
                    </span>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {typeof badgePoints === 'number' && badgePoints > 0 ? (
                        <Badge variant="neutral" size="sm">
                          +{badgePoints} pts
                        </Badge>
                      ) : null}
                      <Badge variant={isUnlocked ? 'success' : 'neutral'} size="sm">
                        {isUnlocked ? 'Unlocked' : 'Locked'}
                      </Badge>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Typography variant="body" weight="bold" color="textPrimary" className="truncate">
                        {title}
                      </Typography>
                      {ach.tier ? (
                        <span
                          className="shrink-0 font-mono text-[10px] font-bold uppercase"
                          style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                        >
                          {ach.tier}
                        </span>
                      ) : null}
                    </div>
                    {ach.description ? (
                      <Typography variant="caption" color="textSecondary" className="block">
                        {ach.description}
                      </Typography>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="space-y-1">
                    <div
                      className="flex items-center justify-between text-[11px] tabular-nums"
                      style={{
                        ...NUMERIC_STYLE,
                        color: 'var(--token-semantic-colors-text-secondary)',
                      }}
                    >
                      <span>{isUnlocked ? 'Completed' : 'Progress'}</span>
                      <span className="font-semibold">
                        {typeof currentVal === 'number' &&
                        typeof targetVal === 'number' &&
                        targetVal > 0
                          ? `${Math.min(currentVal, targetVal).toLocaleString()} / ${targetVal.toLocaleString()}`
                          : `${pct}%`}
                      </span>
                    </div>
                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--token-semantic-colors-surface-sunken)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: isUnlocked
                            ? 'var(--token-semantic-colors-feedback-success)'
                            : 'var(--token-semantic-colors-interaction-primary-default)',
                        }}
                      />
                    </div>
                  </div>

                  {isUnlocked && ach.unlockedAt ? (
                    <div
                      className="flex items-center gap-1.5 border-t pt-2 text-[11px]"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-subtle)',
                        color: 'var(--token-semantic-colors-text-tertiary)',
                      }}
                    >
                      <AppIcon name="check" size={12} />
                      <span>Unlocked {formatDate(ach.unlockedAt)}</span>
                    </div>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
// 'use client';

// import React, { useMemo, useState } from 'react';
// import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
// import { achievementsApi } from '@/api/achievements';
// import { formatDate } from '@/lib/formatters';
// import { showToast } from '@/stores/toast.store';
// import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
// import { GlassCard } from '@/design-system/components/GlassCard';
// // import { PageHeroBanner } from '@/design-system/components/PageHeroBanner';
// import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
// import { Typography } from '@/design-system/components/Typography';

// interface AchievementItem {
//   id?: string;
//   _id?: string;
//   achievementId?: string;
//   key?: string;
//   name?: string;
//   title?: string;
//   description?: string;
//   category?: string;
//   tier?: string;
//   unlocked?: boolean;
//   isUnlocked?: boolean;
//   unlockedAt?: string;
//   progress?: number;
//   currentValue?: number;
//   target?: number;
//   targetValue?: number;
//   points?: number;
//   pointsValue?: number;
// }

// function getAchievementIcon(ach: AchievementItem): AppIconName {
//   const cat = (ach.category || '').toLowerCase();
//   const title = (ach.name || ach.title || '').toLowerCase();
//   if (cat.includes('streak') || title.includes('streak')) return 'flame';
//   if (cat.includes('travel') || cat.includes('trip') || title.includes('explorer') || title.includes('trip')) return 'plane';
//   if (cat.includes('social') || cat.includes('friend') || title.includes('team') || title.includes('social')) return 'users';
//   if (cat.includes('settle') || title.includes('settl')) return 'check-circle';
//   if (cat.includes('budget') || title.includes('budget') || title.includes('ninja')) return 'bar-chart-2';
//   if (cat.includes('expense') || title.includes('expense') || title.includes('spender') || title.includes('accountant')) return 'wallet';
//   if (cat.includes('special') || title.includes('legend') || title.includes('master')) return 'sparkles';
//   return 'award';
// }

// export function AchievementsClient() {
//   const queryClient = useQueryClient();
//   const [selectedCategory, setSelectedCategory] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState<string>('');
//   const [showAllAlerts, setShowAllAlerts] = useState<boolean>(false);

//   const { data, isLoading, isError, refetch } = useQuery({
//     queryKey: ['achievements'],
//     queryFn: () => achievementsApi.getAchievements(),
//   });

//   const notificationsQuery = useQuery({
//     queryKey: ['achievements', 'notifications'],
//     queryFn: async () => {
//       const res = await achievementsApi.getNotifications();
//       const raw = res?.data as unknown;
//       if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
//       if (raw && typeof raw === 'object' && 'notifications' in raw) {
//         const inner = (raw as { notifications?: unknown }).notifications;
//         return Array.isArray(inner) ? (inner as Array<Record<string, unknown>>) : [];
//       }
//       return [];
//     },
//   });

//   const markNotificationsReadMutation = useMutation({
//     mutationFn: (ids?: string[]) => achievementsApi.markNotificationsRead(ids),
//     onSuccess: () => {
//       void queryClient.invalidateQueries({ queryKey: ['achievements', 'notifications'] });
//       showToast.success('Updated', 'Achievement alerts marked as read.');
//     },
//     onError: (err: unknown) => {
//       showToast.fromError(err, 'Could not mark notifications read');
//     },
//   });

//   const achievementAlerts = useMemo(
//     () => (notificationsQuery.data ?? []).filter((n) => !n.read && !n.isRead),
//     [notificationsQuery.data],
//   );

//   const payload = (data as {
//     data?: { achievements?: AchievementItem[]; stats?: { totalPoints?: number; level?: number } };
//     achievements?: AchievementItem[];
//     stats?: { totalPoints?: number; level?: number };
//   } | undefined);

//   const achievements = useMemo<AchievementItem[]>(
//     () => payload?.data?.achievements ?? payload?.achievements ?? [],
//     [payload],
//   );

//   const stats = payload?.data?.stats ?? payload?.stats;

//   const categories = useMemo(() => {
//     const set = new Set<string>(['all']);
//     achievements.forEach((a) => {
//       if (a.category) set.add(a.category.toLowerCase());
//     });
//     return Array.from(set).map((key) => ({
//       key,
//       label: key === 'all' ? 'All' : key.charAt(0).toUpperCase() + key.slice(1),
//     }));
//   }, [achievements]);

//   const unlockedCount = useMemo(
//     () => achievements.filter((a) => a.unlocked || a.isUnlocked).length,
//     [achievements],
//   );

//   const completionPct =
//     achievements.length > 0 ? Math.round((unlockedCount / achievements.length) * 100) : 0;

//   const filtered = useMemo(() => {
//     return achievements.filter((a) => {
//       const matchesCat =
//         selectedCategory === 'all' ||
//         (a.category || 'general').toLowerCase() === selectedCategory;
//       const q = searchQuery.trim().toLowerCase();
//       const title = (a.name || a.title || '').toLowerCase();
//       const desc = (a.description || '').toLowerCase();
//       const matchesSearch = !q || title.includes(q) || desc.includes(q);
//       return matchesCat && matchesSearch;
//     });
//   }, [achievements, selectedCategory, searchQuery]);

//   const badgeById = useMemo(() => {
//     const map = new Map<string, AchievementItem>();
//     for (const a of achievements) {
//       const idKey = a.achievementId || a._id || a.id || a.key;
//       if (idKey) map.set(String(idKey), a);
//     }
//     return map;
//   }, [achievements]);

//   const hasCached = Boolean(data);

//   if (isLoading && !hasCached) {
//     return (
//       <div className="mx-auto max-w-5xl space-y-4">
//         <Skeleton height={48} />
//         <Skeleton height={160} />
//         <Skeleton height={240} />
//       </div>
//     );
//   }

//   if (isError && !data) {
//     return (
//       <RetryErrorState
//         title="Unable to Load Achievements"
//         message="Could not retrieve your milestone badges right now."
//         onRetry={() => void refetch()}
//       />
//     );
//   }

//   const visibleAlerts = showAllAlerts
//     ? achievementAlerts
//     : achievementAlerts.slice(0, 3);
//   const hiddenAlertsCount = Math.max(0, achievementAlerts.length - 3);

//   return (
//     <div className="mx-auto max-w-5xl space-y-6">
//       <PageHeroBanner
//         eyebrow="MILESTONES"
//         title="Achievements & Milestones"
//         subtitle="Unlock badges as you plan trips, split expenses, and settle balances."
//       />

//       {achievementAlerts.length > 0 ? (
//         <Card variant="outlined" padding="md" className="space-y-3">
//           <div className="flex flex-wrap items-center justify-between gap-2">
//             <div className="flex items-center gap-2">
//               <AppIcon
//                 name="award"
//                 size={18}
//                 color="var(--token-semantic-colors-accent)"
//               />
//               <Typography variant="bodySm" weight="bold" color="textPrimary">
//                 New Unlock Alerts ({achievementAlerts.length})
//               </Typography>
//             </div>
//             <div className="flex items-center gap-2">
//               {hiddenAlertsCount > 0 && (
//                 <Button
//                   size="sm"
//                   variant="ghost"
//                   onClick={() => setShowAllAlerts((prev) => !prev)}
//                 >
//                   {showAllAlerts ? 'Show less' : `+${hiddenAlertsCount} more`}
//                 </Button>
//               )}
//               <Button
//                 size="sm"
//                 variant="outline"
//                 loading={markNotificationsReadMutation.isPending}
//                 onClick={() => {
//                   const ids = achievementAlerts
//                     .map((a) => String(a._id || a.id || '').trim())
//                     .filter(Boolean);
//                   markNotificationsReadMutation.mutate(ids.length > 0 ? ids : undefined);
//                 }}
//               >
//                 Mark Alerts Read
//               </Button>
//             </div>
//           </div>
//           <div className="space-y-1.5">
//             {visibleAlerts.map((alert, idx) => {
//               const alertData =
//                 alert.data && typeof alert.data === 'object'
//                   ? (alert.data as Record<string, unknown>)
//                   : undefined;
//               const matchedBadge = alertData?.achievementId
//                 ? badgeById.get(String(alertData.achievementId))
//                 : undefined;
//               const badgeName =
//                 matchedBadge?.name ||
//                 matchedBadge?.title ||
//                 (typeof alert.achievementName === 'string' && alert.achievementName) ||
//                 (typeof alert.message === 'string' && alert.message) ||
//                 (typeof alert.title === 'string' && alert.title) ||
//                 'Achievement unlocked';
//               const pointsRaw =
//                 alertData?.pointsValue ??
//                 matchedBadge?.pointsValue ??
//                 matchedBadge?.points;
//               const pointsSuffix =
//                 typeof pointsRaw === 'number' && pointsRaw > 0
//                   ? ` (+${pointsRaw} pts)`
//                   : '';
//               const alertIcon = matchedBadge ? getAchievementIcon(matchedBadge) : 'award';

//               return (
//                 <div
//                   key={String(alert._id || alert.id || idx)}
//                   className="flex items-center justify-between gap-3 rounded-lg px-2 py-1 text-xs"
//                   style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//                 >
//                   <span className="flex min-w-0 items-center gap-2">
//                     <AppIcon
//                       name={alertIcon}
//                       size={14}
//                       color="var(--token-semantic-colors-feedback-warning)"
//                     />
//                     <span className="truncate font-medium" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
//                       {matchedBadge ? `${badgeName} unlocked${pointsSuffix}` : `${badgeName}${pointsSuffix}`}
//                     </span>
//                   </span>
//                   {alert.createdAt ? (
//                     <span className="shrink-0 tabular-nums">
//                       {formatDate(String(alert.createdAt))}
//                     </span>
//                   ) : null}
//                 </div>
//               );
//             })}
//           </div>
//         </Card>
//       ) : null}

//       {/* Hero Progress */}
//       <GlassCard variant="prominent" padding="lg">
//         <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 tabular-nums">
//           <div>
//             <Typography variant="caption" color="textSecondary">
//               BADGES UNLOCKED
//             </Typography>
//             <Typography variant="h1" weight="bold" color="textPrimary" className="mt-1">
//               {unlockedCount} / {achievements.length}
//             </Typography>
//           </div>
//           <div>
//             <Typography variant="caption" color="textSecondary">
//               COMPLETION
//             </Typography>
//             <Typography variant="h1" weight="bold" color="textPrimary" className="mt-1">
//               {completionPct}%
//             </Typography>
//           </div>
//           <div>
//             <Typography variant="caption" color="textSecondary">
//               POINTS / LEVEL
//             </Typography>
//             <Typography variant="h1" weight="bold" color="textPrimary" className="mt-1">
//               {stats?.totalPoints ?? unlockedCount * 100} pts
//             </Typography>
//           </div>
//         </div>
//       </GlassCard>

//       {/* Filters */}
//       <div className="space-y-3">
//         <Input
//           placeholder="Search achievements..."
//           value={searchQuery}
//           onChangeText={setSearchQuery}
//         />
//         {categories.length > 1 && (
//           <ScrollableTabs<string>
//             tabs={categories}
//             activeKey={selectedCategory}
//             onChange={setSelectedCategory}
//           />
//         )}
//       </div>

//       {filtered.length === 0 ? (
//         <Card variant="outlined" padding="lg">
//           <EmptyState
//             icon="award"
//             title="No Matching Achievements"
//             description="Complete trips and group expenses to unlock milestone badges."
//           />
//         </Card>
//       ) : (
//         <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
//           {filtered.map((ach, idx) => {
//             const isUnlocked = Boolean(ach.unlocked || ach.isUnlocked);
//             const title = ach.name || ach.title || 'Milestone';
//             const key = ach.achievementId || ach._id || ach.id || ach.key || String(idx);
//             const targetVal = ach.targetValue ?? ach.target;
//             const currentVal = ach.currentValue;
//             const pct = isUnlocked
//               ? 100
//               : typeof currentVal === 'number' && typeof targetVal === 'number' && targetVal > 0
//                 ? Math.min(100, Math.max(0, Math.round((currentVal / targetVal) * 100)))
//                 : typeof ach.progress === 'number'
//                   ? Math.min(100, Math.max(0, Math.round(ach.progress)))
//                   : 0;
//             const badgePoints = ach.pointsValue ?? ach.points;
//             const iconName = getAchievementIcon(ach);

//             return (
//               <Card
//                 key={key}
//                 variant="outlined"
//                 padding="md"
//                 className={`space-y-3 transition-opacity ${isUnlocked ? '' : 'opacity-75'}`}
//               >
//                 <div className="flex items-start justify-between gap-2">
//                   <span
//                     className="flex h-11 w-11 items-center justify-center rounded-xl border"
//                     style={{
//                       backgroundColor: isUnlocked
//                         ? 'color-mix(in oklab, var(--token-semantic-colors-feedback-warning) 16%, var(--token-semantic-colors-surface-raised))'
//                         : 'var(--token-semantic-colors-surface-muted)',
//                       borderColor: isUnlocked
//                         ? 'color-mix(in oklab, var(--token-semantic-colors-feedback-warning) 35%, transparent)'
//                         : 'transparent',
//                       color: isUnlocked
//                         ? 'var(--token-semantic-colors-feedback-warning)'
//                         : 'var(--token-semantic-colors-text-tertiary)',
//                     }}
//                   >
//                     <AppIcon name={iconName} size={20} />
//                   </span>
//                   <div className="flex items-center gap-1.5">
//                     {typeof badgePoints === 'number' && badgePoints > 0 && (
//                       <Badge variant="default" size="sm">
//                         +{badgePoints} pts
//                       </Badge>
//                     )}
//                     <Badge variant={isUnlocked ? 'success' : 'default'} size="sm">
//                       {isUnlocked ? 'Unlocked' : 'Locked'}
//                     </Badge>
//                   </div>
//                 </div>

//                 <div>
//                   <Typography variant="body" weight="bold" color="textPrimary">
//                     {title}
//                   </Typography>
//                   {ach.description && (
//                     <Typography variant="caption" color="textSecondary" className="mt-1">
//                       {ach.description}
//                     </Typography>
//                   )}
//                 </div>

//                 <div className="space-y-1">
//                   <div className="flex items-center justify-between text-[11px] tabular-nums" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
//                     <span>{isUnlocked ? 'Completed' : 'Progress'}</span>
//                     <span className="font-semibold">
//                       {typeof currentVal === 'number' && typeof targetVal === 'number' && targetVal > 0
//                         ? `${Math.min(currentVal, targetVal).toLocaleString()} / ${targetVal.toLocaleString()}`
//                         : `${pct}%`}
//                     </span>
//                   </div>
//                   <div
//                     className="h-1.5 w-full overflow-hidden rounded-full"
//                     style={{ backgroundColor: 'var(--token-semantic-colors-surface-muted)' }}
//                   >
//                     <div
//                       className="h-full rounded-full transition-all"
//                       style={{
//                         width: `${pct}%`,
//                         backgroundColor: isUnlocked
//                           ? 'var(--token-semantic-colors-positive)'
//                           : 'var(--token-semantic-colors-interaction-primary-default)',
//                       }}
//                     />
//                   </div>
//                 </div>

//                 {isUnlocked && ach.unlockedAt && (
//                   <Typography variant="caption" color="textSecondary">
//                     Unlocked {formatDate(ach.unlockedAt)}
//                   </Typography>
//                 )}
//               </Card>
//             );
//           })}
//         </div>
//       )}
//     </div>
//   );
// }
