'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  useCreateVendorBusiness,
  useMasterBootstrap,
  useMasterCountries,
  useVendorSession,
} from '@/hooks/useLocal';
import { useAuth } from '@/features/auth/AuthContext';
import {
  GeoCascadingSelects,
  type GeoLocationSelection,
} from '@/features/vendor/GeoCascadingSelects';
import { draftNextHref, draftResultUncertain, explicitDraftCategory } from '@/lib/vendorDraftFlow';
import { normalizeApiError } from '@/lib/error';
import { useTranslation } from '@/lib/i18n';
import { getDefaultCountryIsoForRegion } from '@/lib/phone';
import { useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import { showConfirmDialog } from '@/stores/dialog.store';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { Input } from '@/design-system/components/Input';
import { PhoneInput } from '@/design-system/components/PhoneInput';
import { Typography } from '@/design-system/components/Typography';

function extractCoordsFromGoogleMapsUrl(url: string): { lat?: number; lng?: number } {
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&]ll=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
  ];
  for (const re of patterns) {
    const m = url.match(re);
    if (m) {
      const lat = Number.parseFloat(m[1]);
      const lng = Number.parseFloat(m[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
    }
  }
  return {};
}

const selectStyle: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderColor: 'var(--token-semantic-colors-border-default)',
  backgroundColor: 'var(--token-semantic-colors-surface)',
  color: 'var(--token-semantic-colors-text-primary)',
};

export default function VendorBusinessCreatePage() {
  const router = useRouter();
  const { user } = useAuth();
  const { data: vendorSession } = useVendorSession();
  const { tMaster } = useTranslation();
  const regionCode = useRegionStore((s) => s.regionCode);
  const { activeBusinessCategories } = useMasterBootstrap(regionCode);
  const createBusiness = useCreateVendorBusiness();

  const categoryOptions = useMemo(() => {
    if (activeBusinessCategories && activeBusinessCategories.length > 0) {
      return activeBusinessCategories.map((item) => ({
        key: item.slug,
        label: tMaster(item, item.name),
      }));
    }
    return [];
  }, [activeBusinessCategories, tMaster]);

  const countriesQuery = useMasterCountries();
  const countries = useMemo(() => countriesQuery.data || [], [countriesQuery.data]);
  const defaultIso = getDefaultCountryIsoForRegion(regionCode);
  const [geo, setGeo] = useState<GeoLocationSelection>(() => ({
    countryIso2: defaultIso,
    countryName: '',
    stateCode: '',
    stateName: '',
    city: '',
  }));

  const [businessName, setBusinessName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [phoneInput, setPhoneInput] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const savingDraft=useRef(false);
  const categoryRef=useRef<HTMLSelectElement>(null);
  const [draftUnknown,setDraftUnknown]=useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const userRecord = user as (typeof user & { phone?: string; phoneNumber?: string }) | null;
  const defaultEmail =
    (typeof vendorSession?.vendor?.email === 'string' ? vendorSession.vendor.email : '') ||
    (typeof user?.email === 'string' ? user.email : '');
  const defaultPhone =
    (typeof vendorSession?.vendor?.phone === 'string' ? vendorSession.vendor.phone : '') ||
    (typeof userRecord?.phone === 'string' ? userRecord.phone : '') ||
    (typeof userRecord?.phoneNumber === 'string' ? userRecord.phoneNumber : '');
  const email = emailInput ?? defaultEmail;
  const phone = phoneInput ?? defaultPhone;
  const dirty = Boolean(businessName || category || description || address || googleMapsUrl ||
    geo.city || geo.stateName || geo.countryIso2 !== defaultIso ||
    (phoneInput !== null && phone !== defaultPhone) || (emailInput !== null && email !== defaultEmail));
  const confirmLeave = useCallback((leave: () => void) => {
    if (!dirty) {
      leave();
      return;
    }
    showConfirmDialog({
      title: 'Discard listing changes?',
      message: 'Your changes to this listing have not been saved.',
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      destructive: true,
      onConfirm: leave,
    });
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const followLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
      const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
      if (!anchor || (anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      event.preventDefault();
      confirmLeave(() => router.push(url.pathname + url.search + url.hash));
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', followLink, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', followLink, true);
    };
  }, [dirty, confirmLeave, router]);

  const effectiveCategory=explicitDraftCategory(category,categoryOptions);

  const resolvedCountryObj = useMemo(
    () => countries.find((c) => c.iso2 === geo.countryIso2),
    [countries, geo.countryIso2],
  );
  const effectiveCountryName =
    geo.countryName.trim() || resolvedCountryObj?.name || '';

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if(savingDraft.current||draftUnknown)return;
    setFormError(null);
    const nextErrors: Record<string, string> = {};

    if (businessName.trim().length < 2) {
      nextErrors.businessName = 'Business name must be at least 2 characters.';
    }
    if(!effectiveCategory){nextErrors.category='Choose a listing category.';categoryRef.current?.focus();}
    if(!effectiveCountryName)nextErrors.city='Select a valid country.';
    if (!geo.city.trim()) {
      nextErrors.city = 'City is required.';
    }
    if (phone.trim().length < 5) {
      nextErrors.phone = 'Mobile / phone number is required (at least 5 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'A valid contact email address is required.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      const firstMsg = Object.values(nextErrors)[0];
      setFormError(firstMsg);
      showToast.warning('Missing Required Fields', firstMsg);
      return;
    }

    setFieldErrors({});
    const extracted = googleMapsUrl.trim()
      ? extractCoordsFromGoogleMapsUrl(googleMapsUrl)
      : {};
    const lat = extracted.lat ?? geo.lat;
    const lng = extracted.lng ?? geo.lng;

    savingDraft.current=true;
    const exit=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='exit';
    try {
      const res=await createBusiness.mutateAsync({
        businessName:businessName.trim(),category:effectiveCategory,
        description:description.trim()||undefined,address:address.trim()||undefined,
        city:geo.city.trim(),state:geo.stateName.trim()||undefined,country:effectiveCountryName,
        phone:phone.trim(),email:email.trim(),googleMapsUrl:googleMapsUrl.trim()||undefined,
        latitude:lat,longitude:lng,
      });
      showToast.success('Draft saved','This listing remains private while you add services and complete verification.');
      router.push(draftNextHref(res.data.id,exit));
    } catch(err) {
      const normalized=normalizeApiError(err);
      if(normalized.fieldErrors)setFieldErrors(normalized.fieldErrors);
      if(draftResultUncertain(err)){
        setDraftUnknown(true);
        setFormError('The draft result is uncertain. Check My Listings before trying again.');
      }else setFormError(normalized.message);
    } finally {savingDraft.current=false;}

  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mx-auto grid max-w-6xl gap-4 pb-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]"
    >
      <PageHeader
        eyebrow="New Listing"
        title="Create a private listing"
        subtitle="Start with listing identity and location. Services, media, and verification come next. Nothing goes live yet."
        backLabel="Vendor Hub"
        onBack={() => confirmLeave(() => router.back())}
        className="lg:col-span-2"
      />

      {formError ? (
        <div
          role="alert"
          className="rounded-xl border px-3.5 py-2.5 text-sm lg:col-span-2"
          style={{
            borderColor: 'var(--token-semantic-colors-feedback-error-text)',
            backgroundColor: 'var(--token-semantic-colors-feedback-error-bg)',
            color: 'var(--token-semantic-colors-feedback-error-text)',
          }}
        >
          {formError}
          {draftUnknown?<Button type="button" variant="outline" size="sm" onClick={()=>router.push('/vendor/businesses')}>Check saved listings</Button>:null}
        </div>
      ) : null}

      <Card variant="soft" padding="md" className="space-y-3">
        <Typography variant="h3" weight="bold" color="textPrimary">
          1. Identity &amp; Category
        </Typography>

        <Input
          label="Business / Property Name"
          required
          placeholder="e.g. Palms Heritage Villa"
          value={businessName}
          error={fieldErrors.businessName}
          onChangeText={(v) => {
            setBusinessName(v);
            clearFieldError('businessName');
          }}
        />

        <div className="space-y-1">
          <label htmlFor="listing-category" className="block text-xs font-semibold text-text-secondary">
            Category
          </label>
          <select
            id="listing-category"
            ref={categoryRef}
            aria-invalid={Boolean(fieldErrors.category)}
            aria-describedby={fieldErrors.category?"category-error":undefined}
            required
            value={effectiveCategory}
            onChange={(e) => {setCategory(e.target.value);clearFieldError('category');}}
            className="w-full rounded-xl border px-3 py-2 text-sm"
            style={selectStyle}
          >
            <option value="" disabled>Choose a category</option>
            {categoryOptions.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          {fieldErrors.category?<p id="category-error" role="alert" className="text-xs text-feedback-error-text">{fieldErrors.category}</p>:null}
        </div>

        <div className="space-y-1">
          <label htmlFor="listing-description" className="block text-xs font-semibold text-text-secondary">
            Description
          </label>
          <textarea
            id="listing-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Highlight atmosphere, amenities, group capacity..."
            className="w-full rounded-xl border p-3 text-sm"
            style={{
              borderColor: 'var(--token-semantic-colors-border)',
              backgroundColor: 'var(--token-semantic-colors-surface)',
              color: 'var(--token-semantic-colors-text-primary)',
            }}
          />
        </div>
      </Card>

      <Card variant="soft" padding="md" className="space-y-3">
        <Typography variant="h3" weight="bold" color="textPrimary">
          2. Location &amp; Contact
        </Typography>

        <Input
          label="Street Address (optional for draft)"
          placeholder="House / Street / Landmark"
          value={address}
          error={fieldErrors.address}
          onChangeText={(v) => {
            setAddress(v);
            clearFieldError('address');
          }}
        />

        <GeoCascadingSelects
          value={geo}
          onChange={(nextGeo) => {
            setGeo(nextGeo);
            if (nextGeo.city.trim()) clearFieldError('city');
          }}
        />
        {fieldErrors.city ? (
          <p className="text-xs font-medium" style={{ color: 'var(--token-semantic-colors-feedback-error-text)' }}>
            {fieldErrors.city}
          </p>
        ) : null}

        <Input
          label="Map / Location Link (Optional — OpenStreetMap or Google Maps URL)"
          placeholder="https://www.openstreetmap.org/?mlat=15.2993&mlon=74.1240"
          value={googleMapsUrl}
          onChangeText={setGoogleMapsUrl}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <PhoneInput
            label="Phone"
            required
            value={phone}
            error={fieldErrors.phone}
            onChange={(v) => {
              setPhoneInput(v);
              clearFieldError('phone');
            }}
            defaultIso2={geo.countryIso2}
          />
          <Input
            label="Contact Email"
            type="email"
            required
            value={email}
            error={fieldErrors.email}
            onChangeText={(v) => {
              setEmailInput(v);
              clearFieldError('email');
            }}
          />
        </div>
      </Card>

      <div className="flex flex-wrap justify-end gap-2 lg:col-span-2">
        <Button type="button" variant="outline" size="sm" onClick={() => confirmLeave(() => router.back())}>
          Cancel
        </Button>
        <Button type="submit" value="exit" variant="outline" size="sm" disabled={draftUnknown||createBusiness.isPending}>Save draft &amp; exit</Button>
        <Button type="submit" value="continue" variant="primary" size="sm" disabled={draftUnknown} isLoading={createBusiness.isPending}>Save draft &amp; add service</Button>
      </div>
    </form>
  );
}
