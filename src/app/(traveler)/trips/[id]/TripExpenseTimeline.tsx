'use client';

import { useMemo } from 'react';
import type { IExpense } from '@/types/expense.types';
import type { ITripMember } from '@/types/trip.types';
import { TransactionTimeline } from '@/design-system/components/TransactionTimeline';

interface TripExpenseTimelineProps {
  expenses: IExpense[];
  members?: ITripMember[];
  tripStartDate?: string;
  tripEndDate?: string;
  newestFirst?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  scrollFocusEffect?: boolean;
  containerClassName?: string;
  footerNote?: string;
  onExpenseClick: (expense: IExpense) => void;
  onLoadMore?: () => void;
}

function getPayerName(expense: IExpense, members: ITripMember[]): string {
  if (expense.paidByName) return expense.paidByName;
  const member = members.find(
    (item) => item.userId === expense.paidBy || item.id === expense.paidBy,
  );
  return member?.displayName || member?.name || expense.paidBy || 'Unknown';
}

function getCategoryLabel(category?: string): string {
  if (!category || category === 'other') return 'General expense';
  return category.replace(/^\w/, (letter) => letter.toUpperCase());
}

export function TripExpenseTimeline({
  expenses,
  members = [],
  tripStartDate,
  tripEndDate,
  newestFirst,
  hasNextPage = false,
  isFetchingNextPage = false,
  scrollFocusEffect = false,
  containerClassName,
  footerNote,
  onExpenseClick,
  onLoadMore,
}: TripExpenseTimelineProps) {
  const items = useMemo(
    () =>
      expenses.map((expense, index) => {
        const categoryLabel = getCategoryLabel(expense.category);
        const payerName = getPayerName(expense, members);
        return {
          id:
            expense._id ||
            expense.id ||
            `${expense.title}-${expense.date}-${index}`,
          source: expense,
          title: expense.title || expense.description || 'Untitled expense',
          date: expense.date,
          amount: expense.amountLocal ?? expense.amount,
          currency: expense.localCurrency || expense.currency,
          category: expense.category,
          categoryLabel,
          payerLabel: payerName,
          splitCount:
            typeof expense.splitCount === 'number'
              ? expense.splitCount
              : Array.isArray(expense.splits)
                ? expense.splits.length
                : undefined,
          detail: `${payerName} · ${categoryLabel}`,
          statusLabel: expense.isSettled ? 'Settled' : 'Unsettled',
          statusVariant: (expense.isSettled ? 'success' : 'warning') as 'success' | 'warning',
        };
      }),
    [expenses, members],
  );

  return (
    <TransactionTimeline
      items={items}
      rangeStart={tripStartDate}
      rangeEnd={tripEndDate}
      newestFirst={newestFirst}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      scrollFocusEffect={scrollFocusEffect}
      containerClassName={containerClassName}
      footerNote={footerNote}
      onItemClick={onExpenseClick}
      onLoadMore={onLoadMore}
    />
  );
}

export default TripExpenseTimeline;
