'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { localAdminApi } from '@/api/admin';
import { type RegionCode } from '@/api/client';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { isAdminUser } from '@/lib/roleHelpers';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { sameClaimScope } from '@/lib/settlementClaimNotifications';
import { exactKycAuditReview, exactKycDocumentReview, privateKycReviewIdentity, validRetainedKycDocument, verifiedPrivateKycUrl } from '@/lib/privateKycProof';
import { queryKeys } from '@/hooks/queryKeys';
import { useDebouncedValue } from '@/hooks/useDebounce';
import {
  useAdminBusinessDetail,
  useAdminBusinessesPaged,
  useAdminBusinessSection,
  useAdminOverview,
  useAdminServices,
  useReinstateVendor,
  useReviewAdminService,
  useReviewMedia,
  useSuspendVendor,
  useVerifyBusiness,
} from '@/hooks/useLocal';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { AdminServiceQueueItem, Business, BusinessMedia, VendorProfile } from '@/types/local.types';
import { formatMinorCurrency } from '@/lib/formatters';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  ChipFilterStrip,
  FilterBar,
  PageHeader,
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';

type AdminTab = 'VERIFY' | 'SERVICES' | 'MEDIA' | 'VENDORS';
type BizFilter = 'ALL' | 'PENDING' | 'VERIFIED' | 'REJECTED';
type ServiceQueueFilter = 'pending_review' | 'rejected' | 'published' | 'ALL';
type InspectSection = 'overview' | 'services' | 'media' | 'verifications';

function normalizeStatus(status?: string): 'VERIFIED' | 'REJECTED' | 'PENDING' {
  const s = String(status || '').toUpperCase();
  if (s === 'VERIFIED' || s === 'APPROVED') return 'VERIFIED';
  if (s === 'REJECTED' || s === 'REVOKED') return 'REJECTED';
  return 'PENDING';
}

function statusBadgeVariant(status: 'VERIFIED' | 'REJECTED' | 'PENDING') {
  if (status === 'VERIFIED') return 'success' as const;
  if (status === 'REJECTED') return 'danger' as const;
  return 'warning' as const;
}

export default function AdminBusinessesPage() {
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  if (!isAuthenticated || !isAdminUser(user) || user?._id !== scope.userId || region !== scope.region) {
    return <Card padding="md" role="status">Checking current administrator access…</Card>;
  }
  return <AdminBusinessesWorkspace key={JSON.stringify([scope.userId,scope.region])} scope={scope} region={region} />;
}

function AdminBusinessesWorkspace({scope,region}:{scope:QueryScope;region:RegionCode}) {
  const active = useRef(true);
  const kycProof = useRef<{businessId:string; rows:Record<string,unknown>[]} | null>(null);
  useEffect(() => { active.current = true; return () => { active.current=false; kycProof.current=null; }; }, []);
  const [activeTab, setActiveTab] = useState<AdminTab>('VERIFY');

  const [bizFilter, setBizFilter] = useState<BizFilter>('ALL');
  const [bizSearch, setBizSearch] = useState('');
  const debouncedBizSearch = useDebouncedValue(bizSearch.trim(), 250);
  const [bizPage, setBizPage] = useState(1);

  const [mediaPage, setMediaPage] = useState(1);
  const [serviceFilter, setServiceFilter] = useState<ServiceQueueFilter>('pending_review');
  const [serviceSearch, setServiceSearch] = useState('');
  const debouncedServiceSearch = useDebouncedValue(serviceSearch.trim(), 250);
  const [rejectServiceId, setRejectServiceId] = useState<string | null>(null);
  const [rejectServiceReason, setRejectServiceReason] = useState('');
  const [vendorSearch, setVendorSearch] = useState('');
  const debouncedVendorSearch = useDebouncedValue(vendorSearch.trim(), 250);
  const [vendorPage, setVendorPage] = useState(1);

  const [inspectId, setInspectId] = useState<string | null>(null);
  const [inspectSection, setInspectSection] = useState<InspectSection>('overview');
  const [rejectBizId, setRejectBizId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectDocId, setRejectDocId] = useState<string | null>(null);
  const [rejectDocNote, setRejectDocNote] = useState('');
  const [rejectAuditId,setRejectAuditId] = useState<string|null>(null);
  const [rejectAuditReason,setRejectAuditReason] = useState('');
  const [auditChecks,setAuditChecks] = useState<Record<string,{documents?:boolean;location?:boolean}>>({});
  const [viewedDocs,setViewedDocs] = useState<string[]>([]);
  const [kycBusy,setKycBusy] = useState(false);
  const resetInspection = useCallback(() => {
    kycProof.current = null;
    setRejectDocId(null);
    setRejectDocNote('');
    setRejectAuditId(null);
    setRejectAuditReason('');
    setAuditChecks({});
    setViewedDocs([]);
  },[]);
  const openInspection = useCallback((id:string) => {
    resetInspection();
    setInspectId(id);
    setInspectSection('overview');
  },[resetInspection]);
  const closeInspection = () => { resetInspection(); setInspectId(null); };
  const changeInspection = (section:InspectSection) => { resetInspection(); setInspectSection(section); };

  const overviewQuery = useAdminOverview();
  const overview = overviewQuery.data?.data;

  const businessesQuery = useAdminBusinessesPaged({
    page: bizPage,
    limit: 20,
    status: bizFilter === 'ALL' ? undefined : bizFilter.toLowerCase(),
    search: debouncedBizSearch || undefined,
    enabled: activeTab === 'VERIFY',
  });

  const mediaQuery = useQuery({
    queryKey: queryKeys.local.adminMediaQueue({ page: mediaPage, limit: 20 }),
    queryFn: ({ signal }) =>
      localAdminApi.getMediaQueue({ page: mediaPage, limit: 20, view: 'summary', signal }),
    enabled: activeTab === 'MEDIA',
    placeholderData: keepPreviousData,
  });

  const vendorsQuery = useQuery({
    queryKey: queryKeys.local.adminVendors(vendorPage, {
      limit: 20,
      search: debouncedVendorSearch || undefined,
    }),
    queryFn: ({ signal }) =>
      localAdminApi.getVendors({
        page: vendorPage,
        limit: 20,
        search: debouncedVendorSearch || undefined,
        signal,
      }),
    enabled: activeTab === 'VENDORS',
    placeholderData: keepPreviousData,
  });

  const detailQuery = useAdminBusinessDetail(inspectId || undefined, 'summary');
  const sectionQuery = useAdminBusinessSection(
    inspectId || undefined,
    inspectSection === 'overview' ? undefined : inspectSection,
    1,
    Boolean(inspectId && inspectSection !== 'overview'),
  );

  useEffect(() => {
    kycProof.current = inspectId && inspectSection === 'verifications' &&
      detailQuery.data?.id === inspectId && sectionQuery.data
      ? {businessId:inspectId,rows:sectionQuery.data.data} : null;
    return () => { kycProof.current = null; };
  }, [inspectId, inspectSection, detailQuery.data, sectionQuery.data]);

  const currentAudit = (verificationId:string, businessId:string) => {
    if (!active.current || !sameClaimScope(scope,getActiveQueryScope()) || kycProof.current?.businessId !== businessId) return undefined;
    return kycProof.current.rows.find(row => row.id === verificationId && row.businessId === businessId);
  };
  const currentDocument = (verificationId:string, documentId:string, businessId:string) => {
    const row = currentAudit(verificationId,businessId);
    return Array.isArray(row?.documents) ? (row.documents as Record<string,unknown>[]).find(doc => doc.id===documentId && doc.verificationId===verificationId) : undefined;
  };
  const viewKyc = async (verificationId:string,documentId:string,businessId:string) => {
    const requestedDoc = currentDocument(verificationId,documentId,businessId);
    const requestedIdentity = requestedDoc && privateKycReviewIdentity(requestedDoc,businessId);
    if (kycBusy || !requestedDoc || !requestedIdentity) return;
    setKycBusy(true);
    try {
      const response = await localAdminApi.getVerificationDocumentSignedUrl(documentId,region);
      const doc = currentDocument(verificationId,documentId,businessId);
      if (!doc || privateKycReviewIdentity(doc,businessId) !== requestedIdentity) throw Error('The document changed; review the current copy.');
      const url = verifiedPrivateKycUrl(response,doc,businessId,window.location.origin);
      window.open(url,'_blank','noopener,noreferrer');
      setViewedDocs(previous => [...new Set([...previous,requestedIdentity])]);
    } catch {
      if (active.current && sameClaimScope(scope,getActiveQueryScope())) showToast.warning('Private preview unavailable','Re-upload or check the document provenance before reviewing it.');
    } finally { if (active.current) setKycBusy(false); }
  };
  const reviewKycDocument = async (verificationId:string,documentId:string,businessId:string,status:'verified'|'rejected',reason?:string) => {
    const requestedDoc = currentDocument(verificationId,documentId,businessId);
    const reviewedIdentity = requestedDoc && privateKycReviewIdentity(requestedDoc,businessId);
    if (kycBusy || !requestedDoc || (status==='verified' && (!reviewedIdentity || !viewedDocs.includes(reviewedIdentity)))) return;
    setKycBusy(true);
    try {
      const response=await localAdminApi.reviewVerificationDocument(documentId,{status,...(reason?{rejectionNote:reason}:{})},region);
      if (!currentDocument(verificationId,documentId,businessId) || !exactKycDocumentReview(response,documentId,verificationId,status)) {
        throw Error('The current document decision could not be confirmed.');
      }
      showToast.success('Document review recorded',status==='verified'?'Verified':'Rejected');
      setRejectDocId(null);
      setViewedDocs(previous=>previous.filter(identity=>identity!==reviewedIdentity));
      void sectionQuery.refetch();
    } catch (error) {
      if (active.current && sameClaimScope(scope,getActiveQueryScope())) {
        showToast.fromError(error,'Document review could not be confirmed');
        void sectionQuery.refetch();
      }
    } finally { if (active.current) setKycBusy(false); }
  };
  const reviewKycAudit = async (verificationId:string,businessId:string,status:'verified'|'rejected',reason?:string) => {
    const row = currentAudit(verificationId,businessId);
    if (!row || kycBusy) return;
    const checks = auditChecks[verificationId];
    if (status==='verified' && (!(checks?.documents && checks?.location) || !Array.isArray(row.documents) ||
        !(row.documents as Record<string,unknown>[]).some(doc=>String(doc.status).toLowerCase()==='verified' && validRetainedKycDocument(doc,businessId)))) return;
    if (status==='rejected' && !reason?.trim()) return;
    setKycBusy(true);
    try {
      const response=await localAdminApi.reviewVerification(verificationId,status==='verified'
        ? {action:'verify',documentsVerified:true,locationVerified:true}
        : {action:'reject',reason},region);
      if (!currentAudit(verificationId,businessId) || !exactKycAuditReview(response,verificationId,businessId,status)) {
        throw Error('The current verification decision could not be confirmed.');
      }
      showToast.success('Verification review recorded',status==='verified'?'Approved':'Rejected');
      setRejectAuditId(null);
      setAuditChecks({});
      void sectionQuery.refetch();
      void businessesQuery.refetch();
    } catch (error) {
      if (active.current && sameClaimScope(scope,getActiveQueryScope())) {
        showToast.fromError(error,'Verification review could not be confirmed');
        void sectionQuery.refetch();
      }
    } finally { if (active.current) setKycBusy(false); }
  };

  const verifyBusiness = useVerifyBusiness();
  const reviewMedia = useReviewMedia();
  const reviewAdminService = useReviewAdminService();
  const suspendVendor = useSuspendVendor();
  const reinstateVendor = useReinstateVendor();

  const servicesQueueQuery = useAdminServices(
    {
      status: serviceFilter,
      search: debouncedServiceSearch || undefined,
      page: 1,
      limit: 25,
    },
    activeTab === 'SERVICES',
  );
  const servicesQueue: AdminServiceQueueItem[] = servicesQueueQuery.data ?? [];

  const businesses = businessesQuery.data?.data ?? [];
  const bizPagination = businessesQuery.data?.pagination;
  const mediaQueue = mediaQuery.data?.data ?? [];
  const mediaPagination = mediaQuery.data?.pagination;
  const vendors = vendorsQuery.data?.data ?? [];
  const vendorPagination = vendorsQuery.data?.pagination;

  const kpiItems = useMemo<KpiStripItem[]>(
    () => [
      {
        label: 'Businesses',
        value: overviewQuery.isError && businessesQuery.isError
          ? '—'
          : (overview?.totalBusinesses ?? (businessesQuery.isError ? '—' : (bizPagination?.total ?? businesses.length))),
        hint: overviewQuery.isError ? 'Overview unavailable' : `${overview?.verifiedBusinesses ?? 0} verified`,
        tone: 'neutral',
      },
      {
        label: 'Pending KYC',
        value: overviewQuery.isError ? '—' : overview ? overview.pendingBusinesses ?? 0 : '…',
        tone: overviewQuery.isError
          ? 'neutral'
          : (overview?.pendingBusinesses ?? 0) > 0
            ? 'warning'
            : 'success',
      },
      {
        label: 'Media Queue',
        value: overviewQuery.isError && mediaQuery.isError
          ? '—'
          : (overview?.pendingMedia ?? (mediaQuery.isError ? '—' : mediaQueue.length)),
        tone: overviewQuery.isError
          ? 'neutral'
          : (overview?.pendingMedia ?? 0) > 0
            ? 'warning'
            : 'neutral',
      },
      {
        label: 'Service Queue',
        value: overviewQuery.isError ? '—' : overview ? overview.pendingServices ?? 0 : '…',
        tone: overviewQuery.isError
          ? 'neutral'
          : (overview?.pendingServices ?? 0) > 0
            ? 'warning'
            : 'neutral',
      },
      {
        label: 'Vendors',
        value: overviewQuery.isError && vendorsQuery.isError
          ? '—'
          : (overview?.totalVendors ?? (vendorsQuery.isError ? '—' : (vendorPagination?.total ?? vendors.length))),
        tone: 'accent',
      },
    ],
    [
      overviewQuery.isError,
      businessesQuery.isError,
      mediaQuery.isError,
      vendorsQuery.isError,
      overview,
      bizPagination?.total,
      businesses.length,
      mediaQueue.length,
      vendorPagination?.total,
      vendors.length,
    ],
  );

  const handleRefresh = () => {
    void overviewQuery.refetch();
    if (activeTab === 'VERIFY') void businessesQuery.refetch();
    if (activeTab === 'SERVICES') void servicesQueueQuery.refetch();
    if (activeTab === 'MEDIA') void mediaQuery.refetch();
    if (activeTab === 'VENDORS') void vendorsQuery.refetch();
  };

  const handleServiceDecision = async (
    serviceId: string,
    action: 'approve' | 'reject',
    reason?: string,
  ) => {
    try {
      await reviewAdminService.mutateAsync({ serviceId, action, reason });
      showToast.success(
        action === 'approve' ? 'Service Approved' : 'Service Rejected',
        action === 'approve'
          ? 'Service approval recorded. Listing and availability requirements still apply.'
          : 'Vendor notified with requested changes.',
      );
      void servicesQueueQuery.refetch();
      void overviewQuery.refetch();
      if (inspectId) void sectionQuery.refetch();
    } catch (err) {
      showToast.fromError(err, 'Service review failed');
    }
  };

  const handleApproveBiz = useCallback(
    (businessId: string) => {
      showConfirmDialog({title:'Approve listing verification?',message:'Confirm that the selected listing and its submitted documents have been reviewed. Approval does not by itself confirm current booking availability.',confirmLabel:'Approve verification',cancelLabel:'Review again',onConfirm:()=>{
      if(verifyBusiness.isPending)return;
      verifyBusiness.mutate(
        { id: businessId, status: 'VERIFIED' },
        {
          onSuccess: () => {
            showToast.success('Verification decision saved', 'Review refreshed listing status before confirming public availability.');
            void businessesQuery.refetch();
            void overviewQuery.refetch();
            if (inspectId === businessId) void detailQuery.refetch();
          },
          onError:(err)=>showToast.fromError(err,'Verification not confirmed'),
        },
      );}});
    },
    [verifyBusiness, businessesQuery, overviewQuery, inspectId, detailQuery],
  );

  const handleRejectBiz = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectBizId) return;
    verifyBusiness.mutate(
      {
        id: rejectBizId,
        status: 'REJECTED',
        rejectionReason: rejectReason.trim() || 'Incomplete KYC documentation',
      },
      {
        onSuccess: () => {
          setRejectBizId(null);
          setRejectReason('');
          showToast.info('Rejected', 'Listing marked as rejected.');
          void businessesQuery.refetch();
          void overviewQuery.refetch();
        },
      },
    );
  };

  const handleMediaAction=(item:BusinessMedia,status:'APPROVED'|'REJECTED'|'HIDDEN')=>{
    const expectedStatus=item.moderationStatus;
    if(!['PENDING','APPROVED','REJECTED','HIDDEN'].includes(expectedStatus)||mediaQuery.isFetching||reviewMedia.isPending){
      showToast.warning('Refresh required','The current moderation state must be verified.');return;
    }
    showConfirmDialog({title:status==='APPROVED'?'Approve this media?':'Reject this media?',
      message:`Apply this decision to the selected ${item.mediaType} (currently ${expectedStatus}).`,
      confirmLabel:status==='APPROVED'?'Approve':'Reject',cancelLabel:'Keep reviewing',destructive:status!=='APPROVED',
      onConfirm:()=>reviewMedia.mutate({id:item.id,status,expectedStatus:expectedStatus as 'PENDING'|'APPROVED'|'REJECTED'|'HIDDEN'},
        {onSuccess:res=>{if(res.success===true)showToast.success('Decision recorded','Review refreshed media status.');else showToast.warning('Decision not confirmed','Refresh before further changes.');void mediaQuery.refetch();void overviewQuery.refetch();},
          onError:err=>{showToast.fromError(err,'Decision not confirmed');void mediaQuery.refetch();}})});
  };

  const handleToggleVendor = useCallback(
    (v: VendorProfile) => {
      const currentlySuspended = String(v.status || '').toUpperCase() === 'SUSPENDED';
      showConfirmDialog({
        title: currentlySuspended ? 'Reinstate Vendor?' : 'Suspend Vendor?',
        message: currentlySuspended
          ? `Reinstate partner access and restore verified listings for ${v.email || v.id}.`
          : `Suspend partner access and hide active listings for ${v.email || v.id}.`,
        confirmLabel: currentlySuspended ? 'Reinstate' : 'Suspend',
        destructive: !currentlySuspended,
        onConfirm: () => {
          if (currentlySuspended) {
            reinstateVendor.mutate(
              { id: v.id },
              {
                onSuccess: () => {
                  showToast.success('Reinstated', 'Reinstatement decision saved. Review the refreshed listing statuses.');
                  void vendorsQuery.refetch();
                  void businessesQuery.refetch();
                },
                onError: (err) => showToast.fromError(err, 'Reinstate Failed'),
              },
            );
          } else {
            suspendVendor.mutate(
              { id: v.id },
              {
                onSuccess: () => {
                  showToast.info('Suspended', 'Vendor suspended and active listings hidden.');
                  void vendorsQuery.refetch();
                  void businessesQuery.refetch();
                },
                onError: (err) => showToast.fromError(err, 'Suspend Failed'),
              },
            );
          }
        },
      });
    },
    [suspendVendor, reinstateVendor, vendorsQuery, businessesQuery],
  );

  const bizColumns = useMemo<ResponsiveColumn<Business>[]>(
    () => [
      {
        key: 'business',
        header: 'Business',
        renderCell: (biz) => (
          <div className="min-w-0">
            <Typography variant="body" weight="semibold" color="textPrimary">
              {biz.businessName}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {biz.city}, {biz.country} · {String(biz.category || '').toUpperCase()}
            </Typography>
          </div>
        ),
      },
      {
        key: 'kyc',
        header: 'KYC',
        hideBelowLg: true,
        renderCell: (biz) => (
          <Typography variant="caption" color="textSecondary">
            {biz.kycState || 'Not submitted'}
          </Typography>
        ),
      },
      {
        key: 'status',
        header: 'Verification',
        renderCell: (biz) => {
          const st = normalizeStatus(biz.verificationStatus);
          return (
            <Badge variant={statusBadgeVariant(st)} size="sm">
              {st}
            </Badge>
          );
        },
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        renderCell: (biz) => {
          const st = normalizeStatus(biz.verificationStatus);
          return (
            <div className="flex flex-wrap justify-end gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  openInspection(biz.id);
                }}
              >
                Inspect
              </Button>
              {st !== 'VERIFIED' ? (
                <Button
                  size="sm"
                  variant="primary"
                  isLoading={verifyBusiness.isPending}
                  onClick={() => handleApproveBiz(biz.id)}
                >
                  Approve
                </Button>
              ) : null}
              {st !== 'REJECTED' ? (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setRejectBizId(biz.id)}
                >
                  Reject
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [verifyBusiness.isPending, handleApproveBiz, openInspection],
  );

  const vendorColumns = useMemo<ResponsiveColumn<VendorProfile>[]>(
    () => [
      {
        key: 'vendor',
        header: 'Partner',
        renderCell: (v) => (
          <div className="min-w-0">
            <Typography variant="body" weight="semibold" color="textPrimary">
              {v.email || v.id}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              ID: {v.id}
            </Typography>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Standing',
        renderCell: (v) => {
          const suspended = String(v.status || '').toUpperCase() === 'SUSPENDED';
          return (
            <Badge variant={suspended ? 'danger' : 'success'} size="sm">
              {(v.status || 'ACTIVE').toUpperCase()}
            </Badge>
          );
        },
      },
      {
        key: 'action',
        header: 'Action',
        align: 'right',
        renderCell: (v) => {
          const suspended = String(v.status || '').toUpperCase() === 'SUSPENDED';
          return (
            <Button
              size="sm"
              variant={suspended ? 'primary' : 'danger'}
              onClick={() => handleToggleVendor(v)}
            >
              {suspended ? 'Reinstate' : 'Suspend'}
            </Button>
          );
        },
      },
    ],
    [handleToggleVendor],
  );

  const bizFilterCount = (bizFilter !== 'ALL' ? 1 : 0) + (bizSearch ? 1 : 0);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Trust & Safety"
        title="Businesses & KYC"
        subtitle="Verify partner listings, moderate uploaded media, and manage vendor standing."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            leftIcon={<AppIcon name="refresh-cw" size={14} />}
          >
            Refresh
          </Button>
        }
      />

      <KpiStrip items={kpiItems} ariaLabel="Trust operations metrics" />

      <ScrollableTabs<AdminTab>
        tabs={[
          { key: 'VERIFY', label: `Businesses (${overview?.totalBusinesses ?? businesses.length})` },
          { key: 'SERVICES', label: `Services (${overview?.pendingServices ?? servicesQueue.length})` },
          { key: 'MEDIA', label: `Media (${overview?.pendingMedia ?? mediaQueue.length})` },
          { key: 'VENDORS', label: `Vendors (${overview?.totalVendors ?? vendors.length})` },
        ]}
        activeKey={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'SERVICES' ? (
        <div className="space-y-3">
          <FilterBar
            searchValue={serviceSearch}
            onSearchChange={setServiceSearch}
            searchPlaceholder="Search services or business name..."
          />
          <ChipFilterStrip<ServiceQueueFilter>
            ariaLabel="Service review status"
            options={[
              { key: 'pending_review', label: 'Pending Review' },
              { key: 'rejected', label: 'Rejected' },
              { key: 'published', label: 'Published' },
              { key: 'ALL', label: 'All Services' },
            ]}
            activeKey={serviceFilter}
            onChange={setServiceFilter}
          />
          {servicesQueueQuery.isLoading ? (
            <Skeleton height={160} />
          ) : servicesQueueQuery.isError ? (
            <RetryErrorState
              title="Could not load service review queue"
              message={
                servicesQueueQuery.error instanceof Error && servicesQueueQuery.error.message
                  ? servicesQueueQuery.error.message
                  : 'Failed to load services. Please retry.'
              }
              onRetry={() => void servicesQueueQuery.refetch()}
            />
          ) : servicesQueue.length === 0 ? (
            <Card variant="outlined" padding="md">
              <EmptyState
                compact
                contained={false}
                icon="tag"
                title="Service Queue Clear"
                description="No services match the selected review filter."
              />
            </Card>
          ) : (
            <div className="space-y-2">
              {servicesQueue.map((svc) => (
                <Card key={svc.id} variant="outlined" padding="sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Typography variant="body" weight="semibold" color="textPrimary">
                          {svc.serviceName || svc.name}
                        </Typography>
                        <Badge
                          variant={
                            svc.status === 'published'
                              ? 'success'
                              : svc.status === 'rejected'
                                ? 'danger'
                                : 'warning'
                          }
                          size="sm"
                        >
                          {String(svc.status || 'pending_review').replace(/_/g, ' ')}
                        </Badge>
                      </div>
                      <Typography variant="caption" color="textSecondary">
                        {svc.business?.businessName || svc.businessId} ({svc.business?.city || '—'}) ·{' '}
                        {svc.serviceType || 'other'} ·{' '}
                        {formatMinorCurrency(svc.basePriceMinor ?? 0, svc.currency || 'INR')}{' '}
                        {svc.priceUnit || ''}
                      </Typography>
                      {svc.rejectionReason ? (
                        <p className="text-xs text-error">Reason: {svc.rejectionReason}</p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {svc.status !== 'published' ? (
                        <Button
                          size="sm"
                          variant="primary"
                          isLoading={reviewAdminService.isPending}
                          onClick={() => void handleServiceDecision(svc.id, 'approve')}
                        >
                          Approve
                        </Button>
                      ) : null}
                      {svc.status !== 'rejected' ? (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setRejectServiceId(svc.id);
                            setRejectServiceReason('');
                          }}
                        >
                          Reject
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {activeTab === 'VERIFY' ? (
        <div className="space-y-3">
          <FilterBar
            searchValue={bizSearch}
            onSearchChange={(val) => {
              setBizSearch(val);
              setBizPage(1);
            }}
            searchPlaceholder="Search business or city..."
            activeFilterCount={bizFilterCount}
            onResetFilters={() => {
              setBizFilter('ALL');
              setBizSearch('');
              setBizPage(1);
            }}
            sheetTitle="Filter Businesses"
          >
            <ChipFilterStrip<BizFilter>
              ariaLabel="Business verification status"
              options={[
                { key: 'ALL', label: 'All' },
                { key: 'PENDING', label: 'Pending' },
                { key: 'VERIFIED', label: 'Verified' },
                { key: 'REJECTED', label: 'Rejected' },
              ]}
              activeKey={bizFilter}
              onChange={(next) => {
                setBizFilter(next);
                setBizPage(1);
              }}
            />
          </FilterBar>

          <ResponsiveDataView<Business>
            items={businesses}
            getRowKey={(b) => b.id}
            columns={bizColumns}
            isLoading={businessesQuery.isLoading}
            error={
              businessesQuery.isError
                ? businessesQuery.error instanceof Error && businessesQuery.error.message
                  ? businessesQuery.error.message
                  : 'Failed to load businesses. Please retry.'
                : null
            }
            onRetry={() => void businessesQuery.refetch()}
            tableAriaLabel="Businesses verification queue"
            emptyState={{
              icon: 'briefcase',
              title: 'No Businesses Match',
              description: 'Try clearing search filters or changing status.',
            }}
            pagination={
              bizPagination
                ? {
                    page: bizPagination.page,
                    totalPages: bizPagination.totalPages,
                    totalItems: bizPagination.total,
                    onPageChange: setBizPage,
                  }
                : undefined
            }
            renderMobileRow={(biz) => {
              const st = normalizeStatus(biz.verificationStatus);
              return {
                title: biz.businessName,
                subtitle: `${biz.city}${biz.country ? `, ${biz.country}` : ''} · ${String(biz.category || '').toUpperCase()}`,
                meta: `KYC: ${biz.kycState || 'Not submitted'}`,
                status: (
                  <Badge variant={statusBadgeVariant(st)} size="sm">
                    {st}
                  </Badge>
                ),
                actions: (
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        openInspection(biz.id);
                      }}
                    >
                      Inspect
                    </Button>
                    {st !== 'VERIFIED' ? (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => handleApproveBiz(biz.id)}
                      >
                        Approve
                      </Button>
                    ) : null}
                    {st !== 'REJECTED' ? (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setRejectBizId(biz.id)}
                      >
                        Reject
                      </Button>
                    ) : null}
                  </div>
                ),
              };
            }}
          />
        </div>
      ) : null}

      {activeTab === 'MEDIA' ? (
        mediaQuery.isLoading && mediaQueue.length === 0 ? (
          <Skeleton height={180} />
        ) : mediaQuery.isError ? (
          <RetryErrorState
            title="Could not load media moderation queue"
            message={
              mediaQuery.error instanceof Error && mediaQuery.error.message
                ? mediaQuery.error.message
                : 'Failed to load media items. Please retry.'
            }
            onRetry={() => void mediaQuery.refetch()}
          />
        ) : mediaQueue.length === 0 ? (
          <Card variant="outlined" padding="md">
            <EmptyState
              compact
              contained={false}
              icon="image"
              title="Media Queue Clear"
              description="All partner images and videos have been reviewed."
            />
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {mediaQueue.map((item: BusinessMedia) => (
                <Card key={item.id} variant="outlined" padding="sm" className="space-y-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.url}
                    alt={item.altText || 'Moderation target'}
                    className="h-40 w-full rounded-lg object-cover"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <Typography variant="caption" color="textSecondary" className="truncate">
                      {item.mediaType || 'photo'}
                    </Typography>
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={mediaQuery.isFetching||reviewMedia.isPending}
                        onClick={() => handleMediaAction(item, 'REJECTED')}
                      >
                        Reject
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={mediaQuery.isFetching||reviewMedia.isPending}
                        onClick={() => handleMediaAction(item, 'APPROVED')}
                      >
                        Approve
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
            {mediaPagination && mediaPagination.totalPages > 1 ? (
              <div className="flex items-center justify-between pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={mediaPage <= 1}
                  onClick={() => setMediaPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Typography variant="caption" color="textSecondary">
                  Page {mediaPagination.page} of {mediaPagination.totalPages}
                </Typography>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={mediaPage >= mediaPagination.totalPages}
                  onClick={() => setMediaPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </div>
        )
      ) : null}

      {activeTab === 'VENDORS' ? (
        <div className="space-y-3">
          <FilterBar
            searchValue={vendorSearch}
            onSearchChange={(val) => {
              setVendorSearch(val);
              setVendorPage(1);
            }}
            searchPlaceholder="Search vendor email or ID..."
          />

          <ResponsiveDataView<VendorProfile>
            items={vendors}
            getRowKey={(v) => v.id}
            columns={vendorColumns}
            isLoading={vendorsQuery.isLoading}
            error={
              vendorsQuery.isError
                ? vendorsQuery.error instanceof Error && vendorsQuery.error.message
                  ? vendorsQuery.error.message
                  : 'Failed to load vendors. Please retry.'
                : null
            }
            onRetry={() => void vendorsQuery.refetch()}
            tableAriaLabel="Vendor accounts table"
            emptyState={{
              icon: 'users',
              title: 'No Vendors Found',
              description: 'Try adjusting your search query.',
            }}
            pagination={
              vendorPagination
                ? {
                    page: vendorPagination.page,
                    totalPages: vendorPagination.totalPages,
                    totalItems: vendorPagination.total,
                    onPageChange: setVendorPage,
                  }
                : undefined
            }
            renderMobileRow={(v) => {
              const suspended = String(v.status || '').toUpperCase() === 'SUSPENDED';
              return {
                title: v.email || v.id,
                subtitle: `ID: ${v.id}`,
                status: (
                  <Badge variant={suspended ? 'danger' : 'success'} size="sm">
                    {(v.status || 'ACTIVE').toUpperCase()}
                  </Badge>
                ),
                actions: (
                  <Button
                    size="sm"
                    variant={suspended ? 'primary' : 'danger'}
                    onClick={() => handleToggleVendor(v)}
                  >
                    {suspended ? 'Reinstate' : 'Suspend'}
                  </Button>
                ),
              };
            }}
          />
        </div>
      ) : null}

      {/* Lazy Business Inspection Modal */}
      <Modal
        isOpen={Boolean(inspectId)}
        onClose={closeInspection}
        title={detailQuery.data?.businessName || 'Business Inspection'}
        size="lg"
      >
        <div className="space-y-3">
          <ScrollableTabs<InspectSection>
            tabs={[
              { key: 'overview', label: 'Overview' },
              { key: 'services', label: 'Services' },
              { key: 'media', label: 'Media' },
              { key: 'verifications', label: 'KYC Logs' },
            ]}
            activeKey={inspectSection}
            onChange={changeInspection}
          />

          {inspectSection === 'overview' ? (
            detailQuery.isLoading ? (
              <Skeleton height={120} />
            ) : detailQuery.data ? (
              <div className="space-y-2 text-sm">
                <p className="text-text-secondary">
                  <strong>Location:</strong> {detailQuery.data.address || '—'},{' '}
                  {detailQuery.data.city}, {detailQuery.data.country}
                </p>
                <p className="text-text-secondary">
                  <strong>Category:</strong> {detailQuery.data.category} ·{' '}
                  <strong>KYC:</strong> {detailQuery.data.kycState || 'Not submitted'}
                </p>
                <p className="text-text-secondary">
                  <strong>Completeness:</strong> {detailQuery.data.completenessScore ?? 0}%
                </p>
                {detailQuery.data.description ? (
                  <p className="text-text-primary">{detailQuery.data.description}</p>
                ) : null}
              </div>
            ) : (
              <EmptyState
                compact
                contained={false}
                icon="alert-circle"
                title="Details Unavailable"
                description="Could not load business profile."
              />
            )
          ) : sectionQuery.isLoading || detailQuery.isLoading ? (
            <Skeleton height={120} />
          ) : sectionQuery.isError || !sectionQuery.data || detailQuery.data?.id !== inspectId ? (
            <RetryErrorState title="Inspection data unavailable" message="The current listing section could not be verified. Review actions are unavailable." onRetry={() => { void detailQuery.refetch(); void sectionQuery.refetch(); }} />
          ) : sectionQuery.data.data.length === 0 ? (
            <EmptyState
              compact
              contained={false}
              icon="layers"
              title={`No ${inspectSection}`}
              description="Nothing recorded for this section yet."
            />
          ) : (
            <div className="space-y-2">
              {(sectionQuery.data?.data ?? []).map((entry, idx) => {
                const entryDocs = Array.isArray(entry.documents)
                  ? (entry.documents as Array<Record<string, unknown>>)
                  : [];
                return (
                <div
                  key={String(entry.id || idx)}
                  className="space-y-2 rounded-lg border p-2.5 text-xs"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Typography variant="body" weight="semibold" color="textPrimary">
                        {String(
                          entry.serviceName ||
                            entry.title ||
                            entry.name ||
                            entry.mediaType ||
                            entry.verificationType ||
                            entry.status ||
                            `Entry ${idx + 1}`,
                        )}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {String(entry.status || entry.moderationStatus || entry.url || 'Recorded')}
                        {entry.rejectionReason ? ` · ${String(entry.rejectionReason)}` : ''}
                      </Typography>
                    </div>
                    {inspectSection === 'services' && typeof entry.id === 'string' ? (
                      <div className="flex gap-1.5">
                        {String(entry.status || '') !== 'published' ? (
                          <Button
                            size="sm"
                            variant="primary"
                            isLoading={reviewAdminService.isPending}
                            onClick={() => void handleServiceDecision(String(entry.id), 'approve')}
                          >
                            Approve Service
                          </Button>
                        ) : null}
                        {String(entry.status || '') !== 'rejected' ? (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setRejectServiceId(String(entry.id));
                              setRejectServiceReason('');
                            }}
                          >
                            Reject Service
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    {inspectSection === 'verifications' && typeof entry.id === 'string' && inspectId ? (
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 text-xs">
                          <input type="checkbox" checked={Boolean(auditChecks[String(entry.id)]?.documents)}
                            disabled={kycBusy} onChange={event=>setAuditChecks(prev=>({...prev,[String(entry.id)]:{...prev[String(entry.id)],documents:event.target.checked}}))}/>
                          I reviewed the required documents
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                          <input type="checkbox" checked={Boolean(auditChecks[String(entry.id)]?.location)}
                            disabled={kycBusy} onChange={event=>setAuditChecks(prev=>({...prev,[String(entry.id)]:{...prev[String(entry.id)],location:event.target.checked}}))}/>
                          I verified the listing location evidence
                        </label>
                        <div className="flex gap-1.5">
                          <Button size="sm" variant="primary"
                            disabled={kycBusy || !entryDocs.some(doc=>String(doc.status).toLowerCase()==='verified' && validRetainedKycDocument(doc,inspectId)) ||
                              !auditChecks[String(entry.id)]?.documents || !auditChecks[String(entry.id)]?.location}
                            onClick={()=>void reviewKycAudit(String(entry.id),inspectId,'verified')}>
                            Approve Audit
                          </Button>
                          <Button size="sm" variant="danger" disabled={kycBusy} onClick={()=>{setRejectAuditId(String(entry.id));setRejectAuditReason('');}}>Reject Audit</Button>
                        </div>
                        {rejectAuditId===String(entry.id) ? (
                          <div className="space-y-1">
                            <label htmlFor={`audit-reason-${entry.id}`} className="text-xs">Rejection reason</label>
                            <input id={`audit-reason-${entry.id}`} value={rejectAuditReason} onChange={e=>setRejectAuditReason(e.target.value)}
                              className="w-full rounded-md border border-default bg-surface px-2 py-1 text-xs" />
                            <Button size="sm" variant="danger" disabled={kycBusy||!rejectAuditReason.trim()}
                              onClick={()=>void reviewKycAudit(String(entry.id),inspectId,'rejected',rejectAuditReason.trim())}>Confirm Audit Rejection</Button>
                            <Button size="sm" variant="outline" onClick={()=>setRejectAuditId(null)}>Cancel</Button>
                          </div>
                        ):null}
                      </div>
                    ) : null}
                  </div>
                  {inspectSection === 'verifications' && entryDocs.length > 0 ? (
                    <div className="space-y-1.5 border-t pt-2" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
                      {entryDocs.map((doc, dIdx) => {
                        const docId = String(doc.id || dIdx);
                        const docStatus = String(doc.status || 'pending').toLowerCase();
                        const docIdentity = inspectId && privateKycReviewIdentity(doc,inspectId);
                        const docPrivate = Boolean(docIdentity);
                        return (
                          <div key={docId} className="flex flex-wrap items-center justify-between gap-2 rounded bg-surface-muted px-2.5 py-1.5">
                            <div className="min-w-0">
                              <span className="font-semibold text-text-primary">{String(doc.documentType || 'document')}</span>
                              <span className="ml-2 text-text-secondary">({docStatus})</span>
                              {!docPrivate ? <p className="text-[11px] text-error">Private upload provenance unavailable. Re-upload required.</p> : null}
                              {doc.rejectionNote ? (
                                <p className="text-[11px] text-error">Note: {String(doc.rejectionNote)}</p>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {typeof doc.id === 'string' ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={kycBusy || !inspectId || !docPrivate}
                                    onClick={()=>{if(inspectId)void viewKyc(String(entry.id),String(doc.id),inspectId);}}
                                  >
                                    View File
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    disabled={docStatus === 'verified' || kycBusy || !docIdentity || !viewedDocs.includes(docIdentity) || !inspectId || !docPrivate}
                                    onClick={()=>{
                                      if(!inspectId)return;
                                      const businessId=inspectId,verificationId=String(entry.id),documentId=String(doc.id);
                                      showConfirmDialog({title:'Confirm document review?',message:'Confirm that you reviewed the private copy of this exact document and its validity.',confirmLabel:'Record verification',
                                        onConfirm:()=>reviewKycDocument(verificationId,documentId,businessId,'verified')});
                                    }}
                                  >
                                    Verify Doc
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={docStatus === 'rejected' || kycBusy}
                                    onClick={() => {
                                      setRejectDocId(String(doc.id));
                                      setRejectDocNote('Document is blurry or expired.');
                                    }}
                                  >
                                    Reject Doc
                                  </Button>
                                </>
                              ) : null}
                            </div>
                            {rejectDocId === String(doc.id) ? (
                              <div className="mt-1.5 flex w-full flex-wrap items-center gap-2 border-t pt-2" style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}>
                                <input
                                  type="text"
                                  value={rejectDocNote}
                                  onChange={(e) => setRejectDocNote(e.target.value)}
                                  placeholder="Enter document rejection reason..."
                                  className="min-w-[200px] flex-1 rounded-md border border-default bg-surface px-2.5 py-1 text-xs text-primary"
                                />
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={kycBusy || !inspectId || !rejectDocNote.trim()}
                                  onClick={()=>{if(inspectId)void reviewKycDocument(String(entry.id),String(doc.id),inspectId,'rejected',rejectDocNote.trim());}}
                                >
                                  Confirm Reject
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setRejectDocId(null)}>
                                  Cancel
                                </Button>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {/* Reject Service Modal */}
      <Modal
        isOpen={Boolean(rejectServiceId)}
        onClose={() => setRejectServiceId(null)}
        title="Reject Service Offering"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!rejectServiceId) return;
            await handleServiceDecision(
              rejectServiceId,
              'reject',
              rejectServiceReason.trim() || 'Pricing, billing unit, or description needs updates.',
            );
            setRejectServiceId(null);
            setRejectServiceReason('');
          }}
          className="space-y-4"
        >
          <Input
            label="Rejection Reason"
            placeholder="Explain required changes to pricing, photos, or description..."
            value={rejectServiceReason}
            onChangeText={setRejectServiceReason}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectServiceId(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" isLoading={reviewAdminService.isPending}>
              Confirm Reject
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        isOpen={Boolean(rejectBizId)}
        onClose={() => setRejectBizId(null)}
        title="Reject Business Verification"
      >
        <form onSubmit={handleRejectBiz} className="space-y-4">
          <Input
            label="Rejection Reason"
            placeholder="Explain missing documents or address discrepancy..."
            value={rejectReason}
            onChangeText={setRejectReason}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectBizId(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" isLoading={verifyBusiness.isPending}>
              Confirm Reject
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
