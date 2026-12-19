'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { localMasterApi, masterAdminApi } from '@/api/master';
import { queryKeys } from '@/hooks/queryKeys';
import {
  useAdminRegions,
  useAdminUpdateRegionFlags,
} from '@/hooks/usePlatformFlags';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type {
  CancellationPolicyRuleDTO,
  MasterCategory,
  MasterItem,
  ServiceBlueprint,
} from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';
import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import {
  BOOKING_FLOW_MODES,
  blueprintFormSchema,
  CANCELLATION_DEFAULTS,
  cancellationPolicyFormSchema,
  extractErrorMessage,
  FULFILLMENT_MODES,
  invalidateAllMasterCaches,
  masterCategoryFormSchema,
  PRICING_MODELS,
  SCHEDULING_MODES,
} from './masterEntities.config';

interface PanelCommonProps {
  onPermissionError: (msg: string) => void;
}

const TOKEN_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
  fontSize: 'var(--token-semantic-typography-caption-size)',
};

const SUB_CARD_STYLE: React.CSSProperties = {
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-semantic-colors-border-subtle)',
  backgroundColor: 'var(--token-semantic-colors-surface-raised)',
};

/* -------------------------------------------------------------------------- */
/* 1. Master Categories Panel                                                 */
/* -------------------------------------------------------------------------- */

export function MasterCategoriesPanel({
  categories,
  onPermissionError,
}: PanelCommonProps & { categories: MasterCategory[] }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<MasterCategory | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('layers');
  const [sortOrder, setSortOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const openModal = (cat?: MasterCategory) => {
    setFieldError(null);
    if (cat) {
      setEditing(cat);
      setSlug(cat.slug);
      setName(cat.name);
      setDescription(cat.description || '');
      setIcon(cat.icon || 'layers');
      setSortOrder(String(cat.sortOrder ?? cat.order ?? 0));
      setIsActive(cat.isActive !== false);
    } else {
      setEditing(null);
      setSlug('');
      setName('');
      setDescription('');
      setIcon('layers');
      setSortOrder('0');
      setIsActive(true);
    }
    setIsOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsed = masterCategoryFormSchema.safeParse({
        slug: slug.trim().toLowerCase(),
        name: name.trim(),
        description: description.trim() || undefined,
        icon: icon.trim() || undefined,
        sortOrder: Number.parseInt(sortOrder || '0', 10) || 0,
        isActive,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Invalid category data.');
      }

      if (editing?.id) {
        return masterAdminApi.updateCategory(editing.id, parsed.data);
      }
      return masterAdminApi.createCategory(parsed.data);
    },
    onSuccess: () => {
      invalidateAllMasterCaches(queryClient);
      setIsOpen(false);
      showToast.success('Saved', 'Master category saved.');
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Unable to save category.');
      if (parsed.isForbidden) onPermissionError(parsed.message);
      setFieldError(parsed.message);
      showToast.error('Save Failed', parsed.message);
    },
  });

  return (
    <Card variant="outlined" padding="md" className="flex flex-1 min-h-0 flex-col gap-4">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography variant="h3" weight="bold" color="textPrimary">
            Master Categories ({categories.length})
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Taxonomy buckets governing every master list in the app.
          </Typography>
        </div>
        <Button
          size="sm"
          variant="primary"
          onClick={() => openModal()}
          leftIcon={<AppIcon name="plus" size={14} />}
        >
          New Category
        </Button>
      </div>

      <div className="flex-1 min-h-0 md:overflow-y-auto app-scroll-region">
        <ResponsiveDataView<MasterCategory>
          items={categories}
          getRowKey={(cat) => cat.id || cat.slug}
          tableAriaLabel="Master categories table"
          emptyState={{
            icon: 'layers',
            title: 'No Categories',
            description: 'Create a master category to begin organizing marketplace lists.',
            actionLabel: 'New Category',
            onAction: () => openModal(),
          }}
          columns={
            [
              {
                key: 'name',
                header: 'Name',
                renderCell: (cat) => (
                  <div className="min-w-0">
                    <Typography variant="body" weight="semibold" color="textPrimary">
                      {cat.name}
                    </Typography>
                    {cat.description ? (
                      <Typography variant="caption" color="textSecondary">
                        {cat.description}
                      </Typography>
                    ) : null}
                  </div>
                ),
              },
              {
                key: 'slug',
                header: 'Slug',
                renderCell: (cat) => (
                  <Typography variant="caption" color="textSecondary">
                    {cat.slug}
                  </Typography>
                ),
              },
              {
                key: 'order',
                header: 'Order',
                renderCell: (cat) => (
                  <span
                    className="tabular-nums"
                    style={{ fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)' }}
                  >
                    {cat.sortOrder ?? cat.order ?? 0}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                renderCell: (cat) => (
                  <Badge variant={cat.isActive !== false ? 'success' : 'neutral'} size="sm">
                    {cat.isActive !== false ? 'ACTIVE' : 'INACTIVE'}
                  </Badge>
                ),
              },
              {
                key: 'action',
                header: 'Action',
                align: 'right',
                renderCell: (cat) => (
                  <Button size="sm" variant="outline" onClick={() => openModal(cat)}>
                    Edit
                  </Button>
                ),
              },
            ] satisfies ResponsiveColumn<MasterCategory>[]
          }
          renderMobileRow={(cat) => ({
            title: cat.name,
            subtitle: cat.slug,
            meta: `Order ${cat.sortOrder ?? cat.order ?? 0}${cat.description ? ` · ${cat.description}` : ''}`,
            status: (
              <Badge variant={cat.isActive !== false ? 'success' : 'neutral'} size="sm">
                {cat.isActive !== false ? 'ACTIVE' : 'INACTIVE'}
              </Badge>
            ),
            actions: (
              <Button size="sm" variant="outline" onClick={() => openModal(cat)}>
                Edit
              </Button>
            ),
          })}
        />
      </div>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={editing ? `Edit Category · ${editing.slug}` : 'Create Master Category'}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {editing ? 'Update Category' : 'Create Category'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {fieldError && (
            <Typography variant="caption" color="danger">
              {fieldError}
            </Typography>
          )}
          <Input
            label="Slug *"
            disabled={Boolean(editing)}
            placeholder="amenities"
            value={slug}
            onChangeText={(v) => setSlug(v.toLowerCase())}
          />
          <Input
            label="Display Name *"
            placeholder="Amenities"
            value={name}
            onChangeText={setName}
          />
          <Input
            label="Description"
            value={description}
            onChangeText={setDescription}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Icon Name"
              value={icon}
              onChangeText={setIcon}
            />
            <Input
              label="Sort Order"
              type="number"
              min="0"
              value={sortOrder}
              onChangeText={setSortOrder}
            />
          </div>
          <div className="flex items-center justify-between pt-1">
            <Typography variant="body" color="textPrimary">
              Active Status
            </Typography>
            <Button
              type="button"
              size="sm"
              variant={isActive ? 'primary' : 'outline'}
              onClick={() => setIsActive((v) => !v)}
            >
              {isActive ? 'Active' : 'Inactive'}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Category -> Master Item Mappings Panel                                  */
/* -------------------------------------------------------------------------- */

export function MasterMappingsPanel({
  businessCategories,
  allItems,
  itemsLoading = false,
  itemsError = null,
  onRetryItems,
  onPermissionError,
}: PanelCommonProps & {
  businessCategories: MasterItem[];
  allItems: MasterItem[];
  itemsLoading?: boolean;
  itemsError?: string | null;
  onRetryItems?: () => void;
}) {
  const queryClient = useQueryClient();
  const [selectedSlug, setSelectedSlug] = useState(
    businessCategories[0]?.slug || '',
  );
  const effectiveSlug = businessCategories.some((c) => c.slug === selectedSlug)
    ? selectedSlug
    : businessCategories[0]?.slug || '';
  const selectedCategory = businessCategories.find(
    (c) => c.slug === effectiveSlug,
  );

  const [newItemId, setNewItemId] = useState('');
  const [isRequired, setIsRequired] = useState(false);
  const [isDefault, setIsDefault] = useState(false);

  const configQuery = useQuery({
    queryKey: queryKeys.masterAdmin.categoryConfig(effectiveSlug),
    queryFn: async () => localMasterApi.getCategoryConfig(effectiveSlug),
    enabled: Boolean(effectiveSlug),
  });

  const mappingsList = (() => {
    const raw = configQuery.data;
    if (!raw || typeof raw !== 'object') return [];
    const dataBlock =
      raw.data && typeof raw.data === 'object'
        ? (raw.data as Record<string, unknown>)
        : (raw as Record<string, unknown>);
    const candidate =
      dataBlock.mappings || dataBlock.items || dataBlock.allowedItems || [];
    return Array.isArray(candidate)
      ? (candidate as Array<Record<string, unknown>>)
      : [];
  })();

  const addMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCategory?.id || !newItemId) {
        throw new Error('Select both a business category and a master item.');
      }
      return masterAdminApi.createCategoryMapping({
        businessCategoryId: selectedCategory.id,
        masterItemId: newItemId,
        isRequired,
        isDefault,
        isActive: true,
      });
    },
    onSuccess: () => {
      invalidateAllMasterCaches(queryClient);
      void configQuery.refetch();
      setNewItemId('');
      showToast.success('Mapping Linked', 'Master item mapped to business category.');
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Failed to create category mapping.');
      if (parsed.isForbidden) onPermissionError(parsed.message);
      showToast.error('Mapping Failed', parsed.message);
    },
  });

  const removeMutation = useMutation({
    mutationFn: (mappingId: string) =>
      masterAdminApi.removeCategoryMapping(mappingId),
    onSuccess: () => {
      invalidateAllMasterCaches(queryClient);
      void configQuery.refetch();
      showToast.info('Mapping Removed', 'Category link deleted.');
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Failed to remove category mapping.');
      if (parsed.isForbidden) onPermissionError(parsed.message);
      showToast.error('Remove Failed', parsed.message);
    },
  });

  const confirmRemove = (mappingId: string, label: string) => {
    showConfirmDialog({
      title: 'Unlink Master Item',
      message: `Remove mapping for "${label}" from "${selectedCategory?.name || effectiveSlug}"? Existing vendor listings referencing this item keep stored IDs until edited.`,
      confirmLabel: 'Unlink',
      destructive: true,
      onConfirm: () => removeMutation.mutate(mappingId),
    });
  };

  return (
    <Card variant="outlined" padding="md" className="flex flex-1 min-h-0 flex-col gap-4">
      <div className="shrink-0 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-text-secondary">
            Business Category
          </label>
          <select
            value={effectiveSlug}
            onChange={(e) => setSelectedSlug(e.target.value)}
            className="w-full border px-3 py-2"
            style={TOKEN_SELECT_STYLE}
          >
            {businessCategories.map((cat) => (
              <option key={cat.id || cat.slug} value={cat.slug}>
                {cat.name} ({cat.slug})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-text-secondary">
            Attach Master Item
          </label>
          <div className="flex gap-2">
            <select
              value={newItemId}
              onChange={(e) => setNewItemId(e.target.value)}
              disabled={itemsLoading || Boolean(itemsError)}
              className="w-full border px-3 py-2"
              style={TOKEN_SELECT_STYLE}
            >
              <option value="">
                {itemsLoading
                  ? 'Loading master items...'
                  : itemsError
                    ? 'Unable to load items'
                    : 'Select item to map...'}
              </option>
              {allItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name} ({it.categorySlug || it.slug})
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              size="sm"
              isLoading={addMutation.isPending}
              disabled={!newItemId || !selectedCategory?.id || itemsLoading || Boolean(itemsError)}
              onClick={() => addMutation.mutate()}
            >
              Link
            </Button>
          </div>
          {itemsError ? (
            <div className="flex items-center justify-between gap-2 pt-1 text-xs" style={{ color: 'var(--token-semantic-colors-feedback-error-text)' }}>
              <span>{itemsError}</span>
              {onRetryItems ? (
                <Button size="sm" variant="outline" onClick={onRetryItems}>
                  Retry
                </Button>
              ) : null}
            </div>
          ) : !itemsLoading ? (
            <p className="text-xs text-text-secondary">
              Showing all {allItems.length} master item{allItems.length === 1 ? '' : 's'} across pages.
            </p>
          ) : null}
          <div className="flex gap-4 pt-1">
            <label className="flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={isRequired}
                onChange={(e) => setIsRequired(e.target.checked)}
              />
              Required on setup
            </label>
            <label className="flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
              />
              Pre-selected default
            </label>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 md:overflow-y-auto app-scroll-region">
        {configQuery.isLoading ? (
          <Skeleton height={160} />
        ) : (
          <ResponsiveDataView<Record<string, unknown>>
            items={mappingsList}
            getRowKey={(row) => {
              const masterItem =
                row.masterItem && typeof row.masterItem === 'object'
                  ? (row.masterItem as Record<string, unknown>)
                  : row;
              return String(row.mappingId || row.id || masterItem.slug || row.slug || row.name || '');
            }}
            tableAriaLabel="Category mappings table"
            emptyState={{
              icon: 'layers',
              title: 'No Mappings Found',
              description: 'Attach service types, amenities, or price units to this business category.',
            }}
            columns={[
              {
                key: 'item',
                header: 'Mapped Item',
                renderCell: (row) => {
                  const masterItem =
                    row.masterItem && typeof row.masterItem === 'object'
                      ? (row.masterItem as Record<string, unknown>)
                      : row;
                  const label = String(masterItem.name || row.name || row.slug || 'Item');
                  return (
                    <Typography variant="body" weight="semibold" color="textPrimary">
                      {label}
                    </Typography>
                  );
                },
              },
              {
                key: 'slug',
                header: 'Category / Slug',
                renderCell: (row) => {
                  const masterItem =
                    row.masterItem && typeof row.masterItem === 'object'
                      ? (row.masterItem as Record<string, unknown>)
                      : row;
                  const slugVal = String(masterItem.slug || row.slug || '');
                  const catSlug = String(masterItem.categorySlug || row.categorySlug || '');
                  return (
                    <Typography variant="caption" color="textSecondary">
                      {catSlug ? `${catSlug} · ` : ''}
                      {slugVal}
                    </Typography>
                  );
                },
              },
              {
                key: 'flags',
                header: 'Flags',
                renderCell: (row) => (
                  <div className="flex flex-wrap gap-1.5">
                    {Boolean(row.isRequired) && (
                      <Badge variant="warning" size="sm">
                        REQUIRED
                      </Badge>
                    )}
                    {Boolean(row.isDefault) && (
                      <Badge variant="info" size="sm">
                        DEFAULT
                      </Badge>
                    )}
                  </div>
                ),
              },
              {
                key: 'action',
                header: 'Action',
                align: 'right',
                renderCell: (row) => {
                  const masterItem =
                    row.masterItem && typeof row.masterItem === 'object'
                      ? (row.masterItem as Record<string, unknown>)
                      : row;
                  const mappingId = String(row.mappingId || row.id || '');
                  const label = String(masterItem.name || row.name || row.slug || 'Item');
                  return mappingId ? (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => confirmRemove(mappingId, label)}
                    >
                      Unlink
                    </Button>
                  ) : (
                    <Typography variant="caption" color="textSecondary">
                      Inherited
                    </Typography>
                  );
                },
              },
            ]}
            renderMobileRow={(row) => {
              const masterItem =
                row.masterItem && typeof row.masterItem === 'object'
                  ? (row.masterItem as Record<string, unknown>)
                  : row;
              const mappingId = String(row.mappingId || row.id || '');
              const label = String(masterItem.name || row.name || row.slug || 'Item');
              const slugVal = String(masterItem.slug || row.slug || '');
              const catSlug = String(masterItem.categorySlug || row.categorySlug || '');
              return {
                title: label,
                subtitle: `${catSlug ? `${catSlug} · ` : ''}${slugVal}`,
                status: (
                  <div className="flex flex-wrap gap-1">
                    {Boolean(row.isRequired) && (
                      <Badge variant="warning" size="sm">
                        REQUIRED
                      </Badge>
                    )}
                    {Boolean(row.isDefault) && (
                      <Badge variant="info" size="sm">
                        DEFAULT
                      </Badge>
                    )}
                  </div>
                ),
                actions: mappingId ? (
                  <Button size="sm" variant="danger" onClick={() => confirmRemove(mappingId, label)}>
                    Unlink
                  </Button>
                ) : (
                  <Badge variant="neutral" size="sm">
                    Inherited
                  </Badge>
                ),
              };
            }}
          />
        )}
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Service Blueprints Panel                                                */
/* -------------------------------------------------------------------------- */

export function MasterBlueprintsPanel({
  blueprints,
  onPermissionError,
}: PanelCommonProps & { blueprints: ServiceBlueprint[] }) {
  const queryClient = useQueryClient();
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const [slug, setSlug] = useState('');
  const [masterItemId, setMasterItemId] = useState('');
  const [schedulingMode, setSchedulingMode] =
    useState<(typeof SCHEDULING_MODES)[number]>('DATE_RANGE');
  const [pricingModel, setPricingModel] =
    useState<(typeof PRICING_MODELS)[number]>('PER_DURATION');
  const [fulfillmentMode, setFulfillmentMode] =
    useState<(typeof FULFILLMENT_MODES)[number]>('QR_CHECKIN');
  const [bookingFlowMode, setBookingFlowMode] =
    useState<(typeof BOOKING_FLOW_MODES)[number]>('INSTANT_BOOK');
  const [cancellationDefault, setCancellationDefault] =
    useState<(typeof CANCELLATION_DEFAULTS)[number]>('flexible_24h');
  const [requiredKycDocsCsv, setRequiredKycDocsCsv] = useState('');
  const [version, setVersion] = useState('1');
  const [isActive, setIsActive] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openModal = (bp?: ServiceBlueprint) => {
    setErrorMsg(null);
    if (bp) {
      setEditingSlug(bp.masterItemSlug);
      setSlug(bp.masterItemSlug);
      setMasterItemId(bp.masterItemId || '');
      setSchedulingMode(bp.schedulingMode);
      setPricingModel(
        PRICING_MODELS.includes(bp.pricingModel as (typeof PRICING_MODELS)[number])
          ? (bp.pricingModel as (typeof PRICING_MODELS)[number])
          : 'PER_DURATION',
      );
      setFulfillmentMode(bp.fulfillmentMode);
      setBookingFlowMode(
        BOOKING_FLOW_MODES.includes(
          bp.bookingFlowMode as (typeof BOOKING_FLOW_MODES)[number],
        )
          ? (bp.bookingFlowMode as (typeof BOOKING_FLOW_MODES)[number])
          : 'INSTANT_BOOK',
      );
      setCancellationDefault(
        CANCELLATION_DEFAULTS.includes(
          bp.cancellationDefault as (typeof CANCELLATION_DEFAULTS)[number],
        )
          ? (bp.cancellationDefault as (typeof CANCELLATION_DEFAULTS)[number])
          : 'flexible_24h',
      );
      setRequiredKycDocsCsv((bp.requiredKycDocs || []).join(', '));
      setVersion(String(bp.version || 1));
      setIsActive(bp.isActive !== false);
    } else {
      setEditingSlug(null);
      setSlug('');
      setMasterItemId('');
      setSchedulingMode('DATE_RANGE');
      setPricingModel('PER_DURATION');
      setFulfillmentMode('QR_CHECKIN');
      setBookingFlowMode('INSTANT_BOOK');
      setCancellationDefault('flexible_24h');
      setRequiredKycDocsCsv('');
      setVersion('1');
      setIsActive(true);
    }
    setIsOpen(true);
  };

  const upsertMutation = useMutation({
    mutationFn: async () => {
      const parsed = blueprintFormSchema.safeParse({
        slug: slug.trim().toLowerCase(),
        masterItemId: masterItemId.trim() || undefined,
        schedulingMode,
        pricingModel,
        fulfillmentMode,
        bookingFlowMode,
        cancellationDefault,
        requiredKycDocsCsv,
        version: Number.parseInt(version || '1', 10) || 1,
        isActive,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Invalid blueprint config.');
      }
      const docs = (parsed.data.requiredKycDocsCsv || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      return masterAdminApi.upsertBlueprint(parsed.data.slug, {
        masterItemId: parsed.data.masterItemId,
        schedulingMode: parsed.data.schedulingMode,
        pricingModel: parsed.data.pricingModel,
        fulfillmentMode: parsed.data.fulfillmentMode,
        bookingFlowMode: parsed.data.bookingFlowMode,
        cancellationDefault: parsed.data.cancellationDefault,
        requiredKycDocs: docs,
        version: parsed.data.version,
        isActive: parsed.data.isActive,
      });
    },
    onSuccess: () => {
      invalidateAllMasterCaches(queryClient);
      setIsOpen(false);
      showToast.success('Blueprint Saved', 'Service blueprint rules updated.');
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Unable to save blueprint.');
      if (parsed.isForbidden) onPermissionError(parsed.message);
      setErrorMsg(parsed.message);
      showToast.error('Save Failed', parsed.message);
    },
  });

  return (
    <Card variant="outlined" padding="md" className="flex flex-1 min-h-0 flex-col gap-4">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography variant="h3" weight="bold" color="textPrimary">
            Service Blueprints ({blueprints.length})
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Controls scheduling, pricing formulas, fulfillment verification & booking flow per service type.
          </Typography>
        </div>
        <Button
          size="sm"
          variant="primary"
          onClick={() => openModal()}
          leftIcon={<AppIcon name="plus" size={14} />}
        >
          Upsert Blueprint
        </Button>
      </div>

      <div className="flex-1 min-h-0 md:overflow-y-auto app-scroll-region">
        <ResponsiveDataView<ServiceBlueprint>
          items={blueprints}
          getRowKey={(bp) => bp.id || bp.masterItemSlug}
          tableAriaLabel="Service blueprints table"
          emptyState={{
            icon: 'wrench',
            title: 'No Service Blueprints',
            description: 'Configure scheduling, pricing, and fulfillment rules per service type.',
            actionLabel: 'Upsert Blueprint',
            onAction: () => openModal(),
          }}
          columns={[
            {
              key: 'slug',
              header: 'Service Slug',
              renderCell: (bp) => (
                <div className="min-w-0">
                  <Typography variant="body" weight="semibold" color="textPrimary">
                    {bp.masterItemSlug}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    v{bp.version} · {bp.cancellationDefault}
                  </Typography>
                </div>
              ),
            },
            {
              key: 'scheduling',
              header: 'Scheduling',
              renderCell: (bp) => (
                <Badge variant="info" size="sm">
                  {bp.schedulingMode}
                </Badge>
              ),
            },
            {
              key: 'pricing',
              header: 'Pricing',
              renderCell: (bp) => (
                <Typography variant="caption" color="textPrimary">
                  {bp.pricingModel}
                </Typography>
              ),
            },
            {
              key: 'fulfillment',
              header: 'Fulfillment',
              hideBelowLg: true,
              renderCell: (bp) => (
                <Typography variant="caption" color="textPrimary">
                  {bp.fulfillmentMode}
                </Typography>
              ),
            },
            {
              key: 'bookingFlow',
              header: 'Booking Flow',
              renderCell: (bp) => (
                <Badge variant="neutral" size="sm">
                  {bp.bookingFlowMode}
                </Badge>
              ),
            },
            {
              key: 'action',
              header: 'Action',
              align: 'right',
              renderCell: (bp) => (
                <Button size="sm" variant="outline" onClick={() => openModal(bp)}>
                  Configure
                </Button>
              ),
            },
          ]}
          renderMobileRow={(bp) => ({
            title: bp.masterItemSlug,
            subtitle: `${bp.pricingModel} · ${bp.fulfillmentMode}`,
            meta: `v${bp.version} · ${bp.cancellationDefault}`,
            status: (
              <Badge variant="info" size="sm">
                {bp.schedulingMode}
              </Badge>
            ),
            actions: (
              <Button size="sm" variant="outline" onClick={() => openModal(bp)}>
                Configure
              </Button>
            ),
          })}
        />
      </div>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={
          editingSlug
            ? `Blueprint · ${editingSlug}`
            : 'Upsert Service Blueprint'
        }
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={upsertMutation.isPending}
              onClick={() => upsertMutation.mutate()}
            >
              Save Blueprint
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {errorMsg && (
            <Typography variant="caption" color="danger">
              {errorMsg}
            </Typography>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Service Type Slug *"
              disabled={Boolean(editingSlug)}
              placeholder="hotel_room"
              value={slug}
              onChangeText={(v) => setSlug(v.toLowerCase())}
            />
            <Input
              label="Linked Master Item ID (Optional)"
              value={masterItemId}
              onChangeText={setMasterItemId}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-text-secondary">
                Scheduling Mode
              </label>
              <select
                value={schedulingMode}
                onChange={(e) =>
                  setSchedulingMode(
                    e.target.value as (typeof SCHEDULING_MODES)[number],
                  )
                }
                className="w-full border px-3 py-2"
                style={TOKEN_SELECT_STYLE}
              >
                {SCHEDULING_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-text-secondary">
                Pricing Model
              </label>
              <select
                value={pricingModel}
                onChange={(e) =>
                  setPricingModel(e.target.value as (typeof PRICING_MODELS)[number])
                }
                className="w-full border px-3 py-2"
                style={TOKEN_SELECT_STYLE}
              >
                {PRICING_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-text-secondary">
                Fulfillment Mode
              </label>
              <select
                value={fulfillmentMode}
                onChange={(e) =>
                  setFulfillmentMode(
                    e.target.value as (typeof FULFILLMENT_MODES)[number],
                  )
                }
                className="w-full border px-3 py-2"
                style={TOKEN_SELECT_STYLE}
              >
                {FULFILLMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-text-secondary">
                Booking Flow Mode
              </label>
              <select
                value={bookingFlowMode}
                onChange={(e) =>
                  setBookingFlowMode(
                    e.target.value as (typeof BOOKING_FLOW_MODES)[number],
                  )
                }
                className="w-full border px-3 py-2"
                style={TOKEN_SELECT_STYLE}
              >
                {BOOKING_FLOW_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-text-secondary">
                Default Cancellation Policy
              </label>
              <select
                value={cancellationDefault}
                onChange={(e) =>
                  setCancellationDefault(
                    e.target.value as (typeof CANCELLATION_DEFAULTS)[number],
                  )
                }
                className="w-full border px-3 py-2"
                style={TOKEN_SELECT_STYLE}
              >
                {CANCELLATION_DEFAULTS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Version"
              type="number"
              min="1"
              value={version}
              onChangeText={setVersion}
            />
            <div className="flex items-end pb-1">
              <Button
                type="button"
                variant={isActive ? 'primary' : 'outline'}
                onClick={() => setIsActive((v) => !v)}
              >
                {isActive ? 'Blueprint Active' : 'Blueprint Inactive'}
              </Button>
            </div>
          </div>

          <Input
            label="Required KYC Documents (comma-separated)"
            placeholder="gov_id, gstin, fssai"
            value={requiredKycDocsCsv}
            onChangeText={setRequiredKycDocsCsv}
          />
        </div>
      </Modal>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Cancellation Policies Panel                                             */
/* -------------------------------------------------------------------------- */

export function MasterPoliciesPanel({
  policies,
  onPermissionError,
}: PanelCommonProps & { policies: CancellationPolicyRuleDTO[] }) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [policyKey, setPolicyKey] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [penaltyScore, setPenaltyScore] = useState('10');
  const [isActive, setIsActive] = useState(true);
  const [tiers, setTiers] = useState<
    Array<{ minHoursBeforeStart: number; refundPct: number }>
  >([
    { minHoursBeforeStart: 24, refundPct: 100 },
    { minHoursBeforeStart: 0, refundPct: 0 },
  ]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openModal = (pol?: CancellationPolicyRuleDTO) => {
    setErrorMsg(null);
    if (pol) {
      setEditingKey(pol.policyKey);
      setPolicyKey(pol.policyKey);
      setDisplayName(pol.displayName);
      setPenaltyScore(String(pol.hostCancelPenaltyScore ?? 10));
      setIsActive(pol.isActive !== false);
      setTiers(
        pol.tiersJson && pol.tiersJson.length > 0
          ? pol.tiersJson
          : [{ minHoursBeforeStart: 24, refundPct: 100 }],
      );
    } else {
      setEditingKey(null);
      setPolicyKey('');
      setDisplayName('');
      setPenaltyScore('10');
      setIsActive(true);
      setTiers([
        { minHoursBeforeStart: 48, refundPct: 100 },
        { minHoursBeforeStart: 24, refundPct: 50 },
        { minHoursBeforeStart: 0, refundPct: 0 },
      ]);
    }
    setIsOpen(true);
  };

  const upsertMutation = useMutation({
    mutationFn: async () => {
      const parsed = cancellationPolicyFormSchema.safeParse({
        policyKey: policyKey.trim().toLowerCase(),
        displayName: displayName.trim(),
        hostCancelPenaltyScore: Number.parseInt(penaltyScore || '10', 10) || 0,
        isActive,
        tiersJson: tiers,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Invalid policy.');
      }
      return masterAdminApi.upsertCancellationPolicy(parsed.data.policyKey, {
        displayName: parsed.data.displayName,
        hostCancelPenaltyScore: parsed.data.hostCancelPenaltyScore,
        isActive: parsed.data.isActive,
        tiersJson: parsed.data.tiersJson,
      });
    },
    onSuccess: () => {
      invalidateAllMasterCaches(queryClient);
      setIsOpen(false);
      showToast.success('Policy Saved', 'Cancellation policy tiers updated.');
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Failed to save policy.');
      if (parsed.isForbidden) onPermissionError(parsed.message);
      setErrorMsg(parsed.message);
      showToast.error('Save Failed', parsed.message);
    },
  });

  return (
    <Card variant="outlined" padding="md" className="flex flex-1 min-h-0 flex-col gap-4">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography variant="h3" weight="bold" color="textPrimary">
            Cancellation Policies ({policies.length})
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Define refund windows and host reliability penalties.
          </Typography>
        </div>
        <Button
          size="sm"
          variant="primary"
          onClick={() => openModal()}
          leftIcon={<AppIcon name="plus" size={14} />}
        >
          New Policy
        </Button>
      </div>

      <div className="flex-1 min-h-0 md:overflow-y-auto app-scroll-region">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {policies.map((pol) => (
            <Card key={pol.policyKey} variant="outlined" padding="md" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Typography variant="body" weight="bold" color="textPrimary">
                  {pol.displayName}
                </Typography>
                <Badge variant={pol.isActive ? 'success' : 'neutral'} size="sm">
                  {pol.policyKey}
                </Badge>
              </div>
              <Typography variant="caption" color="textSecondary">
                {pol.summary || 'Custom tier schedule'} · Host Penalty:{' '}
                {pol.hostCancelPenaltyScore}
              </Typography>
              <div className="space-y-1">
                {(pol.tiersJson || []).map((t, i) => (
                  <Typography key={i} variant="caption" color="textPrimary" className="block tabular-nums">
                    {t.minHoursBeforeStart}h+ prior -&gt; {t.refundPct}% refund
                  </Typography>
                ))}
              </div>
              <Button size="sm" variant="outline" onClick={() => openModal(pol)}>
                Edit Tiers
              </Button>
            </Card>
          ))}
        </div>
      </div>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={
          editingKey
            ? `Cancellation Policy · ${editingKey}`
            : 'Create Cancellation Policy'
        }
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={upsertMutation.isPending}
              onClick={() => upsertMutation.mutate()}
            >
              Save Policy
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {errorMsg && (
            <Typography variant="caption" color="danger">
              {errorMsg}
            </Typography>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Policy Key *"
              disabled={Boolean(editingKey)}
              placeholder="flexible_24h"
              value={policyKey}
              onChangeText={(v) => setPolicyKey(v.toLowerCase())}
            />
            <Input
              label="Display Name *"
              placeholder="Flexible (Full refund 24h prior)"
              value={displayName}
              onChangeText={setDisplayName}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Host Cancellation Penalty (0-100)"
              type="number"
              min="0"
              max="100"
              value={penaltyScore}
              onChangeText={setPenaltyScore}
            />
            <div className="flex items-end pb-1">
              <Button
                type="button"
                variant={isActive ? 'primary' : 'outline'}
                onClick={() => setIsActive((v) => !v)}
              >
                {isActive ? 'Policy Active' : 'Policy Inactive'}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Typography variant="body" weight="semibold" color="textPrimary">
                Refund Tiers
              </Typography>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setTiers((prev) => [
                    ...prev,
                    { minHoursBeforeStart: 12, refundPct: 50 },
                  ])
                }
              >
                Add Tier
              </Button>
            </div>
            {tiers.map((tier, idx) => (
              <div key={idx} className="grid grid-cols-5 items-end gap-2">
                <div className="col-span-2">
                  <Input
                    label="Hours Prior"
                    type="number"
                    min="0"
                    value={String(tier.minHoursBeforeStart)}
                    onChangeText={(val) =>
                      setTiers((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx
                            ? {
                                ...row,
                                minHoursBeforeStart:
                                  Number.parseInt(val || '0', 10) || 0,
                              }
                            : row,
                        ),
                      )
                    }
                  />
                </div>
                <div className="col-span-2">
                  <Input
                    label="Refund %"
                    type="number"
                    min="0"
                    max="100"
                    value={String(tier.refundPct)}
                    onChangeText={(val) =>
                      setTiers((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx
                            ? {
                                ...row,
                                refundPct: Math.min(
                                  100,
                                  Math.max(0, Number.parseInt(val || '0', 10) || 0),
                                ),
                              }
                            : row,
                        ),
                      )
                    }
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={tiers.length <= 1}
                  onClick={() =>
                    setTiers((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Regional Flags & Live FX Rates Panel                                    */
/* -------------------------------------------------------------------------- */

export function MasterRegionsFxPanel() {
  const { data: regions = [], isLoading: regionsLoading } = useAdminRegions();
  const updateRegion = useAdminUpdateRegionFlags();
  const [baseCurrency, setBaseCurrency] = useState('INR');

  const fxQuery = useQuery({
    queryKey: ['masterAdmin', 'fx', baseCurrency],
    queryFn: async () => {
      const res = await localMasterApi.getFxRates(baseCurrency, [
        'USD',
        'EUR',
        'GBP',
        'SGD',
        'AED',
        'INR',
      ]);
      return res.data;
    },
  });

  const fxEntries = Object.entries(fxQuery.data?.rates || {});

  return (
    <div className="flex-1 min-h-0 md:overflow-y-auto app-scroll-region">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card variant="outlined" padding="md" className="space-y-3">
          <div>
            <Typography variant="h3" weight="bold" color="textPrimary">
              Regional Launch Shards ({regions.length})
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Toggle regional marketplace discovery, checkout & read-only locks.
            </Typography>
          </div>

          {regionsLoading ? (
            <Skeleton height={140} />
          ) : regions.length === 0 ? (
            <EmptyState
              compact
              contained={false}
              icon="globe"
              title="No Regions Found"
              description="No regional shards returned from /admin/regions."
            />
          ) : (
            <div className="space-y-2.5">
              {regions.map((reg) => (
                <div
                  key={reg.regionCode}
                  className="flex flex-wrap items-center justify-between gap-2 border p-3"
                  style={SUB_CARD_STYLE}
                >
                  <div>
                    <Typography variant="body" weight="bold" color="textPrimary">
                      {reg.regionCode}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      Marketplace: {reg.marketplaceEnabled ? 'Live' : 'Paused'} · Checkout:{' '}
                      {reg.checkoutEnabled ? 'Enabled' : 'Disabled'}
                    </Typography>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={reg.marketplaceEnabled ? 'primary' : 'outline'}
                      onClick={() =>
                        updateRegion.mutate({
                          regionCode: reg.regionCode,
                          updates: { marketplaceEnabled: !reg.marketplaceEnabled },
                        })
                      }
                    >
                      {reg.marketplaceEnabled ? 'Discovery ON' : 'Discovery OFF'}
                    </Button>
                    <Button
                      size="sm"
                      variant={reg.checkoutEnabled ? 'secondary' : 'outline'}
                      onClick={() =>
                        updateRegion.mutate({
                          regionCode: reg.regionCode,
                          updates: { checkoutEnabled: !reg.checkoutEnabled },
                        })
                      }
                    >
                      {reg.checkoutEnabled ? 'Checkout ON' : 'Checkout OFF'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card variant="outlined" padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <Typography variant="h3" weight="bold" color="textPrimary">
                FX Conversion Matrix
              </Typography>
              <Typography variant="caption" color="textSecondary">
                Source: {fxQuery.data?.source || 'loading'} · Date:{' '}
                {fxQuery.data?.date || '—'}
              </Typography>
            </div>
            <select
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value)}
              className="border px-3 py-2"
              style={TOKEN_SELECT_STYLE}
            >
              {['INR', 'USD', 'EUR', 'GBP', 'SGD'].map((c) => (
                <option key={c} value={c}>
                  Base: {c}
                </option>
              ))}
            </select>
          </div>

          {fxQuery.isLoading ? (
            <Skeleton height={140} />
          ) : fxEntries.length === 0 ? (
            <EmptyState
              compact
              contained={false}
              icon="dollar-sign"
              title="No FX Rates"
              description="Unable to load exchange rates right now."
            />
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {fxEntries.map(([code, rate]) => (
                <div
                  key={code}
                  className="border p-3 tabular-nums"
                  style={SUB_CARD_STYLE}
                >
                  <Typography variant="caption" color="textSecondary">
                    1 {baseCurrency} -&gt; {code}
                  </Typography>
                  <Typography variant="body" weight="bold" color="textPrimary">
                    {Number(rate).toFixed(4)}
                  </Typography>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}// 'use client';

// import React, { useState } from 'react';
// import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
// import { localMasterApi, masterAdminApi } from '@/api/master';
// import { queryKeys } from '@/hooks/queryKeys';
// import {
//   useAdminRegions,
//   useAdminUpdateRegionFlags,
// } from '@/hooks/usePlatformFlags';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import { showToast } from '@/stores/toast.store';
// import type {
//   CancellationPolicyRuleDTO,
//   MasterCategory,
//   MasterItem,
//   ServiceBlueprint,
// } from '@/types/local.types';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import {
//   ResponsiveDataView,
//   type ResponsiveColumn,
// } from '@/design-system/components/CompactShellPrimitives';
// import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
// import { Input } from '@/design-system/components/Input';
// import { Modal } from '@/design-system/components/Modal';
// import { Typography } from '@/design-system/components/Typography';
// import {
//   BOOKING_FLOW_MODES,
//   blueprintFormSchema,
//   CANCELLATION_DEFAULTS,
//   cancellationPolicyFormSchema,
//   extractErrorMessage,
//   FULFILLMENT_MODES,
//   invalidateAllMasterCaches,
//   masterCategoryFormSchema,
//   PRICING_MODELS,
//   SCHEDULING_MODES,
// } from './masterEntities.config';

// interface PanelCommonProps {
//   onPermissionError: (msg: string) => void;
// }

// /* -------------------------------------------------------------------------- */
// /* 1. Master Categories Panel                                                 */
// /* -------------------------------------------------------------------------- */

// export function MasterCategoriesPanel({
//   categories,
//   onPermissionError,
// }: PanelCommonProps & { categories: MasterCategory[] }) {
//   const queryClient = useQueryClient();
//   const [editing, setEditing] = useState<MasterCategory | null>(null);
//   const [isOpen, setIsOpen] = useState(false);

//   const [slug, setSlug] = useState('');
//   const [name, setName] = useState('');
//   const [description, setDescription] = useState('');
//   const [icon, setIcon] = useState('layers');
//   const [sortOrder, setSortOrder] = useState('0');
//   const [isActive, setIsActive] = useState(true);
//   const [fieldError, setFieldError] = useState<string | null>(null);

//   const openModal = (cat?: MasterCategory) => {
//     setFieldError(null);
//     if (cat) {
//       setEditing(cat);
//       setSlug(cat.slug);
//       setName(cat.name);
//       setDescription(cat.description || '');
//       setIcon(cat.icon || 'layers');
//       setSortOrder(String(cat.sortOrder ?? cat.order ?? 0));
//       setIsActive(cat.isActive !== false);
//     } else {
//       setEditing(null);
//       setSlug('');
//       setName('');
//       setDescription('');
//       setIcon('layers');
//       setSortOrder('0');
//       setIsActive(true);
//     }
//     setIsOpen(true);
//   };

//   const saveMutation = useMutation({
//     mutationFn: async () => {
//       const parsed = masterCategoryFormSchema.safeParse({
//         slug: slug.trim().toLowerCase(),
//         name: name.trim(),
//         description: description.trim() || undefined,
//         icon: icon.trim() || undefined,
//         sortOrder: Number.parseInt(sortOrder || '0', 10) || 0,
//         isActive,
//       });
//       if (!parsed.success) {
//         throw new Error(parsed.error.issues[0]?.message || 'Invalid category data.');
//       }

//       if (editing?.id) {
//         return masterAdminApi.updateCategory(editing.id, parsed.data);
//       }
//       return masterAdminApi.createCategory(parsed.data);
//     },
//     onSuccess: () => {
//       invalidateAllMasterCaches(queryClient);
//       setIsOpen(false);
//       showToast.success('Saved', 'Master category saved.');
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Unable to save category.');
//       if (parsed.isForbidden) onPermissionError(parsed.message);
//       setFieldError(parsed.message);
//       showToast.error('Save Failed', parsed.message);
//     },
//   });

//   return (
//     <Card variant="outlined" padding="md" className="space-y-4">
//       <div className="flex flex-wrap items-center justify-between gap-3">
//         <div>
//           <Typography variant="h3" weight="bold" color="textPrimary">
//             Master Categories ({categories.length})
//           </Typography>
//           <Typography variant="caption" color="textSecondary">
//             Taxonomy buckets governing every master list in the app.
//           </Typography>
//         </div>
//         <Button
//           size="sm"
//           variant="primary"
//           onClick={() => openModal()}
//           leftIcon={<AppIcon name="plus" size={14} />}
//         >
//           New Category
//         </Button>
//       </div>

//       <ResponsiveDataView<MasterCategory>
//         items={categories}
//         getRowKey={(cat) => cat.id || cat.slug}
//         tableAriaLabel="Master categories table"
//         emptyState={{
//           icon: 'layers',
//           title: 'No Categories',
//           description: 'Create a master category to begin organizing marketplace lists.',
//           actionLabel: 'New Category',
//           onAction: () => openModal(),
//         }}
//         columns={
//           [
//             {
//               key: 'name',
//               header: 'Name',
//               renderCell: (cat) => (
//                 <div className="min-w-0">
//                   <Typography variant="body" weight="semibold" color="textPrimary">
//                     {cat.name}
//                   </Typography>
//                   {cat.description ? (
//                     <Typography variant="caption" color="textSecondary">
//                       {cat.description}
//                     </Typography>
//                   ) : null}
//                 </div>
//               ),
//             },
//             {
//               key: 'slug',
//               header: 'Slug',
//               renderCell: (cat) => (
//                 <Typography variant="caption" color="textSecondary">
//                   {cat.slug}
//                 </Typography>
//               ),
//             },
//             {
//               key: 'order',
//               header: 'Order',
//               renderCell: (cat) => (
//                 <span className="tabular-nums">{cat.sortOrder ?? cat.order ?? 0}</span>
//               ),
//             },
//             {
//               key: 'status',
//               header: 'Status',
//               renderCell: (cat) => (
//                 <Badge variant={cat.isActive !== false ? 'success' : 'neutral'} size="sm">
//                   {cat.isActive !== false ? 'ACTIVE' : 'INACTIVE'}
//                 </Badge>
//               ),
//             },
//             {
//               key: 'action',
//               header: 'Action',
//               align: 'right',
//               renderCell: (cat) => (
//                 <Button size="sm" variant="outline" onClick={() => openModal(cat)}>
//                   Edit
//                 </Button>
//               ),
//             },
//           ] satisfies ResponsiveColumn<MasterCategory>[]
//         }
//         renderMobileRow={(cat) => ({
//           title: cat.name,
//           subtitle: cat.slug,
//           meta: `Order ${cat.sortOrder ?? cat.order ?? 0}${cat.description ? ` · ${cat.description}` : ''}`,
//           status: (
//             <Badge variant={cat.isActive !== false ? 'success' : 'neutral'} size="sm">
//               {cat.isActive !== false ? 'ACTIVE' : 'INACTIVE'}
//             </Badge>
//           ),
//           actions: (
//             <Button size="sm" variant="outline" onClick={() => openModal(cat)}>
//               Edit
//             </Button>
//           ),
//         })}
//       />

//       <Modal
//         isOpen={isOpen}
//         onClose={() => setIsOpen(false)}
//         title={editing ? `Edit Category · ${editing.slug}` : 'Create Master Category'}
//         size="md"
//         footer={
//           <div className="flex justify-end gap-2">
//             <Button variant="outline" onClick={() => setIsOpen(false)}>
//               Cancel
//             </Button>
//             <Button
//               variant="primary"
//               isLoading={saveMutation.isPending}
//               onClick={() => saveMutation.mutate()}
//             >
//               {editing ? 'Update Category' : 'Create Category'}
//             </Button>
//           </div>
//         }
//       >
//         <div className="space-y-4">
//           {fieldError && (
//             <Typography variant="caption" color="danger">
//               {fieldError}
//             </Typography>
//           )}
//           <Input
//             label="Slug *"
//             disabled={Boolean(editing)}
//             placeholder="amenities"
//             value={slug}
//             onChangeText={(v) => setSlug(v.toLowerCase())}
//           />
//           <Input
//             label="Display Name *"
//             placeholder="Amenities"
//             value={name}
//             onChangeText={setName}
//           />
//           <Input
//             label="Description"
//             value={description}
//             onChangeText={setDescription}
//           />
//           <div className="grid grid-cols-2 gap-3">
//             <Input
//               label="Icon Name"
//               value={icon}
//               onChangeText={setIcon}
//             />
//             <Input
//               label="Sort Order"
//               type="number"
//               min="0"
//               value={sortOrder}
//               onChangeText={setSortOrder}
//             />
//           </div>
//           <div className="flex items-center justify-between pt-1">
//             <Typography variant="body" color="textPrimary">
//               Active Status
//             </Typography>
//             <Button
//               type="button"
//               size="sm"
//               variant={isActive ? 'primary' : 'outline'}
//               onClick={() => setIsActive((v) => !v)}
//             >
//               {isActive ? 'Active' : 'Inactive'}
//             </Button>
//           </div>
//         </div>
//       </Modal>
//     </Card>
//   );
// }

// /* -------------------------------------------------------------------------- */
// /* 2. Category -> Master Item Mappings Panel                                  */
// /* -------------------------------------------------------------------------- */

// export function MasterMappingsPanel({
//   businessCategories,
//   allItems,
//   onPermissionError,
// }: PanelCommonProps & {
//   businessCategories: MasterItem[];
//   allItems: MasterItem[];
// }) {
//   const queryClient = useQueryClient();
//   const [selectedSlug, setSelectedSlug] = useState(
//     businessCategories[0]?.slug || '',
//   );
//   const effectiveSlug = businessCategories.some((c) => c.slug === selectedSlug)
//     ? selectedSlug
//     : businessCategories[0]?.slug || '';
//   const selectedCategory = businessCategories.find(
//     (c) => c.slug === effectiveSlug,
//   );

//   const [newItemId, setNewItemId] = useState('');
//   const [isRequired, setIsRequired] = useState(false);
//   const [isDefault, setIsDefault] = useState(false);

//   const configQuery = useQuery({
//     queryKey: queryKeys.masterAdmin.categoryConfig(effectiveSlug),
//     queryFn: async () => localMasterApi.getCategoryConfig(effectiveSlug),
//     enabled: Boolean(effectiveSlug),
//   });

//   const mappingsList = (() => {
//     const raw = configQuery.data;
//     if (!raw || typeof raw !== 'object') return [];
//     const dataBlock =
//       raw.data && typeof raw.data === 'object'
//         ? (raw.data as Record<string, unknown>)
//         : (raw as Record<string, unknown>);
//     const candidate =
//       dataBlock.mappings || dataBlock.items || dataBlock.allowedItems || [];
//     return Array.isArray(candidate)
//       ? (candidate as Array<Record<string, unknown>>)
//       : [];
//   })();

//   const addMutation = useMutation({
//     mutationFn: async () => {
//       if (!selectedCategory?.id || !newItemId) {
//         throw new Error('Select both a business category and a master item.');
//       }
//       return masterAdminApi.createCategoryMapping({
//         businessCategoryId: selectedCategory.id,
//         masterItemId: newItemId,
//         isRequired,
//         isDefault,
//         isActive: true,
//       });
//     },
//     onSuccess: () => {
//       invalidateAllMasterCaches(queryClient);
//       void configQuery.refetch();
//       setNewItemId('');
//       showToast.success('Mapping Linked', 'Master item mapped to business category.');
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Failed to create category mapping.');
//       if (parsed.isForbidden) onPermissionError(parsed.message);
//       showToast.error('Mapping Failed', parsed.message);
//     },
//   });

//   const removeMutation = useMutation({
//     mutationFn: (mappingId: string) =>
//       masterAdminApi.removeCategoryMapping(mappingId),
//     onSuccess: () => {
//       invalidateAllMasterCaches(queryClient);
//       void configQuery.refetch();
//       showToast.info('Mapping Removed', 'Category link deleted.');
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Failed to remove category mapping.');
//       if (parsed.isForbidden) onPermissionError(parsed.message);
//       showToast.error('Remove Failed', parsed.message);
//     },
//   });

//   const confirmRemove = (mappingId: string, label: string) => {
//     showConfirmDialog({
//       title: 'Unlink Master Item',
//       message: `Remove mapping for "${label}" from "${selectedCategory?.name || effectiveSlug}"? Existing vendor listings referencing this item keep stored IDs until edited.`,
//       confirmLabel: 'Unlink',
//       destructive: true,
//       onConfirm: () => removeMutation.mutate(mappingId),
//     });
//   };

//   return (
//     <Card variant="outlined" padding="md" className="space-y-4">
//       <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
//         <div className="space-y-1.5">
//           <label className="block text-xs font-semibold text-text-secondary">
//             Business Category
//           </label>
//           <select
//             value={effectiveSlug}
//             onChange={(e) => setSelectedSlug(e.target.value)}
//             className="w-full rounded-xl border px-3 py-2.5 text-sm"
//             style={{
//               borderColor: 'var(--token-semantic-colors-border)',
//               backgroundColor: 'var(--token-semantic-colors-surface)',
//               color: 'var(--token-semantic-colors-text-primary)',
//             }}
//           >
//             {businessCategories.map((cat) => (
//               <option key={cat.id || cat.slug} value={cat.slug}>
//                 {cat.name} ({cat.slug})
//               </option>
//             ))}
//           </select>
//         </div>

//         <div className="space-y-1.5">
//           <label className="block text-xs font-semibold text-text-secondary">
//             Attach Master Item
//           </label>
//           <div className="flex gap-2">
//             <select
//               value={newItemId}
//               onChange={(e) => setNewItemId(e.target.value)}
//               className="w-full rounded-xl border px-3 py-2.5 text-sm"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border)',
//                 backgroundColor: 'var(--token-semantic-colors-surface)',
//                 color: 'var(--token-semantic-colors-text-primary)',
//               }}
//             >
//               <option value="">Select item to map...</option>
//               {allItems.map((it) => (
//                 <option key={it.id} value={it.id}>
//                   {it.name} ({it.categorySlug || it.slug})
//                 </option>
//               ))}
//             </select>
//             <Button
//               variant="primary"
//               size="sm"
//               isLoading={addMutation.isPending}
//               disabled={!newItemId || !selectedCategory?.id}
//               onClick={() => addMutation.mutate()}
//             >
//               Link
//             </Button>
//           </div>
//           <div className="flex gap-4 pt-1">
//             <label className="flex items-center gap-1.5 text-xs text-text-secondary">
//               <input
//                 type="checkbox"
//                 checked={isRequired}
//                 onChange={(e) => setIsRequired(e.target.checked)}
//               />
//               Required on setup
//             </label>
//             <label className="flex items-center gap-1.5 text-xs text-text-secondary">
//               <input
//                 type="checkbox"
//                 checked={isDefault}
//                 onChange={(e) => setIsDefault(e.target.checked)}
//               />
//               Pre-selected default
//             </label>
//           </div>
//         </div>
//       </div>

//       {configQuery.isLoading ? (
//         <Skeleton height={160} />
//       ) : (
//         <ResponsiveDataView<Record<string, unknown>>
//           items={mappingsList}
//           getRowKey={(row) => {
//             const masterItem =
//               row.masterItem && typeof row.masterItem === 'object'
//                 ? (row.masterItem as Record<string, unknown>)
//                 : row;
//             return String(row.mappingId || row.id || masterItem.slug || row.slug || row.name || '');
//           }}
//           tableAriaLabel="Category mappings table"
//           emptyState={{
//             icon: 'layers',
//             title: 'No Mappings Found',
//             description: 'Attach service types, amenities, or price units to this business category.',
//           }}
//           columns={[
//             {
//               key: 'item',
//               header: 'Mapped Item',
//               renderCell: (row) => {
//                 const masterItem =
//                   row.masterItem && typeof row.masterItem === 'object'
//                     ? (row.masterItem as Record<string, unknown>)
//                     : row;
//                 const label = String(masterItem.name || row.name || row.slug || 'Item');
//                 return (
//                   <Typography variant="body" weight="semibold" color="textPrimary">
//                     {label}
//                   </Typography>
//                 );
//               },
//             },
//             {
//               key: 'slug',
//               header: 'Category / Slug',
//               renderCell: (row) => {
//                 const masterItem =
//                   row.masterItem && typeof row.masterItem === 'object'
//                     ? (row.masterItem as Record<string, unknown>)
//                     : row;
//                 const slugVal = String(masterItem.slug || row.slug || '');
//                 const catSlug = String(masterItem.categorySlug || row.categorySlug || '');
//                 return (
//                   <Typography variant="caption" color="textSecondary">
//                     {catSlug ? `${catSlug} · ` : ''}
//                     {slugVal}
//                   </Typography>
//                 );
//               },
//             },
//             {
//               key: 'flags',
//               header: 'Flags',
//               renderCell: (row) => (
//                 <div className="flex flex-wrap gap-1.5">
//                   {Boolean(row.isRequired) && (
//                     <Badge variant="warning" size="sm">
//                       REQUIRED
//                     </Badge>
//                   )}
//                   {Boolean(row.isDefault) && (
//                     <Badge variant="info" size="sm">
//                       DEFAULT
//                     </Badge>
//                   )}
//                 </div>
//               ),
//             },
//             {
//               key: 'action',
//               header: 'Action',
//               align: 'right',
//               renderCell: (row) => {
//                 const masterItem =
//                   row.masterItem && typeof row.masterItem === 'object'
//                     ? (row.masterItem as Record<string, unknown>)
//                     : row;
//                 const mappingId = String(row.mappingId || row.id || '');
//                 const label = String(masterItem.name || row.name || row.slug || 'Item');
//                 return mappingId ? (
//                   <Button
//                     size="sm"
//                     variant="danger"
//                     onClick={() => confirmRemove(mappingId, label)}
//                   >
//                     Unlink
//                   </Button>
//                 ) : (
//                   <Typography variant="caption" color="textSecondary">
//                     Inherited
//                   </Typography>
//                 );
//               },
//             },
//           ]}
//           renderMobileRow={(row) => {
//             const masterItem =
//               row.masterItem && typeof row.masterItem === 'object'
//                 ? (row.masterItem as Record<string, unknown>)
//                 : row;
//             const mappingId = String(row.mappingId || row.id || '');
//             const label = String(masterItem.name || row.name || row.slug || 'Item');
//             const slugVal = String(masterItem.slug || row.slug || '');
//             const catSlug = String(masterItem.categorySlug || row.categorySlug || '');
//             return {
//               title: label,
//               subtitle: `${catSlug ? `${catSlug} · ` : ''}${slugVal}`,
//               status: (
//                 <div className="flex flex-wrap gap-1">
//                   {Boolean(row.isRequired) && (
//                     <Badge variant="warning" size="sm">
//                       REQUIRED
//                     </Badge>
//                   )}
//                   {Boolean(row.isDefault) && (
//                     <Badge variant="info" size="sm">
//                       DEFAULT
//                     </Badge>
//                   )}
//                 </div>
//               ),
//               actions: mappingId ? (
//                 <Button size="sm" variant="danger" onClick={() => confirmRemove(mappingId, label)}>
//                   Unlink
//                 </Button>
//               ) : (
//                 <Badge variant="neutral" size="sm">
//                   Inherited
//                 </Badge>
//               ),
//             };
//           }}
//         />
//       )}
//     </Card>
//   );
// }

// /* -------------------------------------------------------------------------- */
// /* 3. Service Blueprints Panel                                                */
// /* -------------------------------------------------------------------------- */

// export function MasterBlueprintsPanel({
//   blueprints,
//   onPermissionError,
// }: PanelCommonProps & { blueprints: ServiceBlueprint[] }) {
//   const queryClient = useQueryClient();
//   const [editingSlug, setEditingSlug] = useState<string | null>(null);
//   const [isOpen, setIsOpen] = useState(false);

//   const [slug, setSlug] = useState('');
//   const [masterItemId, setMasterItemId] = useState('');
//   const [schedulingMode, setSchedulingMode] =
//     useState<(typeof SCHEDULING_MODES)[number]>('DATE_RANGE');
//   const [pricingModel, setPricingModel] =
//     useState<(typeof PRICING_MODELS)[number]>('PER_DURATION');
//   const [fulfillmentMode, setFulfillmentMode] =
//     useState<(typeof FULFILLMENT_MODES)[number]>('QR_CHECKIN');
//   const [bookingFlowMode, setBookingFlowMode] =
//     useState<(typeof BOOKING_FLOW_MODES)[number]>('INSTANT_BOOK');
//   const [cancellationDefault, setCancellationDefault] =
//     useState<(typeof CANCELLATION_DEFAULTS)[number]>('flexible_24h');
//   const [requiredKycDocsCsv, setRequiredKycDocsCsv] = useState('');
//   const [version, setVersion] = useState('1');
//   const [isActive, setIsActive] = useState(true);
//   const [errorMsg, setErrorMsg] = useState<string | null>(null);

//   const openModal = (bp?: ServiceBlueprint) => {
//     setErrorMsg(null);
//     if (bp) {
//       setEditingSlug(bp.masterItemSlug);
//       setSlug(bp.masterItemSlug);
//       setMasterItemId(bp.masterItemId || '');
//       setSchedulingMode(bp.schedulingMode);
//       setPricingModel(
//         PRICING_MODELS.includes(bp.pricingModel as (typeof PRICING_MODELS)[number])
//           ? (bp.pricingModel as (typeof PRICING_MODELS)[number])
//           : 'PER_DURATION',
//       );
//       setFulfillmentMode(bp.fulfillmentMode);
//       setBookingFlowMode(
//         BOOKING_FLOW_MODES.includes(
//           bp.bookingFlowMode as (typeof BOOKING_FLOW_MODES)[number],
//         )
//           ? (bp.bookingFlowMode as (typeof BOOKING_FLOW_MODES)[number])
//           : 'INSTANT_BOOK',
//       );
//       setCancellationDefault(
//         CANCELLATION_DEFAULTS.includes(
//           bp.cancellationDefault as (typeof CANCELLATION_DEFAULTS)[number],
//         )
//           ? (bp.cancellationDefault as (typeof CANCELLATION_DEFAULTS)[number])
//           : 'flexible_24h',
//       );
//       setRequiredKycDocsCsv((bp.requiredKycDocs || []).join(', '));
//       setVersion(String(bp.version || 1));
//       setIsActive(bp.isActive !== false);
//     } else {
//       setEditingSlug(null);
//       setSlug('');
//       setMasterItemId('');
//       setSchedulingMode('DATE_RANGE');
//       setPricingModel('PER_DURATION');
//       setFulfillmentMode('QR_CHECKIN');
//       setBookingFlowMode('INSTANT_BOOK');
//       setCancellationDefault('flexible_24h');
//       setRequiredKycDocsCsv('');
//       setVersion('1');
//       setIsActive(true);
//     }
//     setIsOpen(true);
//   };

//   const upsertMutation = useMutation({
//     mutationFn: async () => {
//       const parsed = blueprintFormSchema.safeParse({
//         slug: slug.trim().toLowerCase(),
//         masterItemId: masterItemId.trim() || undefined,
//         schedulingMode,
//         pricingModel,
//         fulfillmentMode,
//         bookingFlowMode,
//         cancellationDefault,
//         requiredKycDocsCsv,
//         version: Number.parseInt(version || '1', 10) || 1,
//         isActive,
//       });
//       if (!parsed.success) {
//         throw new Error(parsed.error.issues[0]?.message || 'Invalid blueprint config.');
//       }
//       const docs = (parsed.data.requiredKycDocsCsv || '')
//         .split(',')
//         .map((s) => s.trim())
//         .filter(Boolean);

//       return masterAdminApi.upsertBlueprint(parsed.data.slug, {
//         masterItemId: parsed.data.masterItemId,
//         schedulingMode: parsed.data.schedulingMode,
//         pricingModel: parsed.data.pricingModel,
//         fulfillmentMode: parsed.data.fulfillmentMode,
//         bookingFlowMode: parsed.data.bookingFlowMode,
//         cancellationDefault: parsed.data.cancellationDefault,
//         requiredKycDocs: docs,
//         version: parsed.data.version,
//         isActive: parsed.data.isActive,
//       });
//     },
//     onSuccess: () => {
//       invalidateAllMasterCaches(queryClient);
//       setIsOpen(false);
//       showToast.success('Blueprint Saved', 'Service blueprint rules updated.');
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Unable to save blueprint.');
//       if (parsed.isForbidden) onPermissionError(parsed.message);
//       setErrorMsg(parsed.message);
//       showToast.error('Save Failed', parsed.message);
//     },
//   });

//   return (
//     <Card variant="outlined" padding="md" className="space-y-4">
//       <div className="flex flex-wrap items-center justify-between gap-3">
//         <div>
//           <Typography variant="h3" weight="bold" color="textPrimary">
//             Service Blueprints ({blueprints.length})
//           </Typography>
//           <Typography variant="caption" color="textSecondary">
//             Controls scheduling, pricing formulas, fulfillment verification & booking flow per service type.
//           </Typography>
//         </div>
//         <Button
//           size="sm"
//           variant="primary"
//           onClick={() => openModal()}
//           leftIcon={<AppIcon name="plus" size={14} />}
//         >
//           Upsert Blueprint
//         </Button>
//       </div>

//       <ResponsiveDataView<ServiceBlueprint>
//         items={blueprints}
//         getRowKey={(bp) => bp.id || bp.masterItemSlug}
//         tableAriaLabel="Service blueprints table"
//         emptyState={{
//           icon: 'wrench',
//           title: 'No Service Blueprints',
//           description: 'Configure scheduling, pricing, and fulfillment rules per service type.',
//           actionLabel: 'Upsert Blueprint',
//           onAction: () => openModal(),
//         }}
//         columns={[
//           {
//             key: 'slug',
//             header: 'Service Slug',
//             renderCell: (bp) => (
//               <div className="min-w-0">
//                 <Typography variant="body" weight="semibold" color="textPrimary">
//                   {bp.masterItemSlug}
//                 </Typography>
//                 <Typography variant="caption" color="textSecondary">
//                   v{bp.version} · {bp.cancellationDefault}
//                 </Typography>
//               </div>
//             ),
//           },
//           {
//             key: 'scheduling',
//             header: 'Scheduling',
//             renderCell: (bp) => (
//               <Badge variant="info" size="sm">
//                 {bp.schedulingMode}
//               </Badge>
//             ),
//           },
//           {
//             key: 'pricing',
//             header: 'Pricing',
//             renderCell: (bp) => (
//               <Typography variant="caption" color="textPrimary">
//                 {bp.pricingModel}
//               </Typography>
//             ),
//           },
//           {
//             key: 'fulfillment',
//             header: 'Fulfillment',
//             hideBelowLg: true,
//             renderCell: (bp) => (
//               <Typography variant="caption" color="textPrimary">
//                 {bp.fulfillmentMode}
//               </Typography>
//             ),
//           },
//           {
//             key: 'bookingFlow',
//             header: 'Booking Flow',
//             renderCell: (bp) => (
//               <Badge variant="neutral" size="sm">
//                 {bp.bookingFlowMode}
//               </Badge>
//             ),
//           },
//           {
//             key: 'action',
//             header: 'Action',
//             align: 'right',
//             renderCell: (bp) => (
//               <Button size="sm" variant="outline" onClick={() => openModal(bp)}>
//                 Configure
//               </Button>
//             ),
//           },
//         ]}
//         renderMobileRow={(bp) => ({
//           title: bp.masterItemSlug,
//           subtitle: `${bp.pricingModel} · ${bp.fulfillmentMode}`,
//           meta: `v${bp.version} · ${bp.cancellationDefault}`,
//           status: (
//             <Badge variant="info" size="sm">
//               {bp.schedulingMode}
//             </Badge>
//           ),
//           actions: (
//             <Button size="sm" variant="outline" onClick={() => openModal(bp)}>
//               Configure
//             </Button>
//           ),
//         })}
//       />

//       <Modal
//         isOpen={isOpen}
//         onClose={() => setIsOpen(false)}
//         title={
//           editingSlug
//             ? `Blueprint · ${editingSlug}`
//             : 'Upsert Service Blueprint'
//         }
//         size="lg"
//         footer={
//           <div className="flex justify-end gap-2">
//             <Button variant="outline" onClick={() => setIsOpen(false)}>
//               Cancel
//             </Button>
//             <Button
//               variant="primary"
//               isLoading={upsertMutation.isPending}
//               onClick={() => upsertMutation.mutate()}
//             >
//               Save Blueprint
//             </Button>
//           </div>
//         }
//       >
//         <div className="space-y-4">
//           {errorMsg && (
//             <Typography variant="caption" color="danger">
//               {errorMsg}
//             </Typography>
//           )}
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="Service Type Slug *"
//               disabled={Boolean(editingSlug)}
//               placeholder="hotel_room"
//               value={slug}
//               onChangeText={(v) => setSlug(v.toLowerCase())}
//             />
//             <Input
//               label="Linked Master Item ID (Optional)"
//               value={masterItemId}
//               onChangeText={setMasterItemId}
//             />
//           </div>

//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <div className="space-y-1.5">
//               <label className="block text-xs font-semibold text-text-secondary">
//                 Scheduling Mode
//               </label>
//               <select
//                 value={schedulingMode}
//                 onChange={(e) =>
//                   setSchedulingMode(
//                     e.target.value as (typeof SCHEDULING_MODES)[number],
//                   )
//                 }
//                 className="w-full rounded-xl border px-3 py-2.5 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border)',
//                   backgroundColor: 'var(--token-semantic-colors-surface)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 {SCHEDULING_MODES.map((m) => (
//                   <option key={m} value={m}>
//                     {m}
//                   </option>
//                 ))}
//               </select>
//             </div>

//             <div className="space-y-1.5">
//               <label className="block text-xs font-semibold text-text-secondary">
//                 Pricing Model
//               </label>
//               <select
//                 value={pricingModel}
//                 onChange={(e) =>
//                   setPricingModel(e.target.value as (typeof PRICING_MODELS)[number])
//                 }
//                 className="w-full rounded-xl border px-3 py-2.5 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border)',
//                   backgroundColor: 'var(--token-semantic-colors-surface)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 {PRICING_MODELS.map((m) => (
//                   <option key={m} value={m}>
//                     {m}
//                   </option>
//                 ))}
//               </select>
//             </div>

//             <div className="space-y-1.5">
//               <label className="block text-xs font-semibold text-text-secondary">
//                 Fulfillment Mode
//               </label>
//               <select
//                 value={fulfillmentMode}
//                 onChange={(e) =>
//                   setFulfillmentMode(
//                     e.target.value as (typeof FULFILLMENT_MODES)[number],
//                   )
//                 }
//                 className="w-full rounded-xl border px-3 py-2.5 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border)',
//                   backgroundColor: 'var(--token-semantic-colors-surface)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 {FULFILLMENT_MODES.map((m) => (
//                   <option key={m} value={m}>
//                     {m}
//                   </option>
//                 ))}
//               </select>
//             </div>

//             <div className="space-y-1.5">
//               <label className="block text-xs font-semibold text-text-secondary">
//                 Booking Flow Mode
//               </label>
//               <select
//                 value={bookingFlowMode}
//                 onChange={(e) =>
//                   setBookingFlowMode(
//                     e.target.value as (typeof BOOKING_FLOW_MODES)[number],
//                   )
//                 }
//                 className="w-full rounded-xl border px-3 py-2.5 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-default)',
//                   backgroundColor: 'var(--token-semantic-colors-surface)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 {BOOKING_FLOW_MODES.map((m) => (
//                   <option key={m} value={m}>
//                     {m}
//                   </option>
//                 ))}
//               </select>
//             </div>
//           </div>

//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
//             <div className="space-y-1.5">
//               <label className="block text-xs font-semibold text-text-secondary">
//                 Default Cancellation Policy
//               </label>
//               <select
//                 value={cancellationDefault}
//                 onChange={(e) =>
//                   setCancellationDefault(
//                     e.target.value as (typeof CANCELLATION_DEFAULTS)[number],
//                   )
//                 }
//                 className="w-full rounded-xl border px-3 py-2.5 text-sm"
//                 style={{
//                   borderColor: 'var(--token-semantic-colors-border-default)',
//                   backgroundColor: 'var(--token-semantic-colors-surface)',
//                   color: 'var(--token-semantic-colors-text-primary)',
//                 }}
//               >
//                 {CANCELLATION_DEFAULTS.map((c) => (
//                   <option key={c} value={c}>
//                     {c}
//                   </option>
//                 ))}
//               </select>
//             </div>
//             <Input
//               label="Version"
//               type="number"
//               min="1"
//               value={version}
//               onChangeText={setVersion}
//             />
//             <div className="flex items-end pb-1">
//               <Button
//                 type="button"
//                 variant={isActive ? 'primary' : 'outline'}
//                 onClick={() => setIsActive((v) => !v)}
//               >
//                 {isActive ? 'Blueprint Active' : 'Blueprint Inactive'}
//               </Button>
//             </div>
//           </div>

//           <Input
//             label="Required KYC Documents (comma-separated)"
//             placeholder="gov_id, gstin, fssai"
//             value={requiredKycDocsCsv}
//             onChangeText={setRequiredKycDocsCsv}
//           />
//         </div>
//       </Modal>
//     </Card>
//   );
// }

// /* -------------------------------------------------------------------------- */
// /* 4. Cancellation Policies Panel                                             */
// /* -------------------------------------------------------------------------- */

// export function MasterPoliciesPanel({
//   policies,
//   onPermissionError,
// }: PanelCommonProps & { policies: CancellationPolicyRuleDTO[] }) {
//   const queryClient = useQueryClient();
//   const [isOpen, setIsOpen] = useState(false);
//   const [editingKey, setEditingKey] = useState<string | null>(null);
//   const [policyKey, setPolicyKey] = useState('');
//   const [displayName, setDisplayName] = useState('');
//   const [penaltyScore, setPenaltyScore] = useState('10');
//   const [isActive, setIsActive] = useState(true);
//   const [tiers, setTiers] = useState<
//     Array<{ minHoursBeforeStart: number; refundPct: number }>
//   >([
//     { minHoursBeforeStart: 24, refundPct: 100 },
//     { minHoursBeforeStart: 0, refundPct: 0 },
//   ]);
//   const [errorMsg, setErrorMsg] = useState<string | null>(null);

//   const openModal = (pol?: CancellationPolicyRuleDTO) => {
//     setErrorMsg(null);
//     if (pol) {
//       setEditingKey(pol.policyKey);
//       setPolicyKey(pol.policyKey);
//       setDisplayName(pol.displayName);
//       setPenaltyScore(String(pol.hostCancelPenaltyScore ?? 10));
//       setIsActive(pol.isActive !== false);
//       setTiers(
//         pol.tiersJson && pol.tiersJson.length > 0
//           ? pol.tiersJson
//           : [{ minHoursBeforeStart: 24, refundPct: 100 }],
//       );
//     } else {
//       setEditingKey(null);
//       setPolicyKey('');
//       setDisplayName('');
//       setPenaltyScore('10');
//       setIsActive(true);
//       setTiers([
//         { minHoursBeforeStart: 48, refundPct: 100 },
//         { minHoursBeforeStart: 24, refundPct: 50 },
//         { minHoursBeforeStart: 0, refundPct: 0 },
//       ]);
//     }
//     setIsOpen(true);
//   };

//   const upsertMutation = useMutation({
//     mutationFn: async () => {
//       const parsed = cancellationPolicyFormSchema.safeParse({
//         policyKey: policyKey.trim().toLowerCase(),
//         displayName: displayName.trim(),
//         hostCancelPenaltyScore: Number.parseInt(penaltyScore || '10', 10) || 0,
//         isActive,
//         tiersJson: tiers,
//       });
//       if (!parsed.success) {
//         throw new Error(parsed.error.issues[0]?.message || 'Invalid policy.');
//       }
//       return masterAdminApi.upsertCancellationPolicy(parsed.data.policyKey, {
//         displayName: parsed.data.displayName,
//         hostCancelPenaltyScore: parsed.data.hostCancelPenaltyScore,
//         isActive: parsed.data.isActive,
//         tiersJson: parsed.data.tiersJson,
//       });
//     },
//     onSuccess: () => {
//       invalidateAllMasterCaches(queryClient);
//       setIsOpen(false);
//       showToast.success('Policy Saved', 'Cancellation policy tiers updated.');
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Failed to save policy.');
//       if (parsed.isForbidden) onPermissionError(parsed.message);
//       setErrorMsg(parsed.message);
//       showToast.error('Save Failed', parsed.message);
//     },
//   });

//   return (
//     <Card variant="outlined" padding="md" className="space-y-4">
//       <div className="flex flex-wrap items-center justify-between gap-3">
//         <div>
//           <Typography variant="h3" weight="bold" color="textPrimary">
//             Cancellation Policies ({policies.length})
//           </Typography>
//           <Typography variant="caption" color="textSecondary">
//             Define refund windows and host reliability penalties.
//           </Typography>
//         </div>
//         <Button
//           size="sm"
//           variant="primary"
//           onClick={() => openModal()}
//           leftIcon={<AppIcon name="plus" size={14} />}
//         >
//           New Policy
//         </Button>
//       </div>

//       <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
//         {policies.map((pol) => (
//           <Card key={pol.policyKey} variant="outlined" padding="md" className="space-y-3">
//             <div className="flex items-center justify-between gap-2">
//               <Typography variant="body" weight="bold" color="textPrimary">
//                 {pol.displayName}
//               </Typography>
//               <Badge variant={pol.isActive ? 'success' : 'neutral'} size="sm">
//                 {pol.policyKey}
//               </Badge>
//             </div>
//             <Typography variant="caption" color="textSecondary">
//               {pol.summary || 'Custom tier schedule'} · Host Penalty:{' '}
//               {pol.hostCancelPenaltyScore}
//             </Typography>
//             <div className="space-y-1">
//               {(pol.tiersJson || []).map((t, i) => (
//                 <Typography key={i} variant="caption" color="textPrimary" className="block tabular-nums">
//                   {t.minHoursBeforeStart}h+ prior -&gt; {t.refundPct}% refund
//                 </Typography>
//               ))}
//             </div>
//             <Button size="sm" variant="outline" onClick={() => openModal(pol)}>
//               Edit Tiers
//             </Button>
//           </Card>
//         ))}
//       </div>

//       <Modal
//         isOpen={isOpen}
//         onClose={() => setIsOpen(false)}
//         title={
//           editingKey
//             ? `Cancellation Policy · ${editingKey}`
//             : 'Create Cancellation Policy'
//         }
//         size="lg"
//         footer={
//           <div className="flex justify-end gap-2">
//             <Button variant="outline" onClick={() => setIsOpen(false)}>
//               Cancel
//             </Button>
//             <Button
//               variant="primary"
//               isLoading={upsertMutation.isPending}
//               onClick={() => upsertMutation.mutate()}
//             >
//               Save Policy
//             </Button>
//           </div>
//         }
//       >
//         <div className="space-y-4">
//           {errorMsg && (
//             <Typography variant="caption" color="danger">
//               {errorMsg}
//             </Typography>
//           )}
//           <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//             <Input
//               label="Policy Key *"
//               disabled={Boolean(editingKey)}
//               placeholder="flexible_24h"
//               value={policyKey}
//               onChangeText={(v) => setPolicyKey(v.toLowerCase())}
//             />
//             <Input
//               label="Display Name *"
//               placeholder="Flexible (Full refund 24h prior)"
//               value={displayName}
//               onChangeText={setDisplayName}
//             />
//           </div>
//           <div className="grid grid-cols-2 gap-3">
//             <Input
//               label="Host Cancellation Penalty (0-100)"
//               type="number"
//               min="0"
//               max="100"
//               value={penaltyScore}
//               onChangeText={setPenaltyScore}
//             />
//             <div className="flex items-end pb-1">
//               <Button
//                 type="button"
//                 variant={isActive ? 'primary' : 'outline'}
//                 onClick={() => setIsActive((v) => !v)}
//               >
//                 {isActive ? 'Policy Active' : 'Policy Inactive'}
//               </Button>
//             </div>
//           </div>

//           <div className="space-y-2">
//             <div className="flex items-center justify-between">
//               <Typography variant="body" weight="semibold" color="textPrimary">
//                 Refund Tiers
//               </Typography>
//               <Button
//                 type="button"
//                 size="sm"
//                 variant="outline"
//                 onClick={() =>
//                   setTiers((prev) => [
//                     ...prev,
//                     { minHoursBeforeStart: 12, refundPct: 50 },
//                   ])
//                 }
//               >
//                 Add Tier
//               </Button>
//             </div>
//             {tiers.map((tier, idx) => (
//               <div key={idx} className="grid grid-cols-5 items-end gap-2">
//                 <div className="col-span-2">
//                   <Input
//                     label="Hours Prior"
//                     type="number"
//                     min="0"
//                     value={String(tier.minHoursBeforeStart)}
//                     onChangeText={(val) =>
//                       setTiers((prev) =>
//                         prev.map((row, rIdx) =>
//                           rIdx === idx
//                             ? {
//                                 ...row,
//                                 minHoursBeforeStart:
//                                   Number.parseInt(val || '0', 10) || 0,
//                               }
//                             : row,
//                         ),
//                       )
//                     }
//                   />
//                 </div>
//                 <div className="col-span-2">
//                   <Input
//                     label="Refund %"
//                     type="number"
//                     min="0"
//                     max="100"
//                     value={String(tier.refundPct)}
//                     onChangeText={(val) =>
//                       setTiers((prev) =>
//                         prev.map((row, rIdx) =>
//                           rIdx === idx
//                             ? {
//                                 ...row,
//                                 refundPct: Math.min(
//                                   100,
//                                   Math.max(0, Number.parseInt(val || '0', 10) || 0),
//                                 ),
//                               }
//                             : row,
//                         ),
//                       )
//                     }
//                   />
//                 </div>
//                 <Button
//                   type="button"
//                   size="sm"
//                   variant="danger"
//                   disabled={tiers.length <= 1}
//                   onClick={() =>
//                     setTiers((prev) => prev.filter((_, rIdx) => rIdx !== idx))
//                   }
//                 >
//                   Remove
//                 </Button>
//               </div>
//             ))}
//           </div>
//         </div>
//       </Modal>
//     </Card>
//   );
// }

// /* -------------------------------------------------------------------------- */
// /* 5. Regional Flags & Live FX Rates Panel                                    */
// /* -------------------------------------------------------------------------- */

// export function MasterRegionsFxPanel() {
//   const { data: regions = [], isLoading: regionsLoading } = useAdminRegions();
//   const updateRegion = useAdminUpdateRegionFlags();
//   const [baseCurrency, setBaseCurrency] = useState('INR');

//   const fxQuery = useQuery({
//     queryKey: ['masterAdmin', 'fx', baseCurrency],
//     queryFn: async () => {
//       const res = await localMasterApi.getFxRates(baseCurrency, [
//         'USD',
//         'EUR',
//         'GBP',
//         'SGD',
//         'AED',
//         'INR',
//       ]);
//       return res.data;
//     },
//   });

//   const fxEntries = Object.entries(fxQuery.data?.rates || {});

//   return (
//     <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
//       <Card variant="outlined" padding="md" className="space-y-3">
//         <div>
//           <Typography variant="h3" weight="bold" color="textPrimary">
//             Regional Launch Shards ({regions.length})
//           </Typography>
//           <Typography variant="caption" color="textSecondary">
//             Toggle regional marketplace discovery, checkout & read-only locks.
//           </Typography>
//         </div>

//         {regionsLoading ? (
//           <Skeleton height={140} />
//         ) : regions.length === 0 ? (
//           <EmptyState
//             compact
//             contained={false}
//             icon="globe"
//             title="No Regions Found"
//             description="No regional shards returned from /admin/regions."
//           />
//         ) : (
//           <div className="space-y-2.5">
//             {regions.map((reg) => (
//               <div
//                 key={reg.regionCode}
//                 className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
//                 style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//               >
//                 <div>
//                   <Typography variant="body" weight="bold" color="textPrimary">
//                     {reg.regionCode}
//                   </Typography>
//                   <Typography variant="caption" color="textSecondary">
//                     Marketplace: {reg.marketplaceEnabled ? 'Live' : 'Paused'} · Checkout:{' '}
//                     {reg.checkoutEnabled ? 'Enabled' : 'Disabled'}
//                   </Typography>
//                 </div>
//                 <div className="flex flex-wrap gap-2">
//                   <Button
//                     size="sm"
//                     variant={reg.marketplaceEnabled ? 'primary' : 'outline'}
//                     onClick={() =>
//                       updateRegion.mutate({
//                         regionCode: reg.regionCode,
//                         updates: { marketplaceEnabled: !reg.marketplaceEnabled },
//                       })
//                     }
//                   >
//                     {reg.marketplaceEnabled ? 'Discovery ON' : 'Discovery OFF'}
//                   </Button>
//                   <Button
//                     size="sm"
//                     variant={reg.checkoutEnabled ? 'secondary' : 'outline'}
//                     onClick={() =>
//                       updateRegion.mutate({
//                         regionCode: reg.regionCode,
//                         updates: { checkoutEnabled: !reg.checkoutEnabled },
//                       })
//                     }
//                   >
//                     {reg.checkoutEnabled ? 'Checkout ON' : 'Checkout OFF'}
//                   </Button>
//                 </div>
//               </div>
//             ))}
//           </div>
//         )}
//       </Card>

//       <Card variant="outlined" padding="md" className="space-y-3">
//         <div className="flex items-center justify-between gap-2">
//           <div>
//             <Typography variant="h3" weight="bold" color="textPrimary">
//               FX Conversion Matrix
//             </Typography>
//             <Typography variant="caption" color="textSecondary">
//               Source: {fxQuery.data?.source || 'loading'} · Date:{' '}
//               {fxQuery.data?.date || '—'}
//             </Typography>
//           </div>
//           <select
//             value={baseCurrency}
//             onChange={(e) => setBaseCurrency(e.target.value)}
//             className="rounded-xl border px-3 py-2 text-sm"
//             style={{
//               minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//               borderColor: 'var(--token-semantic-colors-border-default)',
//               backgroundColor: 'var(--token-semantic-colors-surface)',
//               color: 'var(--token-semantic-colors-text-primary)',
//             }}
//           >
//             {['INR', 'USD', 'EUR', 'GBP', 'SGD'].map((c) => (
//               <option key={c} value={c}>
//                 Base: {c}
//               </option>
//             ))}
//           </select>
//         </div>

//         {fxQuery.isLoading ? (
//           <Skeleton height={140} />
//         ) : fxEntries.length === 0 ? (
//           <EmptyState
//             compact
//             contained={false}
//             icon="dollar-sign"
//             title="No FX Rates"
//             description="Unable to load exchange rates right now."
//           />
//         ) : (
//           <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
//             {fxEntries.map(([code, rate]) => (
//               <div
//                 key={code}
//                 className="rounded-xl border p-3 tabular-nums"
//                 style={{ borderColor: 'var(--token-semantic-colors-border-light)' }}
//               >
//                 <Typography variant="caption" color="textSecondary">
//                   1 {baseCurrency} -&gt; {code}
//                 </Typography>
//                 <Typography variant="body" weight="bold" color="textPrimary">
//                   {Number(rate).toFixed(4)}
//                 </Typography>
//               </div>
//             ))}
//           </div>
//         )}
//       </Card>
//     </div>
//   );
// }
