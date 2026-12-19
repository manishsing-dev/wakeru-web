'use client';

import React, { useCallback, useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import { vendorApi } from '@/api/vendor';
import { useVendorReservationDetail } from '@/hooks/useLocal';
import type { Reservation } from '@/types/api';
import { Card, CardContent } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/design-system/components/Table';
import { Button } from '@/design-system/components/Button';
import { Badge, type BadgeVariant } from '@/design-system/components/Badge';
import { BusinessDetailDrawer } from '@/features/vendor/BusinessDetailDrawer';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { RetryErrorState } from '@/design-system/components/Feedback';
import { formatMinorCurrency } from '@/lib/formatters';
import { showToast } from '@/stores/toast.store';

interface FulfillmentPayload {
  mode?: string;
  vehiclePlate?: string;
  vehicleModel?: string;
  vaultPin?: string;
  wifiSsid?: string;
  qrReference?: string;
  meetingPoint?: string;
}

const RESERVATIONS_PAGE_SIZE = 20;

function normalizeReservationStatus(status?: string | null): string {
  return String(status || '').trim().toLowerCase();
}

function canCompleteReservation(status?: string | null): boolean {
  const normalized = normalizeReservationStatus(status);
  return normalized === 'confirmed' || normalized === 'accepted';
}

function getReservationBadgeVariant(status?: string | null): BadgeVariant {
  const normalized = normalizeReservationStatus(status);
  if (normalized === 'confirmed' || normalized === 'accepted') return 'success';
  if (normalized === 'completed') return 'default';
  if (normalized === 'cancelled' || normalized === 'canceled' || normalized === 'rejected') {
    return 'danger';
  }
  return 'warning';
}

export default function VendorReservationsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;
  const router = useRouter();

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: RESERVATIONS_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [copiedPin, setCopiedPin] = useState<string | null>(null);
  const [selectedReservationId, setSelectedReservationId] = useState<string | null>(null);

  const {
    data: reservationDetail,
    isLoading: detailLoading,
    refetch: refetchDetail,
  } = useVendorReservationDetail(selectedReservationId);

  const fetchReservations = useCallback(
    async (targetPage = page) => {
      if (!id) return;
      setLoading(true);
      setError(null);
      try {
        const res = await vendorApi.getReservations(id, {
          page: targetPage,
          limit: RESERVATIONS_PAGE_SIZE,
        });
        const items = res.data || [];
        setReservations(items);
        const meta = res.pagination;
        setPagination({
          page: Number(meta?.page ?? targetPage),
          limit: Number(meta?.limit ?? RESERVATIONS_PAGE_SIZE),
          total: Number(meta?.total ?? items.length),
          totalPages: Math.max(1, Number(meta?.totalPages ?? 1)),
        });
      } catch (loadErr) {
        console.error('Error fetching reservations:', loadErr);
        setReservations([]);
        setError(loadErr instanceof Error ? loadErr.message : 'Could not load reservations.');
      } finally {
        setLoading(false);
      }
    },
    [id, page],
  );

  useEffect(() => {
    if (!id) return;
    let active = true;
    vendorApi
      .getReservations(id, { page, limit: RESERVATIONS_PAGE_SIZE })
      .then((res) => {
        if (!active) return;
        const items = res.data || [];
        setError(null);
        setReservations(items);
        const meta = res.pagination;
        setPagination({
          page: Number(meta?.page ?? page),
          limit: Number(meta?.limit ?? RESERVATIONS_PAGE_SIZE),
          total: Number(meta?.total ?? items.length),
          totalPages: Math.max(1, Number(meta?.totalPages ?? 1)),
        });
      })
      .catch((loadErr: unknown) => {
        console.error('Error fetching reservations:', loadErr);
        if (!active) return;
        setReservations([]);
        setError(loadErr instanceof Error ? loadErr.message : 'Could not load reservations.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, page]);

  const handleComplete = async (resId: string) => {
    if (completingId === resId) return;
    setCompletingId(resId);
    setActionError(null);
    try {
      const res = await vendorApi.completeReservation(resId);
      const rawNext = normalizeReservationStatus(res?.data?.status || 'completed');
      const nextStatus: Reservation['status'] =
        rawNext === 'confirmed' ||
        rawNext === 'accepted' ||
        rawNext === 'cancelled' ||
        rawNext === 'canceled'
          ? rawNext
          : 'completed';
      setReservations((prev) =>
        prev.map((r) => (r.id === resId ? { ...r, status: nextStatus } : r)),
      );
      if (selectedReservationId === resId) {
        await refetchDetail();
      }
      showToast.success('Reservation completed', 'Check-in has been marked complete.');
    } catch (completeErr) {
      console.error('Error completing reservation:', completeErr);
      const message =
        completeErr instanceof Error
          ? completeErr.message
          : 'Could not complete reservation. Please try again.';
      setActionError(message);
      showToast.error('Completion failed', message);
    } finally {
      setCompletingId(null);
    }
  };

  const handleCopyPin = (pin: string) => {
    void navigator.clipboard.writeText(pin);
    setCopiedPin(pin);
    setTimeout(() => setCopiedPin(null), 2000);
  };

  const rangeStart = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = Math.min(pagination.total, rangeStart + Math.max(0, reservations.length - 1));
  const activeDrawerReservation =
    reservationDetail ||
    reservations.find((reservation) => reservation.id === selectedReservationId) ||
    null;
  const activeDrawerStatus = normalizeReservationStatus(activeDrawerReservation?.status);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Check-In Passes"
        title="Confirmed Reservations & Keys"
        subtitle="Active guest vouchers, digital smart keycards, and check-in status."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
      />

      <BusinessNavTabs businessId={id} activeTab="reservations" />

      {actionError ? (
        <p
          role="alert"
          className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error"
        >
          {actionError}
        </p>
      ) : null}

      {loading ? (
        <Card className="animate-pulse h-48 bg-surface-muted" />
      ) : error ? (
        <RetryErrorState
          title="Could not load reservations"
          message={error}
          onRetry={() => void fetchReservations(page)}
        />
      ) : reservations.length === 0 ? (
        <Card>
          <CardContent className="text-center py-20 space-y-3">
            <h3 className="text-lg font-bold text-primary">
              No active reservations
            </h3>
            <p className="text-xs text-secondary max-w-sm mx-auto">
              When booking requests are accepted, guest vouchers and smart keycards will appear here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Voucher &amp; Service</TableHead>
                  <TableHead>Dates &amp; Amount</TableHead>
                  <TableHead>Digital Key Details</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reservations.map((res) => {
                  const normalizedStatus = normalizeReservationStatus(res.status);
                  const eligible = canCompleteReservation(normalizedStatus);
                  return (
                    <TableRow key={res.id}>
                      <TableCell>
                        <div className="font-mono font-bold text-xs text-primary">
                          {res.id}
                        </div>
                        <div className="text-xs text-secondary mt-0.5">
                          {res.serviceName || 'Direct Reservation'}
                        </div>
                      </TableCell>

                      <TableCell className="text-xs">
                        <div>
                          {res.bookingDate
                            ? new Date(res.bookingDate).toLocaleDateString()
                            : res.vendorConfirmedAt
                            ? new Date(res.vendorConfirmedAt).toLocaleDateString()
                            : '-'}
                        </div>
                        {res.priceMinor !== undefined && res.priceMinor !== null && (
                          <div className="font-bold text-primary mt-0.5 tabular-nums">
                            {formatMinorCurrency(res.priceMinor, res.currency || 'INR')}
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="text-xs">
                        {(() => {
                          const fp = (res as Reservation & { fulfillmentPayload?: FulfillmentPayload }).fulfillmentPayload;
                          const dk = res.digitalKey;
                          if (fp?.mode === 'OTP_START_END') {
                            return (
                              <div className="space-y-1">
                                <span className="font-mono font-bold bg-surface-muted px-2 py-0.5 rounded border border-default">
                                  Ask traveler for 4-digit OTP at pickup
                                </span>
                                {fp.vehiclePlate || fp.vehicleModel ? (
                                  <div className="text-xs text-secondary">
                                    {[fp.vehicleModel, fp.vehiclePlate].filter(Boolean).join(' · ')}
                                  </div>
                                ) : null}
                              </div>
                            );
                          }
                          if (fp?.mode === 'VAULT_UNLOCK' && fp.vaultPin) {
                            const vaultPin = fp.vaultPin;
                            return (
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold bg-surface-muted px-2 py-0.5 rounded border border-default">
                                    Vault PIN: {vaultPin}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyPin(vaultPin)}
                                    className="text-xs text-accent hover:underline"
                                  >
                                    {copiedPin === vaultPin ? 'Copied!' : 'Copy'}
                                  </button>
                                </div>
                                {fp.wifiSsid ? (
                                  <div className="text-xs text-muted">
                                    Wi-Fi: {fp.wifiSsid}
                                  </div>
                                ) : null}
                              </div>
                            );
                          }
                          if (fp?.mode === 'QR_CHECKIN' || res.bookingReference) {
                            const qrRef = fp?.qrReference || res.bookingReference || res.id;
                            return (
                              <div className="space-y-1">
                                <span className="font-mono font-bold bg-surface-muted px-2 py-0.5 rounded border border-default">
                                  Pass: {qrRef}
                                </span>
                                {fp?.meetingPoint ? (
                                  <div className="text-xs text-secondary">
                                    {fp.meetingPoint}
                                  </div>
                                ) : null}
                              </div>
                            );
                          }
                          if (dk?.pin) {
                            const pin = dk.pin;
                            return (
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold bg-surface-muted px-2 py-0.5 rounded border border-default">
                                    PIN: {pin}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyPin(pin)}
                                    className="text-xs text-accent hover:underline"
                                  >
                                    {copiedPin === pin ? 'Copied!' : 'Copy'}
                                  </button>
                                </div>
                                {dk.doorName ? (
                                  <div className="text-xs text-secondary">
                                    {dk.doorName}
                                  </div>
                                ) : null}
                              </div>
                            );
                          }
                          return <span className="text-muted">Post-confirmation key</span>;
                        })()}
                      </TableCell>

                      <TableCell>
                        <Badge
                          variant={getReservationBadgeVariant(normalizedStatus)}
                          className="text-xs"
                        >
                          {normalizedStatus || res.status}
                        </Badge>
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setActionError(null);
                              setSelectedReservationId(res.id);
                            }}
                            className="text-xs"
                          >
                            Details
                          </Button>
                          {eligible && (
                            <Button
                              size="sm"
                              variant="primary"
                              isLoading={completingId === res.id}
                              disabled={completingId === res.id}
                              onClick={() => void handleComplete(res.id)}
                              className="text-xs"
                            >
                              Check-In Complete
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-xs text-tertiary tabular-nums">
              Showing {rangeStart}–{rangeEnd} of {pagination.total} reservations
            </p>
            {pagination.totalPages > 1 ? (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={loading || pagination.page <= 1}
                  onClick={() => {
                    setLoading(true);
                    setPage((prev) => Math.max(1, prev - 1));
                  }}
                >
                  Previous
                </Button>
                <span className="text-xs text-secondary tabular-nums">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={loading || pagination.page >= pagination.totalPages}
                  onClick={() => {
                    setLoading(true);
                    setPage((prev) => Math.min(pagination.totalPages, prev + 1));
                  }}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {selectedReservationId ? (
        <BusinessDetailDrawer
          eyebrow="Reservation voucher"
          title={activeDrawerReservation?.serviceName || `Reservation ${selectedReservationId}`}
          subtitle={`ID ${selectedReservationId}`}
          onClose={() => {
            setActionError(null);
            setSelectedReservationId(null);
          }}
          headerActions={
            activeDrawerStatus ? (
              <Badge variant={getReservationBadgeVariant(activeDrawerStatus)}>
                {activeDrawerStatus}
              </Badge>
            ) : undefined
          }
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setActionError(null);
                  setSelectedReservationId(null);
                }}
              >
                Close
              </Button>
              {activeDrawerReservation && canCompleteReservation(activeDrawerStatus) ? (
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={completingId === activeDrawerReservation.id}
                  disabled={completingId === activeDrawerReservation.id}
                  onClick={() => void handleComplete(activeDrawerReservation.id)}
                >
                  Check-In Complete
                </Button>
              ) : null}
            </>
          }
        >
          <div className="space-y-3">
            {actionError ? (
              <p
                role="alert"
                className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error"
              >
                {actionError}
              </p>
            ) : null}
            {detailLoading ? (
              <p className="text-sm text-secondary">Loading full reservation voucher...</p>
            ) : activeDrawerReservation ? (
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-secondary">Reference</dt>
                  <dd className="font-mono font-semibold text-primary">
                    {activeDrawerReservation.bookingReference || activeDrawerReservation.id}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-secondary">Amount</dt>
                  <dd className="font-bold text-primary tabular-nums">
                    {formatMinorCurrency(
                      activeDrawerReservation.priceMinor ?? 0,
                      activeDrawerReservation.currency || 'INR',
                    )}
                  </dd>
                </div>
                {activeDrawerReservation.digitalKey?.pin ? (
                  <div className="flex justify-between gap-2">
                    <dt className="text-secondary">Access PIN</dt>
                    <dd className="font-mono font-bold text-primary">
                      {activeDrawerReservation.digitalKey.pin}
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : (
              <p className="text-sm text-secondary">No reservation details found.</p>
            )}
          </div>
        </BusinessDetailDrawer>
      ) : null}
    </div>
  );
}
