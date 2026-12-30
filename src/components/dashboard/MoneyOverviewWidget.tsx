'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useFinanceOverview } from '@/hooks/useFinance';
import { formatCurrency } from '@/lib/formatters';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { Skeleton } from '@/design-system/components/Feedback';
import { Typography } from '@/design-system/components/Typography';

const NUMERIC_STYLE: React.CSSProperties = {
  fontFamily: 'var(--token-semantic-typography-numeric-family)',
  fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)',
};

export function MoneyOverviewWidget({ month }: { month?: string }) {
  const router = useRouter();
  const { data, isLoading, isError, error, refetch } = useFinanceOverview(month);

  if (isLoading) {
    return (
      <Card variant="outlined" padding="sm" className="space-y-2.5" aria-label="Loading monthly finance">
        <div className="flex items-center justify-between">
          <Skeleton width={120} height={12} />
          <Skeleton width={96} height={24} />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          <Skeleton height={60} className="col-span-2 sm:col-span-1" />
          <Skeleton height={60} />
          <Skeleton height={60} />
          <Skeleton height={60} />
          <Skeleton height={60} />
        </div>
      </Card>
    );
  }

  if (isError || !data) {
    const errMsg =
      error instanceof Error && error.message.includes('401')
        ? 'Sign in required to view Finance'
        : 'Could not load finance data';
    return (
      <Card variant="outlined" padding="md">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <AppIcon
              name="circle-alert"
              size={18}
              color="var(--token-semantic-colors-text-tertiary)"
            />
            <Typography variant="caption" color="textSecondary" truncate>
              {errMsg}
            </Typography>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      </Card>
    );
  }

  if (data.currency === null) {
    return (
      <Card variant="outlined" padding="md" className="space-y-3">
        <Typography variant="caption">{data.monthLabel} · Net balance by currency</Typography>
        {data.byCurrency.map(row => (
          <div key={row.currency} style={NUMERIC_STYLE}>
            {row.currency} {row.netBalance.toLocaleString()} · Lent {row.amountLent} · Borrowed {row.amountBorrowed}
          </div>
        ))}
      </Card>
    );
  }
  const currency = data.currency || 'INR';
  const netBalance = data.netBalance ?? 0;
  const netIsPositive = netBalance >= 0;
  const netSign = netIsPositive ? '+' : '';
  const totalTx = data.totalTransactions ?? data.transactionsCount ?? 0;
  const totalExpenses = data.totalExpenses ?? data.totalExpense ?? 0;
  const amountLent = data.amountLent ?? data.lendingTotal ?? 0;
  const amountBorrowed = data.amountBorrowed ?? data.borrowingTotal ?? 0;
  const paidByMe = data.amountPaidByMe ?? data.totalPaidByMe ?? 0;
  const myShare = data.myShare ?? data.myShareTotal ?? 0;
  const labelText = (data.monthLabel || data.month || 'Current Month').toUpperCase();

  const hasActivity =
    totalTx > 0 || totalExpenses > 0 || amountLent > 0 || amountBorrowed > 0;

  if (!hasActivity) {
    return (
      <Card variant="outlined" padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Typography variant="overline" weight="bold" color="textTertiary">
            {labelText}
          </Typography>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push('/finance')}
            rightIcon={<AppIcon name="arrow-right" size={14} />}
          >
            Finance
          </Button>
        </div>

        <div
          className="flex flex-col items-center justify-center space-y-2 border px-4 py-5 text-center"
          style={{
            borderRadius: 'var(--token-semantic-radii-control)',
            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
            borderColor: 'var(--token-semantic-colors-border-subtle)',
          }}
        >
          <AppIcon
            name="wallet"
            size={22}
            color="var(--token-semantic-colors-text-tertiary)"
          />
          <Typography variant="bodySm" color="textSecondary" align="center">
            No financial activity this month
          </Typography>
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push('/finance?action=add')}
            leftIcon={<AppIcon name="plus" size={14} />}
          >
            Add Transaction
          </Button>
        </div>
      </Card>
    );
  }

  const topPeople = (data.peopleBreakdown || []).slice(0, 3);
  const metrics = [
    {
      label: 'Paid by me',
      value: formatCurrency(paidByMe || totalExpenses, currency),
      color: 'var(--token-semantic-colors-text-primary)',
    },
    {
      label: 'My share',
      value: formatCurrency(myShare, currency),
      color: 'var(--token-semantic-colors-text-primary)',
    },
    {
      label: 'Lent',
      value: formatCurrency(amountLent, currency),
      color: 'var(--token-semantic-colors-balance-owed-to-me-text)',
    },
    {
      label: 'Borrowed',
      value: formatCurrency(amountBorrowed, currency),
      color: 'var(--token-semantic-colors-balance-i-owe-text)',
    },
  ];

  return (
    <Card variant="outlined" padding="sm" className="space-y-2.5" data-testid="dashboard-finance-strip">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="min-w-0">
            <Typography variant="subtitle" weight="bold" color="textPrimary">Monthly Finance</Typography>
            <Typography variant="caption" color="textSecondary" truncate>{labelText}</Typography>
          </div>
          <Badge variant="neutral" size="sm" label={`${totalTx} entr${totalTx === 1 ? 'y' : 'ies'}`} />
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push('/finance')}
          rightIcon={<AppIcon name="arrow-right" size={14} />}
        >
          Finance Overview
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
      <div className="col-span-2 min-w-0 rounded-lg border border-default bg-surface-sunken px-3 py-2 sm:col-span-1">
        <Typography variant="caption" color="textSecondary">
          MONTHLY NET BALANCE
        </Typography>
        <p
          className="text-lg font-extrabold tracking-tight tabular-nums [overflow-wrap:anywhere]"
          style={{
            ...NUMERIC_STYLE,
            color: netIsPositive
              ? 'var(--token-semantic-colors-balance-owed-to-me-text)'
              : 'var(--token-semantic-colors-balance-i-owe-text)',
          }}
        >
          {netSign}
          {formatCurrency(netBalance, currency)}
        </p>
      </div>
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="min-w-0 border px-3 py-2"
            style={{
              borderRadius: 'var(--token-semantic-radii-control)',
              backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
              borderColor: 'var(--token-semantic-colors-border-subtle)',
            }}
          >
            <Typography variant="caption" color="textTertiary" className="block">
              {metric.label}
            </Typography>
            <p
              className="mt-0.5 text-sm font-bold tabular-nums [overflow-wrap:anywhere]"
              style={{
                ...NUMERIC_STYLE,
                color: metric.color,
              }}
            >
              {metric.value}
            </p>
          </div>
        ))}
      </div>

      {topPeople.length > 0 ? (
        <div
          className="space-y-2 border-t pt-2.5"
          style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
        >
          <Typography variant="overline" weight="bold" color="textTertiary">
            PEOPLE BREAKDOWN
          </Typography>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {topPeople.map((person, idx) => {
              const isOwed = person.direction === 'they_owe_you';
              return (
                <div
                  key={person.userId || `${person.name}-${idx}`}
                  className="flex items-center justify-between gap-2.5 border px-3 py-2 transition-colors hover:bg-surface-muted"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className="inline-flex shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                      style={{
                        width: 'var(--token-semantic-sizes-avatar-xs)',
                        height: 'var(--token-semantic-sizes-avatar-xs)',
                        backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                        borderColor: 'var(--token-semantic-colors-border-default)',
                        color: isOwed
                          ? 'var(--token-semantic-colors-balance-owed-to-me-text)'
                          : 'var(--token-semantic-colors-balance-i-owe-text)',
                      }}
                    >
                      {person.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <Typography variant="caption" weight="semibold" color="textPrimary" truncate>
                        {person.name}
                      </Typography>
                      <Typography variant="caption" color="textTertiary" truncate>
                        {isOwed ? 'Owes you' : 'You owe'}
                      </Typography>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                    <span
                      className="text-xs font-bold tabular-nums"
                      style={{
                        ...NUMERIC_STYLE,
                        color: isOwed
                          ? 'var(--token-semantic-colors-balance-owed-to-me-text)'
                          : 'var(--token-semantic-colors-balance-i-owe-text)',
                      }}
                    >
                      {isOwed ? '+' : '-'}
                      {formatCurrency(Math.abs(person.net), currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => router.push('/settlements')}
                      className="cursor-pointer font-semibold hover:underline"
                      style={{
                        fontSize: 'var(--token-semantic-typography-overline-size)',
                        color: 'var(--token-semantic-colors-text-link)',
                      }}
                    >
                      {isOwed ? 'Remind →' : 'Settle →'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </Card>
  );
}// 'use client';

// import React from 'react';
// import { useRouter } from 'next/navigation';
// import { useFinanceOverview } from '@/hooks/useFinance';
// import { formatCurrency } from '@/lib/formatters';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Button } from '@/design-system/components/Button';
// import { GlassCard } from '@/design-system/components/GlassCard';
// import { Skeleton } from '@/design-system/components/Feedback';
// import { Typography } from '@/design-system/components/Typography';

// export function MoneyOverviewWidget({ month }: { month?: string }) {
//   const router = useRouter();
//   const { data, isLoading, isError, error, refetch } = useFinanceOverview(month);

//   if (isLoading) {
//     return (
//       <GlassCard variant="subtle" padding="md" className="space-y-2.5">
//         <div className="flex items-center justify-between">
//           <Skeleton width={120} height={12} />
//           <Skeleton width={90} height={12} />
//         </div>
//         <Skeleton width={150} height={26} />
//         <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
//           <Skeleton height={38} />
//           <Skeleton height={38} />
//           <Skeleton height={38} />
//           <Skeleton height={38} />
//         </div>
//       </GlassCard>
//     );
//   }

//   if (isError || !data) {
//     const errMsg =
//       error instanceof Error && error.message.includes('401')
//         ? 'Sign in required to view Finance'
//         : 'Could not load finance data';
//     return (
//       <GlassCard variant="subtle" padding="md">
//         <div className="flex items-center justify-between gap-3">
//           <div className="flex items-center gap-2">
//             <AppIcon
//               name="circle-alert"
//               size={18}
//               color="var(--token-semantic-colors-text-tertiary)"
//             />
//             <Typography variant="caption" color="textSecondary">
//               {errMsg}
//             </Typography>
//           </div>
//           <Button variant="ghost" size="sm" onClick={() => void refetch()}>
//             Retry
//           </Button>
//         </div>
//       </GlassCard>
//     );
//   }

//   const currency = data.currency || 'INR';
//   const netBalance = data.netBalance ?? 0;
//   const netIsPositive = netBalance >= 0;
//   const netSign = netIsPositive ? '+' : '';
//   const totalTx = data.totalTransactions ?? data.transactionsCount ?? 0;
//   const totalExpenses = data.totalExpenses ?? data.totalExpense ?? 0;
//   const amountLent = data.amountLent ?? data.lendingTotal ?? 0;
//   const amountBorrowed = data.amountBorrowed ?? data.borrowingTotal ?? 0;
//   const paidByMe = data.amountPaidByMe ?? data.totalPaidByMe ?? 0;
//   const myShare = data.myShare ?? data.myShareTotal ?? 0;
//   const labelText = (data.monthLabel || data.month || 'Current Month').toUpperCase();

//   const hasActivity =
//     totalTx > 0 || totalExpenses > 0 || amountLent > 0 || amountBorrowed > 0;

//   if (!hasActivity) {
//     return (
//       <GlassCard variant="subtle" padding="md" className="space-y-2.5">
//         <div className="flex items-center justify-between">
//           <Typography variant="overline" weight="bold" color="textTertiary">
//             {labelText}
//           </Typography>
//           <Button
//             variant="ghost"
//             size="sm"
//             onClick={() => router.push('/finance')}
//             rightIcon={<AppIcon name="arrow-right" size={14} />}
//           >
//             Finance
//           </Button>
//         </div>

//         <div className="flex flex-col items-center justify-center py-2.5 space-y-2 text-center">
//           <AppIcon
//             name="wallet"
//             size={24}
//             color="var(--token-semantic-colors-text-tertiary)"
//           />
//           <Typography variant="bodySm" color="textTertiary" align="center">
//             No financial activity this month
//           </Typography>
//           <Button
//             variant="outline"
//             size="sm"
//             onClick={() => router.push('/finance?action=add')}
//             leftIcon={<AppIcon name="plus" size={14} />}
//           >
//             Add Transaction
//           </Button>
//         </div>
//       </GlassCard>
//     );
//   }

//   const topPeople = (data.peopleBreakdown || []).slice(0, 3);

//   return (
//     <GlassCard variant="subtle" padding="md" className="space-y-3">
//       <div className="flex items-center justify-between gap-2">
//         <Typography variant="overline" weight="bold" color="textTertiary">
//           {labelText}
//         </Typography>
//         <Button
//           variant="ghost"
//           size="sm"
//           onClick={() => router.push('/finance')}
//           rightIcon={<AppIcon name="arrow-right" size={14} />}
//         >
//           Finance Overview
//         </Button>
//       </div>

//       <div className="flex flex-wrap items-baseline justify-between gap-2">
//         <div className="space-y-0.5">
//           <Typography variant="caption" color="textTertiary">
//             MONTHLY NET BALANCE
//           </Typography>
//           <p
//             className="text-xl font-extrabold"
//             style={{
//               fontVariantNumeric: 'var(--token-domain-typography-currency-variant)',
//               color: netIsPositive
//                 ? 'var(--token-domain-colors-balance-positive)'
//                 : 'var(--token-domain-colors-balance-negative)',
//             }}
//           >
//             {netSign}
//             {formatCurrency(netBalance, currency)}
//           </p>
//         </div>
//         <Typography variant="caption" color="textSecondary">
//           {totalTx} entr{totalTx === 1 ? 'y' : 'ies'}
//         </Typography>
//       </div>

//       <div
//         className="grid grid-cols-2 gap-2 rounded-xl border p-2 sm:grid-cols-4"
//         style={{
//           backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//           borderColor: 'var(--token-semantic-colors-border-subtle)',
//         }}
//       >
//         <div>
//           <Typography variant="caption" color="textTertiary">
//             Paid by me
//           </Typography>
//           <Typography variant="bodySm" weight="bold" color="textPrimary">
//             {formatCurrency(paidByMe || totalExpenses, currency)}
//           </Typography>
//         </div>
//         <div>
//           <Typography variant="caption" color="textTertiary">
//             My share
//           </Typography>
//           <Typography variant="bodySm" weight="bold" color="textPrimary">
//             {formatCurrency(myShare, currency)}
//           </Typography>
//         </div>
//         <div>
//           <Typography variant="caption" color="textTertiary">
//             Lent
//           </Typography>
//           <Typography variant="bodySm" weight="bold" color="success">
//             {formatCurrency(amountLent, currency)}
//           </Typography>
//         </div>
//         <div>
//           <Typography variant="caption" color="textTertiary">
//             Borrowed
//           </Typography>
//           <Typography variant="bodySm" weight="bold" color="danger">
//             {formatCurrency(amountBorrowed, currency)}
//           </Typography>
//         </div>
//       </div>

//       {topPeople.length > 0 ? (
//         <div className="space-y-2 pt-0.5">
//           <Typography variant="caption" weight="semibold" color="textTertiary">
//             PEOPLE BREAKDOWN
//           </Typography>
//           <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
//             {topPeople.map((person, idx) => {
//               const isOwed = person.direction === 'they_owe_you';
//               return (
//                 <div
//                   key={person.userId || `${person.name}-${idx}`}
//                   className="flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2"
//                   style={{
//                     backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//                     borderColor: 'var(--token-semantic-colors-border-subtle)',
//                   }}
//                 >
//                   <div className="flex items-center gap-2.5 min-w-0">
//                     <div
//                       className="inline-flex items-center justify-center rounded-full border text-xs font-bold shrink-0"
//                       style={{
//                         width: 'var(--token-semantic-sizes-avatar-xs)',
//                         height: 'var(--token-semantic-sizes-avatar-xs)',
//                         backgroundColor: 'var(--token-semantic-colors-surface-elevated)',
//                         borderColor: 'var(--token-semantic-colors-border-default)',
//                         color: isOwed
//                           ? 'var(--token-domain-colors-balance-positive)'
//                           : 'var(--token-domain-colors-balance-negative)',
//                       }}
//                     >
//                       {person.name.charAt(0).toUpperCase()}
//                     </div>
//                     <div className="min-w-0">
//                       <Typography variant="caption" weight="semibold" color="textPrimary" truncate>
//                         {person.name}
//                       </Typography>
//                       <Typography variant="caption" color="textTertiary" truncate>
//                         {isOwed ? 'Owes you' : 'You owe'}
//                       </Typography>
//                     </div>
//                   </div>
//                   <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
//                     <Typography
//                       variant="caption"
//                       weight="bold"
//                       color={isOwed ? 'success' : 'danger'}
//                     >
//                       {isOwed ? '+' : '-'}
//                       {formatCurrency(Math.abs(person.net), currency)}
//                     </Typography>
//                     <button
//                       type="button"
//                       onClick={() => router.push('/settlements')}
//                       className="text-[10px] font-semibold cursor-pointer hover:underline"
//                       style={{ color: 'var(--token-semantic-colors-text-link)' }}
//                     >
//                       {isOwed ? 'Remind →' : 'Settle →'}
//                     </button>
//                   </div>
//                 </div>
//               );
//             })}
//           </div>
//         </div>
//       ) : null}
//     </GlassCard>
//   );
// }
