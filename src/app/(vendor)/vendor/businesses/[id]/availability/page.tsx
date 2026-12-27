'use client';

import React, { use, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import { useRegionStore } from '@/stores/region.store';
import { getActiveQueryScope, type QueryScope } from '@/lib/queryScope';
import { sameClaimScope } from '@/lib/settlementClaimNotifications';
import { vendorApi } from '@/api/vendor';
import type {
  BusinessService,
  ServiceAvailabilityOverride,
  ServiceTimeSlot,
} from '@/types/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Button } from '@/design-system/components/Button';
import { Badge } from '@/design-system/components/Badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/design-system/components/Table';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { parseServicePrice, serviceCurrencyCode, servicePriceError } from '@/features/vendor/servicePrice';
import { formatMinorCurrency } from '@/lib/formatters';
import { dateOnly, isScopedOverride, isScopedService, isScopedSlot, validateSlotDraft, verifiedRows } from '@/features/vendor/vendorAvailabilityRead';

function lastIncludedDate(exclusiveEnd: string): string {
  const end = new Date(`${exclusiveEnd.slice(0, 10)}T00:00:00.000Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

export default function BusinessAvailabilityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { user, isAuthenticated } = useAuth();
  const region = useRegionStore(state => state.regionCode);
  const scope = getActiveQueryScope();
  if (!isAuthenticated || user?._id !== scope.userId || region !== scope.region) {
    return <Card className="p-8 text-sm" role="status">Checking vendor account and region…</Card>;
  }
  return <AvailabilityWorkspace key={JSON.stringify([id, scope.userId, scope.region])} id={id} scope={scope} />;
}

function AvailabilityWorkspace({ id, scope }: { id: string; scope: QueryScope }) {
  const router = useRouter();
  const assertScope = () => {
    if (!sameClaimScope(scope, getActiveQueryScope())) throw new Error('The vendor account or region changed. Reopen availability.');
  };
  // null picks the first confirmed service; '' explicitly means all services.
  const [selectedScope, setSelectedScope] = useState<string | null>(null);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isBlocked, setIsBlocked] = useState(true);
  const [priceOverrideMajor, setPriceOverrideMajor] = useState('');
  const [draftRateCurrency, setDraftRateCurrency] = useState<string | null>(null);
  const [unitsOverride, setUnitsOverride] = useState('');
  const [note, setNote] = useState('');

  const [slotDate, setSlotDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [totalSeats, setTotalSeats] = useState('8');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const scheduleQuery = useQuery({
    queryKey: ['vendor', id, 'availability-schedule', scope],
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      assertScope();
      const [serviceResponse, overrideResponse] = await Promise.all([
        vendorApi.getServices(id),
        vendorApi.getAvailabilityOverrides(id),
      ]);
      assertScope();
      return {
        services: verifiedRows<BusinessService>(serviceResponse, row => isScopedService(row, id)),
        overrides: verifiedRows<ServiceAvailabilityOverride>(overrideResponse, row => isScopedOverride(row, id)),
      };
    },
  });
  const services = scheduleQuery.data?.services ?? [];
  const overrides = scheduleQuery.data?.overrides ?? [];
  const selectedServiceId = selectedScope ?? services[0]?.id ?? '';
  const selectedService = services.find(service => service.id === selectedServiceId);
  const validScope = selectedServiceId === '' || Boolean(selectedService);
  const scheduleConfirmed = scheduleQuery.isSuccess && !scheduleQuery.isFetching;
  const canEditSchedule = scheduleConfirmed && validScope && !submitting;
  const pinDraftScope = () => { if (selectedScope === null) setSelectedScope(selectedServiceId); };
  const serviceName = (serviceId?: string | null) => {
    if (!serviceId) return 'All services';
    const service = services.find(item => item.id === serviceId);
    return service?.serviceName || service?.name || 'Service unavailable';
  };

  const slotQuery = useQuery({
    queryKey: ['vendor', id, 'time-slots', selectedServiceId, scope],
    enabled: Boolean(selectedService),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async (): Promise<ServiceTimeSlot[]> => {
      assertScope();
      const result = await vendorApi.getTimeSlots(selectedServiceId);
      assertScope();
      return verifiedRows<ServiceTimeSlot>(result, row => isScopedSlot(row, selectedServiceId));
    },
  });
  const slots = slotQuery.data ?? [];
  // A business-wide override has no stored currency. It must not be interpreted
  // in INR or a viewer's locale, or accidentally applied to future services.
  const sellingCurrency = selectedServiceId ? serviceCurrencyCode(services.find(service => service.id === selectedServiceId)?.currency) : null;
  const formatOverrideRate = (minor:number, serviceId?:string|null) => {
    const code=serviceId ? serviceCurrencyCode(services.find(service=>service.id===serviceId)?.currency) : null;
    return code ? formatMinorCurrency(minor,code) : minor.toLocaleString() + ' minor units (currency unavailable)';
  };
  const canPublish = canEditSchedule && Boolean(selectedService) && slotQuery.isSuccess && !slotQuery.isFetching;

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSchedule) return;
    pinDraftScope();
    const lastDate = endDate || startDate;
    const hasPrice = !isBlocked && Boolean(priceOverrideMajor.trim());
    const priceMinor = hasPrice && sellingCurrency ? parseServicePrice(priceOverrideMajor, sellingCurrency) : null;
    setFeedback(null);
    if (!dateOnly(startDate) || !dateOnly(lastDate) || startDate.length !== 10 || lastDate.length !== 10) {
      setError('Choose valid dates for the availability rule.');
      return;
    }
    if (lastDate < startDate) {
      setError('End date must be on or after start date.');
      return;
    }
    if (hasPrice && !sellingCurrency) {
      setError('Select a specific service with a known selling currency for a rate override. All Services can still be used for blocks or units-only overrides.');
      return;
    }
    if (hasPrice && draftRateCurrency !== sellingCurrency) {
      setError('The rate draft was entered in a different currency. Edit the amount to confirm the selected service currency before saving.');
      return;
    }
    if (hasPrice && (priceMinor === null || priceMinor > 100_000_000)) {
      setError(priceMinor !== null ? 'The rate exceeds the availability override limit of 100,000,000 minor units.' : servicePriceError(sellingCurrency || ''));
      return;
    }
    if (!isBlocked && unitsOverride.trim() &&
        (!Number.isInteger(Number(unitsOverride)) || Number(unitsOverride)<0 || Number(unitsOverride)>1000)) {
      setError('Units available must be a whole number from 0 to 1000.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      assertScope();
      if (priceMinor !== null) {
        const current = await vendorApi.getAvailabilityOverrides(id);
        assertScope();
        const conflict = verifiedRows<ServiceAvailabilityOverride>(current, row => isScopedOverride(row, id)).find(rule => {
          if (rule.priceOverrideMinor == null) return false;
          const sameScope = (rule.serviceId || '') === selectedServiceId;
          if (!sameScope && rule.serviceId && selectedServiceId) return false;
          const ruleStart = rule.startDate.slice(0, 10);
          const ruleLast = lastIncludedDate(rule.endDate);
          if (sameScope && ruleStart === startDate && ruleLast === lastDate) return false;
          return ruleStart <= lastDate && ruleLast >= startDate;
        });
        if (conflict) {
          const firstOverlap = [startDate, conflict.startDate.slice(0, 10)].sort()[1];
          setError('Rate conflict on '+firstOverlap+'. Existing rate '+formatOverrideRate(conflict.priceOverrideMinor!,conflict.serviceId)+', new rate '+formatOverrideRate(priceMinor, selectedServiceId)+'. Adjust the dates or remove the existing rule.');
          return;
        }
      }
      assertScope();
      const result = await vendorApi.upsertAvailabilityOverride(id, {
        serviceId: selectedServiceId || null,
        startDate,
        endDate: lastDate,
        inclusiveEnd: true,
        isBlocked,
        priceOverrideMinor: priceMinor,
        unitsAvailableOverride:
          !isBlocked && unitsOverride ? Number(unitsOverride) : null,
        note: note.trim() || null,
      });
      if (result.success !== true) throw new Error('Availability save could not be confirmed. Retry the schedule read before saving again.');
      setFeedback('Availability rule saved.');
      setNote('');
      await scheduleQuery.refetch();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save override.');
      await scheduleQuery.refetch();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOverride = async (overrideId: string) => {
    if (!canEditSchedule) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      assertScope();
      const result = await vendorApi.deleteAvailabilityOverride(overrideId);
      if (result.success !== true) throw new Error('Rule removal could not be confirmed.');
      setFeedback('Availability rule removed.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not remove override.');
    } finally {
      await scheduleQuery.refetch();
      setSubmitting(false);
    }
  };

  const handleAddTimeSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPublish) return;
    pinDraftScope();
    const draft = validateSlotDraft(slotDate, startTime, endTime, totalSeats);
    if (!draft.ok) {
      setFeedback(null);
      setError(draft.error);
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      assertScope();
      const result = await vendorApi.upsertTimeSlots(selectedServiceId, [draft.slot]);
      if (result.success !== true) throw new Error('Time slot publication could not be confirmed. Retry the schedule read before publishing again.');
      setFeedback('Time slot published.');
      await slotQuery.refetch();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to upsert time slot.');
      await slotQuery.refetch();
    } finally {
      setSubmitting(false);
    }
  };

  const fieldCls = 'rounded-lg border border-default bg-surface px-3 py-2 text-sm text-primary';

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Schedule & Inventory"
        title="Availability & Time Slots"
        subtitle="Configure bulk date-range blocks, rate overrides, and individual scheduled slots."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
      />

      <BusinessNavTabs businessId={id} activeTab="availability" />

      {error ? (
        <p role="alert" className="text-xs font-semibold text-error">{error}</p>
      ) : null}
      {feedback ? (
        <p role="status" className="text-xs font-semibold text-success">{feedback}</p>
      ) : null}

      {scheduleQuery.isError ? (
        <Card className="p-4 space-y-2">
          <p role="alert" className="text-sm font-semibold text-error">
            Availability schedule unavailable.{scheduleQuery.data ? ' Saved results may be outdated. Changes are disabled.' : ' No schedule has been verified.'}
          </p>
          <Button type="button" variant="outline" size="sm" disabled={scheduleQuery.isFetching} onClick={() => void scheduleQuery.refetch()}>
            Retry availability
          </Button>
        </Card>
      ) : null}
      {scheduleQuery.isFetching ? <p role="status" className="text-sm text-secondary">Checking availability…</p> : null}

      {scheduleQuery.isPending ? (
        <Card className="p-8 text-sm">Loading schedules...</Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Date-Range Block &amp; Rate Override</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleSaveOverride} onChangeCapture={pinDraftScope} className="space-y-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="ov-svc" className="text-xs font-semibold">
                    Service (optional — blank applies to whole business)
                  </label>
                  <select
                    id="ov-svc"
                    value={selectedServiceId}
                    disabled={submitting}
                    onChange={e => { setSelectedScope(e.target.value); setError(null); setFeedback(null); }}
                    className={fieldCls}
                  >
                    <option value="">All Services</option>
                    {!validScope ? <option value={selectedServiceId} disabled>Previous service unavailable</option> : null}
                    {services.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.serviceName || s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <p className="text-xs text-secondary">Rules include both the first and last date. Time slots below use the same selected service.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="ov-start" className="text-xs font-semibold">Start Date *</label>
                    <input
                      id="ov-start"
                      type="date"
                      required
                      value={startDate}
                      onChange={e => setStartDate(e.target.value)}
                      className={fieldCls}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="ov-end" className="text-xs font-semibold">End Date</label>
                    <input
                      id="ov-end"
                      type="date"
                      value={endDate}
                      onChange={e => setEndDate(e.target.value)}
                      className={fieldCls}
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isBlocked}
                    onChange={e => setIsBlocked(e.target.checked)}
                  />
                  Block Dates (Close Availability)
                </label>

                {!isBlocked ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="ov-price" className="text-xs font-semibold">{sellingCurrency ? 'Override Rate ('+sellingCurrency+')' : 'Override Rate (select a service)'}</label>
                      <input
                        id="ov-price"
                        type="number"
                        min="0"
                        step="any"
                        value={priceOverrideMajor}
                        disabled={!sellingCurrency}
                        onChange={e => {setPriceOverrideMajor(e.target.value);setDraftRateCurrency(sellingCurrency);}}
                        className={fieldCls}
                      />
                      {!sellingCurrency ? <p role="status" className="text-xs text-secondary">Choose a service with a known selling currency to set a rate. Business-wide blocks and units remain available.</p> : null}
                      {priceOverrideMajor && draftRateCurrency!==sellingCurrency ? <p role="status" className="text-xs text-secondary">Rate draft in {draftRateCurrency || 'unknown currency'} retained. Choose the original currency or re-enter the amount.</p> : null}
                      {priceOverrideMajor && !sellingCurrency ? <Button type="button" variant="outline" size="sm" onClick={()=>{setPriceOverrideMajor('');setDraftRateCurrency(null);}}>Clear rate draft</Button> : null}
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="ov-units" className="text-xs font-semibold">Units Available</label>
                      <input
                        id="ov-units"
                        type="number"
                        min={0}
                        max={1000}
                        step={1}
                        value={unitsOverride}
                        onChange={e => setUnitsOverride(e.target.value)}
                        className={fieldCls}
                      />
                    </div>
                  </div>
                ) : null}

                <label htmlFor="ov-note" className="block text-xs font-semibold">Internal note (optional)</label>
                <input
                  id="ov-note"
                  type="text"
                  placeholder="Optional internal note"
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  className={`w-full ${fieldCls}`}
                />

                <Button type="submit" variant="primary" disabled={!canEditSchedule} isLoading={submitting}>
                  Save Availability Rule
                </Button>
              </form>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Dates</TableHead>
                    <TableHead>Applies to</TableHead>
                    <TableHead>Rule</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {scheduleConfirmed && overrides.length === 0 ? (
                    <TableRow><TableCell colSpan={4} className="text-xs text-secondary">No availability rules saved.</TableCell></TableRow>
                  ) : null}
                  {overrides.map(ov => (
                    <TableRow key={ov.id}>
                      <TableCell className="text-xs">
                        {ov.startDate.slice(0, 10)} → {lastIncludedDate(ov.endDate)}
                      </TableCell>
                      <TableCell className="text-xs">{serviceName(ov.serviceId)}</TableCell>
                      <TableCell className="text-xs">
                        {ov.isBlocked ? (
                          <Badge variant="danger">Blocked</Badge>
                        ) : (
                          <span>
                            {ov.priceOverrideMinor !== null && ov.priceOverrideMinor !== undefined
                              ? `${formatOverrideRate(ov.priceOverrideMinor,ov.serviceId)} `
                              : ''}
                            {ov.unitsAvailableOverride !== null && ov.unitsAvailableOverride !== undefined
                              ? `(${ov.unitsAvailableOverride} units)`
                              : ''}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" disabled={!canEditSchedule} aria-label={`Remove rule for ${serviceName(ov.serviceId)} starting ${ov.startDate.slice(0, 10)}`} onClick={() => void handleDeleteOverride(ov.id)}>
                          Remove
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Scheduled Time Slots (Guides / Dining / Activities)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-secondary">
                {selectedService ? `Selected service: ${serviceName(selectedServiceId)}` : 'Select a specific service above to manage time slots.'}
              </p>
              <form onSubmit={handleAddTimeSlot} onChangeCapture={pinDraftScope} noValidate className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="slot-date" className="text-xs font-semibold">Slot Date *</label>
                    <input
                      id="slot-date"
                      type="date"
                      required
                      value={slotDate}
                      onChange={e => setSlotDate(e.target.value)}
                      className={fieldCls}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="slot-seats" className="text-xs font-semibold">Total Seats *</label>
                    <input
                      id="slot-seats"
                      type="number"
                      min={1}
                      max={1000}
                      step={1}
                      required
                      value={totalSeats}
                      onChange={e => setTotalSeats(e.target.value)}
                      className={fieldCls}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="slot-start" className="text-xs font-semibold">Start Time *</label>
                    <input
                      id="slot-start"
                      type="time"
                      required
                      value={startTime}
                      onChange={e => setStartTime(e.target.value)}
                      placeholder="09:00"
                      className={fieldCls}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="slot-end" className="text-xs font-semibold">End Time</label>
                    <input
                      id="slot-end"
                      type="time"
                      value={endTime}
                      onChange={e => setEndTime(e.target.value)}
                      placeholder="11:00"
                      className={fieldCls}
                    />
                  </div>
                </div>

                <Button type="submit" variant="primary" disabled={!canPublish} isLoading={submitting}>
                  Publish Time Slot
                </Button>
              </form>

              {selectedService && (
                <div role="status" className="text-sm text-secondary">
                  {slotQuery.isError ? (
                    <>
                      <p>Could not load time slots.{slotQuery.data ? ' Saved results may be outdated.' : ''}</p>
                      <Button type="button" disabled={slotQuery.isFetching} onClick={() => void slotQuery.refetch()}>
                        Retry time slots
                      </Button>
                    </>
                  ) : slotQuery.isFetching ? 'Loading time slots…' : slotQuery.isSuccess && slots.length === 0 ? 'No time slots scheduled.' : null}
                </div>
              )}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date &amp; Time</TableHead>
                    <TableHead>Seats</TableHead>
                    <TableHead>Held / Booked</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {slots.map(sl => (
                    <TableRow key={sl.id}>
                      <TableCell className="text-xs">
                        {sl.slotDate.slice(0, 10)} · {sl.startTime}{sl.endTime ? `-${sl.endTime}` : ''}
                      </TableCell>
                      <TableCell className="text-xs font-bold">
                        {sl.availableSeats} / {sl.totalSeats} open
                      </TableCell>
                      <TableCell className="text-xs">
                        {sl.heldSeats ?? '—'} held · {sl.bookedSeats ?? '—'} booked
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
