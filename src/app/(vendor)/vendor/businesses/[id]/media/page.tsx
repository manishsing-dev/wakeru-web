'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { vendorApi } from '@/api/vendor';
import {
  useReorderVendorMedia,
  useSetMediaCover,
  useUploadBusinessMediaFile,
} from '@/hooks/useLocal';
import { normalizeApiError } from '@/lib/error';
import type { BusinessMedia } from '@/types/api';
import { Card, CardHeader, CardTitle, CardContent } from '@/design-system/components/Card';
import { Button } from '@/design-system/components/Button';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { showConfirmDialog } from '@/stores/dialog.store';
import { Badge } from '@/design-system/components/Badge';
import { Input } from '@/design-system/components/Input';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/hooks/queryKeys';

function extractErrMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { message?: string } } }).response;
    if (resp?.data?.message) return resp.data.message;
  }
  return fallback;
}

export default function BusinessMediaPage() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();
  const queryClient = useQueryClient();

  const [media, setMedia] = useState<BusinessMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [galleryError, setGalleryError] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'cover' | 'logo' | 'video'>('image');
  const [altText, setAltText] = useState('');
  const [isCover, setIsCover] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const setMediaCoverMutation = useSetMediaCover();
  const reorderMediaMutation = useReorderVendorMedia();
  const uploadMediaFileMutation = useUploadBusinessMediaFile();

  const reloadMedia = useCallback(async () => {
    setLoading(true);
    try {
      const res = await vendorApi.getMedia(id);
      const items = res?.data || (Array.isArray(res) ? res : []);
      setMedia(items);
      setGalleryError(false);
    } catch (err) {
      console.error(err);
      setGalleryError(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    vendorApi
      .getMedia(id)
      .then((res) => {
        if (!active) return;
        const items = res?.data || (Array.isArray(res) ? res : []);
        setMedia(items);
        setGalleryError(false);
      })
      .catch((err) => {
        console.error(err);
        if (active) setGalleryError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const handleUploadMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setUrlError(null);

    if (uploadMode === 'file') {
      if (!selectedFile) {
        setError('Please choose an image or MP4 video file (max 10MB).');
        return;
      }
      if (selectedFile.size > 10 * 1024 * 1024) {
        setError('Selected file exceeds the 10MB limit.');
        return;
      }
    } else if (!mediaUrl.trim() || !/^https:\/\/\S+/i.test(mediaUrl.trim())) {
      setUrlError('External media URLs must start with https://.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (uploadMode === 'file' && selectedFile) {
        await uploadMediaFileMutation.mutateAsync({
          businessId: id,
          file: selectedFile,
          mediaType: isCover ? 'cover' : mediaType,
          altText: altText.trim() || undefined,
          isCover,
        });
      } else {
        await vendorApi.uploadMedia(id, {
          url: mediaUrl.trim(),
          mediaType: isCover ? 'cover' : mediaType,
          altText: altText.trim() || undefined,
          isCover,
        });
      }
      setSelectedFile(null);
      setMediaUrl('');
      setAltText('');
      setIsCover(false);
      setMediaType('image');
      setShowAddForm(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.local.vendorSetupChecklist(id) });
      await reloadMedia();
    } catch (err: unknown) {
      console.error(err);
      setError(normalizeApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteMedia = (mediaId: string) => {
    showConfirmDialog({
      title: 'Delete Media Item',
      message: 'Are you sure you want to remove this photo or video from your listing?',
      confirmLabel: 'Delete Media',
      destructive: true,
      onConfirm: async () => {
        try {
          await vendorApi.deleteMedia(mediaId);
          void queryClient.invalidateQueries({ queryKey: queryKeys.local.vendorSetupChecklist(id) });
          await reloadMedia();
        } catch (err: unknown) {
          console.error(err);
          setError(extractErrMessage(err, 'Failed to delete media item.'));
        }
      },
    });
  };

  const handleSetCover = async (mediaId: string) => {
    try {
      await setMediaCoverMutation.mutateAsync({ mediaId, businessId: id });
      await reloadMedia();
    } catch (err: unknown) {
      console.error(err);
      setError(extractErrMessage(err, 'Failed to set cover photo.'));
    }
  };

  const handleMoveMedia = async (index: number, direction: -1 | 1) => {
    if (reorderMediaMutation.isPending) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= media.length) return;
    const reordered = [...media];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setMedia(reordered);
    setError(null);

    const updates = reordered.map((m, idx) => ({ id: m.id, sortOrder: idx }));
    try {
      await reorderMediaMutation.mutateAsync({ businessId: id, updates });
    } catch (err: unknown) {
      console.error(err);
      setError(extractErrMessage(err, 'Failed to reorder media.'));
      await reloadMedia();
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Gallery & Cover"
        title="Media Management"
        subtitle="Upload cover photos, interior shots, and clips. Reorder or pick your primary hero."
        backLabel="Listing overview"
        onBack={() => router.push(`/vendor/businesses/${id}/overview`)}
        actions={
          <Button variant="primary" size="sm" onClick={() => setShowAddForm(!showAddForm)}>
            {showAddForm ? 'Close Form' : '+ Add Photo / Media'}
          </Button>
        }
      />

      <BusinessNavTabs businessId={id} activeTab="media" />

      {error && (
        <div className="p-3 bg-feedback-error text-error rounded-md border border-feedback-error">
          {error}
        </div>
      )}

      {showAddForm && (
        <Card className="border-accent border-2">
          <CardHeader>
            <CardTitle>Add New Photo or Video</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUploadMedia} className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={uploadMode === 'file' ? 'primary' : 'outline'}
                  onClick={() => setUploadMode('file')}
                >
                  Upload File
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={uploadMode === 'url' ? 'primary' : 'outline'}
                  onClick={() => setUploadMode('url')}
                >
                  External HTTPS URL
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {uploadMode === 'file' ? (
                  <div>
                    <label htmlFor="vendor-media-file" className="block text-sm font-medium mb-1">
                      Media File (JPEG, PNG, WEBP, MP4 — Max 10MB) *
                    </label>
                    <input
                      id="vendor-media-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,video/mp4"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="w-full px-3 py-2 border border-default rounded-md bg-surface text-primary text-sm"
                      required
                    />
                  </div>
                ) : (
                  <Input
                    label="Secure Media URL (https://) *"
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => { setMediaUrl(e.target.value); setUrlError(null); }}
                    error={urlError ?? undefined}
                    placeholder="https://images.unsplash.com/photo-..."
                    required
                  />
                )}
                <div>
                  <label className="block text-sm font-medium mb-1">Media Type</label>
                  <select
                    value={mediaType}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'image' || val === 'cover' || val === 'logo' || val === 'video') {
                        setMediaType(val);
                      }
                    }}
                    className="w-full px-3 py-2 border border-default rounded-md bg-surface text-primary"
                  >
                    <option value="image">Standard Photo</option>
                    <option value="cover">Hero Cover Photo</option>
                    <option value="logo">Brand Logo</option>
                    <option value="video">Video</option>
                  </select>
                </div>
                <Input
                  label="Caption / Alt Text"
                  value={altText}
                  onChange={(e) => setAltText(e.target.value)}
                  placeholder="e.g. Luxury Suite with Balcony"
                />
                <div className="flex items-center gap-2 pt-6">
                  <input
                    type="checkbox"
                    id="isCover"
                    checked={isCover}
                    onChange={(e) => setIsCover(e.target.checked)}
                    className="h-4 w-4 rounded border-default"
                  />
                  <label htmlFor="isCover" className="text-sm font-medium">
                    Set as Primary Cover Photo
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setShowAddForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Uploading...' : 'Upload & Submit for Review'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row justify-between items-center">
          <CardTitle>Photos &amp; Videos ({media.length})</CardTitle>
          <p className="text-xs text-secondary">
            New uploads start as PENDING moderation before appearing on your public listing.
          </p>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-secondary">Loading media gallery...</p>
          ) : galleryError && media.length === 0 ? (
            <div className="text-center py-8 text-sm text-secondary">
              Media could not be loaded.
              <Button onClick={() => void reloadMedia()}>Retry gallery</Button>
            </div>
          ) : media.length === 0 ? (
            <div className="text-center py-12 border-2 border-dashed border-default rounded-lg">
              <p className="font-medium text-primary">No photos uploaded yet</p>
              <p className="text-sm text-secondary mb-4">
                Businesses with high-quality photos receive 3x more bookings from travelers.
              </p>
              <Button variant="primary" onClick={() => setShowAddForm(true)}>
                Add Your First Photo
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {media.map((item, idx) => {
                const isItemCover = item.mediaType === 'cover' || item.isCover;
                return (
                  <div
                    key={item.id}
                    className="relative group rounded-xl overflow-hidden border border-default bg-surface-muted flex flex-col"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-surface-muted">
                      <Image
                        src={item.url}
                        alt={item.altText || 'Business photo'}
                        fill
                        unoptimized
                        className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-200"
                      />

                      <div className="absolute top-2 left-2 flex gap-1">
                        <Badge
                          variant={
                            item.moderationStatus === 'APPROVED'
                              ? 'default'
                              : item.moderationStatus === 'REJECTED'
                              ? 'destructive'
                              : 'secondary'
                          }
                        >
                          {item.moderationStatus}
                        </Badge>
                        {isItemCover && (
                          <Badge variant="default" className="bg-warning text-inverse">
                            Cover
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="p-3 space-y-2 bg-surface">
                      <div className="flex items-center justify-between">
                        <div className="truncate pr-2">
                          <p className="text-xs font-medium truncate text-primary">
                            {item.altText || item.mediaType}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={idx === 0 || reorderMediaMutation.isPending}
                            onClick={() => void handleMoveMedia(idx, -1)}
                            className="text-xs px-2 py-1"
                          >
                            Up
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={idx === media.length - 1 || reorderMediaMutation.isPending}
                            onClick={() => void handleMoveMedia(idx, 1)}
                            className="text-xs px-2 py-1"
                          >
                            Down
                          </Button>
                          {!isItemCover && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={reorderMediaMutation.isPending}
                              loading={setMediaCoverMutation.isPending}
                              onClick={() => handleSetCover(item.id)}
                              className="text-xs px-2 py-1"
                            >
                              Set Cover
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={reorderMediaMutation.isPending}
                            onClick={() => handleDeleteMedia(item.id)}
                            className="text-xs px-2 py-1"
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                      {item.moderationStatus === 'REJECTED' && item.rejectionReason ? (
                        <p className="text-xs text-error">
                          Rejected: {item.rejectionReason}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
