'use client';

import React, { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useVendorAnalytics, useVendorBusinessDetail } from '@/hooks/useLocal';
import { formatCurrency, minorToMajor } from '@/lib/formatters';
import { getCurrencyConfig } from '@/lib/money';
import { serializeVendorAnalyticsCsv, spreadsheetSafeListingName } from '@/lib/vendorAnalyticsCsv';
import { useRegionStore } from '@/stores/region.store';
import { Card, CardContent, CardHeader, CardTitle } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Button } from '@/design-system/components/Button';
import { Badge } from '@/design-system/components/Badge';
import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';

type Timeframe = '7d' | '30d' | '90d' | '1y';

interface FeederMarketItem {
  city: string;
  share?: number;
  count?: number;
}

interface DailyTrendPoint {
  date: string;
  impressions: number;
  clicks: number;
  spendMinor?: number;
}

interface AnalyticsPayload {
  impressions?: number;
  views?: number;
  clicks?: number;
  ctr?: number;
  uniqueVisitors?: number;
  inquiries?: number;
  leadsCount?: number;
  confirmedBookings?: number;
  bookingsCount?: number;
  revenueMinor?: number;
  revenue?: number;
  totalSpentMinor?: number;
  currency?: string;
  avgStayDurationNights?: number;
  growthPct?: number;
  feederCities?: FeederMarketItem[];
  topCities?: FeederMarketItem[];
  dailyTrend?: DailyTrendPoint[];
}

export default function BusinessAnalyticsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;
  const router = useRouter();
  const regionCurrency = useRegionStore((s) => s.currency);

  const [timeframe, setTimeframe] = useState<Timeframe>('30d');
  const {
    data: rawData,
    isLoading: loading,
    isSuccess,
    isFetching,
    isPlaceholderData,
    refetch,
    error,
  } = useVendorAnalytics(id, timeframe);
  const { data: businessDetail } = useVendorBusinessDetail(id, Boolean(id), 'summary');
  const data = (rawData || {}) as AnalyticsPayload;
  const errorMsg =
    error instanceof Error ? error.message : error ? 'Unable to load analytics metrics.' : null;

  const views = Math.max(0, Number(data?.views ?? 0));
  const visitors = Math.max(0, Number(data?.uniqueVisitors ?? 0));
  const inquiries = Math.max(0, Number(data?.inquiries ?? data?.leadsCount ?? 0));
  const bookings = Math.max(
    0,
    Number(data?.confirmedBookings ?? data?.bookingsCount ?? 0),
  );
  const currency = data?.currency || regionCurrency || 'INR';
  const revenueMajor =
    data?.revenueMinor !== undefined
      ? minorToMajor(data.revenueMinor, currency)
      : Number(data?.revenue ?? 0);

  const conversionRate =
    views > 0 ? ((bookings / views) * 100).toFixed(1) : null;
  const visitorPct = views > 0 ? Math.min(100, Math.round((visitors / views) * 100)) : 0;
  const inquiryPct = views > 0 ? Math.min(100, Math.round((inquiries / views) * 100)) : 0;
  const bookingPct = views > 0 ? Math.min(100, Math.round((bookings / views) * 100)) : 0;
  const feederList = data?.feederCities || data?.topCities || [];
  const dailyTrend = data?.dailyTrend || [];
  const maxTrendImpressions = Math.max(1, ...dailyTrend.map((d) => d.impressions || 0));
  const ctrPct = (data?.impressions ?? views) > 0 ? Number(data?.ctr ?? 0).toFixed(2) : null;
  const adSpendMajor = minorToMajor(data?.totalSpentMinor ?? 0, currency);
  const hasMetrics = data.views != null && (data.revenueMinor != null || data.revenue != null) &&
    data.totalSpentMinor != null;
  const canExport = isSuccess && !isFetching && !isPlaceholderData && hasMetrics;

  const handleExportCsv = () => {
    if (!canExport) return;
    const { decimals } = getCurrencyConfig(currency);
    const now = new Date();
    // The legacy endpoint selects a rolling interval at request time, not
    // whole UTC calendar days. Until the server returns its exact queried
    // timestamps, keep those CSV fields empty rather than estimate at export.
    const generatedDate = now.toISOString().slice(0, 10);
    const listingName = businessDetail?.businessName || id;
    const safeSlug = listingName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || id;
    const rows = [
      ['Metric', 'Value'],
      ['Listing Name', spreadsheetSafeListingName(listingName)],
      ['Listing ID', id],
      ['Timeframe', timeframe],
      ['Period Start', ''],
      ['Period End', ''],
      ['Period Status', 'Exact start/end not supplied by server; selected rolling timeframe only'],
      ['Source Status', 'Server-reported metrics; source completeness not independently verified'],
      ['Reporting Time Zone', 'UTC'],
      ['Generated At', now.toISOString()],
      ['Views', String(views)],
      ['Unique Visitors', String(visitors)],
      ['Inquiries & Leads', String(inquiries)],
      ['Confirmed Bookings', String(bookings)],
      ['Conversion Rate (%)', conversionRate ?? ''],
      ['CTR (%)', ctrPct ?? ''],
      [`Revenue (${currency})`, revenueMajor.toFixed(decimals)],
      [`Ad Spend (${currency})`, adSpendMajor.toFixed(decimals)],
    ];
    const csv = serializeVendorAnalyticsCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wakeru-analytics-${safeSlug}-${timeframe}-${generatedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Insights"
        title="Performance & Analytics"
        subtitle="Server-reported discovery, booking and revenue metrics."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={!canExport} onClick={handleExportCsv}>
              Export CSV
            </Button>
            <div
              role="group"
              aria-label="Analytics date range"
              className="flex items-center gap-1.5 rounded-control border border-default bg-surface-muted p-1"
            >
              {(['7d', '30d', '90d', '1y'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  aria-pressed={timeframe === tf}
                  onClick={() => setTimeframe(tf)}
                  className={`rounded px-3 py-1 text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    timeframe === tf
                      ? 'bg-primary text-inverse shadow-xs'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  {tf === '7d'
                    ? '7 Days'
                    : tf === '30d'
                      ? '30 Days'
                      : tf === '90d'
                        ? '3 Months'
                        : '1 Year'}
                </button>
              ))}
            </div>
          </div>
        }
      />

      <BusinessNavTabs businessId={id} activeTab="analytics" />
      <p role="status" className="text-xs text-secondary">
        Selected rolling timeframe: {timeframe}. Exact query timestamps are not supplied by the server; CSV period start and end remain blank. Server-reported metrics may be incomplete; source completeness is unverified.
      </p>

      {errorMsg || (!loading && !isPlaceholderData && !hasMetrics) ? (
        <Card className="p-6">
          <EmptyState
            icon="bar-chart"
            title="Analytics Unavailable"
            description={errorMsg || 'The report is incomplete. Please retry.'}
          />
          <Button onClick={() => void refetch()} disabled={isFetching}>Retry analytics</Button>
        </Card>
      ) : loading || isPlaceholderData ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Skeleton height={110} />
          <Skeleton height={110} />
          <Skeleton height={110} />
          <Skeleton height={110} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4">
            <Card className="space-y-2 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                Total Views
              </p>
              <div className="text-2xl font-extrabold text-primary sm:text-3xl tabular-nums">
                {views.toLocaleString()}
              </div>
              <p className="text-xs text-secondary">
                {data?.growthPct !== undefined
                  ? `${data.growthPct >= 0 ? '+' : ''}${data.growthPct.toFixed(1)}% vs prior period`
                  : `Period: ${timeframe}`}
              </p>
            </Card>

            <Card className="space-y-2 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                Inquiries &amp; Leads
              </p>
              <div className="text-2xl font-extrabold text-accent sm:text-3xl tabular-nums">
                {inquiries.toLocaleString()}
              </div>
              <p className="text-xs text-secondary tabular-nums">
                {visitors.toLocaleString()} unique visitors
              </p>
            </Card>

            <Card className="space-y-2 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                Confirmed Bookings
              </p>
              <div className="text-2xl font-extrabold text-success sm:text-3xl tabular-nums">
                {bookings.toLocaleString()}
              </div>
              <Badge variant="success" className="text-xs">
                {conversionRate === null ? 'No conversion data' : `${conversionRate}% conversion`}
              </Badge>
            </Card>

            <Card className="space-y-2 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                Generated Revenue
              </p>
              <div className="text-2xl font-extrabold text-primary sm:text-3xl tabular-nums">
                {formatCurrency(revenueMajor, currency)}
              </div>
              <p className="text-xs text-muted">
                {data?.avgStayDurationNights
                  ? `Avg ${data.avgStayDurationNights.toFixed(1)} nights / booking`
                  : 'Captured net booking volume'}
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <span>Discovery Conversion Funnel</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {views === 0 && visitors === 0 && inquiries === 0 && bookings === 0 ? (
                  <EmptyState
                    icon="bar-chart"
                    title="No Funnel Traffic Yet"
                    description="Discovery impressions and booking funnel ratios will populate as travelers view this listing."
                  />
                ) : (
                  <div className="space-y-3">
                    <div>
                      <div className="mb-1 flex justify-between text-xs font-medium">
                        <span>1. Discover Impressions</span>
                        <span className="font-bold tabular-nums">{views.toLocaleString()}</span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div className="h-full w-full rounded-full bg-info" />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs font-medium">
                        <span>2. Unique Visitors</span>
                        <span className="font-bold tabular-nums">
                          {visitors.toLocaleString()} ({views > 0 ? `${visitorPct}%` : '—'})
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${visitorPct}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs font-medium">
                        <span>3. Inquiries &amp; Leads</span>
                        <span className="font-bold tabular-nums">
                          {inquiries.toLocaleString()} ({views > 0 ? `${inquiryPct}%` : '—'})
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-warning"
                          style={{ width: `${inquiryPct}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs font-medium">
                        <span>4. Confirmed Bookings</span>
                        <span className="font-bold text-success tabular-nums">
                          {bookings.toLocaleString()} ({conversionRate === null ? '—' : `${conversionRate}%`})
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-success"
                          style={{ width: `${bookingPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <span>Top Traveler Feeder Markets</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {feederList.length === 0 ? (
                  <EmptyState
                    icon="map-pin"
                    title="No Origin Data Yet"
                    description="City-level demand origin breakdowns appear once discovery views accumulate."
                  />
                ) : (
                  <div className="space-y-3">
                    {feederList.map((item) => {
                      const pct = Math.min(100, Math.max(0, Number(item.share ?? 0)));
                      return (
                        <div key={item.city} className="space-y-1">
                          <div className="flex justify-between text-xs font-medium">
                            <span className="text-primary">{item.city}</span>
                            <span className="font-mono text-secondary tabular-nums">
                              {pct}%
                              {item.count !== undefined ? ` (${item.count} views)` : ''}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">Daily Visibility &amp; Ad Performance</CardTitle>
                <div className="flex items-center gap-2 text-xs text-secondary tabular-nums">
                  <span>CTR: <strong className="text-primary">{ctrPct === null ? '—' : `${ctrPct}%`}</strong></span>
                  <span>·</span>
                  <span>Ad Spend: <strong className="text-primary">{formatCurrency(adSpendMajor, currency)}</strong></span>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {dailyTrend.length === 0 ? (
                <EmptyState
                  icon="bar-chart"
                  title="No Daily Event History Yet"
                  description="Daily discovery views and clicks appear as travelers interact with your listing."
                />
              ) : (
                <div className="space-y-2">
                  {dailyTrend.map((point) => {
                    const widthPct = Math.max(4, Math.round((point.impressions / maxTrendImpressions) * 100));
                    return (
                      <div key={point.date} className="grid grid-cols-12 items-center gap-2 text-xs">
                        <span className="col-span-3 sm:col-span-2 font-mono text-secondary">
                          {point.date.slice(5)}
                        </span>
                        <div className="col-span-6 sm:col-span-8 h-2.5 rounded-full bg-surface-muted overflow-hidden">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${widthPct}%` }} />
                        </div>
                        <span className="col-span-3 sm:col-span-2 text-right font-mono text-primary tabular-nums">
                          {point.impressions} / {point.clicks}c
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
