'use client';

import React, { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { usePublishTripBlueprint } from '@/hooks/useCommunity';
import { normalizeApiError } from '@/lib/error';
import { copyToClipboard, shareContent } from '@/lib/share';
import { showToast } from '@/stores/toast.store';
import type {
  BlueprintVisibility,
  CommunityBlueprint,
} from '@/types/community.types';
import type { ITrip } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { SegmentedTabs } from '@/design-system/components/SegmentedControl';
import { Typography } from '@/design-system/components/Typography';

const SUGGESTED_TAGS = [
  'weekend',
  'coastal',
  'foodie',
  'budget-friendly',
  'mountain',
  'verified-stays',
  'backpacking',
  'family',
] as const;

export interface PublishBlueprintModalProps {
  isOpen: boolean;
  onClose: () => void;
  trip: ITrip;
}

function getInitialTips(trip: ITrip): Record<string, string> {
  const initialTips: Record<string, string> = {};
  for (const stop of trip.stops ?? []) {
    const stopKey = String(stop._id || stop.id || stop.name || '');
    if (stopKey && stop.notes) {
      initialTips[stopKey] = stop.notes;
    }
  }
  return initialTips;
}

export function PublishBlueprintModal({
  isOpen,
  onClose,
  trip,
}: PublishBlueprintModalProps) {
  const [publishedBlueprint, setPublishedBlueprint] =
    useState<CommunityBlueprint | null>(null);

  const handleClose = () => {
    setPublishedBlueprint(null);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={publishedBlueprint ? 'Blueprint Ready to Share' : 'Share Trip Plan'}
      description={
        publishedBlueprint
          ? 'Friends can preview and clone this itinerary into their own trip.'
          : 'Turn this trip into a sanitized, cloneable template.'
      }
      size="lg"
    >
      {isOpen ? (
        <PublishBlueprintContent
          trip={trip}
          onClose={handleClose}
          publishedBlueprint={publishedBlueprint}
          onPublished={setPublishedBlueprint}
        />
      ) : null}
    </Modal>
  );
}

function PublishBlueprintContent({
  trip,
  onClose,
  publishedBlueprint,
  onPublished,
}: {
  trip: ITrip;
  onClose: () => void;
  publishedBlueprint: CommunityBlueprint | null;
  onPublished: (bp: CommunityBlueprint | null) => void;
}) {
  const router = useRouter();
  const tripId = trip._id || trip.id || '';
  const summaryId = useId();
  const publishMutation = usePublishTripBlueprint(tripId);

  const [title, setTitle] = useState(trip.title || '');
  const [summary, setSummary] = useState(
    trip.description || `Curated itinerary for ${trip.title || 'this trip'}`,
  );
  const [visibility, setVisibility] =
    useState<BlueprintVisibility>('PRIVATE_LINK');
  const [selectedTags, setSelectedTags] = useState<string[]>(['weekend']);
  const [creatorTipsByStopId, setCreatorTipsByStopId] = useState<
    Record<string, string>
  >(() => getInitialTips(trip));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => {
      if (prev.includes(tag)) return prev.filter((item) => item !== tag);
      if (prev.length >= 8) return prev;
      return [...prev, tag];
    });
  };

  const shareUrl =
    publishedBlueprint?.slug && typeof window !== 'undefined'
      ? `${window.location.origin}/blueprint/${encodeURIComponent(publishedBlueprint.slug)}`
      : publishedBlueprint?.slug
        ? `/blueprint/${encodeURIComponent(publishedBlueprint.slug)}`
        : '';

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tripId) return;
    setErrorMessage(null);

    const cleanedTips: Record<string, string> = {};
    for (const [stopKey, tip] of Object.entries(creatorTipsByStopId)) {
      if (tip.trim()) {
        cleanedTips[stopKey] = tip.trim();
      }
    }

    try {
      const bp = await publishMutation.mutateAsync({
        title: title.trim() || trip.title,
        summary: summary.trim() || trip.description || trip.title,
        visibility,
        tags: selectedTags,
        coverPhotoUrl: trip.coverImage || undefined,
        creatorTipsByStopId:
          Object.keys(cleanedTips).length > 0 ? cleanedTips : undefined,
      });
      if (bp) {
        onPublished(bp);
        showToast.success('Blueprint Published', 'Share link is ready!');
      }
    } catch (err: unknown) {
      const normalized = normalizeApiError(err);
      setErrorMessage(
        normalized.message ||
          'Could not publish blueprint. Add itinerary stops first if needed.',
      );
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    const ok = await copyToClipboard(shareUrl);
    if (ok) {
      showToast.success('Copied', 'Blueprint link copied to clipboard.');
    }
  };

  const handleShare = async () => {
    if (!shareUrl || !publishedBlueprint) return;
    const res = await shareContent({
      title: publishedBlueprint.title,
      text: `Check out "${publishedBlueprint.title}" on Wakeru:`,
      url: shareUrl,
    });
    if (res.copied) {
      showToast.success('Link Copied', 'Blueprint link copied to clipboard.');
    }
  };

  return (
      <div className="space-y-4">
        {/* Privacy & Safety Shield */}
        <div
          className="flex items-start gap-3 rounded-2xl border p-3.5"
          style={{
            backgroundColor:
              'var(--token-semantic-colors-feedback-success-background)',
            borderColor:
              'var(--token-semantic-colors-feedback-success-border)',
          }}
        >
          <AppIcon
            name="shield-check"
            size={18}
            className="mt-0.5 shrink-0"
            color="var(--token-semantic-colors-feedback-success)"
          />
          <div className="min-w-0">
            <Typography variant="bodySm" weight="bold" color="textPrimary">
              Privacy &amp; Safety Shield
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Friend names, IOUs, receipt photos, and check-in PINs/OTPs are
              automatically stripped before sharing.
            </Typography>
          </div>
        </div>

        {publishedBlueprint ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Typography
                variant="overline"
                weight="bold"
                color="textSecondary"
              >
                Shareable Blueprint Link
              </Typography>
              <div
                className="flex items-center gap-2 rounded-xl border px-3 py-2.5"
                style={{
                  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                  borderColor: 'var(--token-semantic-colors-border-default)',
                }}
              >
                <AppIcon
                  name="external-link"
                  size={15}
                  className="shrink-0"
                  color="var(--token-semantic-colors-interaction-primary-default)"
                />
                <span
                  className="min-w-0 flex-1 truncate font-mono text-xs font-medium"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  {shareUrl}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => void handleCopy()}
                leftIcon={<AppIcon name="copy" size={15} />}
              >
                Copy Link
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="flex-1"
                onClick={() => void handleShare()}
                leftIcon={<AppIcon name="share-2" size={15} />}
              >
                Share Plan
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onPublished(null)}
              >
                Edit &amp; Republish
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onClose();
                  router.push(
                    `/blueprint/${encodeURIComponent(publishedBlueprint.slug)}`,
                  );
                }}
                rightIcon={<AppIcon name="chevron-right" size={14} />}
              >
                Open Blueprint
              </Button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handlePublish(e)}
            className="space-y-4"
          >
            {errorMessage ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border p-3 text-xs"
                style={{
                  backgroundColor:
                    'var(--token-semantic-colors-feedback-error-background)',
                  borderColor:
                    'var(--token-semantic-colors-feedback-error-border)',
                  color: 'var(--token-semantic-colors-feedback-error-text)',
                }}
              >
                <AppIcon name="circle-alert" size={16} className="mt-0.5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Typography
                variant="caption"
                weight="semibold"
                color="textSecondary"
              >
                Visibility
              </Typography>
              <SegmentedTabs<BlueprintVisibility>
                tabs={[
                  { key: 'PRIVATE_LINK', label: 'Private Friend Link' },
                  { key: 'PUBLIC_COMMUNITY', label: 'Publish to Community' },
                ]}
                activeKey={visibility}
                onChange={setVisibility}
                size="sm"
              />
            </div>

            <Input
              label="Blueprint Title"
              value={title}
              onChangeText={setTitle}
              maxLength={100}
              placeholder="e.g. Goa 4D Coastal Escape"
              required
            />

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={summaryId}
                className="text-sm font-semibold"
                style={{
                  color: 'var(--token-semantic-colors-text-secondary)',
                }}
              >
                Summary
              </label>
              <textarea
                id={summaryId}
                rows={3}
                maxLength={500}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Describe pacing, vibe, and itinerary highlights..."
                className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus-visible:outline-2"
                style={{
                  borderColor: 'var(--token-component-colors-input-border)',
                  backgroundColor:
                    'var(--token-component-colors-input-background)',
                  color: 'var(--token-component-colors-input-text)',
                  outlineColor: 'var(--token-component-colors-input-focus)',
                }}
              />
            </div>

            <div className="space-y-2">
              <Typography
                variant="caption"
                weight="semibold"
                color="textSecondary"
              >
                Tags (up to 8)
              </Typography>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      aria-pressed={active}
                      className="rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
                      style={{
                        borderColor: active
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-border-default)',
                        backgroundColor: active
                          ? 'var(--token-semantic-colors-interaction-primary-soft)'
                          : 'var(--token-semantic-colors-surface-sunken)',
                        color: active
                          ? 'var(--token-semantic-colors-interaction-primary-default)'
                          : 'var(--token-semantic-colors-text-secondary)',
                      }}
                    >
                      #{tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {trip.stops && trip.stops.length > 0 ? (
              <div className="space-y-2">
                <Typography
                  variant="caption"
                  weight="semibold"
                  color="textSecondary"
                >
                  Stop Creator Tips (Optional)
                </Typography>
                <div className="max-h-40 space-y-2 overflow-y-auto pr-1">
                  {trip.stops.slice(0, 6).map((stop) => {
                    const stopKey = String(
                      stop._id || stop.id || stop.name || '',
                    );
                    if (!stopKey) return null;
                    return (
                      <Input
                        key={stopKey}
                        label={stop.name}
                        placeholder="Add an insider tip for travelers cloning this stop..."
                        value={creatorTipsByStopId[stopKey] || ''}
                        onChangeText={(val) =>
                          setCreatorTipsByStopId((prev) => ({
                            ...prev,
                            [stopKey]: val,
                          }))
                        }
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={publishMutation.isPending}
                leftIcon={<AppIcon name="share-2" size={16} />}
              >
                Publish &amp; Get Share Link
              </Button>
            </div>
          </form>
        )}
      </div>
  );
}
