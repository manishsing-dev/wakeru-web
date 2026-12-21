'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import Image from 'next/image';
import { masterApi } from '@/api/master';
import { queryKeys } from '@/hooks/queryKeys';
import {
  useCreateVendorService,
  useDeleteVendorService,
  useMasterAmenities,
  useMasterCategoryItems,
  useMasterPriceUnits,
  useServiceBlueprints,
  useServiceTypes,
  useSubmitVendorService,
  useUpdateVendorService,
  useVendorBusinessDetail,
  useVendorManageServices,
  useVendorServices,
} from '@/hooks/useLocal';
import type { BusinessService, ServiceBlueprint } from '@/types/api';
import {
  resolveServiceStatusPresentation,
  resolveUnifiedBusinessLifecycle,
} from '@/features/vendor/statusModel';
import {
  buildCreateServicePayload,
  extractServiceDisplayFields,
  getPriceUnitsForServiceType,
  getServiceTypeOptionsForCategory,
  resolveServiceBlueprintSlug,
  type MasterUnitOption,
} from '@/constants/serviceCatalog';
import { normalizeApiError } from '@/lib/error';
import { DynamicSchemaForm, validateWebSchemaForm } from '@/features/vendor/DynamicSchemaForm';
import { BusinessDetailDrawer } from '@/features/vendor/BusinessDetailDrawer';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/design-system/components/Table';
import { Button } from '@/design-system/components/Button';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { showConfirmDialog } from '@/stores/dialog.store';
import { Badge } from '@/design-system/components/Badge';
import { Input } from '@/design-system/components/Input';
import { AppIcon } from '@/design-system/components/AppIcon';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { formatCurrency } from '@/lib/formatters';
import { toMajorUnits } from '@/lib/money';
import { parseServicePrice, servicePriceError } from '@/features/vendor/servicePrice';

const CATEGORY_FACILITIES_MAP: Record<string, string[]> = {
  room: [
    'Air Conditioning',
    'Free High-Speed Wi-Fi',
    'Private Balcony / Terrace',
    'Sea / Mountain View',
    'Complimentary Breakfast',
    'Swimming Pool Access',
    'Attached Private Bath',
    'Smart TV / OTT',
    'Room Service',
    'Workstation / Desk',
  ],
  table: [
    'Outdoor Garden Seating',
    'Vegetarian Friendly',
    'Vegan Options Available',
    'Craft Cocktails / Bar',
    'Live Acoustic Music',
    'Air Conditioned Seating',
    'Romantic Candlelight Setup',
    'Valet Parking',
  ],
  menu_item: [
    'Chef Special',
    'Gluten-Free',
    'Organic Ingredients',
    'Spicy',
    'Beverage Included',
  ],
  rental_unit: [
    'Automatic Transmission',
    'Manual Transmission',
    'Safety Helmet Included',
    'Comprehensive Insurance',
    'Unlimited Kilometers',
    'Phone Mount & USB Charger',
    '24/7 Roadside Assistance',
  ],
  activity: [
    'Certified Instructor',
    'Safety Gear & Lifevests',
    'Complimentary Photos/Videos',
    'Beginner Friendly',
    'First Aid Certified',
  ],
  tour: [
    'Licensed Tour Guide',
    'Hotel Pickup & Drop',
    'Complimentary Refreshments',
    'Audio Tour Headsets',
    'Entry Tickets Included',
  ],
  package: [
    'All-Inclusive Stays',
    'Guided Excursions',
    'Airport Transfers',
    'Daily Meals Included',
  ],
  other: [
    'Instant Confirmation',
    'Flexible Rescheduling',
    'Family Friendly',
    'Multi-language Support',
  ],
};

export default function ServicesPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = params.id as string;
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [serviceName, setServiceName] = useState('');
  const [selectedServiceType, setSelectedServiceType] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [sellingCurrency, setSellingCurrency] = useState('INR');
  const { data: marketplaceCountries } = useQuery({
    queryKey: ['vendor', 'selling-currency-countries'],
    queryFn: async () => (await masterApi.getGeoCountries()).data,
  });
  const sellingCurrencies = [...new Set(['INR', ...(marketplaceCountries?.flatMap(country =>
    /^[A-Z]{3}$/.test(country.currency) ? [country.currency] : [],
  ) ?? [])])].sort();
  const [priceUnit, setPriceUnit] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);
  const [maxCapacity, setMaxCapacity] = useState('2');
  const [selectedFacilities, setSelectedFacilities] = useState<string[]>([]);
  const [customFacility, setCustomFacility] = useState('');
  const [fetchedBlueprint, setFetchedBlueprint] = useState<ServiceBlueprint | null>(null);
  const [blueprintAttrs, setBlueprintAttrs] = useState<Record<string, unknown>>({});
  const [schemaErrors, setSchemaErrors] = useState<Record<string, string>>({});
  const [showCreateForm, setShowCreateForm] = useState(() => searchParams?.get('create') === '1');
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [editingService, setEditingService] = useState(false);
  const [editSvcName, setEditSvcName] = useState('');
  const [editSvcPrice, setEditSvcPrice] = useState('');
  const [editSvcPriceUnit, setEditSvcPriceUnit] = useState('');
  const [editSvcDesc, setEditSvcDesc] = useState('');
  const [editSvcCapacity, setEditSvcCapacity] = useState('');
  const [editSvcInventory, setEditSvcInventory] = useState('');
  const [editSvcAvailable, setEditSvcAvailable] = useState(true);
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});

  const { data: business } = useVendorBusinessDetail(id);
  const businessCategory = business?.category;
  const businessBlueprintId = business?.blueprintId;
  const {
    data: services = [],
    isLoading: loadingServices,
    error: servicesLoadError,
  } = useVendorServices(id);
  const { data: managedServices = [], isLoading: loadingManaged } =
    useVendorManageServices(id);
  const { data: availableServiceTypes = [] } = useServiceTypes(businessCategory);
  const serviceTypeOptions = useMemo(
    () => getServiceTypeOptionsForCategory(businessCategory, availableServiceTypes),
    [businessCategory, availableServiceTypes],
  );
  const serviceType = useMemo(() => {
    if (
      selectedServiceType &&
      serviceTypeOptions.some((opt) => opt.value === selectedServiceType)
    ) {
      return selectedServiceType;
    }
    return serviceTypeOptions[0]?.value || 'room';
  }, [selectedServiceType, serviceTypeOptions]);

  const { data: masterPriceUnits = [] } = useMasterPriceUnits(serviceType, businessCategory);
  const { data: masterAmenities = [] } = useMasterAmenities();
  const { data: masterCategoryItems = [] } = useMasterCategoryItems('amenities');
  const { data: serviceBlueprints = [] } = useServiceBlueprints();
  const createVendorServiceMutation = useCreateVendorService();
  const updateVendorServiceMutation = useUpdateVendorService();
  const submitVendorServiceMutation = useSubmitVendorService();
  const deleteVendorServiceMutation = useDeleteVendorService();
  const [saveAsDraft, setSaveAsDraft] = useState(false);

  const bizLifecycle = useMemo(
    () =>
      resolveUnifiedBusinessLifecycle({
        status: business?.status,
        kycState: business?.kycState,
        verificationStatus: business?.verificationStatus,
        isOpen: business?.isOpen,
        rejectionReason: business?.rejectionReason,
      }),
    [business],
  );

  const backendPriceUnits = useMemo<MasterUnitOption[]>(() => {
    return masterPriceUnits.map((u) => {
      const meta = (u.metadata && typeof u.metadata === 'object' ? u.metadata : {}) as {
        serviceTypes?: string[];
        categories?: string[];
      };
      return {
        slug: u.slug,
        name: u.name,
        description: u.description || '',
        serviceTypes: Array.isArray(meta.serviceTypes) ? meta.serviceTypes : [serviceType],
        ...(Array.isArray(meta.categories) ? { categories: meta.categories } : {}),
      };
    });
  }, [masterPriceUnits, serviceType]);

  const priceUnitOptions = useMemo(
    () => getPriceUnitsForServiceType(serviceType, businessCategory, backendPriceUnits),
    [serviceType, businessCategory, backendPriceUnits],
  );

  const localBlueprint = useMemo(() => {
    const slug = resolveServiceBlueprintSlug(serviceType, businessCategory);
    return (
      serviceBlueprints.find(
        (bp) =>
          (businessBlueprintId && bp.id === businessBlueprintId && serviceType === 'other') ||
          bp.masterItemSlug === slug,
      ) || null
    );
  }, [serviceType, businessCategory, businessBlueprintId, serviceBlueprints]);

  useEffect(() => {
    if (localBlueprint) return;
    let active = true;
    const slug = resolveServiceBlueprintSlug(serviceType, businessCategory);
    masterApi
      .getBlueprintBySlug(slug)
      .then((res: unknown) => {
        if (!active) return;
        const bp =
          res && typeof res === 'object' && 'data' in res
            ? (res as { data: ServiceBlueprint | null }).data
            : (res as ServiceBlueprint | null);
        setFetchedBlueprint(bp || null);
      })
      .catch(() => {
        if (active) setFetchedBlueprint(null);
      });
    return () => {
      active = false;
    };
  }, [localBlueprint, serviceType, businessCategory]);

  const blueprint = localBlueprint || (fetchedBlueprint?.masterItemSlug ===
    resolveServiceBlueprintSlug(serviceType, businessCategory) ? fetchedBlueprint : null);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const isPhotography = resolveServiceBlueprintSlug(serviceType, businessCategory) === 'photographer';
  const categorySlug = businessCategory || '';
  const { data: config } = useQuery({
    queryKey: queryKeys.masterAdmin.categoryConfig(categorySlug),
    queryFn: () => masterApi.getCategoryConfig(categorySlug),
    enabled: isPhotography && Boolean(categorySlug),
  });
  const suggestions = useMemo<string[]>(() => {
    if (!business) return [];
    if (!isPhotography) return CATEGORY_FACILITIES_MAP[serviceType] || CATEGORY_FACILITIES_MAP.other;
    const data = config?.data;
    if (!data || typeof data !== 'object' || !('masterGroups' in data)) return [];
    const groups = data.masterGroups;
    if (!Array.isArray(groups)) return [];
    const items = groups.find(group => group?.type === 'amenities')?.items;
    if (!Array.isArray(items)) return [];
    return items.map(item => item?.name).filter(name => typeof name === 'string' && name.trim());
  }, [business, config, isPhotography, serviceType]);
  const availableFacilities = Array.from(new Set([...suggestions, ...selectedFacilities]));
  const handleTypeChange = (newType: string) => {
    setSelectedServiceType(newType);
    setPriceUnit('');
    setBlueprintAttrs({});
    setSchemaErrors({});
    if (!isPhotography) {
      setSelectedFacilities(prev => prev.filter(name => !suggestions.includes(name)));
    }
    clearFieldError('priceUnit');
    clearFieldError('serviceType');
  };

  const displayServices = services.length > 0 ? services : managedServices;
  const loading = loadingServices && loadingManaged && displayServices.length === 0;
  const selectedService = displayServices.find(
    (service) => service.id === selectedServiceId,
  );
  const editPriceUnitOptions = useMemo(
    () =>
      getPriceUnitsForServiceType(
        selectedService?.serviceType || serviceType,
        business?.category,
      ),
    [selectedService?.serviceType, serviceType, business?.category],
  );

  const toggleFacility = (facility: string) => {
    setSelectedFacilities(prev =>
      prev.includes(facility) ? prev.filter(f => f !== facility) : [...prev, facility]
    );
  };

  const handleAddCustomFacility = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customFacility.trim()) return;
    if (!selectedFacilities.includes(customFacility.trim())) {
      setSelectedFacilities(prev => [...prev, customFacility.trim()]);
    }
    setCustomFacility('');
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const nextFieldErrors: Record<string, string> = {};
    if (serviceName.trim().length < 2) {
      nextFieldErrors.serviceName = 'Service name must be at least 2 characters.';
    }
    const priceMinor = parseServicePrice(price, sellingCurrency);
    if (priceMinor === null) nextFieldErrors.price = servicePriceError(sellingCurrency);
    if (!sellingCurrencies.includes(sellingCurrency)) {
      nextFieldErrors.price = 'Select a supported selling currency.';
    }
    if (!priceUnit.trim()) {
      nextFieldErrors.priceUnit = 'Select a standardized billing unit.';
    }
    const capNum = maxCapacity.trim() ? Number.parseInt(maxCapacity, 10) : undefined;
    if (capNum !== undefined && (!Number.isFinite(capNum) || capNum < 1)) {
      nextFieldErrors.maxCapacity = 'Capacity must be at least 1.';
    }
    if (imageUrl.trim() && !/^https?:\/\/\S+/i.test(imageUrl.trim())) {
      nextFieldErrors.imageUrl = 'Enter a valid http:// or https:// photo URL.';
    }

    const sErrs = validateWebSchemaForm(blueprint?.vendorFormSchema, blueprintAttrs);
    setSchemaErrors(sErrs);

    if (priceMinor === null || Object.keys(nextFieldErrors).length > 0 || Object.keys(sErrs).length > 0) {
      setFieldErrors(nextFieldErrors);
      const firstErr = Object.values(nextFieldErrors)[0] || Object.values(sErrs)[0];
      setError(firstErr || 'Please review the highlighted fields.');
      return;
    }

    setFieldErrors({});
    try {
      const basePayload = buildCreateServicePayload({
        serviceName,
        serviceType: serviceType || 'other',
        basePriceMinor: priceMinor,
        currency: sellingCurrency,
        priceUnit,
        description,
        maxCapacity: capNum,
        imageUrl,
        facilities: selectedFacilities,
        blueprintAttributes: blueprintAttrs,
      });
      const configuredUnits = Number(blueprintAttrs.totalUnits);
      if (blueprintAttrs.totalUnits != null && blueprintAttrs.totalUnits !== '' &&
          (!Number.isInteger(configuredUnits) || configuredUnits < 1 || configuredUnits > 500)) {
        setError('Enter a whole unit count between 1 and 500.');
        return;
      }
      const inventory = configuredUnits > 0 ? { totalInventory: configuredUnits } : {};
      const servicePayload = { ...basePayload, ...inventory };
      const payload = saveAsDraft ? { ...servicePayload, status: 'draft' as const, isAvailable: false } : servicePayload;

      const createdRes = await createVendorServiceMutation.mutateAsync({
        businessId: id,
        data: payload,
      });
      const resultingStatus = String(createdRes?.data?.status || '').toLowerCase();

      setSuccess(
        resultingStatus === 'draft'
          ? `Service "${serviceName.trim()}" saved as draft.`
          : resultingStatus === 'pending_review'
            ? `Service "${serviceName.trim()}" submitted for moderation review (auto-publishes once your listing is approved live).`
            : `Service "${serviceName.trim()}" published to your catalog.`,
      );
      setSaveAsDraft(false);
      setShowCreateForm(false);
      setServiceName('');
      setPrice('');
      setPriceUnit('');
      setDescription('');
      setImageUrl('');
      setPreviewFailed(false);
      setMaxCapacity('2');
      setSelectedFacilities([]);
      setBlueprintAttrs({});
      setSchemaErrors({});
    } catch (err: unknown) {
      const normalized = normalizeApiError(err);
      if (normalized.fieldErrors) {
        setFieldErrors(normalized.fieldErrors);
      }
      setError(normalized.message);
    }
  };

  const handleDelete = (serviceId: string) => {
    showConfirmDialog({
      title: 'Delete Service',
      message: 'Remove this service from your catalog? Existing bookings are preserved.',
      confirmLabel: 'Delete Service',
      destructive: true,
      onConfirm: async () => {
        setError(null);
        try {
          await deleteVendorServiceMutation.mutateAsync({ serviceId, businessId: id });
          setSelectedServiceId(null);
          setSuccess('Service removed cleanly.');
        } catch (err: unknown) {
          setError(normalizeApiError(err).message);
        }
      },
    });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <PageHeader
        pattern
        eyebrow="Catalog"
        title="Services & Pricing"
        subtitle="Configure bookable offerings, master billing units, and capacity."
        backLabel="Businesses"
        onBack={() => router.push('/vendor')}
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowCreateForm((open) => !open)}
            leftIcon={<AppIcon name={showCreateForm ? 'x' : 'plus'} size={14} />}
          >
            {showCreateForm ? 'Close form' : 'Add service'}
          </Button>
        }
      />

      <BusinessNavTabs businessId={id} activeTab="services" />

      {!bizLifecycle.isLiveOrApproved && business ? (
        <div
          className="rounded-xl border p-3 text-xs text-secondary"
          style={{
            borderColor: 'var(--token-semantic-colors-border-light)',
            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
          }}
        >
          <strong className="text-primary">Approval Policy:</strong>{' '}
          This listing is currently <strong>{bizLifecycle.label}</strong>. New services save as{' '}
          <strong>Draft</strong> or enter <strong>Pending Review</strong> and become publicly bookable once verified.
        </div>
      ) : null}

      {(error || servicesLoadError) && (
        <div role="alert" className="p-3 bg-feedback-error-background text-feedback-error-text rounded-md border border-feedback-error-border text-sm">
          {error || normalizeApiError(servicesLoadError).message}
        </div>
      )}

      {success && (
        <div className="p-3 bg-feedback-success-background text-feedback-success-text rounded-md border border-feedback-success-border">
          {success}
        </div>
      )}

      {showCreateForm ? (
      <form onSubmit={handleCreateService} className="space-y-5 rounded-xl border border-default bg-surface p-4 shadow-sm">
        <div className="border-b border-default pb-3">
          <h2 className="text-lg font-bold text-primary">
            + Add New Service or Offering
          </h2>
          <p className="text-xs text-secondary">
            Configure pricing, category-specific facilities, and visual representations for travelers.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="Service Name"
            required
            value={serviceName}
            error={fieldErrors.serviceName}
            onChange={(e) => {
              setServiceName(e.target.value);
              clearFieldError('serviceName');
            }}
            placeholder="e.g. Deluxe Sea-View Room, Yamaha Aerox 155, Scuba Intro Dive"
          />

          <div>
            <label htmlFor="create-service-type" className="block text-sm font-medium mb-1">
              Service Type / Category *
            </label>
            <select
              id="create-service-type"
              value={serviceType}
              onChange={(e) => handleTypeChange(e.target.value)}
              className="w-full px-3 py-2 border border-default rounded-md bg-surface text-primary text-sm"
            >
              {serviceTypeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {fieldErrors.serviceType ? (
              <p className="mt-1 text-xs text-error">{fieldErrors.serviceType}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="service-currency" className="block text-sm font-medium mb-1">Selling currency</label>
            <select
              id="service-currency"
              value={sellingCurrency}
              onChange={(event) => {
                setSellingCurrency(event.target.value);
                clearFieldError('price');
                clearFieldError('basePriceMinor');
              }}
              className="w-full rounded-control border border-default bg-surface px-3 py-2 text-sm"
            >
              {sellingCurrencies.map(currency => <option key={currency}>{currency}</option>)}
            </select>
          </div>
          <Input
            label={`Price (${sellingCurrency})`}
            required
            type="number"
            step="any"
            min="0"
            value={price}
            error={fieldErrors.price || fieldErrors.basePriceMinor}
            onChange={(e) => {
              setPrice(e.target.value);
              clearFieldError('price');
              clearFieldError('basePriceMinor');
            }}
            placeholder="e.g. 2400"
          />

          <div>
            <label htmlFor="create-price-unit" className="block text-sm font-medium mb-1">
              Price Unit *
            </label>
            <select
              id="create-price-unit"
              value={priceUnit}
              onChange={(e) => {
                setPriceUnit(e.target.value);
                clearFieldError('priceUnit');
              }}
              aria-invalid={fieldErrors.priceUnit ? 'true' : undefined}
              className="w-full px-3 py-2 border border-default rounded-md bg-surface text-primary text-sm"
            >
              <option value="">Select billing unit...</option>
              {priceUnitOptions.map((unit) => (
                <option key={unit.slug} value={unit.name}>
                  {unit.name}{unit.description ? ` — ${unit.description}` : ''}
                </option>
              ))}
            </select>
            {fieldErrors.priceUnit ? (
              <p className="mt-1 text-xs text-error">{fieldErrors.priceUnit}</p>
            ) : null}
          </div>

          <Input
            label="Max Guests / Capacity"
            type="number"
            min="1"
            value={maxCapacity}
            error={fieldErrors.maxCapacity}
            onChange={(e) => {
              setMaxCapacity(e.target.value);
              clearFieldError('maxCapacity');
            }}
            placeholder="e.g. 2"
          />

          <Input
            label="Service Photo URL (optional)"
            value={imageUrl}
            error={fieldErrors.imageUrl || fieldErrors['images.0.url']}
            onChange={(e) => {
              setImageUrl(e.target.value);
              setPreviewFailed(false);
              clearFieldError('imageUrl');
              clearFieldError('images.0.url');
            }}
            placeholder="https://images.unsplash.com/..."
          />
        </div>

        {imageUrl.trim() && !previewFailed && (
          <div className="flex items-center gap-3 p-3 bg-surface-muted rounded-lg">
            <Image
              src={imageUrl}
              alt="Preview"
              width={64}
              height={64}
              unoptimized
              className="w-16 h-16 object-cover rounded-md border border-default"
              onError={() => setPreviewFailed(true)}
            />
            <div className="text-xs text-secondary">
              <span className="font-semibold block text-primary">Photo Preview</span>
              This image will be showcased to travelers on the booking card and digital voucher.
            </div>
          </div>
        )}

        <div>
          <label htmlFor="create-service-description" className="block text-sm font-medium mb-1">Service Description</label>
          <textarea
            id="create-service-description"
            value={description}
            onChange={e => setDescription(e.target.value)}
            rows={2}
            className="w-full px-3 py-2 border border-default rounded-md bg-surface text-primary text-sm"
            placeholder={serviceType === 'room'
              ? 'Describe room amenities, check-in arrangements, and what is included.'
              : 'Describe what is included, what guests should bring, and any restrictions.'}
          />
        </div>

        <div className="space-y-2 pt-2 border-t border-default">
          <div className="flex items-center justify-between">
            <label className="block text-sm font-semibold text-primary">
              Facilities &amp; Included Amenities ({selectedFacilities.length} selected)
            </label>
            <span className="text-xs text-muted">
              Tap chips to toggle
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {isPhotography && !suggestions.length && (
              <p className="text-xs text-secondary">Add your own inclusions below.</p>
            )}
            {availableFacilities.map((facility) => {
              const isSelected = selectedFacilities.includes(facility);
              return (
                <button
                  type="button"
                  key={facility}
                  aria-pressed={isSelected}
                  onClick={() => toggleFacility(facility)}
                  className={`text-xs px-3 py-1.5 rounded-full transition-all border font-medium flex items-center gap-1 ${
                    isSelected
                      ? 'bg-primary text-inverse border-primary shadow-sm'
                      : 'bg-surface-muted text-secondary border-default hover:text-primary'
                  }`}
                >
                  <span>{isSelected ? '✓' : '+'}</span>
                  <span>{facility}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              type="text"
              value={customFacility}
              onChange={e => setCustomFacility(e.target.value)}
              aria-label="Custom amenity"
              placeholder="Add other custom amenity..."
              className="text-xs px-3 py-1.5 border border-default rounded-lg bg-surface text-primary flex-1 max-w-xs"
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomFacility(e);
                }
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={handleAddCustomFacility} className="text-xs">
              + Add Amenity
            </Button>
          </div>
        </div>

        <DynamicSchemaForm
          title="Blueprint Category Attributes"
          schema={blueprint?.vendorFormSchema}
          values={blueprintAttrs}
          onChange={setBlueprintAttrs}
          errors={schemaErrors}
        />

        <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
          <Button
            type="submit"
            variant="outline"
            onClick={() => setSaveAsDraft(true)}
            disabled={createVendorServiceMutation.isPending}
          >
            Save Draft
          </Button>
          <Button
            type="submit"
            variant="primary"
            onClick={() => setSaveAsDraft(false)}
            disabled={createVendorServiceMutation.isPending}
          >
            {createVendorServiceMutation.isPending
              ? 'Saving Service...'
              : bizLifecycle.isLiveOrApproved
                ? 'Publish Service'
                : 'Submit Service for Review'}
          </Button>
        </div>
      </form>
      ) : null}

      {loading ? (
        <p className="text-secondary">Loading catalogue...</p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-primary">Services</h2>
            <div className="flex items-center gap-3">
              {availableServiceTypes.length > 0 && (
                <span className="text-[11px] text-secondary">
                  Types: {availableServiceTypes.slice(0, 4).join(', ')}
                </span>
              )}
              {serviceBlueprints.length > 0 && (
                <span className="text-[11px] text-secondary">
                  · Blueprints: {serviceBlueprints.length}
                </span>
              )}
              {masterPriceUnits.length > 0 && (
                <span className="text-[11px] text-secondary">
                  · Units: {masterPriceUnits.slice(0, 3).map((u) => u.name || u.slug).join(', ')}
                </span>
              )}
              {(masterAmenities.length > 0 || masterCategoryItems.length > 0) && (
                <span className="text-[11px] text-secondary">
                  · Amenities: {masterAmenities.length || masterCategoryItems.length}
                </span>
              )}
              <span className="text-xs text-secondary">{displayServices.length} listed</span>
            </div>
          </div>

          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Service</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Type</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Price</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Capacity</TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">Status</TableHead>
                <TableHead className="!h-9 !px-2 !py-2">
                  <span className="sr-only">View details</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayServices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="!py-8 text-center text-xs text-secondary">
                    No services yet. Add a service to make it available for booking.
                  </TableCell>
                </TableRow>
              ) : (
                displayServices.map(service => {
                  const sName = service.serviceName || service.name || 'Unnamed';
                  const pMinor = service.basePriceMinor ?? service.priceMinor ?? 0;
                  const { imageUrl: rowImageUrl } = extractServiceDisplayFields(service);

                  return (
                    <TableRow
                      key={service.id}
                      tabIndex={0}
                      aria-selected={selectedServiceId === service.id}
                      onClick={() => setSelectedServiceId(service.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedServiceId(service.id);
                        }
                      }}
                      className="cursor-pointer outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-inset"
                      style={{
                        backgroundColor:
                          selectedServiceId === service.id
                            ? 'var(--token-semantic-colors-interaction-primary-soft)'
                            : undefined,
                      }}
                    >
                      <TableCell className="!px-3 !py-2">
                        <div className="flex items-center gap-3">
                          {rowImageUrl ? (
                            <Image
                              src={rowImageUrl}
                              alt={sName}
                              width={30}
                              height={30}
                              unoptimized
                              className="h-8 w-8 shrink-0 rounded-md border border-default object-cover"
                            />
                          ) : (
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-surface-muted text-xs">
                              <AppIcon name="package" size={14} />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-primary">{sName}</p>
                            <p className="mt-0.5 max-w-56 truncate text-[10px] text-tertiary">
                              {service.description || 'No description'}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="!px-3 !py-2">
                        <span className="rounded-full bg-surface-muted px-2 py-1 text-[10px] capitalize text-secondary">
                          {service.serviceType || 'other'}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap !px-3 !py-2">
                        <p className="text-xs font-semibold text-primary">
                          {formatCurrency(toMajorUnits(pMinor, service.currency), service.currency || 'INR')}
                        </p>
                        <p className="mt-0.5 text-[10px] text-tertiary">
                          {service.priceUnit || 'per unit'}
                        </p>
                      </TableCell>
                      <TableCell className="!px-3 !py-2 text-xs text-secondary">
                        {service.maxCapacity ?? service.capacity ?? '—'}
                      </TableCell>
                      <TableCell className="!px-3 !py-2">
                        {(() => {
                          const presentation = resolveServiceStatusPresentation(service);
                          return (
                            <div className="space-y-0.5">
                              <Badge variant={presentation.variant} size="sm">
                                {presentation.label}
                              </Badge>
                              {service.status === 'rejected' && service.rejectionReason ? (
                                <p className="max-w-44 truncate text-[10px] text-error">
                                  {service.rejectionReason}
                                </p>
                              ) : null}
                            </div>
                          );
                        })()}
                      </TableCell>
                      <TableCell className="!px-2 !py-2">
                        <AppIcon name="chevron-right" size={14} color="var(--token-semantic-colors-text-tertiary)" />
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {selectedService ? (
        <BusinessDetailDrawer
          eyebrow={`Service details · ${selectedService.serviceType || 'other'}`}
          title={selectedService.serviceName || selectedService.name || 'Unnamed service'}
          subtitle={`Service ID ${selectedService.id}`}
          onClose={() => {
            setEditingService(false);
            setSelectedServiceId(null);
          }}
          headerActions={
            (() => {
              const presentation = resolveServiceStatusPresentation(selectedService);
              return (
                <Badge variant={presentation.variant} size="sm">
                  {presentation.label}
                </Badge>
              );
            })()
          }
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingService(false);
                  setSelectedServiceId(null);
                }}
              >
                Close
              </Button>
              {resolveServiceStatusPresentation(selectedService).canSubmit ? (
                <Button
                  variant="primary"
                  size="sm"
                  loading={submitVendorServiceMutation.isPending}
                  onClick={async () => {
                    try {
                      await submitVendorServiceMutation.mutateAsync({
                        businessId: id,
                        serviceId: selectedService.id,
                      });
                      setSuccess('Service submitted for moderation review.');
                    } catch (err) {
                      setError(normalizeApiError(err).message);
                    }
                  }}
                >
                  {selectedService.status === 'rejected'
                    ? 'Resubmit for Review'
                    : bizLifecycle.isLiveOrApproved
                      ? 'Publish Service'
                      : 'Submit for Review'}
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditSvcName(selectedService.serviceName || selectedService.name || '');
                  setEditSvcPrice(
                    String(toMajorUnits(selectedService.basePriceMinor ?? selectedService.priceMinor ?? 0, selectedService.currency)),
                  );
                  setEditSvcPriceUnit(selectedService.priceUnit || '');
                  setEditSvcInventory(String(selectedService.totalInventory ?? 1));
                  setEditSvcDesc(selectedService.description || '');
                  setEditSvcCapacity(
                    String(selectedService.maxCapacity ?? selectedService.capacity ?? ''),
                  );
                  setEditSvcAvailable(
                    selectedService.isAvailable !== false && selectedService.status !== 'paused',
                  );
                  setEditFieldErrors({});
                  setEditingService((v) => !v);
                }}
              >
                {editingService ? 'Cancel Edit' : 'Edit Service'}
              </Button>
              <Button variant="danger" size="sm" onClick={() => void handleDelete(selectedService.id)}>
                Delete service
              </Button>
            </>
          }
        >
          {editingService ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                const nextErrs: Record<string, string> = {};
                const currency = selectedService.currency || 'INR';
                const priceMinor = parseServicePrice(editSvcPrice, currency);
                const isRoom = selectedService.serviceType === 'room';
                const inventory = Number(editSvcInventory);
                const inventoryChanged = isRoom && inventory !== (selectedService.totalInventory ?? 1);
                if (isRoom && (!Number.isInteger(inventory) || inventory < 1 || inventory > 500)) {
                  nextErrs.totalInventory = 'Enter a whole unit count between 1 and 500.';
                }
                if (!editSvcName.trim() || editSvcName.trim().length < 2) {
                  nextErrs.serviceName = 'Service title must be at least 2 characters.';
                }
                if (priceMinor === null) {
                  nextErrs.basePriceMinor = servicePriceError(currency);
                }
                if (!editSvcPriceUnit.trim()) {
                  nextErrs.priceUnit = 'Select a billing unit.';
                }
                if (priceMinor === null || Object.keys(nextErrs).length > 0) {
                  setEditFieldErrors(nextErrs);
                  return;
                }
                setEditFieldErrors({});
                const capNum = editSvcCapacity ? Number.parseInt(editSvcCapacity, 10) : undefined;
                const payload = {
                  serviceName: editSvcName.trim(),
                  basePriceMinor: priceMinor,
                  ...(inventoryChanged ? {
                    totalInventory: inventory,
                    attributes: { ...selectedService.attributes, totalUnits: inventory },
                  } : {}),
                  priceUnit: editSvcPriceUnit.trim(),
                  description: editSvcDesc.trim() || undefined,
                  maxCapacity:
                    capNum !== undefined && Number.isFinite(capNum) && capNum > 0
                      ? capNum
                      : undefined,
                  isAvailable: editSvcAvailable,
                  status: (editSvcAvailable ? 'published' :
                    selectedService.status === 'draft' ? 'draft' : 'paused') as BusinessService['status'],
                };
                try {
                  await updateVendorServiceMutation.mutateAsync({
                    serviceId: selectedService.id,
                    businessId: id,
                    data: payload,
                  });
                  setEditingService(false);
                  setSuccess('Service updated successfully.');
                } catch (err) {
                  const normalized = normalizeApiError(err);
                  if (normalized.fieldErrors) setEditFieldErrors(normalized.fieldErrors);
                  setError(normalized.message);
                }
              }}
              className="space-y-3"
            >
              <Input
                label="Service Title"
                required
                value={editSvcName}
                error={editFieldErrors.serviceName}
                onChangeText={setEditSvcName}
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label={`Price (${selectedService.currency || 'INR'})`}
                  required
                  type="number"
                  min="0"
                  step="any"
                  value={editSvcPrice}
                  error={editFieldErrors.basePriceMinor}
                  onChangeText={setEditSvcPrice}
                />
                <div>
                  <label htmlFor="edit-price-unit" className="mb-1 block text-xs font-semibold text-secondary">
                    Price Unit *
                  </label>
                  <select
                    id="edit-price-unit"
                    value={editSvcPriceUnit}
                    onChange={(e) => setEditSvcPriceUnit(e.target.value)}
                    className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary"
                  >
                    <option value="">Select billing unit...</option>
                    {editPriceUnitOptions.map((unit) => (
                      <option key={unit.slug} value={unit.name}>
                        {unit.name}
                      </option>
                    ))}
                  </select>
                  {editFieldErrors.priceUnit ? (
                    <p className="mt-1 text-xs text-error">{editFieldErrors.priceUnit}</p>
                  ) : null}
                </div>
              </div>
              <Input
                label="Max Capacity"
                type="number"
                min="1"
                value={editSvcCapacity}
                onChangeText={setEditSvcCapacity}
              />
              {selectedService.serviceType === 'room' ? (
                <Input
                  label="Sellable rooms / units"
                  type="number"
                  min="1"
                  max="500"
                  value={editSvcInventory}
                  error={editFieldErrors.totalInventory}
                  onChangeText={setEditSvcInventory}
                />
              ) : null}
              <Input
                label="Description"
                value={editSvcDesc}
                onChangeText={setEditSvcDesc}
              />
              <label className="flex items-center gap-2 text-xs font-medium text-primary">
                <input
                  type="checkbox"
                  checked={editSvcAvailable}
                  onChange={(e) => setEditSvcAvailable(e.target.checked)}
                />
                Available for traveler bookings
              </label>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={updateVendorServiceMutation.isPending}
                >
                  Save Service
                </Button>
              </div>
            </form>
          ) : (
          <div className="space-y-4">
            {(() => {
              const { imageUrl: drawerImg, facilities: drawerFacilities } =
                extractServiceDisplayFields(selectedService);
              const extraAttrs = Object.entries(selectedService.attributes || {}).filter(
                ([k]) => k !== 'facilities',
              );
              return (
                <>
                  {drawerImg ? (
                    <Image
                      src={drawerImg}
                      alt={selectedService.serviceName || selectedService.name || 'Service'}
                      width={800}
                      height={420}
                      unoptimized
                      className="h-44 w-full rounded-xl border border-default object-cover"
                    />
                  ) : null}

                  {selectedService.status === 'rejected' && selectedService.rejectionReason ? (
                    <div role="alert" className="rounded-lg border border-feedback-error-border bg-feedback-error-background p-3 text-xs text-feedback-error-text">
                      <strong>Changes Requested by Admin:</strong> {selectedService.rejectionReason}
                    </div>
                  ) : null}

                  <dl className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                      <dt className="text-[10px] uppercase tracking-wide text-tertiary">Price</dt>
                      <dd className="mt-1 text-sm font-bold text-primary">
                        {formatCurrency(
                          toMajorUnits(selectedService.basePriceMinor ?? selectedService.priceMinor ?? 0, selectedService.currency),
                          selectedService.currency || 'INR',
                        )}
                        <span className="ml-1 text-xs font-normal text-secondary">
                          {selectedService.priceUnit || 'per unit'}
                        </span>
                      </dd>
                    </div>
                    <div className="rounded-lg border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                      <dt className="text-[10px] uppercase tracking-wide text-tertiary">Capacity</dt>
                      <dd className="mt-1 text-sm font-semibold text-primary">
                        {selectedService.maxCapacity ?? selectedService.capacity ?? 'Not specified'}
                      </dd>
                    </div>
                    {selectedService.totalInventory !== undefined ? (
                      <div className="rounded-lg border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                        <dt className="text-[10px] uppercase tracking-wide text-tertiary">Sellable inventory</dt>
                        <dd className="mt-1 text-sm font-semibold text-primary">{selectedService.totalInventory}</dd>
                        {selectedService.serviceType === 'room' && selectedService.attributes?.totalUnits != null &&
                          Number(selectedService.attributes.totalUnits) !== selectedService.totalInventory ? (
                          <dd className="mt-1 text-xs text-secondary">
                            Bookings use this count. Edit the service to reconcile it with the previously configured total units.
                          </dd>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="rounded-lg border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                      <dt className="text-[10px] uppercase tracking-wide text-tertiary">Booking</dt>
                      <dd className="mt-1 text-sm font-semibold text-primary">
                        {selectedService.instantBook ? 'Instant booking' : 'Request to book'}
                      </dd>
                    </div>
                  </dl>

                  <section>
                    <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Description</h3>
                    <p className="whitespace-pre-wrap rounded-xl border p-3 text-sm leading-relaxed text-primary"
                      style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                      {selectedService.description || 'No description provided.'}
                    </p>
                  </section>

                  {drawerFacilities.length > 0 ? (
                    <section>
                      <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Facilities &amp; amenities</h3>
                      <div className="flex flex-wrap gap-1.5">
                        {drawerFacilities.map((facility) => (
                          <Badge key={facility} variant="secondary" size="sm">{facility}</Badge>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  {extraAttrs.length > 0 ? (
                    <section>
                      <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">Additional attributes</h3>
                      <dl className="space-y-2 rounded-xl border p-3"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                        {extraAttrs.map(([label, value]) => (
                          <div key={label} className="flex items-start justify-between gap-4 text-xs">
                            <dt className="capitalize text-secondary">{label.replace(/([A-Z])/g, ' $1')}</dt>
                            <dd className="text-right font-medium text-primary">
                              {Array.isArray(value) ? value.join(', ') : String(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ) : null}
                </>
              );
            })()}
          </div>
          )}
        </BusinessDetailDrawer>
      ) : null}
    </div>
  );
}
