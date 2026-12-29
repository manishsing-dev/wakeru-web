'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { useVendorBusinessesSummary } from '@/hooks/useLocal';
import {
  lifecycleToneToBadgeVariant,
  resolveUnifiedBusinessLifecycle,
} from '@/features/vendor/statusModel';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  ChipFilterStrip,
  FilterBar,
  PageHeader,
} from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';

type BusinessFilter = 'ALL' | 'VERIFIED' | 'PENDING';

export default function VendorBusinessesDirectoryPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<BusinessFilter>('ALL');
  const [page, setPage] = useState(1);
  const search=useDebouncedValue(searchQuery.trim(),300);
  const query=useVendorBusinessesSummary({page,limit:20,search:search||undefined,
    verified:statusFilter==='ALL'?undefined:statusFilter==='VERIFIED'});
  const businesses=query.data?.items??[];
  const pagination=query.data?.pagination;
  const filtered=Boolean(searchQuery.trim()||statusFilter!=='ALL');
  const reset=()=>{setStatusFilter('ALL');setSearchQuery('');setPage(1);};

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Portfolio"
        title="My Listings"
        subtitle="Your saved listings, including private drafts. Add services, review availability and complete verification before going live."
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => router.push('/vendor/businesses/create')}
            leftIcon={<AppIcon name="plus" size={14} />}
          >
            Add Listing
          </Button>
        }
      />

      {(
        <FilterBar
          searchValue={searchQuery}
          onSearchChange={(value)=>{setSearchQuery(value);setPage(1);}}
          searchPlaceholder="Search name, city, category..."
          activeFilterCount={Number(statusFilter !== 'ALL')}
          onResetFilters={()=>{setStatusFilter('ALL');setPage(1);}}
          sheetTitle="Filter Businesses"
        >
          <ChipFilterStrip<BusinessFilter>
            ariaLabel="Verification filter"
            options={[
              { key: 'ALL', label: 'All' },
              { key: 'VERIFIED', label: 'Verified' },
              {
                key: 'PENDING',
                label: 'Pending',
              },
            ]}
            activeKey={statusFilter}
            onChange={(value)=>{setStatusFilter(value);setPage(1);}}
          />
        </FilterBar>
      )}

      {query.isLoading || query.isFetching ? (
        <Skeleton height={180} />
      ) : query.isError || !query.data ? (
        <Card variant="outlined" padding="md">
          <div role="alert"><EmptyState compact contained={false} icon="briefcase" title="Listings unavailable"
            description="Your saved listings may still exist. Check your connection and retry."
            actionLabel="Retry listings" onAction={()=>void query.refetch()}/></div>
        </Card>
      ) : businesses.length === 0 ? (
        <Card variant="outlined" padding="md">
          <EmptyState compact contained={false} icon="briefcase"
            title={filtered || (pagination?.total??0)>0?'No Matching Listings':'No Listings Yet'}
            description={filtered?'Try adjusting your search or verification filter.':(pagination?.total??0)>0?'This page is no longer available. Return to the first page.':'Create your first private draft; it is not visible to travelers.'}
            actionLabel={filtered || (pagination?.total??0)>0?'Reset filters':'Add Listing'}
            onAction={filtered || (pagination?.total??0)>0?reset:()=>router.push('/vendor/businesses/create')}/>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {businesses.map((biz) => {
            const lifecycle = resolveUnifiedBusinessLifecycle(biz);
            const categoryLabel = String(biz.category || 'venue')
              .replace(/_/g, ' ')
              .replace(/\b\w/g, (l) => l.toUpperCase());
            return (
              <Card
                key={biz.id}
                variant="outlined"
                padding="sm"
                className="flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="default" size="sm">
                      {categoryLabel}
                    </Badge>
                    <Badge variant={lifecycleToneToBadgeVariant(lifecycle.tone)} size="sm">
                      {lifecycle.label}
                    </Badge>
                  </div>
                  <Typography variant="h3" weight="bold" color="textPrimary">
                    {biz.businessName}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {[biz.city, biz.state, biz.country].filter(Boolean).join(', ') || 'Location not set'}
                  </Typography>
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => router.push(`/vendor/businesses/${biz.id}/preview`)}
                  >
                    Preview
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    onClick={() => router.push(`/vendor/businesses/${biz.id}`)}
                  >
                    {lifecycle.stage==='draft'?'Continue setup':'Manage'}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {pagination && !query.isFetching && !query.isError && pagination.totalPages>1 ? <nav aria-label="Listing pages" className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" size="sm" disabled={page<=1} onClick={()=>setPage(n=>n-1)}>Previous</Button>
        <Typography variant="caption" color="textSecondary">Page {pagination.page} of {pagination.totalPages} · {pagination.total} listings</Typography>
        <Button variant="outline" size="sm" disabled={page>=pagination.totalPages} onClick={()=>setPage(n=>n+1)}>Next</Button>
      </nav>:null}
    </div>
  );
}
