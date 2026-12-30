'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { masterApi } from '@/api/master';
import {
  useCreateVendorService,
  useDeleteVendorService,
  useServiceCatalog,
  useSubmitVendorService,
  useUpdateVendorService,
  useVendorBusinessDetail,
  useVendorManageServices,
  useVendorServices,
} from '@/hooks/useLocal';
import { useRegionStore } from '@/stores/region.store';
import type { BusinessService, CatalogMappingStatus } from '@/types/api';
import {
  resolveServiceStatusPresentation,
  resolveUnifiedBusinessLifecycle,
} from '@/features/vendor/statusModel';
import {
  ROOM_ONLY_ATTR_KEYS,
  buildCreateServicePayload,
  buildUpdateServicePayload,
  extractServiceDisplayFields,
  filterBlueprintSchemaForCapabilities,
  normalizeCatalogSlug,
  normalizePriceUnitKey,
  resolvePriceUnitLabel,
  resolveServiceTypeLabel,
  stripIncompatibleServiceAttributes,
} from '@/constants/serviceCatalog';
import { normalizeApiError } from '@/lib/error';
import { vendorServiceDirectoryState } from '@/lib/vendorServiceDirectory';
import { DynamicSchemaForm, validateWebSchemaForm } from '@/features/vendor/DynamicSchemaForm';
import { BusinessDetailDrawer } from '@/features/vendor/BusinessDetailDrawer';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/components/Table';
import { Button } from '@/design-system/components/Button';
import { PageHeader } from '@/design-system/components/CompactShellPrimitives';
import { showConfirmDialog } from '@/stores/dialog.store';
import { Badge } from '@/design-system/components/Badge';
import { Input } from '@/design-system/components/Input';
import { AppIcon } from '@/design-system/components/AppIcon';
import { BusinessNavTabs } from '@/features/vendor/BusinessNavTabs';
import { formatCurrency } from '@/lib/formatters';
import { toMajorUnits } from '@/lib/money';
import { defaultServiceSellingCurrency, parseServicePrice, serviceCurrencyCode, servicePriceError, serviceSellingCurrencies } from '@/features/vendor/servicePrice';

const BLOCKING_MAPPING_STATUSES = new Set<CatalogMappingStatus>([
  'unknown',
  'retired',
  'incompatible',
]);

interface FacilityPickerProps {
  idPrefix: string;
  suggestions: string[];
  selected: string[];
  customValue: string;
  isLoadingCatalog: boolean;
  emptyMessage: string;
  onToggle: (facility: string) => void;
  onCustomValueChange: (val: string) => void;
  onAddCustom: () => void;
}

function FacilityPicker({
  idPrefix,
  suggestions,
  selected,
  customValue,
  isLoadingCatalog,
  emptyMessage,
  onToggle,
  onCustomValueChange,
  onAddCustom,
}: FacilityPickerProps) {
  const options = Array.from(new Set([...suggestions, ...selected]));
  return (
    <div className="space-y-2 pt-2 border-t border-default">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-sm font-semibold text-primary">
          Facilities &amp; Included Amenities ({selected.length} selected)
        </label>
        <span className="text-xs text-muted">Tap chips to toggle</span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {isLoadingCatalog ? (
          <p className="text-xs text-secondary">Loading regional facilities...</p>
        ) : options.length === 0 ? (
          <p className="text-xs text-secondary">{emptyMessage}</p>
        ) : (
          options.map((facility) => {
            const isSelected = selected.includes(facility);
            return (
              <button
                type="button"
                key={facility}
                aria-pressed={isSelected}
                onClick={() => onToggle(facility)}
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
          })
        )}
      </div>

      <div className="flex items-center gap-2 pt-2">
        <input
          id={`${idPrefix}-custom-facility`}
          type="text"
          value={customValue}
          onChange={(e) => onCustomValueChange(e.target.value)}
          aria-label="Custom amenity"
          placeholder="Add other custom amenity..."
          className="text-xs px-3 py-1.5 border border-default rounded-lg bg-surface text-primary flex-1 max-w-xs"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onAddCustom();
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={onAddCustom} className="text-xs">
          + Add Amenity
        </Button>
      </div>
    </div>
  );
}

export default function ServicesPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = params.id as string;
  const storeRegion = useRegionStore((s) => s.regionCode);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Create form state
  const [serviceName, setServiceName] = useState('');
  const [selectedServiceType, setSelectedServiceType] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [selectedSellingCurrency, setSelectedSellingCurrency] = useState<string | null>(null);
  const [priceUnit, setPriceUnit] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);
  const [maxCapacity, setMaxCapacity] = useState('2');
  const [totalInventory, setTotalInventory] = useState('1');
  const [selectedFacilities, setSelectedFacilities] = useState<string[]>([]);
  const [customFacility, setCustomFacility] = useState('');
  const [blueprintAttrs, setBlueprintAttrs] = useState<Record<string, unknown>>({});
  const [schemaErrors, setSchemaErrors] = useState<Record<string, string>>({});
  const [showCreateForm, setShowCreateForm] = useState(() => searchParams?.get('create') === '1');
  const [saveAsDraft, setSaveAsDraft] = useState(false);

  // Drawer / Edit form state
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [editingService, setEditingService] = useState(false);
  const [editSvcType, setEditSvcType] = useState('');
  const [editSvcName, setEditSvcName] = useState('');
  const [editSvcPrice, setEditSvcPrice] = useState('');
  const [editSvcPriceUnit, setEditSvcPriceUnit] = useState('');
  const [editSvcDesc, setEditSvcDesc] = useState('');
  const [editSvcCapacity, setEditSvcCapacity] = useState('');
  const [editSvcInventory, setEditSvcInventory] = useState('1');
  const [editSvcImageUrl, setEditSvcImageUrl] = useState('');
  const [editPreviewFailed, setEditPreviewFailed] = useState(false);
  const [editSvcFacilities, setEditSvcFacilities] = useState<string[]>([]);
  const [editCustomFacility, setEditCustomFacility] = useState('');
  const [editBlueprintAttrs, setEditBlueprintAttrs] = useState<Record<string, unknown>>({});
  const [editSvcAvailable, setEditSvcAvailable] = useState(true);
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});
  const [editSchemaErrors, setEditSchemaErrors] = useState<Record<string, string>>({});

  const { data: business, isLoading: businessLoading, refetch: refetchBusiness } = useVendorBusinessDetail(id);
  const businessCategory = business?.category;
  const regionCode = (business?.regionCode || storeRegion || 'IN').toUpperCase();

  const { data: marketplaceCountries, isLoading: currencyLoading, isError: currencyError, refetch: refetchCurrencies } = useQuery({
    queryKey: ['vendor', 'selling-currency-countries'],
    queryFn: async () => (await masterApi.getGeoCountries()).data,
  });
  const sellingCurrencies = useMemo(()=>serviceSellingCurrencies(marketplaceCountries),[marketplaceCountries]);
  const sellingCurrency = selectedSellingCurrency ?? defaultServiceSellingCurrency(business,marketplaceCountries);

  const servicesRead = useVendorServices(id);
  const managedServicesRead = useVendorManageServices(id);
  const directory = vendorServiceDirectoryState(servicesRead, managedServicesRead);
  const retryServices = () => {
    void servicesRead.refetch();
    void managedServicesRead.refetch();
  };

  // Unified API-backed regional service catalog (shared by Create, Edit, Table, and Drawer)
  const baseCatalogQuery = useServiceCatalog({
    category: businessCategory,
    regionCode,
    enabled: Boolean(businessCategory),
  });
  const baseCatalog = baseCatalogQuery.data;
  const activeServiceTypeOptions = useMemo(
    () => baseCatalog?.serviceTypes ?? [],
    [baseCatalog],
  );

  const createServiceType = useMemo(() => {
    if (
      selectedServiceType &&
      activeServiceTypeOptions.some((opt) => opt.slug === selectedServiceType)
    ) {
      return selectedServiceType;
    }
    return activeServiceTypeOptions[0]?.slug || '';
  }, [selectedServiceType, activeServiceTypeOptions]);

  const createCatalogQuery = useServiceCatalog({
    category: businessCategory,
    serviceType: createServiceType,
    regionCode,
    enabled: Boolean(businessCategory && createServiceType),
  });
  const createCatalog = createCatalogQuery.data;
  const createSelectedMeta = createCatalog?.selectedService;
  const createCapabilities = createSelectedMeta?.capabilities ?? null;
  const createPriceUnitOptions = useMemo(
    () => createCatalog?.priceUnits ?? [],
    [createCatalog],
  );
  const createFacilitySuggestions = useMemo(
    () => (createCatalog?.facilities ?? []).map((f) => f.label),
    [createCatalog],
  );
  const createBlueprintSchema = useMemo(
    () =>
      filterBlueprintSchemaForCapabilities(
        createSelectedMeta?.blueprint?.vendorFormSchema,
        createCapabilities,
      ),
    [createSelectedMeta?.blueprint?.vendorFormSchema, createCapabilities],
  );

  const displayServices = directory.rows;
  const selectedService = displayServices.find((service) => service.id === selectedServiceId);

  const editEffectiveServiceType = editingService
    ? editSvcType || selectedService?.serviceType || ''
    : selectedService?.serviceType || '';

  const editCatalogQuery = useServiceCatalog({
    category: businessCategory,
    serviceType: editEffectiveServiceType,
    regionCode,
    enabled: Boolean(businessCategory && selectedService && editEffectiveServiceType),
  });
  const editCatalog = editCatalogQuery.data;
  const editSelectedMeta = editCatalog?.selectedService;
  const editCapabilities = editSelectedMeta?.capabilities ?? null;
  const editPriceUnitOptions = useMemo(
    () => editCatalog?.priceUnits ?? [],
    [editCatalog],
  );
  const editFacilitySuggestions = useMemo(
    () => (editCatalog?.facilities ?? []).map((f) => f.label),
    [editCatalog],
  );
  const editBlueprintSchema = useMemo(
    () =>
      filterBlueprintSchemaForCapabilities(
        editSelectedMeta?.blueprint?.vendorFormSchema,
        editCapabilities,
      ),
    [editSelectedMeta?.blueprint?.vendorFormSchema, editCapabilities],
  );

  const createVendorServiceMutation = useCreateVendorService();
  const updateVendorServiceMutation = useUpdateVendorService();
  const submitVendorServiceMutation = useSubmitVendorService();
  const deleteVendorServiceMutation = useDeleteVendorService();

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

  const catalogError =
    baseCatalogQuery.error ||
    (showCreateForm && createCatalogQuery.error) ||
    (selectedService && editCatalogQuery.error) ||
    null;

  const hasCatalogError =
    baseCatalogQuery.isError ||
    (showCreateForm && createCatalogQuery.isError) ||
    (Boolean(selectedService) && editCatalogQuery.isError);

  const retryCatalog = () => {
    if (baseCatalogQuery.isError) void baseCatalogQuery.refetch();
    if (createCatalogQuery.isError) void createCatalogQuery.refetch();
    if (editCatalogQuery.isError) void editCatalogQuery.refetch();
  };

  const createMappingBlocked =
    !createServiceType ||
    baseCatalogQuery.isLoading ||
    createCatalogQuery.isLoading ||
    baseCatalogQuery.isError ||
    createCatalogQuery.isError ||
    !createSelectedMeta?.blueprint ||
    (createSelectedMeta.mappingStatus
      ? BLOCKING_MAPPING_STATUSES.has(createSelectedMeta.mappingStatus)
      : false);

  const editMappingBlocked =
    !editEffectiveServiceType ||
    baseCatalogQuery.isLoading ||
    editCatalogQuery.isLoading ||
    baseCatalogQuery.isError ||
    editCatalogQuery.isError ||
    !editSelectedMeta?.blueprint ||
    (editSelectedMeta.mappingStatus
      ? BLOCKING_MAPPING_STATUSES.has(editSelectedMeta.mappingStatus)
      : false);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const clearEditFieldError = (key: string) => {
    setEditFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleCreateTypeChange = (nextType: string) => {
    const nextOption = activeServiceTypeOptions.find((opt) => opt.slug === nextType);
    const nextCaps = nextOption?.capabilities ?? null;
    setSelectedServiceType(nextType);
    setPriceUnit('');
    setBlueprintAttrs({});
    setSchemaErrors({});
    setTotalInventory('1');
    setMaxCapacity(nextCaps?.isQuoteOnly ? '' : '2');
    setSelectedFacilities((prev) => prev.filter((name) => !createFacilitySuggestions.includes(name)));
    clearFieldError('priceUnit');
    clearFieldError('serviceType');
    clearFieldError('totalInventory');
    clearFieldError('maxCapacity');
  };

  const handleEditTypeChange = (nextType: string) => {
    const nextOption = activeServiceTypeOptions.find((opt) => opt.slug === nextType);
    const nextCaps = nextOption?.capabilities ?? null;
    setEditSvcType(nextType);
    setEditSvcPriceUnit('');
    setEditSchemaErrors({});
    setEditBlueprintAttrs((prev) => stripIncompatibleServiceAttributes(prev, nextCaps));
    if (!nextCaps?.supportsUnitInventory) {
      setEditSvcInventory('1');
    }
    if (nextCaps?.isQuoteOnly) {
      setEditSvcCapacity('');
    }
    setEditSvcFacilities((prev) => prev.filter((name) => !editFacilitySuggestions.includes(name)));
    clearEditFieldError('priceUnit');
    clearEditFieldError('serviceType');
    clearEditFieldError('totalInventory');
    clearEditFieldError('maxCapacity');
  };

  const startEditingService = (service: BusinessService) => {
    const { imageUrl: existingImg, facilities: existingFacilities } =
      extractServiceDisplayFields(service);
    setEditSvcType(normalizeCatalogSlug(service.serviceType || ''));
    setEditSvcName(service.serviceName || service.name || '');
    const serviceCurrency=serviceCurrencyCode(service.currency);
    setEditSvcPrice(serviceCurrency ? String(toMajorUnits(service.basePriceMinor ?? service.priceMinor ?? 0, serviceCurrency)) : '');
    setEditSvcPriceUnit(service.priceUnit || '');
    setEditSvcInventory(String(service.totalInventory ?? 1));
    setEditSvcDesc(service.description || '');
    setEditSvcCapacity(
      service.maxCapacity != null
        ? String(service.maxCapacity)
        : service.capacity != null
          ? String(service.capacity)
          : '',
    );
    setEditSvcImageUrl(existingImg || '');
    setEditPreviewFailed(false);
    setEditSvcFacilities(existingFacilities);
    setEditCustomFacility('');
    setEditBlueprintAttrs(
      service.attributes && typeof service.attributes === 'object'
        ? { ...service.attributes }
        : {},
    );
    setEditSvcAvailable(service.isAvailable !== false && service.status !== 'paused');
    setEditFieldErrors({});
    setEditSchemaErrors({});
    setEditingService((v) => !v);
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!saveAsDraft && createMappingBlocked) {
      setError(
        hasCatalogError
          ? 'Reload the regional catalog before publishing this service.'
          : createSelectedMeta?.warning ||
              'Select an active service type from the regional catalog before publishing.',
      );
      return;
    }

    const nextFieldErrors: Record<string, string> = {};
    if (serviceName.trim().length < 2) {
      nextFieldErrors.serviceName = 'Service name must be at least 2 characters.';
    }
    if (!createServiceType) {
      nextFieldErrors.serviceType = 'Select a service type.';
    }
    const priceMinor = parseServicePrice(price, sellingCurrency);
    if (priceMinor === null) {
      nextFieldErrors.price = servicePriceError(sellingCurrency);
    }
    if (currencyError || !sellingCurrencies.includes(sellingCurrency)) {
      nextFieldErrors.price = 'Select a supported selling currency.';
    }
    if (!priceUnit.trim() && !saveAsDraft) {
      nextFieldErrors.priceUnit = 'Select a standardized billing unit.';
    }

    const supportsCapacity = Boolean(createCapabilities?.supportsCapacity);
    const supportsUnitInventory = Boolean(createCapabilities?.supportsUnitInventory);
    const capNum =
      supportsCapacity && maxCapacity.trim() ? Number.parseInt(maxCapacity, 10) : undefined;
    if (capNum !== undefined && (!Number.isFinite(capNum) || capNum < 1)) {
      nextFieldErrors.maxCapacity = 'Capacity must be at least 1.';
    }

    const invNum = supportsUnitInventory ? Number(totalInventory) : 1;
    if (
      supportsUnitInventory &&
      (!Number.isInteger(invNum) || invNum < 1 || invNum > 500)
    ) {
      nextFieldErrors.totalInventory = 'Enter a whole unit count between 1 and 500.';
    }

    if (imageUrl.trim() && !/^https?:\/\/\S+/i.test(imageUrl.trim())) {
      nextFieldErrors.imageUrl = 'Enter a valid http:// or https:// photo URL.';
    }

    const cleanAttrs = stripIncompatibleServiceAttributes(blueprintAttrs, createCapabilities);
    if (supportsUnitInventory) {
      cleanAttrs.totalUnits = invNum;
    }
    const sErrs = validateWebSchemaForm(createBlueprintSchema, cleanAttrs);
    setSchemaErrors(sErrs);

    if (
      priceMinor === null ||
      Object.keys(nextFieldErrors).length > 0 ||
      Object.keys(sErrs).length > 0
    ) {
      setFieldErrors(nextFieldErrors);
      const firstErr = Object.values(nextFieldErrors)[0] || Object.values(sErrs)[0];
      setError(firstErr || 'Please review the highlighted fields.');
      return;
    }

    setFieldErrors({});
    try {
      const basePayload = buildCreateServicePayload({
        serviceName,
        serviceType: createServiceType || 'other',
        basePriceMinor: priceMinor,
        currency: sellingCurrency,
        priceUnit: priceUnit.trim(),
        description,
        maxCapacity: supportsCapacity ? capNum : undefined,
        imageUrl,
        facilities: selectedFacilities,
        blueprintAttributes: cleanAttrs,
      });
      const servicePayload = {
        ...basePayload,
        totalInventory: supportsUnitInventory ? invNum : 1,
      };
      const payload = saveAsDraft
        ? { ...servicePayload, status: 'draft' as const, isAvailable: false }
        : servicePayload;

      const createdRes = await createVendorServiceMutation.mutateAsync({
        businessId: id,
        data: payload,
      });
      const resultingStatus = String(createdRes?.data?.status || '').toLowerCase();

      if (resultingStatus === 'draft') {
        setSuccess(`Service "${serviceName.trim()}" saved as draft.`);
      } else if (resultingStatus === 'pending_review') {
        setSuccess(`Service "${serviceName.trim()}" submitted for moderation review. Review the listing checklist separately.`);
      } else if (resultingStatus === 'published') {
        setSuccess(`Service "${serviceName.trim()}" published to your catalog. Booking eligibility is checked separately.`);
      } else {
        setError('Service request returned without a confirmed status. Review the refreshed directory before trying again.');
      }
      setSaveAsDraft(false);
      setShowCreateForm(false);
      setServiceName('');
      setPrice('');
      setSelectedSellingCurrency(null);
      setPriceUnit('');
      setDescription('');
      setImageUrl('');
      setPreviewFailed(false);
      setMaxCapacity('2');
      setTotalInventory('1');
      setSelectedFacilities([]);
      setBlueprintAttrs({});
      setSchemaErrors({});
    } catch (err: unknown) {
      const normalized = normalizeApiError(err);
      if (normalized.fieldErrors) setFieldErrors(normalized.fieldErrors);
      setError(normalized.message);
    }
  };

  const handleUpdateService = async (e: React.FormEvent, service: BusinessService) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const nextErrs: Record<string, string> = {};
    const currency = serviceCurrencyCode(service.currency) || '';
    const priceMinor = parseServicePrice(editSvcPrice, currency);
    const supportsUnitInventory = Boolean(editCapabilities?.supportsUnitInventory);
    const supportsCapacity = Boolean(editCapabilities?.supportsCapacity);
    const nextType = normalizeCatalogSlug(editSvcType || service.serviceType || '');
    const originalType = normalizeCatalogSlug(service.serviceType || '');
    const typeChanged = nextType !== originalType;

    if (service.serviceTypeLocked && typeChanged) {
      nextErrs.serviceType =
        service.serviceTypeLockReason ||
        'This service type is locked because existing reservations depend on it.';
    }
    if (!editSvcName.trim() || editSvcName.trim().length < 2) {
      nextErrs.serviceName = 'Service title must be at least 2 characters.';
    }
    if (priceMinor === null) {
      nextErrs.basePriceMinor = servicePriceError(currency);
    }
    const isDraftRecord = String(service.status || '').toLowerCase() === 'draft';
    if (!editSvcPriceUnit.trim() && !isDraftRecord) {
      nextErrs.priceUnit = 'Select a billing unit.';
    }

    const inventory = Number(editSvcInventory);
    if (
      supportsUnitInventory &&
      (!Number.isInteger(inventory) || inventory < 1 || inventory > 500)
    ) {
      nextErrs.totalInventory = 'Enter a whole unit count between 1 and 500.';
    }

    const capNum =
      supportsCapacity && editSvcCapacity.trim()
        ? Number.parseInt(editSvcCapacity, 10)
        : undefined;
    if (capNum !== undefined && (!Number.isFinite(capNum) || capNum < 1)) {
      nextErrs.maxCapacity = 'Capacity must be at least 1.';
    }

    if (editSvcImageUrl.trim() && !/^https?:\/\/\S+/i.test(editSvcImageUrl.trim())) {
      nextErrs.imageUrl = 'Enter a valid http:// or https:// photo URL.';
    }

    if (!isDraftRecord && typeChanged && editMappingBlocked) {
      nextErrs.serviceType =
        editSelectedMeta?.warning ||
        'Select an active service type from the regional catalog before saving this change.';
    }

    const cleanAttrs = stripIncompatibleServiceAttributes(editBlueprintAttrs, editCapabilities);
    if (supportsUnitInventory) {
      cleanAttrs.totalUnits = inventory;
    }
    const sErrs = validateWebSchemaForm(editBlueprintSchema, cleanAttrs);
    setEditSchemaErrors(sErrs);

    if (priceMinor === null || Object.keys(nextErrs).length > 0 || Object.keys(sErrs).length > 0) {
      setEditFieldErrors(nextErrs);
      const firstErr = Object.values(nextErrs)[0] || Object.values(sErrs)[0];
      setError(firstErr || 'Please review the highlighted fields.');
      return;
    }

    setEditFieldErrors({});
    const currentStatus = String(service.status || '').toLowerCase();
    const canToggleAvailability = currentStatus === 'published' || currentStatus === 'paused';

    const payload = buildUpdateServicePayload({
      serviceName: editSvcName,
      serviceType: nextType,
      originalServiceType: originalType,
      basePriceMinor: priceMinor,
      priceUnit: editSvcPriceUnit,
      description: editSvcDesc,
      maxCapacity: supportsCapacity ? (capNum ?? null) : null,
      totalInventory: supportsUnitInventory ? inventory : 1,
      imageUrl: editSvcImageUrl,
      facilities: editSvcFacilities,
      blueprintAttributes: cleanAttrs,
      capabilities: editCapabilities,
      currentStatus,
      requestedAvailable: canToggleAvailability ? editSvcAvailable : undefined,
    });

    try {
      await updateVendorServiceMutation.mutateAsync({
        serviceId: service.id,
        businessId: id,
        data: payload as Partial<BusinessService>,
      });
      setEditingService(false);
      setSuccess('Service updated successfully.');
    } catch (err: unknown) {
      const normalized = normalizeApiError(err);
      if (normalized.fieldErrors) setEditFieldErrors(normalized.fieldErrors);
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

  const savedEditTypeNotInCatalog = Boolean(
    selectedService &&
      editSvcType &&
      baseCatalog &&
      !activeServiceTypeOptions.some((opt) => normalizeCatalogSlug(opt.slug) === normalizeCatalogSlug(editSvcType)),
  );
  const savedEditUnitNotInCatalog = Boolean(
    selectedService &&
      editSvcPriceUnit &&
      editCatalog &&
      !editPriceUnitOptions.some(
        (u) =>
          normalizePriceUnitKey(u.value) === normalizePriceUnitKey(editSvcPriceUnit) ||
          normalizeCatalogSlug(u.slug) === normalizeCatalogSlug(editSvcPriceUnit),
      ),
  );

  const editStatusPresentation = selectedService
    ? resolveServiceStatusPresentation(selectedService)
    : null;
  const editCanToggleAvailability = selectedService
    ? ['published', 'paused'].includes(String(selectedService.status || '').toLowerCase())
    : false;

  if(businessLoading)return <div role="status" className="p-4 text-secondary">Verifying listing…</div>;
  if(!business)return <div role="alert" className="space-y-3 rounded-lg border border-default p-4">
    <h2 className="text-lg font-semibold text-primary">Listing unavailable</h2>
    <p className="text-sm text-secondary">Verify the listing before viewing or changing its services.</p>
    <Button size="sm" variant="outline" onClick={()=>void refetchBusiness()}>Retry listing</Button>
    <Button size="sm" variant="ghost" onClick={()=>router.push('/vendor/businesses')}>My Listings</Button>
  </div>;
  return (
    <div className="workspace-page space-y-4">
      <PageHeader
        pattern
        eyebrow="Catalog"
        title="Services & Pricing"
        subtitle="Configure bookable offerings, regional billing units, and service capabilities."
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
          <strong className="text-primary">Approval Policy:</strong> This listing is currently{' '}
          <strong>{bizLifecycle.label}</strong>. New services save as <strong>Draft</strong> or
          enter <strong>Pending Review</strong>. Public visibility, availability and request/quote eligibility are separate checks.
        </div>
      ) : null}

      {hasCatalogError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-feedback-error-border bg-feedback-error-background p-3 text-sm text-feedback-error-text"
        >
          <div>
            <strong>Catalog unavailable:</strong>{' '}
            {normalizeApiError(catalogError).message ||
              'Unable to load regional master data. Options are not substituted with defaults.'}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={retryCatalog}>
            Retry catalog
          </Button>
        </div>
      ) : null}

      {baseCatalog &&
      (baseCatalog.businessCategory.mappingStatus === 'unknown' ||
        baseCatalog.businessCategory.mappingStatus === 'retired') ? (
        <div
          role="status"
          className="rounded-md border border-default bg-surface-muted p-3 text-xs text-primary"
        >
          <strong>Configuration warning:</strong> Business category{' '}
          <code>{baseCatalog.businessCategory.slug || businessCategory}</code> is{' '}
          {baseCatalog.businessCategory.mappingStatus} in region {regionCode}. Existing records
          remain readable, and private drafts can be saved, but new services cannot be published
          until an admin configures this mapping.
        </div>
      ) : null}

      {error && (
        <div
          role="alert"
          className="p-3 bg-feedback-error-background text-feedback-error-text rounded-md border border-feedback-error-border text-sm"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="p-3 bg-feedback-success-background text-feedback-success-text rounded-md border border-feedback-success-border text-sm"
        >
          {success}
        </div>
      )}

      {showCreateForm ? (
        <form
          onSubmit={handleCreateService}
          className="space-y-5 rounded-xl border border-default bg-surface p-4 shadow-sm"
        >
          <div className="border-b border-default pb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-primary">+ Add New Service or Offering</h2>
              <p className="text-xs text-secondary">
                Options come from regional master data ({regionCode}) for the selected service.
              </p>
            </div>
            {baseCatalog?.version ? (
              <Badge variant="neutral" size="sm">
                Catalog {regionCode} · v{baseCatalog.version}
              </Badge>
            ) : null}
          </div>

          {createSelectedMeta?.warning ? (
            <div
              role="status"
              className="rounded-md border border-default bg-surface-muted p-3 text-xs text-primary"
            >
              <strong>Configuration warning:</strong> {createSelectedMeta.warning}
            </div>
          ) : null}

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
              placeholder="e.g. Deluxe Sea-View Room, Sunset Kayaking, Portrait Shoot"
            />

            <div>
              <label htmlFor="create-service-type" className="block text-sm font-medium mb-1">
                Service Type / Category *
              </label>
              <select
                id="create-service-type"
                value={createServiceType}
                disabled={baseCatalogQuery.isLoading || baseCatalogQuery.isError}
                onChange={(e) => handleCreateTypeChange(e.target.value)}
                className="w-full px-3 py-2 border border-default rounded-md bg-surface text-primary text-sm disabled:opacity-60"
              >
                {activeServiceTypeOptions.length === 0 ? (
                  <option value="">
                    {baseCatalogQuery.isLoading
                      ? 'Loading regional service types...'
                      : baseCatalogQuery.isError
                        ? 'Catalog unavailable — retry above'
                        : 'No active service types configured'}
                  </option>
                ) : (
                  activeServiceTypeOptions.map((opt) => (
                    <option key={opt.slug} value={opt.slug}>
                      {opt.label}
                    </option>
                  ))
                )}
              </select>
              {fieldErrors.serviceType ? (
                <p className="mt-1 text-xs text-error">{fieldErrors.serviceType}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="service-currency" className="block text-sm font-medium mb-1">
                Selling currency
              </label>
              <select
                id="service-currency"
                value={sellingCurrency}
                disabled={currencyLoading || currencyError || sellingCurrencies.length===0}
                onChange={(event) => {
                  setSelectedSellingCurrency(event.target.value);
                  clearFieldError('price');
                  clearFieldError('basePriceMinor');
                }}
                className="w-full rounded-control border border-default bg-surface px-3 py-2 text-sm"
              >
                <option value="">{currencyLoading?'Loading currencies...':'Select selling currency'}</option>
                {sellingCurrencies.map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
              {currencyError || (!currencyLoading && sellingCurrencies.length===0) ? <p role="status" className="text-xs text-secondary">Selling currencies unavailable. <button type="button" className="underline" onClick={()=>void refetchCurrencies()}>Retry currencies</button></p> : null}
            </div>

            <Input
              label={sellingCurrency ? `Price (${sellingCurrency})` : 'Price (select currency)'}
              required
              type="number"
              step="any"
              min="0"
              value={price}
              disabled={!sellingCurrency || !sellingCurrencies.includes(sellingCurrency) || currencyError}
              error={fieldErrors.price || fieldErrors.basePriceMinor}
              onChange={(e) => {
                setPrice(e.target.value);
                clearFieldError('price');
                clearFieldError('basePriceMinor');
              }}
              placeholder={createCapabilities?.isQuoteOnly ? '0 for Quote on request' : 'e.g. 2400'}
            />

            <div>
              <label htmlFor="create-price-unit" className="block text-sm font-medium mb-1">
                Price Unit *
              </label>
              <select
                id="create-price-unit"
                value={priceUnit}
                disabled={createCatalogQuery.isLoading || createCatalogQuery.isError}
                onChange={(e) => {
                  setPriceUnit(e.target.value);
                  clearFieldError('priceUnit');
                }}
                aria-invalid={fieldErrors.priceUnit ? 'true' : undefined}
                className="w-full px-3 py-2 border border-default rounded-md bg-surface text-primary text-sm disabled:opacity-60"
              >
                <option value="">
                  {createCatalogQuery.isLoading
                    ? 'Loading billing units...'
                    : 'Select billing unit...'}
                </option>
                {createPriceUnitOptions.map((unit) => (
                  <option key={unit.slug} value={unit.value}>
                    {unit.label}
                    {unit.description ? ` — ${unit.description}` : ''}
                  </option>
                ))}
              </select>
              {fieldErrors.priceUnit ? (
                <p className="mt-1 text-xs text-error">{fieldErrors.priceUnit}</p>
              ) : null}
            </div>

            {createCapabilities?.supportsCapacity ? (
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
            ) : null}

            {createCapabilities?.supportsUnitInventory ? (
              <Input
                label="Sellable rooms / units"
                type="number"
                min="1"
                max="500"
                value={totalInventory}
                error={fieldErrors.totalInventory}
                onChange={(e) => {
                  setTotalInventory(e.target.value);
                  clearFieldError('totalInventory');
                }}
                placeholder="e.g. 5"
              />
            ) : null}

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

          {createCapabilities?.isQuoteOnly ? (
            <div className="rounded-lg border border-default bg-surface-muted p-3 text-xs text-secondary">
              <strong className="text-primary">Quote-only workflow:</strong> Travelers submit a
              custom quote request instead of booking stay dates or room inventory. Enter{' '}
              <strong>0</strong> to display &ldquo;Quote on request&rdquo;.
            </div>
          ) : createCapabilities?.supportsTimeSlots ? (
            <div className="rounded-lg border border-default bg-surface-muted p-3 text-xs text-secondary">
              <strong className="text-primary">Scheduled time slots:</strong> This service uses
              per-slot capacity instead of nightly room inventory. After saving, configure dates,
              start times, and seat counts in{' '}
              <Link href={`/vendor/businesses/${id}/availability`} className="underline text-primary">
                Availability
              </Link>
              .
            </div>
          ) : null}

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
            <label htmlFor="create-service-description" className="block text-sm font-medium mb-1">
              Service Description
            </label>
            <textarea
              id="create-service-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 border border-default rounded-md bg-surface text-primary text-sm"
              placeholder={
                createCapabilities?.supportsUnitInventory
                  ? 'Describe room amenities, check-in arrangements, and what is included.'
                  : createCapabilities?.isQuoteOnly
                    ? 'Describe your shoot style, deliverables, and what is included in a quote.'
                    : 'Describe what is included, what guests should bring, and any restrictions.'
              }
            />
          </div>

          <FacilityPicker
            idPrefix="create"
            suggestions={createFacilitySuggestions}
            selected={selectedFacilities}
            customValue={customFacility}
            isLoadingCatalog={createCatalogQuery.isLoading}
            emptyMessage="No regional facilities are mapped for this service type. Add your own inclusions below."
            onToggle={(facility) =>
              setSelectedFacilities((prev) =>
                prev.includes(facility) ? prev.filter((f) => f !== facility) : [...prev, facility],
              )
            }
            onCustomValueChange={setCustomFacility}
            onAddCustom={() => {
              const trimmed = customFacility.trim();
              if (!trimmed) return;
              setSelectedFacilities((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
              setCustomFacility('');
            }}
          />

          <DynamicSchemaForm
            title="Service Attributes"
            schema={createBlueprintSchema}
            values={blueprintAttrs}
            onChange={setBlueprintAttrs}
            errors={schemaErrors}
          />

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
            <Button
              type="submit"
              variant="outline"
              onClick={() => setSaveAsDraft(true)}
              disabled={createVendorServiceMutation.isPending || !createServiceType}
            >
              Save Draft
            </Button>
            <Button
              type="submit"
              variant="primary"
              onClick={() => setSaveAsDraft(false)}
              disabled={createVendorServiceMutation.isPending || createMappingBlocked}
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

      {directory.state === 'loading' ? (
        <div role="status" className="rounded-xl border border-default bg-surface p-4 text-sm text-secondary">Checking your services…</div>
      ) : directory.state === 'unavailable' ? (
        <div role="alert" className="space-y-3 rounded-xl border border-default bg-surface p-4">
          <h2 className="text-sm font-bold text-primary">Services could not be verified</h2>
          <p className="text-sm text-secondary">Existing services may still be saved. Retry the directory before deciding whether you need to add another service.</p>
          <Button size="sm" variant="outline" disabled={directory.fetching} onClick={retryServices}>Retry services</Button>
        </div>
      ) : directory.state === 'empty' ? (
        <div className="space-y-3 rounded-xl border border-default bg-surface p-4">
          <h2 className="text-sm font-bold text-primary">No services yet</h2>
          <p className="text-sm text-secondary">Start with a service from your regional catalog. Set its pricing or quote details, then configure availability and review your listing setup checklist.</p>
          <p className="text-xs text-secondary">Saving a service does not make it publicly bookable.</p>
          <div className="flex flex-wrap gap-2">
            {!showCreateForm && <Button size="sm" onClick={() => setShowCreateForm(true)}>Add first service</Button>}
            <Button size="sm" variant="outline" onClick={() => router.push(`/vendor/businesses/${id}/overview`)}>View setup checklist</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {directory.incomplete && (
            <div role={directory.fetching ? 'status' : 'alert'} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-default bg-surface p-3 text-sm text-secondary">
              <span>{directory.fetching ? 'Checking the other service directory…' : 'Showing available service records. The complete directory could not be verified.'}</span>
              {!directory.fetching && <Button size="sm" variant="outline" onClick={retryServices}>Retry services</Button>}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-primary">Services</h2>
            <div className="flex items-center gap-3">
              {activeServiceTypeOptions.length > 0 && (
                <span className="text-[11px] text-secondary">
                  Types: {activeServiceTypeOptions.slice(0, 4).map((t) => t.label).join(', ')}
                </span>
              )}
              {baseCatalog?.priceUnits.length ? (
                <span className="text-[11px] text-secondary">
                  · Units: {baseCatalog.priceUnits.slice(0, 3).map((u) => u.label).join(', ')}
                </span>
              ) : null}
              <span className="text-xs text-secondary">{displayServices.length} {directory.incomplete ? 'shown' : 'listed'}</span>
            </div>
          </div>

          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">
                  Service
                </TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">
                  Type
                </TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">
                  Price
                </TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">
                  Capacity
                </TableHead>
                <TableHead className="!h-9 !px-3 !py-2 text-[10px] uppercase tracking-wider">
                  Status
                </TableHead>
                <TableHead className="!h-9 !px-2 !py-2">
                  <span className="sr-only">View details</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayServices.map((service) => {
                  const sName = service.serviceName || service.name || 'Unnamed';
                  const pMinor = service.basePriceMinor ?? service.priceMinor ?? 0;
                  const { imageUrl: rowImageUrl } = extractServiceDisplayFields(service);
                  const matchedOpt = activeServiceTypeOptions.find(
                    (opt) =>
                      normalizeCatalogSlug(opt.slug) === normalizeCatalogSlug(service.serviceType),
                  );
                  const isQuoteOnlyRow = Boolean(matchedOpt?.capabilities?.isQuoteOnly);
                  const typeLabel = resolveServiceTypeLabel(service.serviceType, baseCatalog);
                  const unitLabel = resolvePriceUnitLabel(service.priceUnit, baseCatalog);

                  return (
                    <TableRow
                      key={service.id}
                      tabIndex={0}
                      aria-selected={selectedServiceId === service.id}
                      onClick={(event) => {
                        event.currentTarget.focus();
                        setEditingService(false);
                        setSelectedServiceId(service.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                          event.preventDefault();
                          setEditingService(false);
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
                        <span className="rounded-full bg-surface-muted px-2 py-1 text-[10px] text-secondary">
                          {typeLabel}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap !px-3 !py-2">
                        {isQuoteOnlyRow && pMinor === 0 ? (
                          <p className="text-xs font-semibold text-primary">Quote on request</p>
                        ) : (
                          <>
                            <p className="text-xs font-semibold text-primary">
                              {serviceCurrencyCode(service.currency) ? formatCurrency(toMajorUnits(pMinor, service.currency), service.currency) : 'Currency unavailable'}
                            </p>
                            <p className="mt-0.5 text-[10px] text-tertiary">{unitLabel}</p>
                          </>
                        )}
                      </TableCell>
                      <TableCell className="!px-3 !py-2 text-xs text-secondary">
                        {isQuoteOnlyRow
                          ? '—'
                          : service.maxCapacity ?? service.capacity ?? '—'}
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
                        <button
                          type="button"
                          aria-label={`View details for ${sName}`}
                          aria-haspopup="dialog"
                          onClick={(event) => {
                            event.stopPropagation();
                            event.currentTarget.focus();
                            setEditingService(false);
                            setSelectedServiceId(service.id);
                          }}
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md outline-none hover:bg-surface-muted focus-visible:ring-2"
                        >
                          <AppIcon name="chevron-right" size={14} color="var(--token-semantic-colors-text-tertiary)" />
                        </button>
                      </TableCell>
                    </TableRow>
                  );
                })}
            </TableBody>
          </Table>
        </div>
      )}

      {selectedService ? (
        <BusinessDetailDrawer
          eyebrow={`Service details · ${resolveServiceTypeLabel(selectedService.serviceType, editCatalog || baseCatalog)}`}
          title={selectedService.serviceName || selectedService.name || 'Unnamed service'}
          subtitle={`Service ID ${selectedService.id}`}
          onClose={() => {
            setEditingService(false);
            setSelectedServiceId(null);
          }}
          headerActions={
            editStatusPresentation ? (
              <Badge variant={editStatusPresentation.variant} size="sm">
                {editStatusPresentation.label}
              </Badge>
            ) : null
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
              {editStatusPresentation?.canSubmit ? (
                <Button
                  variant="primary"
                  size="sm"
                  loading={submitVendorServiceMutation.isPending}
                  disabled={editMappingBlocked}
                  onClick={async () => {
                    try {
                      await submitVendorServiceMutation.mutateAsync({
                        businessId: id,
                        serviceId: selectedService.id,
                      });
                      setSuccess('Service submitted for moderation review.');
                    } catch (err: unknown) {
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
                onClick={() => startEditingService(selectedService)}
              >
                {editingService ? 'Cancel Edit' : 'Edit Service'}
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => void handleDelete(selectedService.id)}
              >
                Delete service
              </Button>
            </>
          }
        >
          {editSelectedMeta?.warning ? (
            <div
              role="status"
              className="mb-3 rounded-lg border border-default bg-surface-muted p-3 text-xs text-primary"
            >
              <strong>Configuration warning:</strong> {editSelectedMeta.warning}
            </div>
          ) : null}

          {editingService ? (
            <form
              onSubmit={(e) => void handleUpdateService(e, selectedService)}
              className="space-y-3"
            >
              <Input
                label="Service Title"
                required
                value={editSvcName}
                error={editFieldErrors.serviceName}
                onChangeText={(v) => {
                  setEditSvcName(v);
                  clearEditFieldError('serviceName');
                }}
              />

              <div>
                <label
                  htmlFor="edit-service-type"
                  className="mb-1 block text-xs font-semibold text-secondary"
                >
                  Service Type *
                </label>
                <select
                  id="edit-service-type"
                  value={editSvcType}
                  disabled={Boolean(selectedService.serviceTypeLocked) || baseCatalogQuery.isError}
                  onChange={(e) => handleEditTypeChange(e.target.value)}
                  className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary disabled:opacity-60"
                >
                  {savedEditTypeNotInCatalog ? (
                    <option value={editSvcType}>
                      {editSvcType} (saved — {editSelectedMeta?.mappingStatus || 'unmapped'})
                    </option>
                  ) : null}
                  {activeServiceTypeOptions.map((opt) => (
                    <option key={opt.slug} value={opt.slug}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {selectedService.serviceTypeLocked ? (
                  <p className="mt-1 text-xs text-secondary">
                    {selectedService.serviceTypeLockReason ||
                      'Service type cannot be changed because existing reservations depend on it.'}
                  </p>
                ) : null}
                {editFieldErrors.serviceType ? (
                  <p className="mt-1 text-xs text-error">{editFieldErrors.serviceType}</p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label={serviceCurrencyCode(selectedService.currency) ? `Price (${selectedService.currency})` : 'Price (currency unavailable)'}
                  required
                  type="number"
                  min="0"
                  step="any"
                  value={editSvcPrice}
                  disabled={!serviceCurrencyCode(selectedService.currency)}
                  error={editFieldErrors.basePriceMinor}
                  onChangeText={(v) => {
                    setEditSvcPrice(v);
                    clearEditFieldError('basePriceMinor');
                  }}
                />
                <div>
                  <label
                    htmlFor="edit-price-unit"
                    className="mb-1 block text-xs font-semibold text-secondary"
                  >
                    Price Unit *
                  </label>
                  <select
                    id="edit-price-unit"
                    value={editSvcPriceUnit}
                    disabled={editCatalogQuery.isLoading || editCatalogQuery.isError}
                    onChange={(e) => {
                      setEditSvcPriceUnit(e.target.value);
                      clearEditFieldError('priceUnit');
                    }}
                    className="w-full rounded-md border border-default bg-surface px-3 py-2 text-sm text-primary disabled:opacity-60"
                  >
                    <option value="">
                      {editCatalogQuery.isLoading
                        ? 'Loading billing units...'
                        : 'Select billing unit...'}
                    </option>
                    {savedEditUnitNotInCatalog ? (
                      <option value={editSvcPriceUnit}>
                        {editSvcPriceUnit} (saved — retired/unavailable)
                      </option>
                    ) : null}
                    {editPriceUnitOptions.map((unit) => (
                      <option key={unit.slug} value={unit.value}>
                        {unit.label}
                      </option>
                    ))}
                  </select>
                  {editFieldErrors.priceUnit ? (
                    <p className="mt-1 text-xs text-error">{editFieldErrors.priceUnit}</p>
                  ) : null}
                </div>
              </div>

              {editCapabilities?.supportsCapacity ? (
                <Input
                  label="Max Capacity"
                  type="number"
                  min="1"
                  value={editSvcCapacity}
                  error={editFieldErrors.maxCapacity}
                  onChangeText={(v) => {
                    setEditSvcCapacity(v);
                    clearEditFieldError('maxCapacity');
                  }}
                />
              ) : null}

              {editCapabilities?.supportsUnitInventory ? (
                <Input
                  label="Sellable rooms / units"
                  type="number"
                  min="1"
                  max="500"
                  value={editSvcInventory}
                  error={editFieldErrors.totalInventory}
                  onChangeText={(v) => {
                    setEditSvcInventory(v);
                    clearEditFieldError('totalInventory');
                  }}
                />
              ) : null}

              {editCapabilities?.isQuoteOnly ? (
                <p className="rounded-lg border border-default bg-surface-muted p-2.5 text-xs text-secondary">
                  Quote-only service: stay dates, room inventory, and guest capacity are hidden.
                  Enter <strong>0</strong> to display &ldquo;Quote on request&rdquo;.
                </p>
              ) : editCapabilities?.supportsTimeSlots ? (
                <p className="rounded-lg border border-default bg-surface-muted p-2.5 text-xs text-secondary">
                  Scheduled time slots: manage slots and seat capacity in{' '}
                  <Link
                    href={`/vendor/businesses/${id}/availability`}
                    className="underline text-primary"
                  >
                    Availability
                  </Link>
                  .
                </p>
              ) : null}

              <Input
                label="Service Photo URL (optional)"
                value={editSvcImageUrl}
                error={editFieldErrors.imageUrl}
                onChangeText={(v) => {
                  setEditSvcImageUrl(v);
                  setEditPreviewFailed(false);
                  clearEditFieldError('imageUrl');
                }}
              />
              {editSvcImageUrl.trim() && !editPreviewFailed ? (
                <Image
                  src={editSvcImageUrl}
                  alt="Edit preview"
                  width={120}
                  height={72}
                  unoptimized
                  className="h-16 w-28 rounded-md border border-default object-cover"
                  onError={() => setEditPreviewFailed(true)}
                />
              ) : null}

              <Input label="Description" value={editSvcDesc} onChangeText={setEditSvcDesc} />

              <FacilityPicker
                idPrefix="edit"
                suggestions={editFacilitySuggestions}
                selected={editSvcFacilities}
                customValue={editCustomFacility}
                isLoadingCatalog={editCatalogQuery.isLoading}
                emptyMessage="No regional facilities are mapped for this service type. Add your own inclusions below."
                onToggle={(facility) =>
                  setEditSvcFacilities((prev) =>
                    prev.includes(facility)
                      ? prev.filter((f) => f !== facility)
                      : [...prev, facility],
                  )
                }
                onCustomValueChange={setEditCustomFacility}
                onAddCustom={() => {
                  const trimmed = editCustomFacility.trim();
                  if (!trimmed) return;
                  setEditSvcFacilities((prev) =>
                    prev.includes(trimmed) ? prev : [...prev, trimmed],
                  );
                  setEditCustomFacility('');
                }}
              />

              <DynamicSchemaForm
                title="Service Attributes"
                schema={editBlueprintSchema}
                values={editBlueprintAttrs}
                onChange={setEditBlueprintAttrs}
                errors={editSchemaErrors}
              />

              {editCanToggleAvailability ? (
                <label className="flex items-center gap-2 text-xs font-medium text-primary">
                  <input
                    type="checkbox"
                    checked={editSvcAvailable}
                    onChange={(e) => setEditSvcAvailable(e.target.checked)}
                  />
                  Available for traveler bookings
                </label>
              ) : (
                <p className="text-xs text-secondary">
                  Saving edits preserves the current status (
                  <strong>{editStatusPresentation?.label || selectedService.status}</strong>). Use{' '}
                  <strong>Submit / Publish</strong> in the footer when ready.
                </p>
              )}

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
                const pMinor = selectedService.basePriceMinor ?? selectedService.priceMinor ?? 0;
                const isQuoteOnly = Boolean(editCapabilities?.isQuoteOnly);
                const supportsUnitInventory = Boolean(editCapabilities?.supportsUnitInventory);
                const roomOnlySet = new Set<string>(ROOM_ONLY_ATTR_KEYS);
                const extraAttrs = Object.entries(selectedService.attributes || {}).filter(
                  ([k]) => k !== 'facilities',
                );
                const hasStaleRoomAttrs =
                  !supportsUnitInventory && extraAttrs.some(([k]) => roomOnlySet.has(k));
                const unitLabel = resolvePriceUnitLabel(
                  selectedService.priceUnit,
                  editCatalog || baseCatalog,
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
                      <div
                        role="alert"
                        className="rounded-lg border border-feedback-error-border bg-feedback-error-background p-3 text-xs text-feedback-error-text"
                      >
                        <strong>Changes Requested by Admin:</strong>{' '}
                        {selectedService.rejectionReason}
                      </div>
                    ) : null}

                    <dl className="grid grid-cols-2 gap-2">
                      <div
                        className="rounded-lg border p-3"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        <dt className="text-[10px] uppercase tracking-wide text-tertiary">Price</dt>
                        <dd className="mt-1 text-sm font-bold text-primary">
                          {isQuoteOnly && pMinor === 0 ? (
                            'Quote on request'
                          ) : (
                            <>
                              {serviceCurrencyCode(selectedService.currency) ? formatCurrency(toMajorUnits(pMinor, selectedService.currency), selectedService.currency) : 'Currency unavailable'}
                              <span className="ml-1 text-xs font-normal text-secondary">
                                {unitLabel}
                              </span>
                            </>
                          )}
                        </dd>
                      </div>
                      {!isQuoteOnly ? (
                        <div
                          className="rounded-lg border p-3"
                          style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                        >
                          <dt className="text-[10px] uppercase tracking-wide text-tertiary">
                            Capacity
                          </dt>
                          <dd className="mt-1 text-sm font-semibold text-primary">
                            {selectedService.maxCapacity ??
                              selectedService.capacity ??
                              'Not specified'}
                          </dd>
                        </div>
                      ) : null}
                      {supportsUnitInventory && selectedService.totalInventory !== undefined ? (
                        <div
                          className="rounded-lg border p-3"
                          style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                        >
                          <dt className="text-[10px] uppercase tracking-wide text-tertiary">
                            Sellable inventory
                          </dt>
                          <dd className="mt-1 text-sm font-semibold text-primary">
                            {selectedService.totalInventory}
                          </dd>
                          {selectedService.attributes?.totalUnits != null &&
                          Number(selectedService.attributes.totalUnits) !==
                            selectedService.totalInventory ? (
                            <dd className="mt-1 text-xs text-secondary">
                              Bookings use this count. Edit the service to reconcile it with the
                              previously configured total units.
                            </dd>
                          ) : null}
                        </div>
                      ) : null}
                      <div
                        className="rounded-lg border p-3"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        <dt className="text-[10px] uppercase tracking-wide text-tertiary">
                          Booking
                        </dt>
                        <dd className="mt-1 text-sm font-semibold text-primary">
                          {isQuoteOnly
                            ? 'Quote on request'
                            : editCapabilities?.supportsTimeSlots
                              ? 'Time-slot booking'
                              : selectedService.instantBook
                                ? 'Instant booking'
                                : 'Request to book'}
                        </dd>
                      </div>
                    </dl>

                    <section>
                      <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">
                        Description
                      </h3>
                      <p
                        className="whitespace-pre-wrap rounded-xl border p-3 text-sm leading-relaxed text-primary"
                        style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                      >
                        {selectedService.description || 'No description provided.'}
                      </p>
                    </section>

                    {drawerFacilities.length > 0 ? (
                      <section>
                        <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">
                          Facilities &amp; amenities
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          {drawerFacilities.map((facility) => (
                            <Badge key={facility} variant="secondary" size="sm">
                              {facility}
                            </Badge>
                          ))}
                        </div>
                      </section>
                    ) : null}

                    {extraAttrs.length > 0 ? (
                      <section>
                        <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-tertiary">
                          Additional attributes
                        </h3>
                        {hasStaleRoomAttrs ? (
                          <p className="mb-2 text-xs text-secondary">
                            Saved room attributes are kept for history only and do not affect
                            pricing or availability for this service type.
                          </p>
                        ) : null}
                        <dl
                          className="space-y-2 rounded-xl border p-3"
                          style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                        >
                          {extraAttrs.map(([label, value]) => (
                            <div
                              key={label}
                              className="flex items-start justify-between gap-4 text-xs"
                            >
                              <dt className="capitalize text-secondary">
                                {label.replace(/([A-Z])/g, ' $1')}
                              </dt>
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
