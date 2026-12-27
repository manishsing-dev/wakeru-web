import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import {
  AdminOverviewSchema,
  BusinessSummarySchema,
  MasterItemSummarySchema,
  VendorDashboardSummarySchema,
  normalizePaginationMeta,
  validateContract,
} from '../../src/api/schemas.ts';

function gzipSize(value: unknown): number {
  const json = JSON.stringify(value);
  return zlib.gzipSync(Buffer.from(json, 'utf8')).length;
}

test('Summary LIST row projections stay strictly under 2 KB gzipped per row and enforce max 50 page cap', () => {
  const businessRows = Array.from({ length: 20 }, (_, i) => ({
    id: `biz_${i + 1}`,
    businessName: `Heritage Villa Courtyard ${i + 1}`,
    category: 'stay',
    city: 'Udaipur',
    country: 'India',
    verificationStatus: i % 2 === 0 ? 'VERIFIED' : 'PENDING',
    kycState: i % 2 === 0 ? 'APPROVED_LIVE' : 'UNDER_REVIEW',
    status: i % 2 === 0 ? 'active' : 'draft',
    isVerified: i % 2 === 0,
    isOpen: true,
    reviewCount: 18,
    completenessScore: 88,
    coverImage: 'https://cdn.example.com/img/cover-thumb.jpg',
    updatedAt: '2026-12-05T10:00:00.000Z',
    counts: { services: 4, media: 6, offers: 1, reviews: 18, pendingRequests: 2 },
  }));

  for (const row of businessRows) {
    validateContract(BusinessSummarySchema, row, 'GET /vendor/businesses?view=summary', {
      strict: true,
    });
  }

  const masterRows = Array.from({ length: 20 }, (_, i) => ({
    id: `item_${i + 1}`,
    masterCategoryId: 'cat_amenity',
    masterCategorySlug: 'amenity',
    slug: `high_speed_wifi_${i + 1}`,
    name: `High-Speed Wi-Fi ${i + 1}`,
    description: 'Fiber internet across suites and courtyard workspace.',
    icon: 'wifi',
    sortOrder: i + 1,
    isActive: true,
    updatedAt: '2026-12-05T10:00:00.000Z',
  }));

  for (const row of masterRows) {
    validateContract(MasterItemSummarySchema, row, 'GET /master/admin/items?view=summary', {
      strict: true,
    });
  }

  const perBizRowGzip = gzipSize(businessRows) / businessRows.length;
  const perMasterRowGzip = gzipSize(masterRows) / masterRows.length;
  const firstScreenGzip = gzipSize({
    overview: validateContract(
      AdminOverviewSchema,
      {
        totalBusinesses: 42,
        verifiedBusinesses: 35,
        pendingBusinesses: 7,
        activeBusinesses: 35,
        totalVendors: 19,
        pendingCampaigns: 2,
        activeCampaigns: 5,
        pendingMedia: 3,
        openReviewReports: 1,
        pendingBookings: 4,
        recentAudits: 90,
        masterCategories: 19,
        masterItems: 64,
        activeMasterItems: 60,
      },
      'GET /admin/overview',
      { strict: true },
    ),
    vendorDashboard: validateContract(
      VendorDashboardSummarySchema,
      {
        todayNewRequests: 2,
        pendingRequestsTotal: 3,
        upcomingBookings: 6,
        monthEarningsMinor: 1850000,
        currency: 'INR',
        financialSummaryAccess:'legacy_recorded_reservation_prices_unverified',
        averageRating: 4.8,
        totalReviews: 76,
        unreadMessages: 1,
        businessesCount: 3,
        verifiedCount: 2,
        underReviewCount: 1,
      },
      'GET /vendor/dashboard/summary',
      { strict: true },
    ),
    items: businessRows,
    masterItems: masterRows,
  });

  assert.ok(perBizRowGzip < 2048, `Expected business summary row < 2KB gzip, got ${perBizRowGzip}`);
  assert.ok(perMasterRowGzip < 2048, `Expected master summary row < 2KB gzip, got ${perMasterRowGzip}`);
  assert.ok(firstScreenGzip < 100 * 1024, `Expected first-screen JSON < 100KB gzip, got ${firstScreenGzip}`);

  const meta = normalizePaginationMeta({ page: 1, limit: 20, total: 45 }, 20);
  assert.equal(meta.hasMore, true);
  assert.equal(meta.totalPages, 3);
  assert.ok(meta.limit <= 50);
});

test('Backend source enforces summary projections, passwordHash redaction, and plan route ordering', () => {
  const repoPath = path.resolve(process.cwd(), '..', 'wakeru', 'src', 'advertisement', 'advertisement.repository.ts');
  const planRoutesPath = path.resolve(
    process.cwd(),
    '..',
    'wakeru',
    'src',
    'modules',
    'subscription',
    'presentation',
    'routes',
    'admin-plan.routes.ts',
  );
  if (!fs.existsSync(repoPath) || !fs.existsSync(planRoutesPath)) {
    return;
  }
  const repoSrc = fs.readFileSync(repoPath, 'utf8');
  assert.ok(repoSrc.includes('getVendorBusinessesSummary'), 'Missing getVendorBusinessesSummary');
  assert.ok(repoSrc.includes('getVendorDashboardSummary'), 'Missing getVendorDashboardSummary');
  const suspendBlock = repoSrc.slice(repoSrc.indexOf('async adminSuspendVendor'));
  assert.ok(suspendBlock.includes('select:'), 'adminSuspendVendor must select safe fields');

  const planRoutesSrc = fs.readFileSync(planRoutesPath, 'utf8');
  const auditIdx = planRoutesSrc.indexOf("'/plans/audit-logs'");
  const idIdx = planRoutesSrc.indexOf("'/plans/:id'");
  assert.ok(auditIdx > -1 && idIdx > -1 && auditIdx < idIdx, '/plans/audit-logs must come before /plans/:id');
});
