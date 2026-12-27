'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { localVendorApi } from '@/api/vendor';
import { type RegionCode } from '@/api/client';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { sameClaimScope } from '@/lib/settlementClaimNotifications';
import { privateKycReviewIdentity, validPrivateKycUpload, validRetainedKycDocument, verifiedPrivateKycUrl } from '@/lib/privateKycProof';
import {
  useBusinessVerification,
  useUpdateVendorBusiness,
  useRequestBusinessVerification,
  useUploadKycDocumentFile,
  useVendorBusinessDetail,
} from '@/hooks/useLocal';
import { normalizeApiError } from '@/lib/error';
import { showToast } from '@/stores/toast.store';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Card, CardContent, CardHeader, CardTitle } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { Badge } from '@/design-system/components/Badge';
import { Input } from '@/design-system/components/Input';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';

interface RequiredDocItem {
  key: string;
  label: string;
  hint: string;
  isRequired: boolean;
}

interface ExistingVerificationDoc {
  id: string;
  documentType: string;
  verificationId?: string;
  updatedAt?: string;
  documentUrl: string;
  status: string;
  rejectionNote?: string | null;
  issuedAt?: string | null;
  expiresAt?: string | null;
  metadataJson?: Record<string, unknown>;
  privateUploadProvenance?: 'verified_private_receipt' | 'review_required';
}

interface PendingDocUpload {
  documentType: string;
  documentUrl: string;
  issuedAt?: string;
  expiresAt?: string;
  metadataJson?: Record<string, unknown>;
  fileName?: string;
  uploadReceipt: string;
}

function docStatusVariant(status: string) {
  const s = status.toLowerCase();
  if (s === 'verified') return 'success' as const;
  if (s === 'rejected' || s === 'expired') return 'danger' as const;
  return 'warning' as const;
}

export default function BusinessVerificationPage() {
  const params = useParams();
  const id = params.id as string;
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  if (!isAuthenticated || user?._id !== scope.userId || region !== scope.region) {
    return <Card padding="md" role="status">Checking vendor account and region…</Card>;
  }
  return <VerificationWorkspace key={JSON.stringify([id, scope.userId, scope.region])} id={id} scope={scope} region={region} />;
}

function VerificationWorkspace({id,scope,region}: {id:string;scope:QueryScope;region:RegionCode}) {
  const router = useRouter();
  const active = useRef(true);
  const proof = useRef<ExistingVerificationDoc[] | null>(null);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const sameWorkspace = () => active.current && sameClaimScope(scope, getActiveQueryScope());

  const { data: business } = useVendorBusinessDetail(id);
  const {
    data: verificationRaw,
    isLoading,
    isError: verificationError,
    isFetching: verificationFetching,
    refetch,
  } = useBusinessVerification(id);
  const updateListing = useUpdateVendorBusiness();
  const uploadDocMutation = useUploadKycDocumentFile();
  const submitVerificationMutation = useRequestBusinessVerification();

  const [stagedDocs, setStagedDocs] = useState<Record<string, PendingDocUpload>>({});
  const [expiryDates, setExpiryDates] = useState<Record<string, string>>({});
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const verificationData = (verificationRaw || {}) as {
    status?: string;
    kycState?: string | null;
    rejectionReason?: string | null;
    requiredDocuments?: RequiredDocItem[];
    listingLaunch?: {
      paymentMode: 'DIRECT' | 'WAKERU_COLLECTED' | null;
      requiresPayoutVerification: boolean | null;
      blocker: string | null;
    };
    verificationRecord?: {
      id?: string;
      status?: string;
      rejectionReason?: string | null;
      documents?: ExistingVerificationDoc[];
      history?: Array<{
        id: string;
        fromStatus: string;
        toStatus: string;
        changedBy: string;
        reason?: string | null;
        createdAt: string;
      }>;
    } | null;
  };

  const launch = verificationData.listingLaunch;
  const requiredDocs = useMemo(() => verificationData.requiredDocuments ?? [], [verificationData.requiredDocuments]);
  const launchBlocker = launch ? launch.blocker : 'Launch requirements are unavailable. Retry before submitting.';
  const savePaymentMode = async (mode: 'DIRECT' | 'WAKERU_COLLECTED') => {
    if (!verificationRaw || verificationFetching || !sameWorkspace()) return;
    setFormError(null);
    try {
      await updateListing.mutateAsync({ id, data: { listingPaymentMode: mode }, reviewScope: {scope,region} });
      if (sameWorkspace()) await refetch();
    } catch (error) {
      setFormError(normalizeApiError(error).message);
    }
  };

  const existingDocs = useMemo(
    () => verificationData.verificationRecord?.documents ?? [],
    [verificationData.verificationRecord?.documents],
  );
  const historyList = verificationData.verificationRecord?.history ?? [];
  useEffect(() => {
    proof.current = verificationRaw && !verificationFetching ? existingDocs : null;
    return () => { proof.current = null; };
  }, [verificationRaw, verificationFetching, existingDocs]);

  const verifStatus = String(
    verificationData.status || business?.verificationStatus || 'pending',
  ).toLowerCase();
  const kycState = String(verificationData.kycState || business?.kycState || '').toUpperCase();
  const isVerified = verifStatus === 'verified' || kycState === 'APPROVED_LIVE';
  const isUnderReview = verifStatus === 'under_review' || kycState === 'UNDER_REVIEW';
  const isRejected = verifStatus === 'rejected' || kycState === 'REJECTED';
  const rejectionReason =
    verificationData.rejectionReason ||
    verificationData.verificationRecord?.rejectionReason ||
    business?.rejectionReason;

  const latestExistingByType = useMemo(() => {
    const map = new Map<string, ExistingVerificationDoc>();
    for (const doc of existingDocs) {
      const k = String(doc.documentType || '').toLowerCase();
      if (!map.has(k)) {
        map.set(k, doc);
      }
    }
    return map;
  }, [existingDocs]);

  const missingDocKeys = useMemo(() => {
    const now = new Date();
    return requiredDocs
      .filter((reqDoc) => {
        if (stagedDocs[reqDoc.key]) return false;
        const existing = latestExistingByType.get(reqDoc.key);
        if (!existing || !validRetainedKycDocument(existing,id)) return true;
        const st = String(existing.status || '').toLowerCase();
        if (st !== 'pending' && st !== 'verified') return true;
        if (existing.expiresAt && new Date(existing.expiresAt) <= now) return true;
        return false;
      })
      .map((d) => d.key);
  }, [requiredDocs, stagedDocs, latestExistingByType,id]);

  const handleFileSelected = async (docKey: string, file: File | null) => {
    if (!file || !verificationRaw || verificationFetching || !sameWorkspace() || uploadingKey || submitVerificationMutation.isPending ||
        !requiredDocs.some(doc => doc.key === docKey)) return;
    setFormError(null);

    if (!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type)) {
      setFormError('Choose a PDF, JPEG, PNG, or WEBP document.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFormError('Document exceeds 10MB limit. Please upload a smaller PDF or image.');
      return;
    }

    const expiryRaw = expiryDates[docKey]?.trim();
    let expiresIso: string | undefined;
    if (expiryRaw) {
      const exp = new Date(`${expiryRaw}T23:59:59Z`);
      if (Number.isNaN(exp.getTime()) || exp <= new Date()) {
        setFormError('Expiry date must be in the future.');
        return;
      }
      expiresIso = exp.toISOString();
    }

    setUploadingKey(docKey);
    try {
      const res = await uploadDocMutation.mutateAsync({
        businessId: id,
        file,
        documentType: docKey,
        expiresAt: expiresIso,
      });
      if (!sameWorkspace()) return;
      const payload = res.data;
      if (!validPrivateKycUpload(res,id,docKey) || !payload.uploadReceipt || payload.expiresAt !== expiresIso) {
        throw Error('The upload did not return a verified receipt for this document. Upload again before submitting.');
      }
      setStagedDocs((prev) => ({
        ...prev,
        [docKey]: {
          documentType: payload.documentType,
          documentUrl: payload.documentUrl,
          issuedAt: payload.issuedAt,
          expiresAt: payload.expiresAt || expiresIso,
          metadataJson: payload.metadataJson,
          fileName: file.name,
          uploadReceipt: payload.uploadReceipt!,
        },
      }));
      showToast.success('Document Staged', 'Private upload receipt verified.');
    } catch (err) {
      if (!sameWorkspace()) return;
      const normalized = normalizeApiError(err);
      setFormError(normalized.message);
      showToast.error('Upload Failed', normalized.message);
    } finally {
      if (sameWorkspace()) { setUploadingKey(null); uploadDocMutation.reset(); }
    }
  };

  const handleOpenSignedDoc = async (documentId: string) => {
    const requestedDoc = proof.current?.find(doc => doc.id === documentId);
    const requestedIdentity = requestedDoc && privateKycReviewIdentity(requestedDoc,id);
    if (!sameWorkspace() || openingDocId || !requestedIdentity) return;
    setOpeningDocId(documentId);
    try {
      const res = await localVendorApi.getKycDocumentSignedUrl(id, documentId, { regionCode: region });
      if (!sameWorkspace()) return;
      const doc = proof.current?.find(item => item.id === documentId);
      if (!doc || privateKycReviewIdentity(doc,id) !== requestedIdentity) throw Error('The document changed. Refresh verification before viewing.');
      const url = verifiedPrivateKycUrl(res, doc, id, window.location.origin);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      if (sameWorkspace()) setFormError('A current private access link could not be verified. Re-upload or contact support if the document uses legacy storage.');
    } finally {
      if (sameWorkspace()) setOpeningDocId(null);
    }
  };

  const handleSubmitKyc = async () => {
    setFormError(null);
    if (launchBlocker || updateListing.isPending || isUnderReview || verificationFetching || !verificationRaw ||
        !sameWorkspace() || uploadDocMutation.isPending || submitVerificationMutation.isPending) return;
    const docsPayload = Object.values(stagedDocs).map((d) => ({
      documentType: d.documentType,
      documentUrl: d.documentUrl,
      ...(d.issuedAt ? { issuedAt: d.issuedAt } : {}),
      ...(d.expiresAt ? { expiresAt: d.expiresAt } : {}),
      ...(d.metadataJson ? { metadataJson: d.metadataJson } : {}),
    }));

    if (missingDocKeys.length > 0) {
      const labels = requiredDocs
        .filter((r) => missingDocKeys.includes(r.key))
        .map((r) => r.label)
        .join(', ');
      const msg = `Upload all required KYC documents before submitting: ${labels}`;
      setFormError(msg);
      showToast.warning('Incomplete KYC Checklist', msg);
      return;
    }

    try {
      await submitVerificationMutation.mutateAsync({
        businessId: id,
        documents: docsPayload,
        enforceRequiredDocs: true,
      });
      if (!sameWorkspace()) return;
      setStagedDocs({});
      showToast.success('Submitted for Review', 'Mandatory KYC documents sent to compliance team.');
      void refetch();
    } catch (err) {
      if (!sameWorkspace()) return;
      const normalized = normalizeApiError(err);
      setFormError(normalized.message);
      showToast.error('Submission could not be confirmed', normalized.message);
      void refetch();
    } finally {
      submitVerificationMutation.reset();
    }
  };

  if (isLoading && !verificationRaw) {
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        <Skeleton height={48} />
        <Skeleton height={160} />
      </div>
    );
  }

  if (!verificationRaw || verificationError) {
    return <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader title="KYC & Verification Documents" backLabel="Details" onBack={() => router.push(`/vendor/businesses/${id}`)} />
      <BusinessNavTabs businessId={id} activeTab="verification" />
      <RetryErrorState title="Could not load verification documents" message="Current listing verification information could not be verified. Document actions are unavailable." isRetrying={verificationFetching} onRetry={() => void refetch()} />
    </div>;
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow={business?.category ? String(business.category).toUpperCase() : 'KYB / KYC'}
        title="KYC & Verification Documents"
        subtitle="Upload private verification files matching your category requirements. Stored privately using signed access links."
        backLabel="Details"
        onBack={() => router.push(`/vendor/businesses/${id}`)}
      />

      <BusinessNavTabs businessId={id} activeTab="verification" />

      <Card variant="soft" padding="md">
        <Card variant="outlined" padding="md">
        <label htmlFor="listing-payment-mode" className="block text-sm font-semibold">Listing payment mode</label>
        <select
          id="listing-payment-mode"
          className="mt-2 rounded-control border border-default bg-surface px-3 py-2"
          value={launch?.paymentMode ?? ''}
          disabled={!launch || updateListing.isPending || isUnderReview || isVerified}
          onChange={event => {
            if (event.target.value === 'DIRECT' || event.target.value === 'WAKERU_COLLECTED') {
              void savePaymentMode(event.target.value);
            }
          }}
        >
          <option value="" disabled>Select payment mode</option>
          <option value="DIRECT">Pay at host or request a quote</option>
          <option value="WAKERU_COLLECTED">Wakeru collects payments</option>
        </select>
        <p className="mt-2 text-sm text-secondary">
          {launchBlocker ?? (launch?.requiresPayoutVerification
            ? 'Wakeru-collected listings require verified payout details.'
            : 'Payout verification is optional for this listing. Identity and business checks still apply.')}
        </p>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-primary">
              {isVerified
                ? 'Verified Partner Listing'
                : isUnderReview
                  ? 'Verification Under Review (24h SLA)'
                  : isRejected
                    ? 'Action Required: Updates Requested'
                    : 'Not Submitted Yet'}
            </h2>
            <p className="text-xs text-secondary">
              {isVerified
                ? 'All compliance checks passed and your business is live in traveler discovery.'
                : isUnderReview
                  ? 'Our verification team is reviewing your documents and business details.'
                  : isRejected
                    ? rejectionReason || 'Replace any flagged documents below and resubmit for verification.'
                    : 'Upload every required document below, then click Submit for Verification.'}
            </p>
          </div>
          <Badge variant={isVerified ? 'success' : isRejected ? 'danger' : 'warning'} size="sm">
            {verifStatus.toUpperCase()}
          </Badge>
        </div>
      </Card>

      {formError ? (
        <div role="alert" className="rounded-xl border border-feedback-error-border bg-feedback-error-background p-3 text-sm text-feedback-error-text">
          {formError}
        </div>
      ) : null}

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-primary">
              Mandatory Document Checklist ({requiredDocs.length - missingDocKeys.length} / {requiredDocs.length} ready)
            </h3>

        {requiredDocs.map((reqDoc) => {
          const existing = latestExistingByType.get(reqDoc.key);
          const staged = stagedDocs[reqDoc.key];
          const existingPrivate = Boolean(existing && validRetainedKycDocument(existing,id));
          const existingRejected =
            existing &&
            ['rejected', 'expired'].includes(String(existing.status || '').toLowerCase());

          return (
            <Card key={reqDoc.key} variant="outlined" padding="md" className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-primary">
                    {reqDoc.label} <span className="text-error">*</span>
                  </h4>
                  <p className="text-xs text-secondary">{reqDoc.hint}</p>
                </div>
                {staged ? (
                  <Badge variant="success" size="sm">
                    Staged: {staged.fileName || 'Uploaded'}
                  </Badge>
                ) : existing && !existingPrivate ? (
                  <Badge variant="danger" size="sm">Re-upload required</Badge>
                ) : existing ? (
                  <Badge variant={docStatusVariant(existing.status)} size="sm">
                    {existing.status.toUpperCase()}
                  </Badge>
                ) : (
                  <Badge variant="neutral" size="sm">
                    MISSING
                  </Badge>
                )}
              </div>

              {existing && !existingPrivate && !staged ? (
                <p className="text-xs text-error">The previous document has no verified private upload provenance. Upload a new private copy before resubmitting.</p>
              ) : null}
              {existingRejected && existing?.rejectionNote ? (
                <div className="rounded-lg border border-feedback-error-border bg-feedback-error-background px-3 py-2 text-xs text-feedback-error-text">
                  Reviewer Note: {existing.rejectionNote}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
                <div>
                  <label
                    htmlFor={`kyc-file-${reqDoc.key}`}
                    className="mb-1 block text-xs font-medium text-secondary"
                  >
                    Upload PDF / JPG / PNG / WEBP (Max 10MB)
                  </label>
                  <input
                    id={`kyc-file-${reqDoc.key}`}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    disabled={Boolean(uploadingKey) || submitVerificationMutation.isPending || isUnderReview}
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      void handleFileSelected(reqDoc.key, f);
                    }}
                    className="block w-full rounded-lg border border-default bg-surface px-3 py-1.5 text-xs text-primary"
                  />
                </div>

                <Input
                  label="Expiry Date (if applicable)"
                  type="date"
                  value={expiryDates[reqDoc.key] || ''}
                  onChange={(e) =>
                    setExpiryDates((prev) => ({ ...prev, [reqDoc.key]: e.target.value }))
                  }
                />

                {existing?.id ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    isLoading={openingDocId === existing.id}
                    disabled={Boolean(openingDocId) || verificationFetching || !existingPrivate}
                    onClick={() => void handleOpenSignedDoc(existing.id)}
                  >
                    View Secure Copy
                  </Button>
                ) : null}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-secondary">
          {missingDocKeys.length > 0
            ? `Remaining required document(s): ${missingDocKeys.join(', ')}`
            : 'All required documents are ready to submit.'}
        </p>
        <Button
          variant="primary"
          isLoading={submitVerificationMutation.isPending}
          disabled={Boolean(launchBlocker) || updateListing.isPending || missingDocKeys.length > 0 || uploadingKey !== null || isUnderReview || verificationFetching}
          onClick={() => void handleSubmitKyc()}
        >
          {isRejected ? 'Resubmit Verification' : 'Submit for Verification'}
        </Button>
      </div>

      {historyList.length > 0 ? (
        <Card variant="outlined" padding="none">
          <CardHeader>
            <CardTitle>Verification Review History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {historyList.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-default p-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold text-primary">
                    {item.fromStatus} &rarr; {item.toStatus}
                  </span>
                  {item.reason ? <p className="mt-0.5 text-secondary">{item.reason}</p> : null}
                </div>
                <span className="text-tertiary">
                  {new Date(item.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
