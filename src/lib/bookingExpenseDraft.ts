import { bookingCurrencyCode } from './bookingCostSummary.ts';

export function bookingExpenseDraft(
  booking: {cost?: number;currency?: string;stopId?: string},
  stops: Array<{_id?:string;id?:string;currency?:string}>,
) {
  const bookingCurrency = bookingCurrencyCode(booking.currency);
  const selected = booking.stopId
    ? stops.find(stop=>(stop._id||stop.id)===booking.stopId)
    : stops[0];
  const stopId = selected?._id || selected?.id;
  const stopCurrency = bookingCurrencyCode(selected?.currency);
  const amount = typeof booking.cost==='number' && Number.isFinite(booking.cost) && booking.cost>=0 &&
    stopId && bookingCurrency && bookingCurrency===stopCurrency ? booking.cost : undefined;
  return {stopId,bookingCurrency,amount,needsAmount:amount===undefined && typeof booking.cost==='number' && booking.cost>0};
}
