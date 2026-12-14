import { redirect } from 'next/navigation';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Splits | Wakeru',
  description: 'View and manage your shared trip expense splits.',
};

export default function SplitsRedirectPage() {
  redirect('/expenses');
}
