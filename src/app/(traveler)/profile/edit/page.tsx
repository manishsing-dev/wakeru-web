import React from 'react';
import type { Metadata } from 'next';
import { ProfileEditClient } from './ProfileEditClient';

export const metadata: Metadata = {
  title: 'Edit Profile | Wakeru',
  description: 'Update your display name, avatar, phone number, and bio.',
};

export default function ProfileEditPage() {
  return <ProfileEditClient />;
}
