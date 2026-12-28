'use client';

import { draftNextHref, draftResultUncertain } from '@/lib/vendorDraftFlow';
import React, { useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/features/auth/AuthContext';
import {
  GeoCascadingSelects,
  type GeoLocationSelection,
} from '@/features/vendor/GeoCascadingSelects';
import { usePlatformFlags } from '@/hooks/usePlatformFlags';
import {
  useActivateBusinessMode,
  useBusinessVerification,
  useCreateVendorBusiness,
  useMasterBootstrap,
  useMasterCountries,
  useRegisterVendor,
  useSendVendorPhoneOtp,
  useUpdateVendorOrganization,
  useUpdateVendorProfile,
  useVendorBusinessesSummary,
  useVendorOrganization,
  useVendorProfile,
  useVendorSession,
  useVerifyVendorPhoneOtp,
} from '@/hooks/useLocal';
import { normalizeApiError } from '@/lib/error';
import { useTranslation } from '@/lib/i18n';
import { getDefaultCountryIsoForRegion } from '@/lib/phone';
import { useRegionStore } from '@/stores/region.store';
import { showToast } from '@/stores/toast.store';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { RetryErrorState, Skeleton } from '@/design-system/components/Feedback';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { PhoneInput } from '@/design-system/components/PhoneInput';
import { Typography } from '@/design-system/components/Typography';

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;

const STEP_META: Array<{
  step: WizardStep;
  title: string;
  shortTitle: string;
  optional: boolean;
}> = [
  { step: 1, title: 'Partner Account', shortTitle: 'Account', optional: false },
  { step: 2, title: 'Brand Profile', shortTitle: 'Brand', optional: false },
  { step: 3, title: 'Verify Contact', shortTitle: 'Verify', optional: false },
  { step: 4, title: 'First Listing', shortTitle: 'Listing', optional: false },
  { step: 5, title: 'Identity & KYC', shortTitle: 'KYC', optional: true },
  { step: 6, title: 'Launch Requirements', shortTitle: 'Review', optional: true },
];


function parseStep(raw: string | null): WizardStep | null {
  const n = Number(raw);
  if (n >= 1 && n <= 6 && Number.isInteger(n)) return n as WizardStep;
  return null;
}

export function VendorOnboardingWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, hasVendorAccount: authHasVendor, refreshUser } = useAuth();
  const { tMaster } = useTranslation();
  const regionCode = useRegionStore((s) => s.regionCode);
  const {
    vendorRegistrationEnabled,
    vendorContactVerificationChannel,
    refetch: refetchFlags,
  } = usePlatformFlags();

  const {
    data: sessionData,
    isLoading: sessionLoading,
    refetch: refetchSession,
  } = useVendorSession();
  const hasVendor = Boolean(
    authHasVendor || (sessionData?.hasVendorAccount && sessionData?.vendor),
  );

  const { data: vendorProfile } = useVendorProfile(hasVendor);
  const {
    data: org,
    isError: orgError,
    isLoading: orgLoading,
    refetch: refetchOrg,
  } = useVendorOrganization(hasVendor);
  const { data: bizPage, isLoading: bizLoading, isFetching: bizFetching, isError: bizError, refetch: refetchBusinesses } = useVendorBusinessesSummary(
    { page: 1, limit: 20 },
    hasVendor,
  );

  const activateBusinessMode = useActivateBusinessMode();
  const registerVendor = useRegisterVendor();
  const updateOrg = useUpdateVendorOrganization();
  const updateProfile = useUpdateVendorProfile();
  const sendOtp = useSendVendorPhoneOtp();
  const verifyOtp = useVerifyVendorPhoneOtp();
  const createBusiness = useCreateVendorBusiness();

  const { activeBusinessCategories } = useMasterBootstrap(regionCode);
  const countriesQuery = useMasterCountries();
  const countries = useMemo(() => countriesQuery.data || [], [countriesQuery.data]);

  const urlStep = parseStep(searchParams.get('step'));
  const urlBusinessId = searchParams.get('businessId') || '';

  const [manualStep, setManualStep] = useState<WizardStep | null>(urlStep);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>(urlBusinessId);
  const [stepError, setStepError] = useState<string | null>(null);

  // Step 1: Standalone partner login registration
  const [showStandaloneForm, setShowStandaloneForm] = useState(false);
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');

  // Step 2: Organization profile
  const [orgDisplayNameInput, setOrgDisplayNameInput] = useState<string | null>(null);
  const [orgLegalNameInput, setOrgLegalNameInput] = useState<string | null>(null);
  const [orgBioInput, setOrgBioInput] = useState<string | null>(null);

  // Step 3: Contact verification
  const [phoneInput, setPhoneInput] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpChallenge, setOtpChallenge] = useState<{
    maskedPhone: string;
    channel: 'sms' | 'email';
    devOtp?: string;
  } | null>(null);

  // Step 4: First business listing
  const listingPhoneRef = useRef<HTMLInputElement>(null);
  const [listingPhoneError, setListingPhoneError] = useState('');
  const [showNewListingForm, setShowNewListingForm] = useState(false);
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
  const [listingPhoneInput, setListingPhoneInput] = useState<string | null>(null);
  const [listingEmailInput, setListingEmailInput] = useState<string | null>(null);

  const businesses = useMemo(() => bizPage?.items ?? [], [bizPage?.items]);
  const activeBusiness = useMemo(
    () =>
      selectedBusinessId ? businesses.find((b)=>b.id===selectedBusinessId)??null : bizPage?.pagination.total === 1 ? businesses[0]??null : null,
    [businesses, selectedBusinessId, bizPage?.pagination.total],
  );
  const selectedId = activeBusiness?.id ?? '';
  const activeBusinessId = !bizFetching && !bizError && bizPage && /^[A-Za-z0-9_-]+$/.test(selectedId) ? selectedId : '';

  const {
    data: verificationRaw,
    isLoading: verifLoading,
    isError: verifError,
    refetch: refetchVerification,
  } = useBusinessVerification(hasVendor ? activeBusinessId || undefined : undefined);

  const orgDisplayName = orgDisplayNameInput ?? org?.displayName ?? '';
  const orgLegalName = orgLegalNameInput ?? org?.legalName ?? '';
  const orgBio = orgBioInput ?? org?.bio ?? '';
  const contact = vendorProfile ?? sessionData?.vendor;
  const effectivePhone = phoneInput ?? contact?.phone ?? '';
  const listingEmail =
    listingEmailInput ?? contact?.email ?? user?.email ?? '';
  const listingPhone = listingPhoneInput ?? effectivePhone;

  const categoryOptions = useMemo(() => {
    if (activeBusinessCategories && activeBusinessCategories.length > 0) {
      return activeBusinessCategories.map((item) => ({
        key: item.slug,
        label: tMaster(item, item.name),
      }));
    }
    return [];
  }, [activeBusinessCategories, tMaster]);
  const effectiveCategory =
    category && categoryOptions.some((c) => c.key === category)
      ? category
      : '';
  const categoryRef = useRef<HTMLSelectElement>(null);
  const [categoryError, setCategoryError] = useState('');
  const savingDraft = useRef(false);
  const [draftUnknown,setDraftUnknown]=useState(false);

  const resolvedCountryObj = useMemo(
    () => countries.find((c) => c.iso2 === geo.countryIso2),
    [countries, geo.countryIso2],
  );
  const effectiveCountryName = geo.countryName.trim() || resolvedCountryObj?.name || '';

  // Completion derivation from live server state
  const accountDone = hasVendor;
  const brandDone = Boolean(org?.displayName && org.displayName.trim().length >= 2);
  const contactVerified =
    vendorContactVerificationChannel === 'email'
      ? Boolean(contact?.email && contact.email === contact.contactEmailVerified)
      : Boolean(contact?.phone && contact.phone === contact.contactSmsVerified);
  const listingDone = Boolean(activeBusinessId);

  const verifData = (verificationRaw || {}) as {
    status?: string;
    kycState?: string | null;
    requiredDocuments?: Array<{ key: string; label: string; isRequired: boolean }>;
    listingLaunch?: { requiresPayoutVerification: boolean | null; blocker: string | null };
    verificationRecord?: {
      documents?: Array<{ documentType: string; status: string }>;
    } | null;
  };
  const verifStatus = String(
    verifData.status || '',
  ).toLowerCase();
  const verifKycState = String(
    verifData.kycState || '',
  ).toUpperCase();
  const kycVerified = verifStatus === 'verified' && verifKycState === 'APPROVED_LIVE';
  const kycUnderReview = verifStatus === 'under_review' && verifKycState === 'UNDER_REVIEW';
  const kycDone = kycVerified;

  const requiredDocuments = verifData.requiredDocuments?.filter(doc => doc.isRequired) ?? [];
  const launchPolicy = verificationRaw ? verifData.listingLaunch : undefined;
  const payoutRequired = launchPolicy?.requiresPayoutVerification === true;
  const paymentExplanation = typeof launchPolicy?.blocker === 'string' && launchPolicy.blocker.trim()
    ? launchPolicy.blocker
    : launchPolicy?.blocker === null && launchPolicy.requiresPayoutVerification === false
      ? 'Payout verification is not required by the current listing payment policy.'
      : payoutRequired
        ? 'Payout verification is required. Review its current status in the listing workspace.'
        : 'Payment requirements are unconfirmed. Open listing verification for the current options.';

  const completionMap: Record<WizardStep, boolean> = {
    1: accountDone,
    2: brandDone,
    3: contactVerified,
    4: listingDone,
    5: kycDone,
    6: false, // Launch readiness is a separate server-verified decision in the listing workspace.
  };

  const firstIncompleteStep: WizardStep = !accountDone
    ? 1
    : !brandDone
      ? 2
      : !contactVerified
        ? 3
        : 4;
  const activeStep: WizardStep = hasVendor
    ? (manualStep ?? firstIncompleteStep)
    : 1;

  const goToStep = (next: WizardStep, nextBusinessId = activeBusinessId) => {
    setStepError(null);
    setManualStep(next);
    const params = new URLSearchParams();
    params.set('step', String(next));
    if (nextBusinessId) params.set('businessId', nextBusinessId);
    router.replace(`/vendor/onboarding?${params.toString()}`, { scroll: false });
  };

  const handleActivate = async () => {
    setStepError(null);
    try {
      await activateBusinessMode.mutateAsync(undefined);
      showToast.success('Activated', 'Partner account activated.');
      await Promise.all([refreshUser(), refetchSession()]);
      goToStep(2);
    } catch (err) {
      const msg = normalizeApiError(err).message;
      setStepError(msg);
      showToast.error('Activation Failed', msg);
    }
  };

  const handleStandaloneRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail.trim())) {
      setStepError('Enter a valid partner email address.');
      return;
    }
    if (regPassword.length < 8) {
      setStepError('Password must be at least 8 characters.');
      return;
    }
    try {
      await registerVendor.mutateAsync({
        email: regEmail.trim(),
        password: regPassword,
        phone: regPhone.trim() || undefined,
      });
      showToast.success('Partner Account Created', 'Complete your brand profile next.');
      await Promise.all([refreshUser(), refetchSession()]);
      goToStep(2);
    } catch (err) {
      const msg = normalizeApiError(err).message;
      setStepError(msg);
      showToast.error('Registration Failed', msg);
    }
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError(null);
    if (orgError) {
      setStepError('Reload your existing organization profile before saving.');
      return;
    }
    if (orgDisplayName.trim().length < 2) {
      setStepError('Brand or display name must be at least 2 characters.');
      return;
    }
    try {
      await updateOrg.mutateAsync({
        displayName: orgDisplayName.trim(),
        legalName: orgLegalName.trim() || undefined,
        bio: orgBio.trim() || undefined,
      });
      showToast.success('Brand Saved', 'Organization profile updated.');
      goToStep(3);
    } catch (err) {
      const msg = normalizeApiError(err).message;
      setStepError(msg);
      showToast.error('Save Failed', msg);
    }
  };

  const handleSendOtp = async () => {
    setStepError(null);
    if (vendorContactVerificationChannel === 'sms' && effectivePhone.trim().length < 5) {
      setStepError('Enter a valid contact phone number before requesting an SMS code.');
      return;
    }
    try {
      if (effectivePhone.trim()) {
        await updateProfile.mutateAsync({ phone: effectivePhone.trim() });
      }
      const res = await sendOtp.mutateAsync(effectivePhone.trim());
      if (res.data) {
        if (res.data.channel !== vendorContactVerificationChannel) {
          void refetchFlags();
        }
        setOtpChallenge({
          maskedPhone: res.data.maskedPhone,
          channel: res.data.channel,
          devOtp: res.data.devOtp,
        });
        showToast.success(
          'Code Sent',
          res.data.channel === 'email'
            ? 'Check your partner email for the 6-digit code.'
            : `Code sent to ${res.data.maskedPhone}.`,
        );
      }
    } catch (err) {
      const msg = normalizeApiError(err).message;
      setStepError(msg);
      showToast.error('Could Not Send Code', msg);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError(null);
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setStepError('Enter the 6-digit numeric verification code.');
      return;
    }
    try {
      await verifyOtp.mutateAsync({
        code: otpCode.trim(),
        phone: effectivePhone.trim() || undefined,
      });
      setOtpCode('');
      setOtpChallenge(null);
      showToast.success('Contact Verified', 'Your partner contact details are verified.');
      goToStep(4);
    } catch (err) {
      const msg = normalizeApiError(err).message;
      setStepError(msg);
      showToast.error('Verification Failed', msg);
    }
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError(null);
    if (!bizPage || bizError || bizFetching) {
      setStepError('Verify your saved listings before creating another draft.');
      return;
    }
    if (businessName.trim().length < 2) {
      setStepError('Listing name must be at least 2 characters.');
      return;
    }
    if (!effectiveCategory) {
      setCategoryError('Select a listing category.');
      categoryRef.current?.focus();
      return;
    }
    if(!effectiveCountryName){setStepError('Select a valid country in the current region.');return;}
    if (!geo.city.trim()) {
      setStepError('City is required.');
      return;
    }
    if (listingPhone.trim().length < 5) {
      setListingPhoneError('Enter a business phone number.');
      listingPhoneRef.current?.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(listingEmail.trim())) {
      setStepError('Enter a valid listing contact email.');
      return;
    }

    if (savingDraft.current||draftUnknown) return;
    savingDraft.current = true;
    const exit = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'exit';
    try {
      const res = await createBusiness.mutateAsync({
        businessName: businessName.trim(),
        category: effectiveCategory,
        description: description.trim() || undefined,
        address: address.trim(),
        city: geo.city.trim(),
        state: geo.stateName.trim() || undefined,
        country: effectiveCountryName,
        phone: listingPhone.trim(),
        email: listingEmail.trim(),
        latitude: geo.lat,
        longitude: geo.lng,
      });
      showToast.success('Draft saved','This listing remains private until verification and publication.');
      router.push(draftNextHref(res.data.id,exit));
    } catch (err) {
      const msg=draftResultUncertain(err)?'Draft result uncertain. Check My Listings before attempting another creation.':normalizeApiError(err).message;
      if(draftResultUncertain(err))setDraftUnknown(true);
      setStepError(msg);
      showToast.error('Could Not Confirm Draft', msg);
    } finally {
      savingDraft.current = false;
    }
  };

  if (sessionLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Skeleton height={80} />
        <Skeleton height={280} />
      </div>
    );
  }

  const requiredDoneCount = [accountDone, brandDone, contactVerified, listingDone].filter(Boolean).length;
  const stepStatus = (step: WizardStep) => step === 5
    ? kycDone ? 'Verified' : kycUnderReview ? 'In review' : 'Optional for draft'
    : step === 6 ? 'Separate review' : completionMap[step] ? 'Done' : 'Required';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        pattern
        eyebrow="Partner Onboarding"
        title="Set up your vendor workspace"
        subtitle="Save a private listing, prepare services and photos, then review its requirements before requesting verification."
        backLabel="Vendor Hub"
        onBack={() => router.push('/vendor')}
        actions={
          <Badge variant={requiredDoneCount === 4 ? 'success' : 'warning'} size="sm">
            {requiredDoneCount} of 4 draft setup steps complete
          </Badge>
        }
      />

      {draftUnknown?<div role="alert" className="rounded-lg border border-default p-3"><p>The creation response was not confirmed. Check your saved listings first.</p><Button size="sm" variant="outline" onClick={()=>router.push('/vendor/businesses')}>Check saved listings</Button></div>:null}
      {/* Horizontal stepper */}
      <nav aria-label="Vendor registration steps">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {STEP_META.map((item) => {
            const done = completionMap[item.step];
            const isCurrent = activeStep === item.step;
            const clickable = item.step === 1 || hasVendor;
            return (
              <li key={item.step}>
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => goToStep(item.step)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className="flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                  style={{
                    borderColor: isCurrent
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : done
                        ? 'var(--token-semantic-colors-feedback-success)'
                        : 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: isCurrent
                      ? 'var(--token-semantic-colors-interaction-primary-soft)'
                      : 'var(--token-semantic-colors-surface-raised)',
                  }}
                >
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                    style={{
                      backgroundColor: done
                        ? 'var(--token-semantic-colors-feedback-success-background)'
                        : 'var(--token-semantic-colors-surface-sunken)',
                      color: done
                        ? 'var(--token-semantic-colors-feedback-success-text)'
                        : 'var(--token-semantic-colors-text-primary)',
                    }}
                  >
                    {done ? <AppIcon name="check" size={13} /> : item.step}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-primary">
                      {item.shortTitle}
                    </span>
                    <span className="block text-[10px] text-tertiary">
                      {stepStatus(item.step)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {stepError ? (
        <p
          role="alert"
          className="rounded-lg border border-feedback-error bg-feedback-error px-3 py-2 text-xs text-error"
        >
          {stepError}
        </p>
      ) : null}

      {/* Step 1: Partner Account */}
      {activeStep === 1 ? (
        <GlassCard variant="prominent" padding="lg" className="space-y-4">
          <div className="space-y-1">
            <Badge variant={accountDone ? 'success' : 'info'} size="sm">
              Step 1 · Required
            </Badge>
            <Typography variant="h2" weight="bold" color="textPrimary">
              Activate Your Partner Account
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              Use your existing Wakeru account for single sign-on, or create a separate partner login.
            </Typography>
          </div>

          {accountDone ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
              <div>
                <p className="text-sm font-semibold text-primary">
                  Partner account active ({contact?.email || user?.email})
                </p>
                <p className="text-xs text-secondary">
                  {vendorProfile?.mongoUserId
                    ? 'Linked to your Wakeru account for unified sign-in and payout re-verification.'
                    : 'Standalone partner credentials configured.'}
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={() => goToStep(2)}>
                Continue to Brand Profile
              </Button>
            </div>
          ) : !vendorRegistrationEnabled ? (
            <RetryErrorState
              title="Vendor registration paused"
              message="New partner onboarding is currently disabled by the platform administrator."
              onRetry={() => void refetchFlags()}
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  isLoading={activateBusinessMode.isPending}
                  onClick={() => void handleActivate()}
                >
                  Activate with My Wakeru Account
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setShowStandaloneForm((prev) => !prev)}
                >
                  {showStandaloneForm ? 'Hide Standalone Form' : 'Use Separate Email & Password'}
                </Button>
              </div>

              {showStandaloneForm ? (
                <form
                  onSubmit={(e) => void handleStandaloneRegister(e)}
                  noValidate
                  className="space-y-3 border-t pt-4"
                  style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
                >
                  <Input
                    label="Partner Email"
                    type="email"
                    value={regEmail}
                    onChangeText={setRegEmail}
                    required
                  />
                  <Input
                    label="Partner Password (min 8 chars)"
                    type="password"
                    value={regPassword}
                    onChangeText={setRegPassword}
                    required
                  />
                  <Input
                    label="Contact Phone (Optional)"
                    value={regPhone}
                    onChangeText={setRegPhone}
                    placeholder="+91 9876543210"
                  />
                  <div className="flex justify-end">
                    <Button type="submit" variant="primary" isLoading={registerVendor.isPending}>
                      Create Partner Account
                    </Button>
                  </div>
                </form>
              ) : null}
            </div>
          )}
        </GlassCard>
      ) : null}

      {/* Step 2: Brand / Organization */}
      {activeStep === 2 ? (
        <Card variant="outlined" padding="lg" className="space-y-4">
          <div className="space-y-1">
            <Badge variant={brandDone ? 'success' : 'info'} size="sm">
              Step 2 · Required
            </Badge>
            <Typography variant="h2" weight="bold" color="textPrimary">
              Brand &amp; Organization Profile
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              Travelers see your brand name on listings, vouchers, and messages.
            </Typography>
          </div>

          {orgLoading ? (
            <Skeleton height={160} />
          ) : orgError ? (
            <RetryErrorState
              title="Could not load organization profile"
              message="Retry loading your profile before editing to avoid overwriting saved details."
              onRetry={() => void refetchOrg()}
            />
          ) : (
            <form onSubmit={(e) => void handleSaveOrg(e)} noValidate className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Brand / Display Name"
                  placeholder="e.g. Coastal Retreats Goa"
                  value={orgDisplayName}
                  onChangeText={setOrgDisplayNameInput}
                  required
                />
                <Input
                  label="Registered Legal Name (Optional)"
                  placeholder="e.g. Coastal Retreats LLP"
                  value={orgLegalName}
                  onChangeText={setOrgLegalNameInput}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="onboarding-org-bio"
                  className="block text-sm font-semibold text-secondary"
                >
                  Short Description (Optional)
                </label>
                <textarea
                  id="onboarding-org-bio"
                  rows={3}
                  value={orgBio}
                  onChange={(e) => setOrgBioInput(e.target.value)}
                  placeholder="Share what makes your properties or experiences special."
                  className="w-full rounded-control border border-default bg-surface px-3 py-2 text-sm text-primary focus:outline-none focus:ring-2"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => goToStep(1)}>
                  Back
                </Button>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => router.push('/vendor/organization')}
                  >
                    Upload Logo Later
                  </Button>
                  <Button type="submit" variant="primary" isLoading={updateOrg.isPending}>
                    Save &amp; Continue
                  </Button>
                </div>
              </div>
            </form>
          )}
        </Card>
      ) : null}

      {/* Step 3: Contact Verification */}
      {activeStep === 3 ? (
        <Card variant="outlined" padding="lg" className="space-y-4">
          <div className="space-y-1">
            <Badge variant={contactVerified ? 'success' : 'info'} size="sm">
              Step 3 · {contactVerified ? 'Verified' : 'Required'}
            </Badge>
            <Typography variant="h2" weight="bold" color="textPrimary">
              Verify Contact Details
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              Confirm your {vendorContactVerificationChannel === 'email' ? 'partner email' : 'mobile number'} so booking alerts and guest inquiries reach you reliably.
            </Typography>
          </div>

          {contactVerified ? (
            <div className="rounded-xl border p-4 text-sm text-primary"
              style={{ borderColor: 'var(--token-semantic-colors-feedback-success)' }}>
              Verified via {vendorContactVerificationChannel.toUpperCase()} ({vendorContactVerificationChannel === 'email' ? contact?.email : contact?.phone}).
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                {vendorContactVerificationChannel === 'email' ? (
                  <div className="space-y-2">
                    <p className="text-xs text-secondary">
                      Verification target:{' '}
                      <strong className="text-primary">
                        {contact?.email || user?.email || 'Registered partner email'}
                      </strong>
                    </p>
                    <Input
                      label="Partner Contact Phone (Optional)"
                      value={effectivePhone}
                      onChangeText={setPhoneInput}
                      placeholder="+91 9876543210"
                    />
                  </div>
                ) : (
                  <Input
                    label="Partner Contact Phone"
                    value={effectivePhone}
                    onChangeText={setPhoneInput}
                    placeholder="+91 9876543210"
                  />
                )}
                <Button
                  type="button"
                  variant="outline"
                  isLoading={sendOtp.isPending || updateProfile.isPending}
                  onClick={() => void handleSendOtp()}
                >
                  {otpChallenge ? 'Resend 6-Digit Code' : 'Send Verification Code'}
                </Button>
              </div>

              {otpChallenge ? (
                <form
                  onSubmit={(e) => void handleVerifyOtp(e)}
                  noValidate
                  className="space-y-3 rounded-xl border p-4"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  <Typography variant="caption" color="textSecondary">
                    Code sent via {otpChallenge.channel.toUpperCase()} to {otpChallenge.maskedPhone}.
                    {otpChallenge.devOtp ? ` (Dev code: ${otpChallenge.devOtp})` : ''}
                  </Typography>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-44 flex-1">
                      <Input
                        label="6-Digit Verification Code"
                        value={otpCode}
                        onChangeText={setOtpCode}
                        placeholder="123456"
                        maxLength={6}
                      />
                    </div>
                    <Button type="submit" variant="primary" isLoading={verifyOtp.isPending}>
                      Verify Code
                    </Button>
                  </div>
                </form>
              ) : null}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => goToStep(2)}>
              Back
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={() => goToStep(4)}>
              {contactVerified ? 'Continue to Listing' : 'Verify Later & Continue'}
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Step 4: First Business Listing */}
      {activeStep === 4 ? (
        <Card variant="outlined" padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <Badge variant={listingDone ? 'success' : 'info'} size="sm">
                Step 4 · Required
              </Badge>
              <Typography variant="h2" weight="bold" color="textPrimary">
                Create Your First Business Listing
              </Typography>
              <Typography variant="bodySm" color="textSecondary">
                Listings start as drafts so you can finish photos, services, and pricing before going live.
              </Typography>
            </div>
            {businesses.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowNewListingForm((v) => !v)}
              >
                {showNewListingForm ? 'Use Existing Listing' : '+ Add Another'}
              </Button>
            ) : null}
          </div>

          {bizLoading ? <Skeleton height={120} /> : bizError || !bizPage ? (
            <RetryErrorState title="Could not verify saved listings" message="Retry loading your listings before creating or continuing a draft." onRetry={() => void refetchBusinesses()} />
          ) : businesses.length > 0 && !showNewListingForm ? (
            <div className="space-y-3">
              {businesses.map((biz) => {
                const selected = biz.id === activeBusinessId;
                return (
                  <button
                    key={biz.id}
                    type="button"
                    onClick={() => setSelectedBusinessId(biz.id)}
                    aria-pressed={selected}
                    className="flex w-full items-center justify-between rounded-xl border p-3 text-left transition-colors"
                    style={{
                      borderColor: selected
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: selected
                        ? 'var(--token-semantic-colors-interaction-primary-soft)'
                        : 'var(--token-semantic-colors-surface-raised)',
                    }}
                  >
                    <div>
                      <p className="text-sm font-semibold text-primary">{biz.businessName}</p>
                      <p className="text-xs text-secondary">
                        {[biz.category, biz.city].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <Badge variant={selected ? 'success' : 'neutral'} size="sm">
                      {selected ? 'Selected' : biz.status}
                    </Badge>
                  </button>
                );
              })}
              {!activeBusinessId && <p role="status" className="text-sm text-secondary">Select the listing you want to continue.</p>}
              {bizPage.pagination.total > businesses.length && <Button type="button" variant="outline" size="sm" onClick={() => router.push('/vendor/businesses')}>View all saved listings</Button>}
              <div className="flex flex-wrap justify-between gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => goToStep(3)}>
                  Back
                </Button>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={!activeBusinessId} onClick={() => router.push(`/vendor/businesses/${activeBusinessId}/preview`)}>
                    Preview listing
                  </Button>
                  <Button type="button" variant="primary" size="sm" disabled={!activeBusinessId} onClick={() => router.push(`/vendor/businesses/${activeBusinessId}/overview`)}>
                    Resume listing setup
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleCreateListing(e)} noValidate className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Business / Listing Name"
                  placeholder="e.g. Anjuna Sunset Villa"
                  value={businessName}
                  onChangeText={setBusinessName}
                  required
                />
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="onboarding-category"
                    className="text-sm font-semibold text-secondary"
                  >
                    Category
                  </label>
                  <select
                    id="onboarding-category"
                    ref={categoryRef}
                    required
                    aria-invalid={!!categoryError}
                    aria-describedby={categoryError ? 'category-error' : undefined}
                    value={effectiveCategory}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setCategoryError('');
                    }}
                    className="min-h-11 rounded-control border border-default bg-surface px-3 text-sm text-primary focus:outline-none focus:ring-2"
                  >
                    <option value="" disabled>{categoryOptions.length ? 'Choose a category' : 'Categories unavailable'}</option>
                    {categoryOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {categoryError && <span id="category-error" role="alert" className="text-sm text-danger">{categoryError}</span>}
                </div>
              </div>

              <GeoCascadingSelects
                value={geo}
                onChange={(next) => setGeo(next)}
              />

              <Input
                label="Street Address"
                placeholder="Street, area, landmark"
                value={address}
                onChangeText={setAddress}
                helpText="Optional for a private draft."
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <PhoneInput
                  label="Business Phone"
                  required
                  inputRef={listingPhoneRef}
                  value={listingPhone}
                  error={listingPhoneError}
                  onChange={value => {
                    setListingPhoneInput(value);
                    setListingPhoneError('');
                  }}
                  defaultIso2={geo.countryIso2 || defaultIso}
                />
                <Input
                  label="Business Contact Email"
                  type="email"
                  value={listingEmail}
                  onChangeText={setListingEmailInput}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="onboarding-description"
                  className="block text-sm font-semibold text-secondary"
                >
                  Short Summary (Optional)
                </label>
                <textarea
                  id="onboarding-description"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Highlights travelers should know."
                  className="w-full rounded-control border border-default bg-surface px-3 py-2 text-sm text-primary focus:outline-none focus:ring-2"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => goToStep(3)}>
                  Back
                </Button>
                <Button type="submit" value="exit" variant="outline" disabled={createBusiness.isPending || draftUnknown || bizFetching}>
                  Save draft &amp; exit
                </Button>
                <Button type="submit" variant="primary" isLoading={createBusiness.isPending} disabled={draftUnknown || bizFetching}>
                  Create Draft &amp; Continue
                </Button>
              </div>
            </form>
          )}
        </Card>
      ) : null}

      {/* Step 5: Tiered Identity & KYC */}
      {activeStep === 5 ? (
        <Card variant="outlined" padding="lg" className="space-y-4">
          <div className="space-y-1">
            <Badge variant={kycDone ? 'success' : 'neutral'} size="sm">
              Step 5 · Optional for Drafts
            </Badge>
            <Typography variant="h2" weight="bold" color="textPrimary">
              Identity &amp; Verification (KYC)
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              You do not need documents to save a private draft. Prepare your services and photos first. Verification and publication are separate steps.
            </Typography>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {[
              {
                title: '1. Free Draft Listing',
                desc: 'Phone/email and listing details only. No PDF upload required.',
              },
              {
                title: '2. Wakeru Verified Badge',
                desc: 'Check the listing’s category-specific requirements. Use Masked Aadhaar only when requested; never upload unmasked Aadhaar.',
              },
              {
                title: '3. Payment requirements',
                desc: paymentExplanation,
              },
            ].map((tier) => (
              <div
                key={tier.title}
                className="rounded-xl border p-3"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
              >
                <p className="text-xs font-bold text-primary">{tier.title}</p>
                <p className="mt-1 text-xs text-secondary">{tier.desc}</p>
              </div>
            ))}
          </div>

          {!activeBusinessId ? (
            <p className="text-xs text-secondary">
              Select or create a listing in Step 4 to view its category-specific document checklist.
            </p>
          ) : verifLoading ? (
            <Skeleton height={80} />
          ) : verifError ? (
            <RetryErrorState
              title="Could not load KYC checklist"
              message="Retry to inspect required documents for this listing."
              onRetry={() => void refetchVerification()}
            />
          ) : (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
              style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
            >
              <div>
                <p className="text-sm font-semibold text-primary">
                  {activeBusiness?.businessName || 'Selected listing'} ·{' '}
                  {kycVerified ? 'Verified' : kycUnderReview ? 'Under Review' : verificationRaw ? 'Not verified' : 'Unconfirmed'}
                </p>
                <p className="text-xs text-secondary">
                  {requiredDocuments.length > 0
                    ? `Required for review: ${requiredDocuments.map((d) => d.label).join(', ')}`
                    : verificationRaw ? 'No mandatory documents listed by the current response. Review the full checklist.' : 'Current document requirements are unconfirmed.'}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => router.push(`/vendor/businesses/${activeBusinessId}/verification`)}
              >
                Open Document Checklist
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => goToStep(4)}>
              Back
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={() => goToStep(6)}>
              Review launch requirements
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Step 6: Payouts & Launch Summary */}
      {activeStep === 6 ? (
        <Card variant="outlined" padding="lg" className="space-y-4">
          <div className="space-y-1">
            <Badge variant={requiredDoneCount === 4 ? 'success' : 'warning'} size="sm">
              Step 6 · Final Review
            </Badge>
            <Typography variant="h2" weight="bold" color="textPrimary">
              Review launch requirements
            </Typography>
            <Typography variant="bodySm" color="textSecondary">
              Your draft progress is separate from approval or publication. Open the individual listing’s workspace to see its service, media, identity and payment requirements. Nothing is submitted or published here.
            </Typography>
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
            style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
          >
            <div>
              <p className="text-sm font-semibold text-primary">
                Listing payment requirements
              </p>
              <p className="text-xs text-secondary">
                {paymentExplanation}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!activeBusinessId}
              onClick={() => router.push(payoutRequired ? '/vendor/payouts' : `/vendor/businesses/${activeBusinessId}/verification`)}
            >
              {payoutRequired ? 'View payout requirements' : 'Review listing payment policy'}
            </Button>
          </div>

          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {STEP_META.map((item) => {
              const done = completionMap[item.step];
              return (
                <li
                  key={item.step}
                  className="flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  <span className="font-semibold text-primary">
                    {item.step}. {item.title}
                  </span>
                  <Badge variant={done ? 'success' : item.optional ? 'neutral' : 'warning'} size="sm">
                    {stepStatus(item.step)}
                  </Badge>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => goToStep(5)}>
              Back
            </Button>
            <div className="flex flex-wrap gap-2">
              {activeBusinessId ? (
                <Button type="button" variant="outline" size="sm" onClick={() => router.push(`/vendor/businesses/${activeBusinessId}/overview`)}>
                  Open listing setup
                </Button>
              ) : null}
              {activeBusinessId ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => router.push(`/vendor/businesses/${activeBusinessId}/preview`)}
                >
                  Preview Listing
                </Button>
              ) : null}
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => router.push('/vendor')}
              >
                Return to Vendor Hub
              </Button>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
