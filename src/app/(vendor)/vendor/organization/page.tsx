'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { localVendorApi } from '@/api/vendor';
import {
  useUpdateVendorOrganization,
  useVendorOrganization,
} from '@/hooks/useLocal';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Typography } from '@/design-system/components/Typography';

interface OrgModel {
  displayName?: string;
  legalName?: string;
  slug?: string;
  bio?: string;
  logoUrl?: string;
  legalStatus?: string;
  yearsActive?: number;
}

function OrganizationFormInner({
  org,
  saving,
  onSave,
}: {
  org: OrgModel | null | undefined;
  saving: boolean;
  onSave: (payload: Record<string, unknown>) => Promise<boolean>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(org?.displayName || '');
  const [legalName, setLegalName] = useState(org?.legalName || '');
  const [slug, setSlug] = useState(org?.slug || '');
  const [bio, setBio] = useState(org?.bio || '');
  const [logoUrl, setLogoUrl] = useState(org?.logoUrl || '');
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [yearsActive, setYearsActive] = useState(String(org?.yearsActive ?? 1));
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSelectLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPendingLogoFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    showToast.info('Logo Selected', 'Click Save Organization Profile to publish your brand mark.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() && !legalName.trim()) {
      showToast.warning('Name Required', 'Provide an operator display or legal name.');
      return;
    }

    let resolvedLogoUrl = logoUrl.trim() || undefined;
    if (pendingLogoFile) {
      try {
        setUploadingLogo(true);
        const uploadRes = await localVendorApi.uploadOrganizationLogo(pendingLogoFile);
        if (uploadRes.data?.logoUrl) {
          resolvedLogoUrl = uploadRes.data.logoUrl;
          setLogoUrl(uploadRes.data.logoUrl);
          setPendingLogoFile(null);
          if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
            setPreviewUrl(null);
          }
        }
      } catch (err: unknown) {
        showToast.error(
          'Upload Failed',
          err instanceof Error ? err.message : 'Unable to upload organization logo.',
        );
        return;
      } finally {
        setUploadingLogo(false);
      }
    }

    await onSave({
      displayName: displayName.trim(),
      legalName: legalName.trim() || undefined,
      slug: slug.trim() || undefined,
      bio: bio.trim() || undefined,
      logoUrl: resolvedLogoUrl,
      yearsActive: Math.max(1, Number.parseInt(yearsActive || '1', 10) || 1),
    });
  };

  const displayedLogo = previewUrl || logoUrl;

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {displayedLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={displayedLogo}
            alt={displayName || 'Brand'}
            className="h-12 w-12 rounded-xl object-cover"
          />
        ) : (
          <span
            className="flex h-12 w-12 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'var(--token-semantic-colors-accent-soft)',
              color: 'var(--token-semantic-colors-accent)',
            }}
          >
            <AppIcon name="briefcase" size={20} />
          </span>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleSelectLogo}
            disabled={uploadingLogo || saving}
            className="hidden"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            isLoading={uploadingLogo}
            disabled={saving}
            onClick={() => fileRef.current?.click()}
            leftIcon={<AppIcon name="upload" size={14} />}
          >
            Upload Brand Mark
          </Button>
          {pendingLogoFile ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={uploadingLogo || saving}
              onClick={() => {
                setPendingLogoFile(null);
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                setPreviewUrl(null);
                if (fileRef.current) fileRef.current.value = '';
              }}
            >
              Discard Selected Logo
            </Button>
          ) : null}
          <Typography variant="caption" color="textSecondary">
            {pendingLogoFile
              ? 'Preview only — saved when you click Save Organization Profile.'
              : 'Shown on portfolio and booking cards.'}
          </Typography>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input
          label="Brand Display Name"
          placeholder="e.g. Coastal Retreats Hospitality"
          value={displayName}
          onChangeText={setDisplayName}
        />
        <Input
          label="Legal Entity Name"
          placeholder="Registered Pvt Ltd / LLC"
          value={legalName}
          onChangeText={setLegalName}
        />
        <Input
          label="Portfolio URL Slug"
          placeholder="coastal-retreats"
          value={slug}
          onChangeText={setSlug}
        />
        <Input
          label="Years Active"
          type="number"
          min="1"
          value={yearsActive}
          onChangeText={setYearsActive}
        />
      </div>

      <div className="space-y-1">
        <label className="block text-xs font-semibold text-text-secondary">
          Operator Story / Bio
        </label>
        <textarea
          rows={4}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          className="w-full rounded-xl border p-3 text-sm"
          style={{
            borderColor: 'var(--token-semantic-colors-border)',
            backgroundColor: 'var(--token-semantic-colors-surface)',
            color: 'var(--token-semantic-colors-text-primary)',
          }}
        />
      </div>

      <div className="flex justify-end">
        <Button type="submit" variant="primary" size="sm" isLoading={saving}>
          Save Organization Profile
        </Button>
      </div>
    </form>
  );
}

export default function VendorOrganizationPage() {
  const router = useRouter();
  const { data: org, isLoading, isError, isFetching, error, refetch } = useVendorOrganization();
  const updateOrg = useUpdateVendorOrganization();

  if (isLoading && !org) {
    return (
      <div className="space-y-4">
        <Skeleton height={48} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <PageHeader
          eyebrow="Brand Identity"
          title="Operator Organization"
          subtitle="Manage parent hospitality brand details and public discovery portfolio."
        />
        <RetryErrorState
          title="Could not load organization profile"
          message={
            error instanceof Error && error.message
              ? error.message
              : 'Unable to fetch your organization record. Editing is disabled until current data loads.'
          }
          isRetrying={isFetching}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const orgModel = org as OrgModel | null | undefined;
  const isNewProfile = orgModel === null;
  const verified =
    orgModel?.legalStatus === 'VERIFIED' || orgModel?.legalStatus === 'APPROVED';

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        eyebrow="Brand Identity"
        title="Operator Organization"
        subtitle="Manage parent hospitality brand details and public discovery portfolio."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={isNewProfile ? 'neutral' : verified ? 'success' : 'warning'} size="sm">
              {isNewProfile ? 'NEW PROFILE' : orgModel?.legalStatus || 'PENDING'}
            </Badge>
            {orgModel?.slug ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push(`/discover/org/${orgModel.slug}`)}
              >
                Public Portfolio
              </Button>
            ) : null}
          </div>
        }
      />

      <Card variant="outlined" padding="md">
        <OrganizationFormInner
          key={orgModel?.slug || orgModel?.displayName || 'org'}
          org={orgModel}
          saving={updateOrg.isPending}
          onSave={async (payload) => {
            try {
              await updateOrg.mutateAsync(payload);
              showToast.success('Saved', 'Organization profile synced.');
              void refetch();
              return true;
            } catch (err: unknown) {
              showToast.error(
                'Update Failed',
                err instanceof Error ? err.message : 'Unable to save organization.',
              );
              return false;
            }
          }}
        />
      </Card>
    </div>
  );
}
