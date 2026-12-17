import { NextRequest } from 'next/server';
import { proxyToWakeru } from '@/server/wakeruApiClient';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return proxyToWakeru(req, `/expenses/trip/${encodeURIComponent(id)}`);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const expense: unknown = await req.json().catch(() => null);
  if (!expense || typeof expense !== 'object' || Array.isArray(expense)) {
    return Response.json(
      { success: false, error: { code: 'INVALID_BODY', message: 'Expected a JSON expense object.' } },
      { status: 400 },
    );
  }
  if ('tripId' in expense && expense.tripId !== id) {
    return Response.json(
      { success: false, error: { code: 'TRIP_ID_MISMATCH', message: 'Expense tripId must match the URL.' } },
      { status: 400 },
    );
  }

  const headers = new Headers(req.headers);
  headers.set('content-type', 'application/json');
  headers.delete('content-length');

  const forwardedReq = new Request(req.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...expense, tripId: id }),
  });

  return proxyToWakeru(forwardedReq, '/expenses');
}
