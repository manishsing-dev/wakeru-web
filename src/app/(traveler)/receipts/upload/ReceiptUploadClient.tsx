'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope } from '@/lib/queryScope';
import { useMyTrips } from '@/hooks/useTrips';
import { useUploadReceipt } from '@/hooks/useReceipts';
import { showToast } from '@/stores/toast.store';
import type { ITrip } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Typography } from '@/design-system/components/Typography';

const ACCEPTED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
]);
const MAX_SIZE_BYTES = 10 * 1024 * 1024;
export function ReceiptUploadClient({ initialTripId }: { initialTripId?: string }) {
  const {user, isInitialized} = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  if (!isInitialized || !user?._id || user._id !== scope.userId) return <p>Sign in to upload a receipt.</p>;
  return <ReceiptUploadForm key={JSON.stringify([scope.userId, scope.region, region, initialTripId])} initialTripId={initialTripId} />;
}

function ReceiptUploadForm({ initialTripId }: { initialTripId?: string }) {
  const router = useRouter();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const { data: tripsPages, isError: tripsError, isPlaceholderData: tripsPlaceholder } = useMyTrips();
  const trips = useMemo<ITrip[]>(
    () => tripsError || tripsPlaceholder ? [] : tripsPages?.pages.flatMap((p) => p?.trips || []) ?? [],
    [tripsPages, tripsError, tripsPlaceholder],
  );

  const [selectedTripId, setSelectedTripId] = useState<string>(initialTripId || '');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [validationError, setValidationError] = useState<string>('');

  const { mutate: uploadReceipt, isPending: isUploading } = useUploadReceipt();

  const handleSelectedFile = (file: File | undefined) => {
    if (!file) return;
    setValidationError('');

    if (!ACCEPTED_TYPES.has(file.type)) {
      setValidationError('Unsupported file format. Choose JPG, PNG, WebP, or HEIC.');
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      setValidationError('File exceeds 10 MB maximum size limit.');
      return;
    }

    setSelectedFile(file);
    if (file.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl('');
    }
  };

  const handleUploadAndProceed = async () => {
    if (!selectedFile) {
      showToast.warning('No Receipt Selected', 'Please capture or select a receipt file first.');
      return;
    }

    const scope = getActiveQueryScope();
    const current = () => {
      const now = getActiveQueryScope();
      return mounted.current && scope.userId !== 'anon' && now.userId === scope.userId && now.region === scope.region;
    };
    if (!current()) return;
    uploadReceipt(
      { fileOrUri: selectedFile, tripId: selectedTripId || undefined },
      {
        onSuccess: (res) => {
          if (!current()) return;
          const receiptId = res?.receipt?.receiptId;
          if (!receiptId) {
            setValidationError('Upload was not confirmed with a receipt ID. Open your receipts and retry only after checking.');
            return;
          }
          const params = new URLSearchParams();
          if (receiptId) params.set('receiptId', receiptId);
          if (selectedTripId) params.set('tripId', selectedTripId);
          router.push(`/receipts/confirm?${params.toString()}`);
        },
        onError: (err: unknown) => {
          if (!current()) return;
          const message =
            err instanceof Error ? err.message : 'Receipt upload failed. Please try again.';
          setValidationError(message);
          showToast.error('Upload Failed', message);
        },
      },
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.back()}
            leftIcon={<AppIcon name="x" size={18} />}
          >
            Close
          </Button>
          <div>
            <Typography variant="h1" weight="bold" color="textPrimary">
              Upload Receipt
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Extract merchant totals, taxes, and line items into an expense draft.
            </Typography>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            router.push(
              selectedTripId
                ? `/receipts?tripId=${encodeURIComponent(selectedTripId)}`
                : '/receipts',
            )
          }
          leftIcon={<AppIcon name="receipt" size={16} />}
        >
          My Receipts
        </Button>
      </div>

      {/* Hidden inputs for gallery & mobile camera */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        className="hidden"
        onChange={(e) => handleSelectedFile(e.target.files?.[0])}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleSelectedFile(e.target.files?.[0])}
      />

      {/* Preview / Dropzone Card */}
      <GlassCard variant="prominent" padding="lg">
        {selectedFile ? (
          <div className="space-y-4 text-center">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt="Selected receipt preview"
                className="mx-auto max-h-80 rounded-xl object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 py-8">
                <AppIcon name="file-text" size={44} color="var(--token-semantic-colors-accent)" />
                <Typography variant="body" weight="semibold" color="textPrimary">
                  {selectedFile.name}
                </Typography>
                <Badge variant="info" size="sm">
                  {(selectedFile.size / 1024).toFixed(0)} KB
                </Badge>
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => cameraInputRef.current?.click()}
                leftIcon={<AppIcon name="camera" size={16} />}
              >
                Retake Photo
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                leftIcon={<AppIcon name="image" size={16} />}
              >
                Choose Different File
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center space-y-4 py-8 text-center">
            <span
              className="flex h-16 w-16 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: 'var(--token-semantic-colors-accent-soft)',
                color: 'var(--token-semantic-colors-accent)',
              }}
            >
              <AppIcon name="file-text" size={32} />
            </span>

            <div className="space-y-1">
              <Typography variant="h3" weight="bold" color="textPrimary">
                Capture or Select Receipt
              </Typography>
              <Typography variant="body" color="textSecondary">
                Supports JPG, PNG, WebP, or HEIC up to 10 MB.
              </Typography>
            </div>

            <div className="flex flex-wrap justify-center gap-3">
              <Button
                variant="primary"
                onClick={() => cameraInputRef.current?.click()}
                leftIcon={<AppIcon name="camera" size={16} />}
              >
                Take Photo
              </Button>
              <Button
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                leftIcon={<AppIcon name="image" size={16} />}
              >
                Choose File
              </Button>
            </div>
          </div>
        )}
      </GlassCard>

      {validationError && (
        <Card variant="outlined" padding="sm">
          <p
            className="text-xs font-medium"
            style={{ color: 'var(--token-semantic-colors-negative)' }}
          >
            {validationError}
          </p>
        </Card>
      )}

      {/* Optional Trip Selection */}
      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="flex items-center gap-2">
          <AppIcon name="briefcase" size={16} color="var(--token-semantic-colors-accent)" />
          <Typography variant="caption" weight="semibold" color="textSecondary">
            Link to Trip (Optional)
          </Typography>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedTripId('')}
            className="rounded-full border px-3 py-1.5 text-xs font-medium"
            style={{
              borderColor: !selectedTripId
                ? 'var(--token-semantic-colors-accent)'
                : 'var(--token-semantic-colors-border)',
              backgroundColor: !selectedTripId
                ? 'var(--token-semantic-colors-accent)'
                : 'var(--token-semantic-colors-surface)',
              color: !selectedTripId
                ? 'var(--token-semantic-colors-accent-on)'
                : 'var(--token-semantic-colors-text-secondary)',
            }}
          >
            No Trip Selected
          </button>

          {trips.map((trip) => {
            const active = selectedTripId === trip._id;
            return (
              <button
                key={trip._id}
                type="button"
                onClick={() => setSelectedTripId(trip._id)}
                className="rounded-full border px-3 py-1.5 text-xs font-medium"
                style={{
                  borderColor: active
                    ? 'var(--token-semantic-colors-accent)'
                    : 'var(--token-semantic-colors-border)',
                  backgroundColor: active
                    ? 'var(--token-semantic-colors-accent)'
                    : 'var(--token-semantic-colors-surface)',
                  color: active
                    ? 'var(--token-semantic-colors-accent-on)'
                    : 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                {trip.title}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="ghost"
          onClick={() =>
            router.push(
              selectedTripId
                ? `/receipts/confirm?tripId=${encodeURIComponent(selectedTripId)}`
                : '/receipts/confirm',
            )
          }
        >
          Enter Manually Instead
        </Button>

        <Button
          variant="primary"
          disabled={!selectedFile}
          isLoading={isUploading}
          onClick={() => void handleUploadAndProceed()}
          leftIcon={<AppIcon name="upload" size={16} />}
        >
          Upload & Extract Receipt
        </Button>
      </div>
    </div>
  );
}
