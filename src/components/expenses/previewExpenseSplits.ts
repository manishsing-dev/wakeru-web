import { calculateExpenseSplitsMinor, toMajorUnits } from '../../lib/money.ts';
import { arePercentageInputsValid, areShareWeightsValid, buildExpenseSplitPayload, totalShareWeights } from './expenseFormValidation.ts';

type PreviewDraft = Parameters<typeof buildExpenseSplitPayload>[0] & {
  parsedAmount: number;
  currency: string;
  baseCurrency: string;
  exchangeRate: number;
  effectivePaidBy: string;
};

export function previewExpenseSplits(draft: PreviewDraft) {
  const { parsedAmount, currency, baseCurrency, exchangeRate, effectivePaidBy } = draft;
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || !Number.isFinite(exchangeRate)) return [];
  if (draft.splitMethod === 'shares' && (!areShareWeightsValid(draft.activeMembers, draft.sharesByMember) || totalShareWeights(draft.activeMembers, draft.sharesByMember) <= 0)) return [];
  if (draft.splitMethod === 'percentage' && !arePercentageInputsValid(draft.activeMembers, draft.percentageByMember)) return [];
  const split = buildExpenseSplitPayload(draft);
  const allTripMembers = draft.activeMembers.map(member => ({
    userId: member.userId, displayName: member.displayName || member.userId,
  }));
  const members = ('members' in split ? split.members : undefined)?.map(member => ({
    ...member, displayName: member.displayName || member.userId,
  }));
  return calculateExpenseSplitsMinor({
    amountLocal: parsedAmount, localCurrency: currency, baseCurrency, exchangeRate,
    splitMethod: draft.splitMethod, payerId: effectivePaidBy, allTripMembers, members,
    memberIds: draft.equalMemberIds,
  }).map(row => ({
    userId: row.userId, displayName: row.displayName,
    shares: row.shares, percentage: row.percentage,
    amountLocal: toMajorUnits(row.amountLocalMinor, currency),
    amountBase: toMajorUnits(row.amountBaseMinor, baseCurrency),
  }));
}
