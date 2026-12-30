'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useMyTrips } from '@/hooks/useTrips';
import { shareContent } from '@/lib/share';
import { showToast } from '@/stores/toast.store';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Typography } from '@/design-system/components/Typography';
import { WorkspaceHeaderPattern } from '@/design-system/components/WorkspaceHeaderPattern';

export function QuickActionsClient() {
  const router = useRouter();
  const { user } = useAuth();
  const firstName =
    user?.displayName?.split(' ')[0] ||
    user?.name?.split(' ')[0] ||
    'Traveler';

  const { data: myTripsData } = useMyTrips({ includeArchived: false });
  const latestActiveTrip = useMemo(() => {
    const raw = myTripsData?.pages?.flatMap((p) => p?.trips || []) || [];
    return (
      raw.find((t) => !t.isArchived && t.status === 'active') ||
      raw.find((t) => !t.isArchived) ||
      null
    );
  }, [myTripsData]);

  const handleShare = async () => {
    const res = await shareContent({
      title: 'Join me on Wakeru',
      text: 'Join me on Wakeru — the simplest way to track shared trip expenses and settle fairly!',
      url: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
    if (res.copied) {
      showToast.success('Link Copied', 'Invite link copied to clipboard.');
    }
  };

  const heroActions: Array<{
    icon: AppIconName;
    title: string;
    subtitle: string;
    badge?: string;
    primary?: boolean;
    onPress: () => void;
  }> = [
    {
      icon: 'credit-card',
      title: 'Add Expense',
      subtitle: latestActiveTrip?.title
        ? `To ${latestActiveTrip.title}`
        : 'Pick trip & split cost',
      badge: latestActiveTrip?.baseCurrency || undefined,
      primary: true,
      onPress: () => router.push('/expenses/create'),
    },
    {
      icon: 'map',
      title: 'New Trip',
      subtitle: 'Plan itinerary & stops',
      onPress: () => router.push('/trips/create'),
    },
    {
      icon: 'camera',
      title: 'Scan Receipt',
      subtitle: 'Auto-extract items',
      onPress: () =>
        router.push(
          latestActiveTrip?._id
            ? `/receipts/upload?tripId=${encodeURIComponent(latestActiveTrip._id)}`
            : '/receipts/upload',
        ),
    },
    {
      icon: 'check-circle',
      title: 'Settle Balances',
      subtitle: 'Clear pending IOUs',
      onPress: () => router.push('/settlements'),
    },
  ];

  const tools: Array<{
    icon: AppIconName;
    label: string;
    sub: string;
    onPress: () => void;
  }> = [
    {
      icon: 'compass',
      label: 'Community Plans',
      sub: 'Clone itineraries',
      onPress: () => router.push('/community'),
    },
    {
      icon: 'map-pin',
      label: 'Explore Local',
      sub: 'Stays & experiences',
      onPress: () => router.push('/discover'),
    },
    {
      icon: 'user-plus',
      label: 'Join Trip',
      sub: 'Enter invite code',
      onPress: () => router.push('/trips/join'),
    },
    {
      icon: 'bar-chart-2',
      label: 'Analytics',
      sub: 'Spend insights',
      onPress: () => router.push('/analytics'),
    },
    {
      icon: 'users',
      label: 'Companions',
      sub: 'Friends & groups',
      onPress: () => router.push('/friends'),
    },
    {
      icon: 'sliders',
      label: 'Preferences',
      sub: 'Theme & appearance',
      onPress: () => router.push('/appearance'),
    },
    {
      icon: 'lock',
      label: 'Privacy & Security',
      sub: '2FA & sessions',
      onPress: () => router.push('/privacy'),
    },
    {
      icon: 'share-2',
      label: 'Share App',
      sub: 'Invite friends',
      onPress: () => void handleShare(),
    },
  ];

  return (
    <div className="space-y-6">
      <div data-workspace-pattern-header="" className="card-solid relative isolate flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-[var(--token-semantic-radii-card)] p-4 sm:p-5">
        <WorkspaceHeaderPattern />
        <div className="space-y-1">
          <Typography variant="caption" color="textTertiary" weight="semibold">
            QUICK COMMAND CENTER
          </Typography>
          <Typography variant="h1" weight="bold" color="textPrimary">
            What&apos;s next, {firstName}?
          </Typography>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => router.back()}
          leftIcon={<AppIcon name="arrow-left" size={16} />}
        >
          Back
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {heroActions.map((item) => (
          <Card
            key={item.title}
            variant={item.primary ? 'solid' : 'outlined'}
            padding="lg"
            interactive
            onPress={item.onPress}
            className="space-y-4"
            style={
              item.primary
                ? {
                    backgroundColor:
                      'var(--token-semantic-colors-interaction-primary-default)',
                    color:
                      'var(--token-semantic-colors-interaction-on-primary)',
                  }
                : undefined
            }
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex items-center justify-center rounded-xl p-2.5"
                style={{
                  backgroundColor: item.primary
                    ? 'var(--token-semantic-colors-surface-default)'
                    : 'var(--token-semantic-colors-interaction-primary-soft)',
                  color:
                    'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name={item.icon} size={20} />
              </div>
              {item.badge ? (
                <Badge variant="neutral" label={item.badge} />
              ) : (
                <AppIcon
                  name="arrow-right"
                  size={16}
                  color={
                    item.primary
                      ? 'var(--token-semantic-colors-interaction-on-primary)'
                      : 'var(--token-semantic-colors-text-tertiary)'
                  }
                />
              )}
            </div>

            <div>
              <Typography
                variant="subtitle"
                weight="bold"
                color={item.primary ? 'textInverse' : 'textPrimary'}
              >
                {item.title}
              </Typography>
              <Typography
                variant="caption"
                color={item.primary ? 'textInverse' : 'textSecondary'}
                truncate
              >
                {item.subtitle}
              </Typography>
            </div>
          </Card>
        ))}
      </div>

      <div className="space-y-3">
        <Typography variant="overline" weight="bold" color="textTertiary">
          MORE TOOLS &amp; WORKSPACES
        </Typography>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {tools.map((tool) => (
            <Card
              key={tool.label}
              variant="outlined"
              padding="md"
              interactive
              onPress={tool.onPress}
              className="space-y-2.5"
            >
              <div
                className="inline-flex items-center justify-center rounded-xl p-2"
                style={{
                  backgroundColor:
                    'var(--token-semantic-colors-interaction-primary-soft)',
                  color:
                    'var(--token-semantic-colors-interaction-primary-default)',
                }}
              >
                <AppIcon name={tool.icon} size={18} />
              </div>
              <div>
                <Typography variant="bodySm" weight="bold" color="textPrimary">
                  {tool.label}
                </Typography>
                <Typography variant="caption" color="textTertiary">
                  {tool.sub}
                </Typography>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
