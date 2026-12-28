'use client';

import React, { useCallback, useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import { vendorApi } from '@/api/vendor';
import {
  useUpdateVendorOffer,
  useVendorBusinessDetail,
  useVendorOfferDetail,
} from '@/hooks/useLocal';
import type { BusinessOffer } from '@/types/api';
import { Card, CardHeader, CardTitle, CardContent } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { showConfirmDialog } from '@/stores/dialog.store';
import { BusinessDetailDrawer } from '@/features/vendor/BusinessDetailDrawer';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/design-system/components/Table';
import { Button } from '@/design-system/components/Button';
import { Badge } from '@/design-system/components/Badge';
import { Input } from '@/design-system/components/Input';
import { AppIcon } from '@/design-system/components/AppIcon';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { formatCurrency, formatDate } from '@/lib/formatters';
import {verifiedScopedListingZone} from '@/lib/listingTimeZone';
import {getActiveQueryScope,type QueryScope} from '@/lib/queryScope';
import {useAuth} from '@/features/auth/AuthContext';
import {useRegionStore} from '@/stores/region.store';
import {Skeleton} from '@/design-system/components/Feedback';
import { showToast } from '@/stores/toast.store';
import {
  formatOfferInstant, newOfferSchedule, offerScheduleFromRecord, offerWindowState,
  validateOfferWindow, type OfferScheduleForm,
} from '@/lib/vendorOfferSchedule';

function OfferScheduleFields({ form, setForm, now, creating = false, status = 'active',zone }: {
  form: OfferScheduleForm;
  setForm: (form: OfferScheduleForm) => void;
  now: number;
  creating?: boolean;
  status?: string;
  zone:string|null;
}) {
  const validation = validateOfferWindow(form, { now, creating,timeZone:zone??'UTC' });
  const checked = 'error' in validation ? null : validation;
  return (
    <fieldset className="rounded-lg border border-default p-3 space-y-3">
      <legend className="px-1 text-xs font-bold text-primary">Offer timing</legend>
      <p className="text-xs text-secondary">{zone?`Times use the listing's verified zone, ${zone}. The preview shows the exact UTC instant too.`:'Listing timezone is unavailable. Dates and times below are UTC, not your device’s local time.'}</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-secondary">
          Start timing
          <select className="h-10 rounded-control border border-default bg-surface px-3 text-primary"
            value={form.startMode}
            onChange={e => setForm({ ...form, startMode: e.target.value as OfferScheduleForm['startMode'] })}>
            <option value="now">{creating ? 'Publish now' : 'No start restriction'}</option>
            <option value="scheduled">Set a start time ({zone??'UTC'})</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-secondary">
          Expiry timing
          <select className="h-10 rounded-control border border-default bg-surface px-3 text-primary"
            value={form.endMode}
            onChange={e => setForm({ ...form, endMode: e.target.value as OfferScheduleForm['endMode'] })}>
            <option value="never">No expiry</option>
            <option value="scheduled">Set an end time ({zone??'UTC'})</option>
          </select>
        </label>
        {form.startMode === 'scheduled' && <Input label={`Starts (${zone??'UTC'})`} type="datetime-local" step="0.001"
          value={form.startUtc} onChange={e => setForm({ ...form, startUtc: e.target.value })} required />}
        {form.endMode === 'scheduled' && <Input label={`Ends (${zone??'UTC'})`} type="datetime-local" step="0.001"
          value={form.endUtc} onChange={e => setForm({ ...form, endUtc: e.target.value })} required />}
      </div>
      {'error' in validation ? <p role="alert" className="text-xs text-error">{validation.error}</p> : null}
      {checked && <div aria-label="Offer schedule preview" className="rounded-control bg-surface-muted p-3 space-y-1 text-xs text-secondary">
        <p className="font-bold text-primary">Schedule preview · {offerWindowState({ status, ...checked }, now)}</p>
        <p>Starts: {formatOfferInstant(checked.startAt, creating ? 'When published' : 'No start restriction',zone??'UTC')}</p>
        <p>Ends: {formatOfferInstant(checked.endAt, 'No expiry',zone??'UTC')}</p>
        <p>Actual traveler visibility also depends on listing eligibility and publication status.</p>
      </div>}
    </fieldset>
  );
}


function validateOfferDiscount(
  discountType: string,
  rawValue: string,
): { value?: number; error?: string } {
  const normalizedType = discountType.trim().toUpperCase();
  const isPercentage = normalizedType === 'PERCENTAGE';
  const trimmed = rawValue.trim();
  const parsed = Number(trimmed);

  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(trimmed) || !Number.isFinite(parsed) || parsed < 0.01) {
    return {
      error: isPercentage
        ? 'Enter 0.01% to 100% with up to two decimal places.'
        : 'Enter at least ₹0.01 with up to two decimal places.',
    };
  }
  if (isPercentage && parsed > 100) {
    return { error: 'Enter a discount between 0.01% and 100%.' };
  }
  return { value: parsed };
}

function getDiscountLabel(offer: BusinessOffer) {
  const value = offer.discountValue;
  if (value === undefined) return 'Special deal';
  if (offer.discountType === 'PERCENTAGE') return `${value}% off`;
  if (offer.discountType === 'FIXED' || offer.discountType === 'FIXED_AMOUNT') {
    return `${formatCurrency(value, offer.currency || 'INR')} off`;
  }
  return 'Special deal';
}

export default function OffersPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;
  const {user,isAuthenticated}=useAuth();
  const region=useRegionStore(state=>state.regionCode);
  const scope=getActiveQueryScope();
  const listing=useVendorBusinessDetail(id);
  if(!isAuthenticated||user?._id!==scope.userId||scope.region!==region||listing.isLoading)return <Skeleton height={240}/>;
  const zone=verifiedScopedListingZone(listing.data,id,region);
  return <ScopedOffers key={JSON.stringify([id,scope,zone])} id={id} zone={zone} scope={scope}/>;
}
function ScopedOffers({id,zone,scope}:{id:string;zone:string|null;scope:QueryScope}){
  const scopeCurrent=()=>{const active=getActiveQueryScope();return active.userId===scope.userId&&active.region===scope.region;};
  const router = useRouter();

  const [offers, setOffers] = useState<BusinessOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('15');
  const [isCreating, setIsCreating] = useState(false);
  const [schedule, setSchedule] = useState<OfferScheduleForm>(()=>newOfferSchedule(zone??'UTC'));
  const [editSchedule, setEditSchedule] = useState<OfferScheduleForm>(()=>newOfferSchedule(zone??'UTC'));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const createWindow = validateOfferWindow(schedule, { now, creating: true,timeZone:zone??'UTC' });
  const editWindow = validateOfferWindow(editSchedule, { now,timeZone:zone??'UTC' });
  const [showForm, setShowForm] = useState(false);
  const [editingOffer, setEditingOffer] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDiscountType, setEditDiscountType] = useState('PERCENTAGE');
  const [editDiscountValue, setEditDiscountValue] = useState('');
  const createDiscount = validateOfferDiscount(discountType, discountValue);
  const editDiscount = validateOfferDiscount(editDiscountType, editDiscountValue);
  const [editError, setEditError] = useState<string | null>(null);

  const { data: fetchedOfferDetail } = useVendorOfferDetail(selectedOfferId);
  const updateOfferMutation = useUpdateVendorOffer();

  const selectedOffer =
    fetchedOfferDetail || offers.find((offer) => offer.id === selectedOfferId);

  const reloadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await vendorApi.getOffers(id);
      setOffers(res.data || []);
    } catch (err) {
      console.error(err);
      setError('Could not load offers. Try refreshing the page.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    vendorApi
      .getOffers(id)
      .then(res => {
        if (!active) return;
        setOffers(res.data || []);
      })
      .catch(err => {
        console.error(err);
        setError('Could not load offers. Try refreshing the page.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()||!scopeCurrent()||isCreating) return;

    const discountCheck = createDiscount;
    if (discountCheck.error || discountCheck.value === undefined) {
      setError(discountCheck.error || 'Enter a valid discount value.');
      return;
    }

    const window = validateOfferWindow(schedule, { creating: true,timeZone:zone??'UTC' });
    if ('error' in window) {
      setError(window.error);
      return;
    }
    setIsCreating(true);
    setError(null);
    try {
      await vendorApi.createOffer(id, {
        title: title.trim(),
        description: description.trim(),
        discountType,
        discountValue: discountCheck.value,
        status: 'active',
        ...(zone?{expectedListingTimeZone:zone}:{}),
        ...(window.startAt ? { startAt: window.startAt } : {}),
        ...(window.endAt ? { endAt: window.endAt } : {}),
      });
      setTitle('');
      setDescription('');
      setDiscountValue('15');
      setSchedule(newOfferSchedule(zone??'UTC'));
      setShowForm(false);
      await reloadOffers();
      showToast.success('Offer created', window.startAt
        ? 'The offer has a scheduled start.'
        : 'The offer has been saved. Traveler visibility depends on listing eligibility.');
    } catch (error) {
      console.error(error);
      setError(error instanceof Error ? error.message : 'Could not create offer.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = (offerId: string) => {
    showConfirmDialog({
      title: 'Delete Offer',
      message: 'Are you sure you want to delete this special offer?',
      confirmLabel: 'Delete Offer',
      destructive: true,
      onConfirm: async () => {
        try {
          await vendorApi.deleteOffer(offerId);
          setSelectedOfferId(null);
          await reloadOffers();
          showToast.info('Offer deleted', 'The offer has been removed.');
        } catch (error) {
          console.error(error);
          setError(error instanceof Error ? error.message : 'Could not delete offer.');
        }
      },
    });
  };

  const handleToggleStatus = async (offerId: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
    try {
      await vendorApi.updateOfferStatus(offerId, newStatus);
      await reloadOffers();
      showToast.success('Offer updated', `Offer ${newStatus}.`);
    } catch (error) {
      console.error(error);
      setError(error instanceof Error ? error.message : 'Could not update offer status.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Promotions"
        title="Offers & Discounts"
        subtitle="Review seasonal promotions, discount values, and availability."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowForm(!showForm)}
            className="text-xs font-semibold gap-1.5"
          >
            <span>{showForm ? 'Close Form' : '+ Add Special Offer'}</span>
          </Button>
        }
      />

      <BusinessNavTabs businessId={id} activeTab="offers" />

      {error ? (
        <p role="alert" className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error">
          {error}
        </p>
      ) : null}

      {showForm && (
        <Card className="border-default shadow-md">
          <CardHeader>
            <CardTitle className="text-lg">Create New Promotional Offer</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateOffer} noValidate className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Offer Headline"
                  placeholder="e.g. Early Bird Sunset Package - 15% OFF"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col space-y-1.5">
                    <label
                      htmlFor="offer-discount-type"
                      className="text-xs font-bold uppercase tracking-wider text-secondary"
                    >
                      Discount Type
                    </label>
                    <select
                      id="offer-discount-type"
                      className="h-10 rounded-control border border-default bg-surface px-3 text-xs font-medium text-primary focus:outline-none focus:ring-2"
                      value={discountType}
                      onChange={e => {
                        setDiscountType(e.target.value);
                        if (error) setError(null);
                      }}
                    >
                      <option value="PERCENTAGE">Percentage (%)</option>
                      <option value="FIXED_AMOUNT">Fixed Amount (₹)</option>
                    </select>
                  </div>
                  <Input
                    label="Value"
                    error={createDiscount.error}
                    helpText={discountType === 'PERCENTAGE' ? '0.01% to 100%' : 'Minimum ₹0.01'}
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={discountType === 'PERCENTAGE' ? '100' : undefined}
                    value={discountValue}
                    onChange={e => {
                      setDiscountValue(e.target.value);
                      if (error) setError(null);
                    }}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-secondary mb-1">
                  Conditions &amp; Description
                </label>
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="e.g. Valid for bookings of 3 nights or more booked at least 14 days prior to check-in."
                  className="w-full h-20 p-2.5 rounded-control border border-default bg-surface text-xs text-primary focus:outline-none focus:ring-2"
                />
              </div>

              <OfferScheduleFields form={schedule} setForm={setSchedule} creating now={now} zone={zone}/>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={isCreating || Boolean(createDiscount.error) || 'error' in createWindow}>
                  {isCreating ? 'Saving...' : schedule.startMode === 'scheduled' ? 'Schedule Offer' : 'Publish Offer'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <Card className="animate-pulse h-48 bg-surface-muted" />
      ) : (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold text-primary">Promotions</h2>
            <span className="text-xs text-secondary">{offers.length} total</span>
          </div>
          <Table className="min-w-[620px]">
            <TableHeader>
              <TableRow>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Offer</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Discount</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Status</TableHead>
                <TableHead className="!h-9 !px-2 !py-2">
                  <span className="sr-only">View details</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {offers.map(offer => (
                <TableRow
                  key={offer.id}
                  tabIndex={0}
                  aria-selected={selectedOfferId === offer.id}
                  onClick={() => {
                    setEditingOffer(false);
                    setSelectedOfferId(offer.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setEditingOffer(false);
                      setSelectedOfferId(offer.id);
                    }
                  }}
                  className="cursor-pointer outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-inset"
                  style={{
                    backgroundColor:
                      selectedOfferId === offer.id
                        ? 'var(--token-semantic-colors-interaction-primary-soft)'
                        : undefined,
                  }}
                >
                  <TableCell className="!px-3 !py-2.5">
                    <p className="text-xs font-semibold text-primary">{offer.title}</p>
                    <p className="mt-0.5 max-w-lg truncate text-[10px] text-tertiary">
                      {offer.description || offer.terms || 'No conditions listed'}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap !px-3 !py-2.5 text-xs font-semibold text-primary">
                    {getDiscountLabel(offer)}
                  </TableCell>
                  <TableCell className="!px-3 !py-2.5">
                    <Badge variant={offerWindowState(offer, now) === 'Active' ? 'success' : offerWindowState(offer, now) === 'Expired' ? 'danger' : 'neutral'} size="sm">
                      {offerWindowState(offer, now)}
                    </Badge>
                  </TableCell>
                  <TableCell className="!px-2 !py-2.5">
                    <AppIcon name="chevron-right" size={14} color="var(--token-semantic-colors-text-tertiary)" />
                  </TableCell>
                </TableRow>
              ))}

              {offers.length === 0 && !error && (
                <TableRow>
                  <TableCell colSpan={4} className="!py-8 text-center text-xs text-secondary">
                    No offers yet. Add a promotion to show it to travelers.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          <p className="px-3 pt-2 text-xs text-tertiary">Showing {offers.length} offers</p>
        </div>
      )}

      {selectedOffer ? (
        <BusinessDetailDrawer
          eyebrow="Offer details"
          title={selectedOffer.title}
          subtitle={`Created ${selectedOffer.createdAt ? formatDate(selectedOffer.createdAt) : 'date unavailable'}`}
          onClose={() => {
            setEditingOffer(false);
            setSelectedOfferId(null);
          }}
          headerActions={
            <Badge variant={offerWindowState(selectedOffer, now) === 'Active' ? 'success' : offerWindowState(selectedOffer, now) === 'Expired' ? 'danger' : 'neutral'}>
              {offerWindowState(selectedOffer, now)}
            </Badge>
          }
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingOffer(false);
                  setSelectedOfferId(null);
                }}
              >
                Close
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditTitle(selectedOffer.title || '');
                  setEditDescription(selectedOffer.description || '');
                  setEditDiscountType(selectedOffer.discountType || 'PERCENTAGE');
                  setEditDiscountValue(String(selectedOffer.discountValue ?? ''));
                  setEditSchedule(offerScheduleFromRecord(selectedOffer,zone??'UTC'));
                  setEditError(null);
                  setEditingOffer((v) => !v);
                }}
              >
                {editingOffer ? 'Cancel Edit' : 'Edit Offer'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleToggleStatus(selectedOffer.id, selectedOffer.status)}
              >
                {selectedOffer.status === 'active' ? 'Pause offer' : 'Activate offer'}
              </Button>
              <Button variant="danger" size="sm" onClick={() => void handleDelete(selectedOffer.id)}>
                Delete
              </Button>
            </>
          }
        >
          {editingOffer ? (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if(!scopeCurrent()||updateOfferMutation.isPending)return;
                if (!editTitle.trim() || editTitle.trim().length < 2) {
                  setEditError('Offer headline must be at least 2 characters.');
                  return;
                }
                const discountCheck = editDiscount;
                if (discountCheck.error || discountCheck.value === undefined) {
                  setEditError(discountCheck.error || 'Enter a valid discount value.');
                  return;
                }
                const window = validateOfferWindow(editSchedule,{timeZone:zone??'UTC'});
                if ('error' in window) {
                  setEditError(window.error);
                  return;
                }
                setEditError(null);
                updateOfferMutation.mutate(
                  {
                    offerId: selectedOffer.id,
                    businessId: id,
                    data: {
                      title: editTitle.trim(),
                      description: editDescription.trim(),
                      discountType: editDiscountType,
                      discountValue: discountCheck.value,
                      ...(zone?{expectedListingTimeZone:zone}:{}),
                      startAt: window.startAt,
                      endAt: window.endAt,
                    },
                  },
                  {
                    onSuccess: () => {
                      setEditError(null);
                      setEditingOffer(false);
                      void reloadOffers();
                      showToast.success('Offer Updated', 'Changes saved to promotion.');
                    },
                    onError: (err) => {
                      const msg = err instanceof Error ? err.message : 'Offer update failed.';
                      setEditError(msg);
                      showToast.fromError(err, 'Offer Update Failed');
                    },
                  },
                );
              }}
              className="space-y-3"
            >
              {editError ? (
                <p
                  role="alert"
                  className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error"
                >
                  {editError}
                </p>
              ) : null}
              <Input
                label="Offer Headline"
                value={editTitle}
                onChangeText={(v) => {
                  setEditTitle(v);
                  if (editError) setEditError(null);
                }}
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="edit-offer-discount-type"
                    className="block text-xs font-semibold text-secondary mb-1"
                  >
                    Type
                  </label>
                  <select
                    id="edit-offer-discount-type"
                    value={editDiscountType}
                    onChange={(e) => {
                      setEditDiscountType(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    className="w-full h-10 rounded-control border border-default bg-surface px-3 text-xs"
                  >
                    <option value="PERCENTAGE">Percentage (%)</option>
                    <option value="FIXED_AMOUNT">Fixed Amount (₹)</option>
                    {editDiscountType === 'FIXED' ? (
                      <option value="FIXED">Fixed Amount (₹)</option>
                    ) : null}
                  </select>
                </div>
                <Input
                  label="Discount Value"
                  error={editDiscount.error}
                  helpText={editDiscountType === 'PERCENTAGE' ? '0.01% to 100%' : 'Minimum ₹0.01'}
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={editDiscountType.toUpperCase() === 'PERCENTAGE' ? '100' : undefined}
                  value={editDiscountValue}
                  onChangeText={(v) => {
                    setEditDiscountValue(v);
                    if (editError) setEditError(null);
                  }}
                  required
                />
              </div>
              <Input
                label="Description"
                value={editDescription}
                onChangeText={setEditDescription}
              />
              <OfferScheduleFields form={editSchedule} setForm={setEditSchedule} now={now} status={selectedOffer.status} zone={zone}/>
              <div className="flex justify-end gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={updateOfferMutation.isPending}
                  disabled={Boolean(editDiscount.error) || 'error' in editWindow}
                >
                  Save Offer
                </Button>
              </div>
            </form>
          ) : (
          <div className="space-y-4">
            <div className="rounded-xl border p-4" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <p className="text-[10px] font-bold uppercase tracking-wider text-tertiary">Discount</p>
              <p className="mt-1 text-2xl font-bold text-primary">{getDiscountLabel(selectedOffer)}</p>
              <p className="mt-1 text-xs text-secondary">
                {selectedOffer.discountType.replace(/_/g, ' ').toLowerCase()}
              </p>
            </div>
            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Description</h3>
              <p className="whitespace-pre-wrap rounded-xl border p-3 text-sm leading-relaxed text-primary"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                {selectedOffer.description || 'No description provided.'}
              </p>
            </section>
            <section className="space-y-2">
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-tertiary">Conditions</h3>
              <p className="rounded-xl border p-3 text-xs leading-relaxed text-secondary"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                {selectedOffer.terms || 'No conditions listed.'}
              </p>
              <p className="rounded-xl border p-3 text-xs leading-relaxed text-secondary"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                {selectedOffer.redemptionInstructions || 'No redemption instructions listed.'}
              </p>
            </section>
            <dl className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                <dt className="text-[10px] uppercase tracking-wide text-tertiary">Starts ({zone??'UTC'})</dt>
                <dd className="mt-1 text-xs font-semibold text-primary">{formatOfferInstant(selectedOffer.startAt, 'No start restriction',zone??'UTC')}</dd>
              </div>
              <div className="rounded-lg border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                <dt className="text-[10px] uppercase tracking-wide text-tertiary">Ends ({zone??'UTC'})</dt>
                <dd className="mt-1 text-xs font-semibold text-primary">{formatOfferInstant(selectedOffer.endAt, 'No expiry',zone??'UTC')}</dd>
              </div>
            </dl>
          </div>
          )}
        </BusinessDetailDrawer>
      ) : null}
    </div>
  );
}
