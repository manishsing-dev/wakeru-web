'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { usersApi } from '@/api/users';
import { useAuth } from '@/features/auth/AuthContext';
import { useUpdateProfile } from '@/hooks/useAuth';
import { getInitials } from '@/lib/formatters';
import { validatePhoneInput, getDefaultCountryIsoForRegion } from '@/lib/phone';
import { useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { PhoneInput } from '@/design-system/components/PhoneInput';
import { Typography } from '@/design-system/components/Typography';

export function ProfileEditClient() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user, setUser } = useAuth();
  const { mutate: updateProfile, isPending } = useUpdateProfile();

  const regionCode = useRegionStore((s) => s.regionCode);
  const [displayName, setDisplayName] = useState<string>(user?.displayName || '');
  const [phoneNumber, setPhoneNumber] = useState<string>(user?.phoneNumber || '');
  const [phoneError, setPhoneError] = useState<string | undefined>(undefined);
  const [bio, setBio] = useState<string>(user?.bio || '');
  const [photoUrl, setPhotoUrl] = useState<string>(user?.avatar || user?.photoURL || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast.warning('Invalid Image', 'Select a JPG, PNG, or WebP picture.');
      return;
    }

    try {
      setUploadingPhoto(true);
      const res = await usersApi.uploadProfilePicture(file);
      if (res.data?.photoURL) {
        setPhotoUrl(res.data.photoURL);
      }
      if (res.data?.user) {
        setUser(res.data.user);
      }
      showToast.success('Avatar Updated', 'Profile picture uploaded.');
    } catch (err: unknown) {
      showToast.error(
        'Upload Failed',
        err instanceof Error ? err.message : 'Could not upload avatar image.',
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedName = displayName.trim();
    const normalizedPhone = phoneNumber.trim();
    const normalizedBio = bio.trim();

    if (normalizedName.length < 2 || normalizedName.length > 80) {
      showToast.warning(
        'Invalid Name',
        'Your display name must be between 2 and 80 characters.',
      );
      return;
    }

    const phoneCheck = validatePhoneInput(
      normalizedPhone,
      getDefaultCountryIsoForRegion(regionCode),
    );
    if (!phoneCheck.valid) {
      setPhoneError(phoneCheck.error);
      showToast.warning(
        'Invalid Phone Number',
        phoneCheck.error || 'Please enter a valid phone number including country code.',
      );
      return;
    }
    setPhoneError(undefined);

    if (normalizedBio.length > 500) {
      showToast.warning('Bio Too Long', 'Your bio can contain up to 500 characters.');
      return;
    }

    const updates: Record<string, string> = {};
    if (normalizedName !== (user?.displayName || '')) updates.displayName = normalizedName;
    if (phoneCheck.e164 !== (user?.phoneNumber || '')) updates.phoneNumber = phoneCheck.e164;
    if (normalizedBio !== (user?.bio || '')) updates.bio = normalizedBio;
    if (photoUrl && photoUrl !== (user?.avatar || user?.photoURL || '')) {
      updates.photoURL = photoUrl;
    }

    if (Object.keys(updates).length === 0) {
      router.back();
      return;
    }

    updateProfile(updates, {
      onSuccess: () => {
        showToast.success('Profile Updated', 'Your changes have been saved successfully.');
        router.back();
      },
      onError: (err: unknown) => {
        showToast.error(
          'Update Failed',
          err instanceof Error ? err.message : 'Failed to update profile.',
        );
      },
    });
  };

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => router.back()}
          leftIcon={<AppIcon name="x" size={18} />}
        >
          Cancel
        </Button>
        <div>
          <Typography variant="h1" weight="bold" color="textPrimary">
            Edit Profile
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Update your name, avatar, phone number, and short bio.
          </Typography>
        </div>
      </div>

      <GlassCard variant="prominent" padding="lg">
        <div className="flex flex-wrap items-center gap-4">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt={displayName || 'Profile'}
              className="h-16 w-16 rounded-full object-cover"
            />
          ) : (
            <span
              className="flex h-16 w-16 items-center justify-center rounded-full text-lg font-bold"
              style={{
                backgroundColor: 'var(--token-semantic-colors-accent-soft)',
                color: 'var(--token-semantic-colors-accent)',
              }}
            >
              {getInitials(displayName || 'Traveler')}
            </span>
          )}

          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handleAvatarUpload(e)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              isLoading={uploadingPhoto}
              onClick={() => fileInputRef.current?.click()}
              leftIcon={<AppIcon name="camera" size={16} />}
            >
              Change Avatar
            </Button>
            <Typography variant="caption" color="textSecondary">
              JPG, PNG, or WebP square crop recommended.
            </Typography>
          </div>
        </div>
      </GlassCard>

      <Card variant="outlined" padding="lg" className="space-y-4">
        <Input
          label="Display Name"
          placeholder="Your full name"
          value={displayName}
          onChangeText={setDisplayName}
        />

        <PhoneInput
          label="Phone Number (Optional)"
          value={phoneNumber}
          error={phoneError}
          onChange={(nextVal) => {
            setPhoneNumber(nextVal);
            if (phoneError) setPhoneError(undefined);
          }}
        />

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-text-secondary">
            Bio ({bio.length} / 500)
          </label>
          <textarea
            rows={4}
            maxLength={500}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Share a quick note about your travel style..."
            className="w-full rounded-xl border p-3 text-sm"
            style={{
              borderColor: 'var(--token-semantic-colors-border)',
              backgroundColor: 'var(--token-semantic-colors-surface)',
              color: 'var(--token-semantic-colors-text-primary)',
            }}
          />
        </div>
      </Card>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          isLoading={isPending}
          leftIcon={<AppIcon name="check" size={16} />}
        >
          Save Profile
        </Button>
      </div>
    </form>
  );
}
