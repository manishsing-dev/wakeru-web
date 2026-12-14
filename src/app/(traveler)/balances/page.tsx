import { redirect } from 'next/navigation';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Balances | Wakeru',
  description: 'Review your payable and receivable balances.',
};

export default function BalancesRedirectPage() {
  redirect('/settlements?tab=payable');
}
