'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '@/api/admin';
import { masterAdminApi, type MasterAdminStats } from '@/api/master';
import { queryKeys } from '@/hooks/queryKeys';
import { useDebouncedValue } from '@/hooks/useDebounce';
import { useMasterBootstrap, useMasterCategories } from '@/hooks/useLocal';
import { downloadCsvRows } from '@/lib/exportUtils';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type { AuditLog, MasterCategory, MasterItem } from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { Card } from '@/design-system/components/Card';
import {
  ChipFilterStrip,
  FilterBar,
  PageHeader,
  ResponsiveDataView,
  type ResponsiveColumn,
} from '@/design-system/components/CompactShellPrimitives';
import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
import { Typography } from '@/design-system/components/Typography';
import { MasterGeoPanel } from './MasterGeoPanel';
import {
  MasterBlueprintsPanel,
  MasterCategoriesPanel,
  MasterMappingsPanel,
  MasterPoliciesPanel,
  MasterRegionsFxPanel,
} from './MasterConfigPanels';
import {
  buildCsvPreviewRows,
  MasterAuditModal,
  MasterCsvImportModal,
  MasterItemFormModal,
  serializeRemainingCsv,
  type CsvImportSummary,
} from './MasterModals';
import {
  extractErrorMessage,
  invalidateAllMasterCaches,
  MASTER_WORKSPACE_TABS,
  masterItemFormSchema,
  type MasterWorkspaceTab,
} from './masterEntities.config';

type SortField = 'sortOrder' | 'name' | 'slug' | 'isActive';
type StatusFilter = 'all' | 'true' | 'false';

interface VisibleColumns {
  category: boolean;
  icon: boolean;
  sortOrder: boolean;
  status: boolean;
}

const TOKEN_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  fontSize: 'var(--token-semantic-typography-caption-size)',
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
};

export function GenericMasterManager() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { bootstrap } = useMasterBootstrap();
  const categoriesQuery = useMasterCategories();
  const categories: MasterCategory[] = useMemo(() => {
    const raw =
      categoriesQuery.data && categoriesQuery.data.length > 0
        ? categoriesQuery.data
        : bootstrap.categories || [];
    return [...raw].sort(
      (a, b) => (a.sortOrder ?? a.order ?? 0) - (b.sortOrder ?? b.order ?? 0),
    );
  }, [categoriesQuery.data, bootstrap.categories]);

  const [activeTab, setActiveTab] = useState<MasterWorkspaceTab>('items');
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery.trim(), 300);
  const [sortField, setSortField] = useState<SortField>('sortOrder');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [permissionWarning, setPermissionWarning] = useState<string | null>(null);
  const [visibleCols, setVisibleCols] = useState<VisibleColumns>({
    category: true,
    icon: false,
    sortOrder: true,
    status: true,
  });
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const columnMenuRef = useRef<HTMLDivElement>(null);

  // Close column menu on outside click or Escape
  useEffect(() => {
    if (!showColumnMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (columnMenuRef.current && !columnMenuRef.current.contains(e.target as Node)) {
        setShowColumnMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowColumnMenu(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showColumnMenu]);

  // Item Modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MasterItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formIcon, setFormIcon] = useState('');
  const [formSortOrder, setFormSortOrder] = useState('0');
  const [formActive, setFormActive] = useState(true);
  const [formMetadataText, setFormMetadataText] = useState('{}');
  const [formError, setFormError] = useState<string | null>(null);

  // CSV Import & Audit Modal state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvRawText, setCsvRawText] = useState('');
  const [csvDefaultCategoryId, setCsvDefaultCategoryId] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvImportSummary, setCsvImportSummary] = useState<CsvImportSummary | null>(null);
  const [auditModalOpen, setAuditModalOpen] = useState(false);

  const statsQuery = useQuery<MasterAdminStats>({
    queryKey: queryKeys.masterAdmin.stats,
    queryFn: async () => {
      try {
        return await masterAdminApi.getStats();
      } catch (err: unknown) {
        const parsed = extractErrorMessage(err, '');
        if (parsed.isForbidden) setPermissionWarning(parsed.message);
        return {};
      }
    },
    staleTime: 20 * 1000,
    retry: false,
  });

  const itemQueryFilters = useMemo(
    () => ({
      categorySlug: selectedCategorySlug === 'all' ? undefined : selectedCategorySlug,
      isActive: statusFilter === 'all' ? undefined : statusFilter,
      search: debouncedSearch || undefined,
      page,
      limit: pageSize,
      sort: sortField,
      order: sortAsc ? ('asc' as const) : ('desc' as const),
    }),
    [selectedCategorySlug, statusFilter, debouncedSearch, page, pageSize, sortField, sortAsc],
  );

  const itemsQueryKey = queryKeys.masterAdmin.items(itemQueryFilters);

  const itemsQuery = useQuery<{
    items: MasterItem[];
    pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean };
  }>({
    queryKey: itemsQueryKey,
    enabled: activeTab === 'items',
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      try {
        const res = await masterAdminApi.listItemsPaged({
          ...itemQueryFilters,
          view: 'summary',
          signal,
        });
        setPermissionWarning(null);
        return res;
      } catch (err: unknown) {
        const parsed = extractErrorMessage(err, 'Unable to load master items.');
        if (parsed.isForbidden) setPermissionWarning(parsed.message);
        throw err;
      }
    },
    retry: false,
  });

  const mappingItemsQuery = useQuery<MasterItem[]>({
    queryKey: queryKeys.masterAdmin.items({ scope: 'mapping-picker', view: 'summary' }),
    enabled: activeTab === 'mappings',
    queryFn: async ({ signal }) => {
      try {
        const all: MasterItem[] = [];
        const limit = 50;
        const maxPages = 50;
        for (let currentPage = 1; currentPage <= maxPages; currentPage += 1) {
          const res = await masterAdminApi.listItemsPaged({
            page: currentPage,
            limit,
            sort: 'name',
            order: 'asc',
            view: 'summary',
            signal,
          });
          all.push(...res.items);
          if (
            !res.pagination.hasMore ||
            currentPage >= res.pagination.totalPages ||
            res.items.length === 0
          ) {
            break;
          }
        }
        setPermissionWarning(null);
        return all;
      } catch (err: unknown) {
        const parsed = extractErrorMessage(err, 'Unable to load master items for mapping.');
        if (parsed.isForbidden) setPermissionWarning(parsed.message);
        throw err;
      }
    },
    staleTime: 20 * 1000,
    retry: false,
  });

  const auditLogsQuery = useQuery<AuditLog[]>({
    queryKey: queryKeys.local.adminAuditLogs(1),
    queryFn: async ({ signal }) => {
      const res = await adminApi.getAuditLogs({ page: 1, limit: 20, signal });
      return res.data || [];
    },
    enabled: auditModalOpen,
  });

  const pagedItems: MasterItem[] = useMemo(() => itemsQuery.data?.items ?? [], [itemsQuery.data]);
  const pagination = itemsQuery.data?.pagination;

  const categoryNameById = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c) => {
      if (c.id) map[c.id] = c.name;
    });
    return map;
  }, [categories]);

  const categorySlugById = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c) => {
      if (c.id) map[c.id] = c.slug;
    });
    return map;
  }, [categories]);

  const checkedIds = Object.entries(selectedIds)
    .filter(([, checked]) => checked)
    .map(([id]) => id);

  const syncAfterMutation = () => {
    invalidateAllMasterCaches(queryClient);
    void itemsQuery.refetch();
    void statsQuery.refetch();
    router.refresh();
  };

  const syncDefaultsMutation = useMutation({
    mutationFn: () => masterAdminApi.syncDefaults(),
    onSuccess: () => {
      syncAfterMutation();
      showToast.success('Defaults Synced', 'Master catalog defaults are now stored in the database.');
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Failed to sync default master data.');
      if (parsed.isForbidden) setPermissionWarning(parsed.message);
      showToast.error('Sync Failed', parsed.message);
    },
  });

  const openCreateModal = () => {
    setFormError(null);
    setEditingItem(null);
    const defaultCat = categories.find((c) => c.slug === selectedCategorySlug) || categories[0];
    setFormCategoryId(defaultCat?.id || '');
    setFormSlug('');
    setFormName('');
    setFormDesc('');
    setFormIcon('');
    setFormSortOrder(String(pagedItems.length * 10));
    setFormActive(true);
    setFormMetadataText('{}');
    setItemModalOpen(true);
  };

  const openEditModal = async (item: MasterItem) => {
    setFormError(null);
    setEditingItem(item);
    setFormCategoryId(item.masterCategoryId || item.categoryId || '');
    setFormSlug(item.slug);
    setFormName(item.name);
    setFormDesc(item.description || '');
    setFormIcon(item.icon || '');
    setFormSortOrder(String(item.sortOrder ?? 0));
    setFormActive(item.isActive !== false);
    setFormMetadataText(item.metadata ? JSON.stringify(item.metadata, null, 2) : '{}');
    setItemModalOpen(true);

    if (item.metadata === undefined && item.id) {
      setDetailLoading(true);
      try {
        const detail = await masterAdminApi.getItemById(item.id);
        setFormMetadataText(detail.metadata ? JSON.stringify(detail.metadata, null, 2) : '{}');
      } catch {
        // fallback cleanly to summary draft
      } finally {
        setDetailLoading(false);
      }
    }
  };

  const prefetchItemDetail = (id: string) => {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.masterAdmin.itemDetail(id),
      queryFn: () => masterAdminApi.getItemById(id),
      staleTime: 60 * 1000,
    });
  };

  const saveItemMutation = useMutation({
    mutationFn: async () => {
      let metadata: Record<string, unknown> | undefined;
      if (formMetadataText.trim() && formMetadataText.trim() !== '{}') {
        const raw = JSON.parse(formMetadataText) as unknown;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          throw new Error('Metadata must be a JSON object.');
        }
        metadata = raw as Record<string, unknown>;
      }

      const parsed = masterItemFormSchema.safeParse({
        masterCategoryId: formCategoryId,
        slug: formSlug.trim().toLowerCase(),
        name: formName.trim(),
        description: formDesc.trim() || undefined,
        icon: formIcon.trim() || undefined,
        sortOrder: Number.parseInt(formSortOrder || '0', 10) || 0,
        isActive: formActive,
      });

      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Validation failed.');
      }

      if (editingItem) {
        return masterAdminApi.updateItem(editingItem.id, {
          name: parsed.data.name,
          description: parsed.data.description,
          icon: parsed.data.icon,
          sortOrder: parsed.data.sortOrder,
          metadata,
        });
      }

      return masterAdminApi.createItem({
        masterCategoryId: parsed.data.masterCategoryId,
        slug: parsed.data.slug,
        name: parsed.data.name,
        description: parsed.data.description,
        icon: parsed.data.icon,
        sortOrder: parsed.data.sortOrder,
        isActive: parsed.data.isActive,
        metadata,
      });
    },
    onSuccess: () => {
      syncAfterMutation();
      setItemModalOpen(false);
      showToast.success(
        editingItem ? 'Updated' : 'Created',
        editingItem ? 'Master item updated.' : 'New master item added.',
      );
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Unable to save master item.');
      if (parsed.isForbidden) setPermissionWarning(parsed.message);
      setFormError(parsed.message);
      showToast.error('Save Failed', parsed.message);
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (input: { item: MasterItem; nextActive: boolean }) =>
      masterAdminApi.setItemStatus(input.item.id, input.nextActive),
    onSuccess: (_res, vars) => {
      syncAfterMutation();
      if (!vars.nextActive) {
        showToast.info('Deactivated', `"${vars.item.name}" is now inactive.`, {
          visibilityTime: 8000,
          action: {
            label: 'Undo',
            onPress: () => {
              void masterAdminApi.setItemStatus(vars.item.id, true).then(() => {
                syncAfterMutation();
                showToast.success('Restored', `"${vars.item.name}" is active again.`);
              });
            },
          },
        });
      } else {
        showToast.success('Activated', `"${vars.item.name}" is active.`);
      }
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Failed to change item status.');
      if (parsed.isForbidden) setPermissionWarning(parsed.message);
      showToast.error('Update Failed', parsed.message);
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: async (item: MasterItem) => masterAdminApi.deleteItem(item.id),
    onSuccess: (_res, item) => {
      syncAfterMutation();
      showToast.success('Deleted', `"${item.name}" was permanently deleted.`);
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Failed to delete item.');
      if (parsed.isForbidden) setPermissionWarning(parsed.message);
      showToast.error('Delete Failed', parsed.message);
    },
  });

  const bulkStatusMutation = useMutation({
    mutationFn: async (nextActive: boolean) => {
      await Promise.all(checkedIds.map((id) => masterAdminApi.setItemStatus(id, nextActive)));
      return { count: checkedIds.length, nextActive };
    },
    onSuccess: (res) => {
      setSelectedIds({});
      syncAfterMutation();
      showToast.success(
        'Bulk Action Complete',
        `${res.count} items ${res.nextActive ? 'activated' : 'deactivated'}.`,
      );
    },
    onError: (err: unknown) => {
      const parsed = extractErrorMessage(err, 'Bulk update failed.');
      if (parsed.isForbidden) setPermissionWarning(parsed.message);
      showToast.error('Bulk Failed', parsed.message);
    },
  });

  const handleExportCsv = () => {
    const headers = [
      'id',
      'categorySlug',
      'masterCategoryId',
      'slug',
      'name',
      'description',
      'icon',
      'sortOrder',
      'isActive',
    ];
    const rows = pagedItems.map((it) => [
      it.id,
      it.categorySlug || categorySlugById[it.masterCategoryId || ''] || '',
      it.masterCategoryId || it.categoryId || '',
      it.slug,
      it.name,
      it.description || '',
      it.icon || '',
      it.sortOrder ?? 0,
      it.isActive !== false ? 'true' : 'false',
    ]);
    downloadCsvRows(
      `master_${selectedCategorySlug}_${new Date().toISOString().split('T')[0]}.csv`,
      headers,
      rows,
    );
    const totalMatching = pagination?.total ?? rows.length;
    showToast.success(
      'Export Ready',
      `Exported current page (${rows.length}${totalMatching > rows.length ? ` of ${totalMatching}` : ''} matching row${totalMatching === 1 && rows.length === 1 ? '' : 's'}) as CSV.`,
    );
  };

  const csvPreviewRows = useMemo(
    () => buildCsvPreviewRows(csvRawText, categories, csvDefaultCategoryId),
    [csvRawText, categories, csvDefaultCategoryId],
  );

  const handleRunCsvImport = async () => {
    const validRows = csvPreviewRows.filter(
      (r): r is (typeof csvPreviewRows)[number] & { payload: NonNullable<(typeof csvPreviewRows)[number]['payload']> } =>
        r.valid && Boolean(r.payload),
    );
    const invalidCount = csvPreviewRows.length - validRows.length;
    if (validRows.length === 0) {
      showToast.warning('Nothing to Import', 'No valid CSV rows detected.');
      return;
    }
    setCsvImporting(true);
    setCsvImportSummary(null);
    let created = 0;
    let failed = 0;
    let skipped = 0;
    let stoppedReason: string | undefined;
    const createdRowIndices = new Set<number>();
    const failedDetails: CsvImportSummary['failedDetails'] = [];

    for (let i = 0; i < validRows.length; i += 1) {
      const row = validRows[i];
      try {
        await masterAdminApi.createItem(row.payload);
        created += 1;
        createdRowIndices.add(row.rowIndex);
      } catch (err: unknown) {
        failed += 1;
        const parsed = extractErrorMessage(err, 'Request failed');
        failedDetails.push({
          rowIndex: row.rowIndex,
          label: `${row.payload.name} (${row.payload.slug})`,
          reason: parsed.message,
        });
        if (parsed.isForbidden) {
          setPermissionWarning(parsed.message);
          stoppedReason = parsed.message;
          skipped = validRows.length - (i + 1);
          break;
        }
      }
    }

    const summary: CsvImportSummary = {
      created,
      failed,
      skipped,
      invalid: invalidCount,
      stoppedReason,
      failedDetails,
    };
    setCsvImporting(false);
    syncAfterMutation();

    const hasRemaining = failed > 0 || skipped > 0 || invalidCount > 0;
    if (hasRemaining) {
      const remainingRows = csvPreviewRows.filter(
        (r) => !createdRowIndices.has(r.rowIndex),
      );
      setCsvRawText(serializeRemainingCsv(csvRawText, remainingRows));
      setCsvImportSummary(summary);
      showToast.warning(
        stoppedReason ? 'CSV Import Interrupted' : 'CSV Import Partially Completed',
        `Created ${created}, failed ${failed}, skipped ${skipped} unprocessed, invalid ${invalidCount}. Remaining rows kept in the import modal.`,
      );
      return;
    }

    setCsvModalOpen(false);
    setCsvRawText('');
    setCsvImportSummary(null);
    showToast.success(
      'CSV Import Finished',
      `Created ${created} item(s).`,
    );
  };

  const activeStats = statsQuery.data || {};
  const totalDbItems = Number(activeStats.totalItems ?? activeStats.itemCount ?? pagination?.total ?? 0);
  const kpiItems: KpiStripItem[] = [
    {
      label: 'Categories',
      value: String(activeStats.totalCategories ?? activeStats.categoryCount ?? categories.length),
    },
    {
      label: 'Master items',
      value: String(totalDbItems),
    },
    {
      label: 'Active items',
      value: String(activeStats.activeItems ?? pagedItems.filter((it) => it.isActive !== false).length),
    },
    {
      label: 'Blueprints',
      value: String(activeStats.totalBlueprints ?? bootstrap.blueprints?.length ?? 0),
    },
    {
      label: 'Policies',
      value: String(bootstrap.cancellationPolicies?.length ?? 0),
    },
  ];

  const businessCategoryItems = useMemo(
    () =>
      bootstrap.businessCategories?.length
        ? bootstrap.businessCategories
        : pagedItems.filter((i) => i.categorySlug === 'business_categories'),
    [bootstrap.businessCategories, pagedItems],
  );

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (sortField !== 'sortOrder' ? 1 : 0) +
    (pageSize !== 20 ? 1 : 0);

  const itemColumns: ResponsiveColumn<MasterItem>[] = [
    {
      key: 'select',
      header: 'Sel',
      renderCell: (item) => {
        const isChecked = Boolean(selectedIds[item.id]);
        return (
          <button
            type="button"
            role="checkbox"
            aria-checked={isChecked}
            aria-label={`Select ${item.name}`}
            onClick={() =>
              setSelectedIds((prev) => ({ ...prev, [item.id]: !isChecked }))
            }
            className="inline-flex h-9 w-9 items-center justify-center rounded-md cursor-pointer"
          >
            <span
              className="flex h-4 w-4 items-center justify-center rounded border"
              style={{
                borderColor: isChecked
                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                  : 'var(--token-semantic-colors-border-default)',
                backgroundColor: isChecked
                  ? 'var(--token-semantic-colors-interaction-primary-default)'
                  : 'var(--token-semantic-colors-surface)',
                color: 'var(--token-semantic-colors-interaction-on-primary)',
              }}
            >
              {isChecked ? <AppIcon name="check" size={12} /> : null}
            </span>
          </button>
        );
      },
    },
    {
      key: 'name',
      header: 'Item',
      renderCell: (item) => (
        <div
          className="min-w-0 max-w-64"
          onMouseEnter={() => prefetchItemDetail(item.id)}
        >
          <p className="truncate font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
            {visibleCols.icon && item.icon ? `${item.icon} ` : ''}
            {item.name}
          </p>
          <p className="truncate font-mono" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
            {item.slug}
          </p>
        </div>
      ),
    },
    ...(visibleCols.category
      ? [
          {
            key: 'category',
            header: 'Category',
            hideBelowLg: true,
            renderCell: (item: MasterItem) => (
              <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                {categoryNameById[item.masterCategoryId || ''] || item.categorySlug || '—'}
              </span>
            ),
          } satisfies ResponsiveColumn<MasterItem>,
        ]
      : []),
    ...(visibleCols.sortOrder
      ? [
          {
            key: 'sortOrder',
            header: 'Order',
            hideBelowLg: true,
            renderCell: (item: MasterItem) => (
              <span
                className="tabular-nums"
                style={{ fontVariantNumeric: 'var(--token-semantic-typography-currency-variant)' }}
              >
                {item.sortOrder ?? 0}
              </span>
            ),
          } satisfies ResponsiveColumn<MasterItem>,
        ]
      : []),
    ...(visibleCols.status
      ? [
          {
            key: 'status',
            header: 'Status',
            renderCell: (item: MasterItem) => (
              <Badge variant={item.isActive !== false ? 'success' : 'neutral'} size="sm">
                {item.isActive !== false ? 'Active' : 'Inactive'}
              </Badge>
            ),
          } satisfies ResponsiveColumn<MasterItem>,
        ]
      : []),
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      renderCell: (item) => {
        const isActiveItem = item.isActive !== false;
        return (
          <div className="flex flex-nowrap items-center justify-end gap-1.5">
            <Button size="sm" variant="outline" onClick={() => void openEditModal(item)}>
              Edit
            </Button>
            <Button
              size="sm"
              variant={isActiveItem ? 'outline' : 'primary'}
              onClick={() => toggleStatusMutation.mutate({ item, nextActive: !isActiveItem })}
            >
              {isActiveItem ? 'Deactivate' : 'Activate'}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() =>
                showConfirmDialog({
                  title: `Delete "${item.name}"?`,
                  message: 'Permanently delete this master list item?',
                  confirmLabel: 'Delete',
                  destructive: true,
                  onConfirm: () => deleteItemMutation.mutate(item),
                })
              }
            >
              Delete
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div
      className="w-full min-w-0 flex flex-col md:h-[calc(100dvh-var(--token-semantic-sizes-header-height)-var(--token-primitive-spacing-8))] md:overflow-hidden"
      style={{ gap: 'var(--token-semantic-spacing-list-gap)' }}
    >
      <div className="shrink-0 flex flex-col" style={{ gap: 'var(--token-semantic-spacing-list-gap)' }}>
        <PageHeader
          title="Master Data & Lists"
          subtitle="Governance for taxonomy lists, geography, blueprints & regional policies."
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAuditModalOpen(true)}
                leftIcon={<AppIcon name="clock" size={14} />}
              >
                Audit
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={syncAfterMutation}
                leftIcon={<AppIcon name="refresh-cw" size={14} />}
              >
                Sync
              </Button>
            </>
          }
        />

        {permissionWarning ? (
          <Card variant="outlined" padding="sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AppIcon name="alert-triangle" size={16} color="warning" />
                <Typography variant="caption" color="textSecondary" truncate>
                  {permissionWarning}
                </Typography>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setPermissionWarning(null)}>
                Dismiss
              </Button>
            </div>
          </Card>
        ) : null}

        <KpiStrip
          items={kpiItems}
          columnsClass="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
          ariaLabel="Master catalog metrics"
        />

        <ScrollableTabs<MasterWorkspaceTab>
          ariaLabel="Master workspace sections"
          size="sm"
          activeKey={activeTab}
          onChange={setActiveTab}
          tabs={MASTER_WORKSPACE_TABS.map((t) => ({ key: t.id, label: t.label }))}
        />
      </div>

      <div className="flex-1 min-h-0 flex flex-col">
        {activeTab === 'items' ? (
          <div
            className="flex-1 min-h-0 flex flex-col"
            style={{ gap: 'var(--token-semantic-spacing-list-gap)' }}
          >
            <div className="shrink-0 flex flex-col" style={{ gap: 'var(--token-semantic-spacing-list-gap)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="font-semibold uppercase"
                  style={{
                    fontSize: 'var(--token-semantic-typography-overline-size)',
                    color: 'var(--token-semantic-colors-text-tertiary)',
                  }}
                >
                  Master Category List ({categories.length})
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pagedItems.length === 0}
                    aria-label={
                      pagination && pagination.total > pagedItems.length
                        ? `Export current page (${pagedItems.length} of ${pagination.total} matching rows) as CSV`
                        : `Export current page (${pagedItems.length} row${pagedItems.length === 1 ? '' : 's'}) as CSV`
                    }
                    onClick={handleExportCsv}
                    leftIcon={<AppIcon name="download" size={14} />}
                  >
                    {pagination && pagination.total > pagedItems.length
                      ? `Export current page (${pagedItems.length} of ${pagination.total})`
                      : `Export current page (${pagedItems.length})`}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCsvDefaultCategoryId(categories[0]?.id || '');
                      setCsvModalOpen(true);
                    }}
                    leftIcon={<AppIcon name="upload" size={14} />}
                  >
                    Import
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={openCreateModal}
                    leftIcon={<AppIcon name="plus" size={14} />}
                  >
                    Add Item
                  </Button>
                </div>
              </div>

              <ChipFilterStrip
                ariaLabel="Filter by master category"
                activeKey={selectedCategorySlug}
                onChange={(slug) => {
                  setSelectedCategorySlug(slug);
                  setPage(1);
                  setSelectedIds({});
                }}
                options={[
                  { key: 'all', label: 'All Lists' },
                  ...categories.map((cat) => ({ key: cat.slug, label: cat.name })),
                ]}
              />

              <FilterBar
                searchValue={searchQuery}
                onSearchChange={(val) => {
                  setSearchQuery(val);
                  setPage(1);
                }}
                searchPlaceholder="Search by name or slug…"
                activeFilterCount={activeFilterCount}
                onResetFilters={() => {
                  setStatusFilter('all');
                  setSortField('sortOrder');
                  setSortAsc(true);
                  setPageSize(20);
                  setPage(1);
                }}
                sheetTitle="Filter items"
                trailing={
                  <div ref={columnMenuRef} className="relative hidden md:block">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-expanded={showColumnMenu}
                      aria-haspopup="menu"
                      onClick={() => setShowColumnMenu((v) => !v)}
                      leftIcon={<AppIcon name="sliders" size={14} />}
                    >
                      Columns
                    </Button>
                    {showColumnMenu ? (
                      <div
                        role="menu"
                        className="absolute right-0 mt-1 w-44 border p-2"
                        style={{
                          zIndex: 'var(--token-semantic-z-index-dropdown)',
                          borderRadius: 'var(--token-semantic-radii-control)',
                          backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                          borderColor: 'var(--token-semantic-colors-border-default)',
                          boxShadow: 'var(--token-semantic-shadows-raised)',
                        }}
                      >
                        {(['category', 'icon', 'sortOrder', 'status'] as const).map((colKey) => (
                          <label
                            key={colKey}
                            className="flex items-center gap-2 py-1 text-xs cursor-pointer"
                            style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                          >
                            <input
                              type="checkbox"
                              checked={visibleCols[colKey]}
                              onChange={(e) =>
                                setVisibleCols((prev) => ({ ...prev, [colKey]: e.target.checked }))
                              }
                            />
                            <span className="capitalize">{colKey}</span>
                          </label>
                        ))}
                      </div>
                    ) : null}
                  </div>
                }
              >
                <select
                  aria-label="Status filter"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as StatusFilter);
                    setPage(1);
                  }}
                  className="border px-2.5"
                  style={TOKEN_SELECT_STYLE}
                >
                  <option value="all">Status: All</option>
                  <option value="true">Active Only</option>
                  <option value="false">Inactive Only</option>
                </select>

                <select
                  aria-label="Sort field"
                  value={`${sortField}:${sortAsc ? 'asc' : 'desc'}`}
                  onChange={(e) => {
                    const [f, d] = e.target.value.split(':');
                    setSortField(f as SortField);
                    setSortAsc(d !== 'desc');
                    setPage(1);
                  }}
                  className="border px-2.5"
                  style={TOKEN_SELECT_STYLE}
                >
                  <option value="sortOrder:asc">Order ↑</option>
                  <option value="name:asc">Name A–Z</option>
                  <option value="name:desc">Name Z–A</option>
                  <option value="slug:asc">Slug A–Z</option>
                  <option value="isActive:desc">Active First</option>
                </select>

                <select
                  aria-label="Page size"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="border px-2.5"
                  style={TOKEN_SELECT_STYLE}
                >
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </FilterBar>

              {checkedIds.length > 0 ? (
                <div
                  className="flex flex-wrap items-center justify-between border px-3 py-2"
                  style={{
                    borderRadius: 'var(--token-semantic-radii-control)',
                    borderColor: 'var(--token-semantic-colors-border-subtle)',
                    backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  <span style={{ fontSize: 'var(--token-semantic-typography-caption-size)' }}>
                    {checkedIds.length} selected
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="primary"
                      isLoading={bulkStatusMutation.isPending}
                      onClick={() => bulkStatusMutation.mutate(true)}
                    >
                      Activate Selected
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      isLoading={bulkStatusMutation.isPending}
                      onClick={() =>
                        showConfirmDialog({
                          title: 'Deactivate selected items?',
                          message: `Disable ${checkedIds.length} selected master items?`,
                          confirmLabel: 'Deactivate',
                          destructive: true,
                          onConfirm: () => bulkStatusMutation.mutate(false),
                        })
                      }
                    >
                      Deactivate
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex-1 min-h-0 md:overflow-y-auto app-scroll-region">
              <ResponsiveDataView
                items={pagedItems}
                getRowKey={(it) => it.id}
                columns={itemColumns}
                tableAriaLabel="Master items table"
                isLoading={itemsQuery.isLoading}
                error={
                  itemsQuery.error
                    ? extractErrorMessage(itemsQuery.error, 'Could not load master items.').message
                    : null
                }
                onRetry={() => void itemsQuery.refetch()}
                pagination={
                  pagination
                    ? {
                        page: pagination.page,
                        totalPages: Math.max(1, pagination.totalPages),
                        totalItems: pagination.total,
                        onPageChange: setPage,
                      }
                    : undefined
                }
                emptyState={{
                  icon: 'layers',
                  title: totalDbItems === 0 ? 'Master Database Empty' : 'No Matching Master Items',
                  description:
                    totalDbItems === 0
                      ? 'Seed the default taxonomy into the active region database or create an item manually.'
                      : 'Try clearing search filters or add a new item to this list.',
                  actionLabel: totalDbItems === 0 ? 'Sync Built-in Defaults' : 'Add Item',
                  onAction:
                    totalDbItems === 0 ? () => syncDefaultsMutation.mutate() : openCreateModal,
                }}
                renderMobileRow={(item) => {
                  const isActiveItem = item.isActive !== false;
                  return {
                    title: item.name,
                    subtitle: item.slug,
                    meta: `${categoryNameById[item.masterCategoryId || ''] || item.categorySlug || 'List'} · Order ${item.sortOrder ?? 0}`,
                    status: (
                      <Badge variant={isActiveItem ? 'success' : 'neutral'} size="sm">
                        {isActiveItem ? 'Active' : 'Inactive'}
                      </Badge>
                    ),
                    actions: (
                      <>
                        <Button size="sm" variant="outline" onClick={() => void openEditModal(item)}>
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant={isActiveItem ? 'outline' : 'primary'}
                          onClick={() =>
                            toggleStatusMutation.mutate({ item, nextActive: !isActiveItem })
                          }
                        >
                          {isActiveItem ? 'Disable' : 'Enable'}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            showConfirmDialog({
                              title: `Delete "${item.name}"?`,
                              message: 'Permanently delete this master list item?',
                              confirmLabel: 'Delete',
                              destructive: true,
                              onConfirm: () => deleteItemMutation.mutate(item),
                            })
                          }
                        >
                          Delete
                        </Button>
                      </>
                    ),
                  };
                }}
              />
            </div>
          </div>
        ) : null}

        {activeTab === 'geo' ? (
          <div className="flex-1 min-h-0 md:overflow-y-auto app-scroll-region">
            <MasterGeoPanel categories={categories} onPermissionError={setPermissionWarning} />
          </div>
        ) : null}

        {activeTab === 'categories' ? (
          <MasterCategoriesPanel categories={categories} onPermissionError={setPermissionWarning} />
        ) : null}

        {activeTab === 'mappings' ? (
          <MasterMappingsPanel
            businessCategories={businessCategoryItems}
            allItems={mappingItemsQuery.data ?? []}
            itemsLoading={mappingItemsQuery.isLoading}
            itemsError={
              mappingItemsQuery.isError
                ? extractErrorMessage(mappingItemsQuery.error, 'Unable to load master items.').message
                : null
            }
            onRetryItems={() => void mappingItemsQuery.refetch()}
            onPermissionError={setPermissionWarning}
          />
        ) : null}

        {activeTab === 'blueprints' ? (
          <MasterBlueprintsPanel
            blueprints={bootstrap.blueprints || []}
            onPermissionError={setPermissionWarning}
          />
        ) : null}

        {activeTab === 'policies' ? (
          <MasterPoliciesPanel
            policies={bootstrap.cancellationPolicies || []}
            onPermissionError={setPermissionWarning}
          />
        ) : null}

        {activeTab === 'regions' ? <MasterRegionsFxPanel /> : null}
      </div>

      <MasterItemFormModal
        isOpen={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        editingItem={editingItem}
        categories={categories}
        categorySlugById={categorySlugById}
        selectedCategorySlug={selectedCategorySlug}
        formCategoryId={formCategoryId}
        setFormCategoryId={setFormCategoryId}
        formSlug={formSlug}
        setFormSlug={setFormSlug}
        formName={formName}
        setFormName={setFormName}
        formDesc={formDesc}
        setFormDesc={setFormDesc}
        formIcon={formIcon}
        setFormIcon={setFormIcon}
        formSortOrder={formSortOrder}
        setFormSortOrder={setFormSortOrder}
        formActive={formActive}
        setFormActive={setFormActive}
        formMetadataText={formMetadataText}
        setFormMetadataText={setFormMetadataText}
        formError={formError}
        detailLoading={detailLoading}
        isSaving={saveItemMutation.isPending}
        onSave={() => saveItemMutation.mutate()}
      />

      <MasterCsvImportModal
        isOpen={csvModalOpen}
        onClose={() => {
          setCsvModalOpen(false);
          setCsvImportSummary(null);
        }}
        categories={categories}
        csvDefaultCategoryId={csvDefaultCategoryId}
        setCsvDefaultCategoryId={setCsvDefaultCategoryId}
        csvRawText={csvRawText}
        setCsvRawText={setCsvRawText}
        csvPreviewRows={csvPreviewRows}
        csvImporting={csvImporting}
        importSummary={csvImportSummary}
        onRunImport={() => void handleRunCsvImport()}
      />

      <MasterAuditModal
        isOpen={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
        logs={auditLogsQuery.data}
        isLoading={auditLogsQuery.isLoading}
      />
    </div>
  );
}
      
      // 'use client';

// import React, { useMemo, useState } from 'react';
// import { useRouter } from 'next/navigation';
// import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
// import { adminApi } from '@/api/admin';
// import { masterAdminApi, type MasterAdminStats } from '@/api/master';
// import { queryKeys } from '@/hooks/queryKeys';
// import { useDebouncedValue } from '@/hooks/useDebounce';
// import { useMasterBootstrap, useMasterCategories } from '@/hooks/useLocal';
// import { downloadCsvRows } from '@/lib/exportUtils';
// import { showConfirmDialog } from '@/stores/dialog.store';
// import { showToast } from '@/stores/toast.store';
// import type { AuditLog, MasterCategory, MasterItem } from '@/types/local.types';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { Card } from '@/design-system/components/Card';
// import {
//   ChipFilterStrip,
//   FilterBar,
//   PageHeader,
//   ResponsiveDataView,
//   type ResponsiveColumn,
// } from '@/design-system/components/CompactShellPrimitives';
// import { ScrollableTabs } from '@/design-system/components/SegmentedControl';
// import { KpiStrip, type KpiStripItem } from '@/design-system/components/StatCard';
// import { Typography } from '@/design-system/components/Typography';
// import { MasterGeoPanel } from './MasterGeoPanel';
// import {
//   MasterBlueprintsPanel,
//   MasterCategoriesPanel,
//   MasterMappingsPanel,
//   MasterPoliciesPanel,
//   MasterRegionsFxPanel,
// } from './MasterConfigPanels';
// import {
//   buildCsvPreviewRows,
//   MasterAuditModal,
//   MasterCsvImportModal,
//   MasterItemFormModal,
// } from './MasterModals';
// import {
//   extractErrorMessage,
//   invalidateAllMasterCaches,
//   MASTER_WORKSPACE_TABS,
//   masterItemFormSchema,
//   type MasterWorkspaceTab,
// } from './masterEntities.config';

// type SortField = 'sortOrder' | 'name' | 'slug' | 'isActive';
// type StatusFilter = 'all' | 'true' | 'false';

// interface VisibleColumns {
//   category: boolean;
//   icon: boolean;
//   sortOrder: boolean;
//   status: boolean;
// }

// export function GenericMasterManager() {
//   const router = useRouter();
//   const queryClient = useQueryClient();

//   const { bootstrap } = useMasterBootstrap();
//   const categoriesQuery = useMasterCategories();
//   const categories: MasterCategory[] = useMemo(() => {
//     const raw =
//       categoriesQuery.data && categoriesQuery.data.length > 0
//         ? categoriesQuery.data
//         : bootstrap.categories || [];
//     return [...raw].sort(
//       (a, b) => (a.sortOrder ?? a.order ?? 0) - (b.sortOrder ?? b.order ?? 0),
//     );
//   }, [categoriesQuery.data, bootstrap.categories]);

//   const [activeTab, setActiveTab] = useState<MasterWorkspaceTab>('items');
//   const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>('all');
//   const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
//   const [searchQuery, setSearchQuery] = useState('');
//   const debouncedSearch = useDebouncedValue(searchQuery.trim(), 300);
//   const [sortField, setSortField] = useState<SortField>('sortOrder');
//   const [sortAsc, setSortAsc] = useState(true);
//   const [page, setPage] = useState(1);
//   const [pageSize, setPageSize] = useState(20);
//   const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
//   const [permissionWarning, setPermissionWarning] = useState<string | null>(null);
//   const [visibleCols, setVisibleCols] = useState<VisibleColumns>({
//     category: true,
//     icon: false,
//     sortOrder: true,
//     status: true,
//   });
//   const [showColumnMenu, setShowColumnMenu] = useState(false);

//   // Item Modal state
//   const [itemModalOpen, setItemModalOpen] = useState(false);
//   const [editingItem, setEditingItem] = useState<MasterItem | null>(null);
//   const [detailLoading, setDetailLoading] = useState(false);
//   const [formCategoryId, setFormCategoryId] = useState('');
//   const [formSlug, setFormSlug] = useState('');
//   const [formName, setFormName] = useState('');
//   const [formDesc, setFormDesc] = useState('');
//   const [formIcon, setFormIcon] = useState('');
//   const [formSortOrder, setFormSortOrder] = useState('0');
//   const [formActive, setFormActive] = useState(true);
//   const [formMetadataText, setFormMetadataText] = useState('{}');
//   const [formError, setFormError] = useState<string | null>(null);

//   // CSV Import & Audit Modal state
//   const [csvModalOpen, setCsvModalOpen] = useState(false);
//   const [csvRawText, setCsvRawText] = useState('');
//   const [csvDefaultCategoryId, setCsvDefaultCategoryId] = useState('');
//   const [csvImporting, setCsvImporting] = useState(false);
//   const [auditModalOpen, setAuditModalOpen] = useState(false);

//   const statsQuery = useQuery<MasterAdminStats>({
//     queryKey: queryKeys.masterAdmin.stats,
//     queryFn: async () => {
//       try {
//         return await masterAdminApi.getStats();
//       } catch (err: unknown) {
//         const parsed = extractErrorMessage(err, '');
//         if (parsed.isForbidden) setPermissionWarning(parsed.message);
//         return {};
//       }
//     },
//     staleTime: 20 * 1000,
//     retry: false,
//   });

//   const itemQueryFilters = useMemo(
//     () => ({
//       categorySlug: selectedCategorySlug === 'all' ? undefined : selectedCategorySlug,
//       isActive: statusFilter === 'all' ? undefined : statusFilter,
//       search: debouncedSearch || undefined,
//       page,
//       limit: pageSize,
//       sort: sortField,
//       order: sortAsc ? ('asc' as const) : ('desc' as const),
//     }),
//     [selectedCategorySlug, statusFilter, debouncedSearch, page, pageSize, sortField, sortAsc],
//   );

//   const itemsQueryKey = queryKeys.masterAdmin.items(itemQueryFilters);

//   const itemsQuery = useQuery<{
//     items: MasterItem[];
//     pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean };
//   }>({
//     queryKey: itemsQueryKey,
//     enabled: activeTab === 'items' || activeTab === 'mappings',
//     placeholderData: keepPreviousData,
//     queryFn: async ({ signal }) => {
//       try {
//         const res = await masterAdminApi.listItemsPaged({
//           ...itemQueryFilters,
//           view: 'summary',
//           signal,
//         });
//         setPermissionWarning(null);
//         return res;
//       } catch (err: unknown) {
//         const parsed = extractErrorMessage(err, 'Unable to load master items.');
//         if (parsed.isForbidden) setPermissionWarning(parsed.message);
//         throw err;
//       }
//     },
//     retry: false,
//   });

//   const auditLogsQuery = useQuery<AuditLog[]>({
//     queryKey: queryKeys.local.adminAuditLogs(1),
//     queryFn: async ({ signal }) => {
//       const res = await adminApi.getAuditLogs({ page: 1, limit: 20, signal });
//       return res.data || [];
//     },
//     enabled: auditModalOpen,
//   });

//   const pagedItems: MasterItem[] = useMemo(() => itemsQuery.data?.items ?? [], [itemsQuery.data]);
//   const pagination = itemsQuery.data?.pagination;

//   const categoryNameById = useMemo(() => {
//     const map: Record<string, string> = {};
//     categories.forEach((c) => {
//       if (c.id) map[c.id] = c.name;
//     });
//     return map;
//   }, [categories]);

//   const categorySlugById = useMemo(() => {
//     const map: Record<string, string> = {};
//     categories.forEach((c) => {
//       if (c.id) map[c.id] = c.slug;
//     });
//     return map;
//   }, [categories]);

//   const checkedIds = Object.entries(selectedIds)
//     .filter(([, checked]) => checked)
//     .map(([id]) => id);

//   const syncAfterMutation = () => {
//     invalidateAllMasterCaches(queryClient);
//     void itemsQuery.refetch();
//     void statsQuery.refetch();
//     router.refresh();
//   };

//   const syncDefaultsMutation = useMutation({
//     mutationFn: () => masterAdminApi.syncDefaults(),
//     onSuccess: () => {
//       syncAfterMutation();
//       showToast.success('Defaults Synced', 'Master catalog defaults are now stored in the database.');
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Failed to sync default master data.');
//       if (parsed.isForbidden) setPermissionWarning(parsed.message);
//       showToast.error('Sync Failed', parsed.message);
//     },
//   });

//   const openCreateModal = () => {
//     setFormError(null);
//     setEditingItem(null);
//     const defaultCat = categories.find((c) => c.slug === selectedCategorySlug) || categories[0];
//     setFormCategoryId(defaultCat?.id || '');
//     setFormSlug('');
//     setFormName('');
//     setFormDesc('');
//     setFormIcon('');
//     setFormSortOrder(String(pagedItems.length * 10));
//     setFormActive(true);
//     setFormMetadataText('{}');
//     setItemModalOpen(true);
//   };

//   const openEditModal = async (item: MasterItem) => {
//     setFormError(null);
//     setEditingItem(item);
//     setFormCategoryId(item.masterCategoryId || item.categoryId || '');
//     setFormSlug(item.slug);
//     setFormName(item.name);
//     setFormDesc(item.description || '');
//     setFormIcon(item.icon || '');
//     setFormSortOrder(String(item.sortOrder ?? 0));
//     setFormActive(item.isActive !== false);
//     setFormMetadataText(item.metadata ? JSON.stringify(item.metadata, null, 2) : '{}');
//     setItemModalOpen(true);

//     if (item.metadata === undefined && item.id) {
//       setDetailLoading(true);
//       try {
//         const detail = await masterAdminApi.getItemById(item.id);
//         setFormMetadataText(detail.metadata ? JSON.stringify(detail.metadata, null, 2) : '{}');
//       } catch {
//         // fallback cleanly to summary draft
//       } finally {
//         setDetailLoading(false);
//       }
//     }
//   };

//   const prefetchItemDetail = (id: string) => {
//     void queryClient.prefetchQuery({
//       queryKey: queryKeys.masterAdmin.itemDetail(id),
//       queryFn: () => masterAdminApi.getItemById(id),
//       staleTime: 60 * 1000,
//     });
//   };

//   const saveItemMutation = useMutation({
//     mutationFn: async () => {
//       let metadata: Record<string, unknown> | undefined;
//       if (formMetadataText.trim() && formMetadataText.trim() !== '{}') {
//         const raw = JSON.parse(formMetadataText) as unknown;
//         if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
//           throw new Error('Metadata must be a JSON object.');
//         }
//         metadata = raw as Record<string, unknown>;
//       }

//       const parsed = masterItemFormSchema.safeParse({
//         masterCategoryId: formCategoryId,
//         slug: formSlug.trim().toLowerCase(),
//         name: formName.trim(),
//         description: formDesc.trim() || undefined,
//         icon: formIcon.trim() || undefined,
//         sortOrder: Number.parseInt(formSortOrder || '0', 10) || 0,
//         isActive: formActive,
//       });

//       if (!parsed.success) {
//         throw new Error(parsed.error.issues[0]?.message || 'Validation failed.');
//       }

//       if (editingItem) {
//         return masterAdminApi.updateItem(editingItem.id, {
//           name: parsed.data.name,
//           description: parsed.data.description,
//           icon: parsed.data.icon,
//           sortOrder: parsed.data.sortOrder,
//           metadata,
//         });
//       }

//       return masterAdminApi.createItem({
//         masterCategoryId: parsed.data.masterCategoryId,
//         slug: parsed.data.slug,
//         name: parsed.data.name,
//         description: parsed.data.description,
//         icon: parsed.data.icon,
//         sortOrder: parsed.data.sortOrder,
//         isActive: parsed.data.isActive,
//         metadata,
//       });
//     },
//     onSuccess: () => {
//       syncAfterMutation();
//       setItemModalOpen(false);
//       showToast.success(
//         editingItem ? 'Updated' : 'Created',
//         editingItem ? 'Master item updated.' : 'New master item added.',
//       );
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Unable to save master item.');
//       if (parsed.isForbidden) setPermissionWarning(parsed.message);
//       setFormError(parsed.message);
//       showToast.error('Save Failed', parsed.message);
//     },
//   });

//   const toggleStatusMutation = useMutation({
//     mutationFn: async (input: { item: MasterItem; nextActive: boolean }) =>
//       masterAdminApi.setItemStatus(input.item.id, input.nextActive),
//     onSuccess: (_res, vars) => {
//       syncAfterMutation();
//       if (!vars.nextActive) {
//         showToast.info('Deactivated', `"${vars.item.name}" is now inactive.`, {
//           visibilityTime: 8000,
//           action: {
//             label: 'Undo',
//             onPress: () => {
//               void masterAdminApi.setItemStatus(vars.item.id, true).then(() => {
//                 syncAfterMutation();
//                 showToast.success('Restored', `"${vars.item.name}" is active again.`);
//               });
//             },
//           },
//         });
//       } else {
//         showToast.success('Activated', `"${vars.item.name}" is active.`);
//       }
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Failed to change item status.');
//       if (parsed.isForbidden) setPermissionWarning(parsed.message);
//       showToast.error('Update Failed', parsed.message);
//     },
//   });

//   const deleteItemMutation = useMutation({
//     mutationFn: async (item: MasterItem) => masterAdminApi.deleteItem(item.id),
//     onSuccess: (_res, item) => {
//       syncAfterMutation();
//       showToast.success('Deleted', `"${item.name}" was permanently deleted.`);
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Failed to delete item.');
//       if (parsed.isForbidden) setPermissionWarning(parsed.message);
//       showToast.error('Delete Failed', parsed.message);
//     },
//   });

//   const bulkStatusMutation = useMutation({
//     mutationFn: async (nextActive: boolean) => {
//       await Promise.all(checkedIds.map((id) => masterAdminApi.setItemStatus(id, nextActive)));
//       return { count: checkedIds.length, nextActive };
//     },
//     onSuccess: (res) => {
//       setSelectedIds({});
//       syncAfterMutation();
//       showToast.success(
//         'Bulk Action Complete',
//         `${res.count} items ${res.nextActive ? 'activated' : 'deactivated'}.`,
//       );
//     },
//     onError: (err: unknown) => {
//       const parsed = extractErrorMessage(err, 'Bulk update failed.');
//       if (parsed.isForbidden) setPermissionWarning(parsed.message);
//       showToast.error('Bulk Failed', parsed.message);
//     },
//   });

//   const handleExportCsv = () => {
//     const headers = [
//       'id',
//       'categorySlug',
//       'masterCategoryId',
//       'slug',
//       'name',
//       'description',
//       'icon',
//       'sortOrder',
//       'isActive',
//     ];
//     const rows = pagedItems.map((it) => [
//       it.id,
//       it.categorySlug || categorySlugById[it.masterCategoryId || ''] || '',
//       it.masterCategoryId || it.categoryId || '',
//       it.slug,
//       it.name,
//       it.description || '',
//       it.icon || '',
//       it.sortOrder ?? 0,
//       it.isActive !== false ? 'true' : 'false',
//     ]);
//     downloadCsvRows(
//       `master_${selectedCategorySlug}_${new Date().toISOString().split('T')[0]}.csv`,
//       headers,
//       rows,
//     );
//     showToast.success('Export Ready', `Downloaded ${rows.length} rows as CSV.`);
//   };

//   const csvPreviewRows = useMemo(
//     () => buildCsvPreviewRows(csvRawText, categories, csvDefaultCategoryId),
//     [csvRawText, categories, csvDefaultCategoryId],
//   );

//   const handleRunCsvImport = async () => {
//     const validRows = csvPreviewRows.filter(
//       (r): r is (typeof csvPreviewRows)[number] & { payload: NonNullable<(typeof csvPreviewRows)[number]['payload']> } =>
//         r.valid && Boolean(r.payload),
//     );
//     if (validRows.length === 0) {
//       showToast.warning('Nothing to Import', 'No valid CSV rows detected.');
//       return;
//     }
//     setCsvImporting(true);
//     let created = 0;
//     let failed = 0;
//     for (const row of validRows) {
//       try {
//         await masterAdminApi.createItem(row.payload);
//         created += 1;
//       } catch (err: unknown) {
//         failed += 1;
//         const parsed = extractErrorMessage(err, '');
//         if (parsed.isForbidden) {
//           setPermissionWarning(parsed.message);
//           break;
//         }
//       }
//     }
//     setCsvImporting(false);
//     syncAfterMutation();
//     setCsvModalOpen(false);
//     setCsvRawText('');
//     showToast.info(
//       'CSV Import Finished',
//       `Created ${created} item(s)${failed > 0 ? `, ${failed} failed or duplicate` : ''}.`,
//     );
//   };

//   const activeStats = statsQuery.data || {};
//   const totalDbItems = Number(activeStats.totalItems ?? activeStats.itemCount ?? pagination?.total ?? 0);
//   const kpiItems: KpiStripItem[] = [
//     {
//       label: 'Categories',
//       value: String(activeStats.totalCategories ?? activeStats.categoryCount ?? categories.length),
//     },
//     {
//       label: 'Master items',
//       value: String(totalDbItems),
//     },
//     {
//       label: 'Active items',
//       value: String(activeStats.activeItems ?? pagedItems.filter((it) => it.isActive !== false).length),
//     },
//     {
//       label: 'Blueprints',
//       value: String(activeStats.totalBlueprints ?? bootstrap.blueprints?.length ?? 0),
//     },
//     {
//       label: 'Policies',
//       value: String(bootstrap.cancellationPolicies?.length ?? 0),
//     },
//   ];

//   const businessCategoryItems = useMemo(
//     () =>
//       bootstrap.businessCategories?.length
//         ? bootstrap.businessCategories
//         : pagedItems.filter((i) => i.categorySlug === 'business_categories'),
//     [bootstrap.businessCategories, pagedItems],
//   );

//   const activeFilterCount =
//     (statusFilter !== 'all' ? 1 : 0) +
//     (sortField !== 'sortOrder' ? 1 : 0) +
//     (pageSize !== 20 ? 1 : 0);

//   const itemColumns: ResponsiveColumn<MasterItem>[] = [
//     {
//       key: 'select',
//       header: 'Sel',
//       renderCell: (item) => {
//         const isChecked = Boolean(selectedIds[item.id]);
//         return (
//           <button
//             type="button"
//             role="checkbox"
//             aria-checked={isChecked}
//             aria-label={`Select ${item.name}`}
//             onClick={() =>
//               setSelectedIds((prev) => ({ ...prev, [item.id]: !isChecked }))
//             }
//             className="inline-flex h-11 w-11 items-center justify-center rounded-md cursor-pointer"
//           >
//             <span
//               className="flex h-4 w-4 items-center justify-center rounded border"
//               style={{
//                 borderColor: isChecked
//                   ? 'var(--token-semantic-colors-interaction-primary-default)'
//                   : 'var(--token-semantic-colors-border-default)',
//                 backgroundColor: isChecked
//                   ? 'var(--token-semantic-colors-interaction-primary-default)'
//                   : 'var(--token-semantic-colors-surface)',
//                 color: 'var(--token-semantic-colors-interaction-on-primary)',
//               }}
//             >
//               {isChecked ? <AppIcon name="check" size={12} /> : null}
//             </span>
//           </button>
//         );
//       },
//     },
//     {
//       key: 'name',
//       header: 'Item',
//       renderCell: (item) => (
//         <div
//           className="min-w-0 max-w-64"
//           onMouseEnter={() => prefetchItemDetail(item.id)}
//         >
//           <p className="truncate font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
//             {visibleCols.icon && item.icon ? `${item.icon} ` : ''}
//             {item.name}
//           </p>
//           <p className="truncate font-mono" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
//             {item.slug}
//           </p>
//         </div>
//       ),
//     },
//     ...(visibleCols.category
//       ? [
//           {
//             key: 'category',
//             header: 'Category',
//             hideBelowLg: true,
//             renderCell: (item: MasterItem) => (
//               <span style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
//                 {categoryNameById[item.masterCategoryId || ''] || item.categorySlug || '—'}
//               </span>
//             ),
//           } satisfies ResponsiveColumn<MasterItem>,
//         ]
//       : []),
//     ...(visibleCols.sortOrder
//       ? [
//           {
//             key: 'sortOrder',
//             header: 'Order',
//             hideBelowLg: true,
//             renderCell: (item: MasterItem) => (
//               <span style={{ fontVariantNumeric: 'var(--token-domain-typography-currency-variant)' }}>
//                 {item.sortOrder ?? 0}
//               </span>
//             ),
//           } satisfies ResponsiveColumn<MasterItem>,
//         ]
//       : []),
//     ...(visibleCols.status
//       ? [
//           {
//             key: 'status',
//             header: 'Status',
//             renderCell: (item: MasterItem) => (
//               <Badge variant={item.isActive !== false ? 'success' : 'neutral'} size="sm">
//                 {item.isActive !== false ? 'Active' : 'Inactive'}
//               </Badge>
//             ),
//           } satisfies ResponsiveColumn<MasterItem>,
//         ]
//       : []),
//     {
//       key: 'actions',
//       header: 'Actions',
//       align: 'right',
//       renderCell: (item) => {
//         const isActiveItem = item.isActive !== false;
//         return (
//           <div className="flex justify-end gap-1.5">
//             <Button size="sm" variant="outline" onClick={() => void openEditModal(item)}>
//               Edit
//             </Button>
//             <Button
//               size="sm"
//               variant={isActiveItem ? 'outline' : 'primary'}
//               onClick={() => toggleStatusMutation.mutate({ item, nextActive: !isActiveItem })}
//             >
//               {isActiveItem ? 'Deactivate' : 'Activate'}
//             </Button>
//             <Button
//               size="sm"
//               variant="danger"
//               onClick={() =>
//                 showConfirmDialog({
//                   title: `Delete "${item.name}"?`,
//                   message: 'Permanently delete this master list item?',
//                   confirmLabel: 'Delete',
//                   destructive: true,
//                   onConfirm: () => deleteItemMutation.mutate(item),
//                 })
//               }
//             >
//               Delete
//             </Button>
//           </div>
//         );
//       },
//     },
//   ];

//   return (
//     <div
//       className="w-full min-w-0 flex flex-col"
//       style={{ gap: 'var(--token-semantic-spacing-list-gap)' }}
//     >
//       <PageHeader
//         title="Master Data & Lists"
//         subtitle="Governance for taxonomy lists, geography, blueprints & regional policies."
//         actions={
//           <>
//             <Button
//               variant="outline"
//               size="sm"
//               onClick={() => setAuditModalOpen(true)}
//               leftIcon={<AppIcon name="clock" size={14} />}
//             >
//               Audit
//             </Button>
//             <Button
//               variant="outline"
//               size="sm"
//               onClick={syncAfterMutation}
//               leftIcon={<AppIcon name="refresh-cw" size={14} />}
//             >
//               Sync
//             </Button>
//           </>
//         }
//       />

//       {permissionWarning ? (
//         <Card variant="outlined" padding="sm">
//           <div className="flex flex-wrap items-center justify-between gap-2">
//             <div className="flex items-center gap-2 min-w-0">
//               <AppIcon name="alert-triangle" size={16} color="warning" />
//               <Typography variant="caption" color="textSecondary" truncate>
//                 {permissionWarning}
//               </Typography>
//             </div>
//             <Button size="sm" variant="ghost" onClick={() => setPermissionWarning(null)}>
//               Dismiss
//             </Button>
//           </div>
//         </Card>
//       ) : null}

//       <KpiStrip
//         items={kpiItems}
//         columnsClass="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
//         ariaLabel="Master catalog metrics"
//       />

//       <ScrollableTabs<MasterWorkspaceTab>
//         ariaLabel="Master workspace sections"
//         size="sm"
//         activeKey={activeTab}
//         onChange={setActiveTab}
//         tabs={MASTER_WORKSPACE_TABS.map((t) => ({ key: t.id, label: t.label }))}
//       />

//       {activeTab === 'items' ? (
//         <div className="flex flex-col" style={{ gap: 'var(--token-semantic-spacing-list-gap)' }}>
//           <div className="flex flex-wrap items-center justify-between gap-2">
//             <span
//               className="font-semibold uppercase"
//               style={{
//                 fontSize: 'var(--token-semantic-typography-overline-size)',
//                 color: 'var(--token-semantic-colors-text-tertiary)',
//               }}
//             >
//               Master Category List ({categories.length})
//             </span>
//             <div className="flex flex-wrap items-center gap-1.5">
//               <Button
//                 size="sm"
//                 variant="outline"
//                 onClick={handleExportCsv}
//                 leftIcon={<AppIcon name="download" size={14} />}
//               >
//                 Export
//               </Button>
//               <Button
//                 size="sm"
//                 variant="outline"
//                 onClick={() => {
//                   setCsvDefaultCategoryId(categories[0]?.id || '');
//                   setCsvModalOpen(true);
//                 }}
//                 leftIcon={<AppIcon name="upload" size={14} />}
//               >
//                 Import
//               </Button>
//               <Button
//                 size="sm"
//                 variant="primary"
//                 onClick={openCreateModal}
//                 leftIcon={<AppIcon name="plus" size={14} />}
//               >
//                 Add Item
//               </Button>
//             </div>
//           </div>

//           <ChipFilterStrip
//             ariaLabel="Filter by master category"
//             activeKey={selectedCategorySlug}
//             onChange={(slug) => {
//               setSelectedCategorySlug(slug);
//               setPage(1);
//               setSelectedIds({});
//             }}
//             options={[
//               { key: 'all', label: 'All Lists' },
//               ...categories.map((cat) => ({ key: cat.slug, label: cat.name })),
//             ]}
//           />

//           <FilterBar
//             searchValue={searchQuery}
//             onSearchChange={(val) => {
//               setSearchQuery(val);
//               setPage(1);
//             }}
//             searchPlaceholder="Search by name or slug…"
//             activeFilterCount={activeFilterCount}
//             onResetFilters={() => {
//               setStatusFilter('all');
//               setSortField('sortOrder');
//               setSortAsc(true);
//               setPageSize(20);
//               setPage(1);
//             }}
//             sheetTitle="Filter items"
//             trailing={
//               <div className="relative hidden md:block">
//                 <Button
//                   type="button"
//                   size="sm"
//                   variant="outline"
//                   onClick={() => setShowColumnMenu((v) => !v)}
//                   leftIcon={<AppIcon name="sliders" size={14} />}
//                 >
//                   Columns
//                 </Button>
//                 {showColumnMenu ? (
//                   <div
//                     className="absolute right-0 mt-1 w-44 rounded-lg border p-2 shadow-lg"
//                     style={{
//                       zIndex: 'var(--token-semantic-z-index-dropdown)',
//                       backgroundColor: 'var(--token-component-colors-dropdown-background)',
//                       borderColor: 'var(--token-component-colors-dropdown-border)',
//                     }}
//                   >
//                     {(['category', 'icon', 'sortOrder', 'status'] as const).map((colKey) => (
//                       <label key={colKey} className="flex items-center gap-2 py-1 text-xs cursor-pointer">
//                         <input
//                           type="checkbox"
//                           checked={visibleCols[colKey]}
//                           onChange={(e) =>
//                             setVisibleCols((prev) => ({ ...prev, [colKey]: e.target.checked }))
//                           }
//                         />
//                         <span className="capitalize">{colKey}</span>
//                       </label>
//                     ))}
//                   </div>
//                 ) : null}
//               </div>
//             }
//           >
//             <select
//               aria-label="Status filter"
//               value={statusFilter}
//               onChange={(e) => {
//                 setStatusFilter(e.target.value as StatusFilter);
//                 setPage(1);
//               }}
//               className="rounded-lg border px-2.5"
//               style={{
//                 minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//                 fontSize: 'var(--token-semantic-typography-caption-size)',
//                 borderColor: 'var(--token-component-colors-input-border)',
//                 backgroundColor: 'var(--token-component-colors-input-background)',
//                 color: 'var(--token-component-colors-input-text)',
//               }}
//             >
//               <option value="all">Status: All</option>
//               <option value="true">Active Only</option>
//               <option value="false">Inactive Only</option>
//             </select>

//             <select
//               aria-label="Sort field"
//               value={`${sortField}:${sortAsc ? 'asc' : 'desc'}`}
//               onChange={(e) => {
//                 const [f, d] = e.target.value.split(':');
//                 setSortField(f as SortField);
//                 setSortAsc(d !== 'desc');
//                 setPage(1);
//               }}
//               className="rounded-lg border px-2.5"
//               style={{
//                 minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//                 fontSize: 'var(--token-semantic-typography-caption-size)',
//                 borderColor: 'var(--token-component-colors-input-border)',
//                 backgroundColor: 'var(--token-component-colors-input-background)',
//                 color: 'var(--token-component-colors-input-text)',
//               }}
//             >
//               <option value="sortOrder:asc">Order ↑</option>
//               <option value="name:asc">Name A–Z</option>
//               <option value="name:desc">Name Z–A</option>
//               <option value="slug:asc">Slug A–Z</option>
//               <option value="isActive:desc">Active First</option>
//             </select>

//             <select
//               aria-label="Page size"
//               value={pageSize}
//               onChange={(e) => {
//                 setPageSize(Number(e.target.value));
//                 setPage(1);
//               }}
//               className="rounded-lg border px-2.5"
//               style={{
//                 minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//                 fontSize: 'var(--token-semantic-typography-caption-size)',
//                 borderColor: 'var(--token-component-colors-input-border)',
//                 backgroundColor: 'var(--token-component-colors-input-background)',
//                 color: 'var(--token-component-colors-input-text)',
//               }}
//             >
//               <option value={20}>20 / page</option>
//               <option value={50}>50 / page</option>
//             </select>
//           </FilterBar>

//           {checkedIds.length > 0 ? (
//             <div
//               className="flex flex-wrap items-center justify-between rounded-lg border px-3 py-2"
//               style={{
//                 borderColor: 'var(--token-semantic-colors-border-default)',
//                 backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//               }}
//             >
//               <span style={{ fontSize: 'var(--token-semantic-typography-caption-size)' }}>
//                 {checkedIds.length} selected
//               </span>
//               <div className="flex items-center gap-1.5">
//                 <Button
//                   size="sm"
//                   variant="primary"
//                   isLoading={bulkStatusMutation.isPending}
//                   onClick={() => bulkStatusMutation.mutate(true)}
//                 >
//                   Activate Selected
//                 </Button>
//                 <Button
//                   size="sm"
//                   variant="danger"
//                   isLoading={bulkStatusMutation.isPending}
//                   onClick={() =>
//                     showConfirmDialog({
//                       title: 'Deactivate selected items?',
//                       message: `Disable ${checkedIds.length} selected master items?`,
//                       confirmLabel: 'Deactivate',
//                       destructive: true,
//                       onConfirm: () => bulkStatusMutation.mutate(false),
//                     })
//                   }
//                 >
//                   Deactivate
//                 </Button>
//               </div>
//             </div>
//           ) : null}

//           <ResponsiveDataView
//             items={pagedItems}
//             getRowKey={(it) => it.id}
//             columns={itemColumns}
//             tableAriaLabel="Master items table"
//             isLoading={itemsQuery.isLoading}
//             error={itemsQuery.error ? extractErrorMessage(itemsQuery.error, 'Could not load master items.').message : null}
//             onRetry={() => void itemsQuery.refetch()}
//             pagination={
//               pagination
//                 ? {
//                     page: pagination.page,
//                     totalPages: Math.max(1, pagination.totalPages),
//                     totalItems: pagination.total,
//                     onPageChange: setPage,
//                   }
//                 : undefined
//             }
//             emptyState={{
//               icon: 'layers',
//               title: totalDbItems === 0 ? 'Master Database Empty' : 'No Matching Master Items',
//               description:
//                 totalDbItems === 0
//                   ? 'Seed the default taxonomy into the active region database or create an item manually.'
//                   : 'Try clearing search filters or add a new item to this list.',
//               actionLabel: totalDbItems === 0 ? 'Sync Built-in Defaults' : 'Add Item',
//               onAction:
//                 totalDbItems === 0 ? () => syncDefaultsMutation.mutate() : openCreateModal,
//             }}
//             renderMobileRow={(item) => {
//               const isActiveItem = item.isActive !== false;
//               return {
//                 title: item.name,
//                 subtitle: item.slug,
//                 meta: `${categoryNameById[item.masterCategoryId || ''] || item.categorySlug || 'List'} · Order ${item.sortOrder ?? 0}`,
//                 status: (
//                   <Badge variant={isActiveItem ? 'success' : 'neutral'} size="sm">
//                     {isActiveItem ? 'Active' : 'Inactive'}
//                   </Badge>
//                 ),
//                 actions: (
//                   <>
//                     <Button size="sm" variant="outline" onClick={() => void openEditModal(item)}>
//                       Edit
//                     </Button>
//                     <Button
//                       size="sm"
//                       variant={isActiveItem ? 'outline' : 'primary'}
//                       onClick={() =>
//                         toggleStatusMutation.mutate({ item, nextActive: !isActiveItem })
//                       }
//                     >
//                       {isActiveItem ? 'Disable' : 'Enable'}
//                     </Button>
//                     <Button
//                       size="sm"
//                       variant="danger"
//                       onClick={() =>
//                         showConfirmDialog({
//                           title: `Delete "${item.name}"?`,
//                           message: 'Permanently delete this master list item?',
//                           confirmLabel: 'Delete',
//                           destructive: true,
//                           onConfirm: () => deleteItemMutation.mutate(item),
//                         })
//                       }
//                     >
//                       Delete
//                     </Button>
//                   </>
//                 ),
//               };
//             }}
//           />
//         </div>
//       ) : null}

//       {activeTab === 'geo' ? (
//         <MasterGeoPanel categories={categories} onPermissionError={setPermissionWarning} />
//       ) : null}

//       {activeTab === 'categories' ? (
//         <MasterCategoriesPanel categories={categories} onPermissionError={setPermissionWarning} />
//       ) : null}

//       {activeTab === 'mappings' ? (
//         <MasterMappingsPanel
//           businessCategories={businessCategoryItems}
//           allItems={pagedItems}
//           onPermissionError={setPermissionWarning}
//         />
//       ) : null}

//       {activeTab === 'blueprints' ? (
//         <MasterBlueprintsPanel
//           blueprints={bootstrap.blueprints || []}
//           onPermissionError={setPermissionWarning}
//         />
//       ) : null}

//       {activeTab === 'policies' ? (
//         <MasterPoliciesPanel
//           policies={bootstrap.cancellationPolicies || []}
//           onPermissionError={setPermissionWarning}
//         />
//       ) : null}

//       {activeTab === 'regions' ? <MasterRegionsFxPanel /> : null}

//       <MasterItemFormModal
//         isOpen={itemModalOpen}
//         onClose={() => setItemModalOpen(false)}
//         editingItem={editingItem}
//         categories={categories}
//         categorySlugById={categorySlugById}
//         selectedCategorySlug={selectedCategorySlug}
//         formCategoryId={formCategoryId}
//         setFormCategoryId={setFormCategoryId}
//         formSlug={formSlug}
//         setFormSlug={setFormSlug}
//         formName={formName}
//         setFormName={setFormName}
//         formDesc={formDesc}
//         setFormDesc={setFormDesc}
//         formIcon={formIcon}
//         setFormIcon={setFormIcon}
//         formSortOrder={formSortOrder}
//         setFormSortOrder={setFormSortOrder}
//         formActive={formActive}
//         setFormActive={setFormActive}
//         formMetadataText={formMetadataText}
//         setFormMetadataText={setFormMetadataText}
//         formError={formError}
//         detailLoading={detailLoading}
//         isSaving={saveItemMutation.isPending}
//         onSave={() => saveItemMutation.mutate()}
//       />

//       <MasterCsvImportModal
//         isOpen={csvModalOpen}
//         onClose={() => setCsvModalOpen(false)}
//         categories={categories}
//         csvDefaultCategoryId={csvDefaultCategoryId}
//         setCsvDefaultCategoryId={setCsvDefaultCategoryId}
//         csvRawText={csvRawText}
//         setCsvRawText={setCsvRawText}
//         csvPreviewRows={csvPreviewRows}
//         csvImporting={csvImporting}
//         onRunImport={() => void handleRunCsvImport()}
//       />

//       <MasterAuditModal
//         isOpen={auditModalOpen}
//         onClose={() => setAuditModalOpen(false)}
//         logs={auditLogsQuery.data}
//         isLoading={auditLogsQuery.isLoading}
//       />
//     </div>
//   );
// }
