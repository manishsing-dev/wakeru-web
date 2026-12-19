'use client';

import React, { useMemo } from 'react';
import { formatDate } from '@/lib/formatters';
import type { AuditLog, MasterCategory, MasterItem } from '@/types/local.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';
import { escapeCsvCell, parseCsvText } from '@/lib/exportUtils';
import { CATEGORY_METADATA_HINTS, masterItemFormSchema } from './masterEntities.config';

const TOKEN_SELECT_STYLE: React.CSSProperties = {
  minHeight: 'var(--token-semantic-sizes-touch-target-min)',
  borderRadius: 'var(--token-semantic-radii-control)',
  fontSize: 'var(--token-semantic-typography-body-size)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
};

const TOKEN_TEXTAREA_STYLE: React.CSSProperties = {
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-component-colors-input-border)',
  backgroundColor: 'var(--token-component-colors-input-background)',
  color: 'var(--token-component-colors-input-text)',
};

const TOKEN_SUBTLE_PANEL_STYLE: React.CSSProperties = {
  borderRadius: 'var(--token-semantic-radii-control)',
  borderColor: 'var(--token-semantic-colors-border-subtle)',
  backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
};

const TOKEN_LABEL_STYLE: React.CSSProperties = {
  fontSize: 'var(--token-semantic-typography-caption-size)',
  color: 'var(--token-semantic-colors-text-secondary)',
};

export interface CsvPreviewRow {
  rowIndex: number;
  valid: boolean;
  error?: string;
  rawRow?: Record<string, string>;
  payload?: {
    masterCategoryId: string;
    slug: string;
    name: string;
    description?: string;
    icon?: string;
    sortOrder: number;
    isActive: boolean;
    metadata?: Record<string, unknown>;
  };
}

export interface CsvImportSummary {
  created: number;
  failed: number;
  skipped: number;
  invalid: number;
  stoppedReason?: string;
  failedDetails: Array<{ rowIndex: number; label: string; reason: string }>;
}

export function serializeRemainingCsv(
  csvRawText: string,
  rowsToKeep: CsvPreviewRow[],
): string {
  if (rowsToKeep.length === 0) return '';
  const { headers } = parseCsvText(csvRawText);
  if (headers.length === 0) return '';
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const dataLines = rowsToKeep
    .filter((r): r is CsvPreviewRow & { rawRow: Record<string, string> } => Boolean(r.rawRow))
    .map((r) => headers.map((h) => escapeCsvCell(r.rawRow[h] ?? '')).join(','));
  if (dataLines.length === 0) return '';
  return [headerLine, ...dataLines].join('\n');
}

export function MasterItemFormModal({
  isOpen,
  onClose,
  editingItem,
  categories,
  categorySlugById,
  selectedCategorySlug,
  formCategoryId,
  setFormCategoryId,
  formSlug,
  setFormSlug,
  formName,
  setFormName,
  formDesc,
  setFormDesc,
  formIcon,
  setFormIcon,
  formSortOrder,
  setFormSortOrder,
  formActive,
  setFormActive,
  formMetadataText,
  setFormMetadataText,
  formError,
  detailLoading,
  isSaving,
  onSave,
}: {
  isOpen: boolean;
  onClose: () => void;
  editingItem: MasterItem | null;
  categories: MasterCategory[];
  categorySlugById: Record<string, string>;
  selectedCategorySlug: string;
  formCategoryId: string;
  setFormCategoryId: (v: string) => void;
  formSlug: string;
  setFormSlug: (v: string) => void;
  formName: string;
  setFormName: (v: string) => void;
  formDesc: string;
  setFormDesc: (v: string) => void;
  formIcon: string;
  setFormIcon: (v: string) => void;
  formSortOrder: string;
  setFormSortOrder: (v: string) => void;
  formActive: boolean;
  setFormActive: (fn: (v: boolean) => boolean) => void;
  formMetadataText: string;
  setFormMetadataText: (v: string) => void;
  formError: string | null;
  detailLoading: boolean;
  isSaving: boolean;
  onSave: () => void;
}) {
  const activeMetadataHints = useMemo(() => {
    const catSlug =
      categorySlugById[formCategoryId] ||
      (selectedCategorySlug !== 'all' ? selectedCategorySlug : '');
    return CATEGORY_METADATA_HINTS[catSlug] || [];
  }, [categorySlugById, formCategoryId, selectedCategorySlug]);

  const parsedMetadataPreview = useMemo(() => {
    try {
      const parsed = JSON.parse(formMetadataText) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // ignore invalid live draft
    }
    return {};
  }, [formMetadataText]);

  const applyMetadataHint = (key: string, value: string) => {
    const next = { ...parsedMetadataPreview, [key]: value };
    setFormMetadataText(JSON.stringify(next, null, 2));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? `Edit · ${editingItem.slug}` : 'Add Master Item'}
      size="lg"
      footer={
        <div className="flex justify-end" style={{ gap: 'var(--token-primitive-spacing-2)' }}>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" isLoading={isSaving} onClick={onSave}>
            {editingItem ? 'Save Changes' : 'Create Item'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {formError ? (
          <Typography variant="caption" color="danger">
            {formError}
          </Typography>
        ) : null}

        {detailLoading ? <Skeleton height={40} /> : null}

        <div className="space-y-1">
          <label className="block font-semibold" style={TOKEN_LABEL_STYLE}>
            Master Category *
          </label>
          <select
            disabled={Boolean(editingItem)}
            value={formCategoryId}
            onChange={(e) => setFormCategoryId(e.target.value)}
            className="w-full border px-3"
            style={TOKEN_SELECT_STYLE}
          >
            <option value="">Select category…</option>
            {categories.map((c) => (
              <option key={c.id || c.slug} value={c.id || ''}>
                {c.name} ({c.slug})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Slug *"
            disabled={Boolean(editingItem)}
            placeholder="wifi_high_speed"
            value={formSlug}
            onChangeText={(v) => setFormSlug(v.toLowerCase())}
          />
          <Input
            label="Display Name *"
            placeholder="High-Speed Wi-Fi"
            value={formName}
            onChangeText={setFormName}
          />
        </div>

        <Input label="Description" value={formDesc} onChangeText={setFormDesc} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input label="Icon Name" placeholder="wifi" value={formIcon} onChangeText={setFormIcon} />
          <Input
            label="Sort Order"
            type="number"
            min="0"
            value={formSortOrder}
            onChangeText={setFormSortOrder}
          />
          {!editingItem ? (
            <div className="flex items-end">
              <Button
                type="button"
                size="sm"
                fullWidth
                variant={formActive ? 'primary' : 'outline'}
                onClick={() => setFormActive((v) => !v)}
              >
                {formActive ? 'Active' : 'Inactive'}
              </Button>
            </div>
          ) : null}
        </div>

        {activeMetadataHints.length > 0 ? (
          <div className="space-y-2 border p-3" style={TOKEN_SUBTLE_PANEL_STYLE}>
            <Typography variant="caption" weight="semibold" color="textSecondary">
              Metadata Helper
            </Typography>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {activeMetadataHints.map((hint) => (
                <Input
                  key={hint.key}
                  label={hint.label}
                  placeholder={hint.placeholder}
                  value={String(parsedMetadataPreview[hint.key] ?? '')}
                  onChangeText={(v) => applyMetadataHint(hint.key, v)}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="space-y-1">
          <label className="block font-semibold" style={TOKEN_LABEL_STYLE}>
            Metadata JSON
          </label>
          <textarea
            rows={3}
            value={formMetadataText}
            onChange={(e) => setFormMetadataText(e.target.value)}
            className="w-full border px-3 py-2 font-mono text-xs"
            style={TOKEN_TEXTAREA_STYLE}
          />
        </div>
      </div>
    </Modal>
  );
}

export function buildCsvPreviewRows(
  csvRawText: string,
  categories: MasterCategory[],
  csvDefaultCategoryId: string,
): CsvPreviewRow[] {
  if (!csvRawText.trim()) return [];
  const { rows } = parseCsvText(csvRawText);
  const catBySlug: Record<string, string> = {};
  categories.forEach((c) => {
    if (c.slug && c.id) catBySlug[c.slug.toLowerCase()] = c.id;
  });

  return rows.map((row, idx) => {
    const catSlug = (row.categorySlug || row.category || '').trim().toLowerCase();
    const masterCategoryId =
      row.masterCategoryId?.trim() || (catSlug ? catBySlug[catSlug] : '') || csvDefaultCategoryId;
    let metadata: Record<string, unknown> | undefined;
    if (row.metadata && row.metadata.trim()) {
      try {
        const parsedMeta = JSON.parse(row.metadata) as unknown;
        if (parsedMeta && typeof parsedMeta === 'object' && !Array.isArray(parsedMeta)) {
          metadata = parsedMeta as Record<string, unknown>;
        }
      } catch {
        return {
          rowIndex: idx + 1,
          valid: false,
          error: 'Invalid JSON in metadata column',
          rawRow: row,
        };
      }
    }

    const candidate = {
      masterCategoryId,
      slug: (row.slug || '').trim().toLowerCase(),
      name: (row.name || '').trim(),
      description: row.description?.trim() || undefined,
      icon: row.icon?.trim() || undefined,
      sortOrder: Number.parseInt(row.sortOrder || '0', 10) || 0,
      isActive: row.isActive?.toLowerCase() !== 'false',
    };

    const res = masterItemFormSchema.safeParse(candidate);
    if (!res.success) {
      return {
        rowIndex: idx + 1,
        valid: false,
        error: res.error.issues[0]?.message || 'Invalid row',
        rawRow: row,
      };
    }
    return {
      rowIndex: idx + 1,
      valid: true,
      rawRow: row,
      payload: { ...res.data, metadata },
    };
  });
}

export function MasterCsvImportModal({
  isOpen,
  onClose,
  categories,
  csvDefaultCategoryId,
  setCsvDefaultCategoryId,
  csvRawText,
  setCsvRawText,
  csvPreviewRows,
  csvImporting,
  importSummary,
  onRunImport,
}: {
  isOpen: boolean;
  onClose: () => void;
  categories: MasterCategory[];
  csvDefaultCategoryId: string;
  setCsvDefaultCategoryId: (v: string) => void;
  csvRawText: string;
  setCsvRawText: (v: string) => void;
  csvPreviewRows: CsvPreviewRow[];
  csvImporting: boolean;
  importSummary?: CsvImportSummary | null;
  onRunImport: () => void;
}) {
  const validCount = csvPreviewRows.filter((r) => r.valid).length;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvRawText(await file.text());
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Import Master Items (CSV)"
      size="xl"
      footer={
        <div className="flex justify-end" style={{ gap: 'var(--token-primitive-spacing-2)' }}>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={csvImporting}
            disabled={validCount === 0}
            onClick={onRunImport}
          >
            Import {validCount} Valid
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="block font-semibold" style={TOKEN_LABEL_STYLE}>
              Default Category
            </label>
            <select
              value={csvDefaultCategoryId}
              onChange={(e) => setCsvDefaultCategoryId(e.target.value)}
              className="w-full border px-3"
              style={TOKEN_SELECT_STYLE}
            >
              {categories.map((c) => (
                <option key={c.id || c.slug} value={c.id || ''}>
                  {c.name} ({c.slug})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block font-semibold" style={TOKEN_LABEL_STYLE}>
              Upload .csv File
            </label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleFileUpload(e)}
              className="block w-full text-xs"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="block font-semibold" style={TOKEN_LABEL_STYLE}>
            CSV Rows (slug, name, categorySlug, description, icon, sortOrder, isActive, metadata)
          </label>
          <textarea
            rows={5}
            placeholder="slug,name,description,sortOrder,isActive"
            value={csvRawText}
            onChange={(e) => setCsvRawText(e.target.value)}
            className="w-full border px-3 py-2 font-mono text-xs"
            style={TOKEN_TEXTAREA_STYLE}
          />
        </div>

        {importSummary ? (
          <div
            role="status"
            aria-live="polite"
            className="space-y-2 border p-3 text-xs"
            style={{
              ...TOKEN_SUBTLE_PANEL_STYLE,
              borderColor:
                importSummary.failed > 0 || importSummary.skipped > 0
                  ? 'var(--token-semantic-colors-feedback-error-border)'
                  : 'var(--token-semantic-colors-border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success" size="sm">
                Created: {importSummary.created}
              </Badge>
              <Badge variant={importSummary.failed > 0 ? 'danger' : 'neutral'} size="sm">
                Failed: {importSummary.failed}
              </Badge>
              <Badge variant={importSummary.skipped > 0 ? 'warning' : 'neutral'} size="sm">
                Skipped (unprocessed): {importSummary.skipped}
              </Badge>
              <Badge variant={importSummary.invalid > 0 ? 'warning' : 'neutral'} size="sm">
                Invalid: {importSummary.invalid}
              </Badge>
            </div>
            {importSummary.stoppedReason ? (
              <p style={{ color: 'var(--token-semantic-colors-feedback-error-text)' }}>
                Import stopped early: {importSummary.stoppedReason}. Created rows were removed from the editor below so you can safely retry the remaining rows.
              </p>
            ) : null}
            {importSummary.failedDetails.length > 0 ? (
              <ul className="space-y-1">
                {importSummary.failedDetails.map((detail) => (
                  <li
                    key={`${detail.rowIndex}-${detail.label}`}
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    Row {detail.rowIndex} ({detail.label}): {detail.reason}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {csvPreviewRows.length > 0 ? (
          <div
            className="max-h-48 space-y-1 overflow-y-auto border p-2.5 app-scroll-region"
            style={TOKEN_SUBTLE_PANEL_STYLE}
          >
            {csvPreviewRows.map((row) => (
              <div key={row.rowIndex} className="flex items-center justify-between gap-2 text-xs">
                <span
                  className="truncate"
                  style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                >
                  Row {row.rowIndex}:{' '}
                  {row.valid ? `${row.payload?.name} (${row.payload?.slug})` : row.error}
                </span>
                <Badge variant={row.valid ? 'success' : 'danger'} size="sm">
                  {row.valid ? 'VALID' : 'ERROR'}
                </Badge>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export function MasterAuditModal({
  isOpen,
  onClose,
  logs,
  isLoading,
}: {
  isOpen: boolean;
  onClose: () => void;
  logs?: AuditLog[];
  isLoading: boolean;
}) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Master Audit Log" size="lg">
      {isLoading ? (
        <Skeleton height={160} />
      ) : !logs || logs.length === 0 ? (
        <EmptyState
          compact
          icon="clock"
          title="No Audit Records"
          description="Administrative changes to master lists appear here."
        />
      ) : (
        <div className="max-h-96 overflow-y-auto app-scroll-region">
          {logs.map((log, index) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              style={
                index > 0
                  ? { borderTop: '1px solid var(--token-semantic-colors-border-subtle)' }
                  : undefined
              }
            >
              <div className="min-w-0">
                <p
                  className="truncate font-semibold"
                  style={{
                    fontSize: 'var(--token-semantic-typography-caption-size)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  {log.action} · {log.entityType}
                </p>
                <p
                  className="truncate"
                  style={{
                    fontSize: 'var(--token-semantic-typography-overline-size)',
                    color: 'var(--token-semantic-colors-text-secondary)',
                  }}
                >
                  {log.adminEmail || log.adminId} · {log.entityId}
                </p>
              </div>
              <span
                className="tabular-nums"
                style={{
                  fontSize: 'var(--token-semantic-typography-overline-size)',
                  color: 'var(--token-semantic-colors-text-tertiary)',
                }}
              >
                {formatDate(log.createdAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

export function ColumnToggleButton({
  visible,
  onToggle,
}: {
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={visible ? 'primary' : 'outline'}
      onClick={onToggle}
      leftIcon={<AppIcon name="sliders" size={14} />}
    >
      Columns
    </Button>
  );
}// 'use client';

// import React, { useMemo } from 'react';
// import { formatDate } from '@/lib/formatters';
// import type { AuditLog, MasterCategory, MasterItem } from '@/types/local.types';
// import { AppIcon } from '@/design-system/components/AppIcon';
// import { Badge } from '@/design-system/components/Badge';
// import { Button } from '@/design-system/components/Button';
// import { EmptyState, Skeleton } from '@/design-system/components/Feedback';
// import { Input } from '@/design-system/components/Input';
// import { Modal } from '@/design-system/components/Modal';
// import { Typography } from '@/design-system/components/Typography';
// import { parseCsvText } from '@/lib/exportUtils';
// import { CATEGORY_METADATA_HINTS, masterItemFormSchema } from './masterEntities.config';

// export interface CsvPreviewRow {
//   rowIndex: number;
//   valid: boolean;
//   error?: string;
//   payload?: {
//     masterCategoryId: string;
//     slug: string;
//     name: string;
//     description?: string;
//     icon?: string;
//     sortOrder: number;
//     isActive: boolean;
//     metadata?: Record<string, unknown>;
//   };
// }

// export function MasterItemFormModal({
//   isOpen,
//   onClose,
//   editingItem,
//   categories,
//   categorySlugById,
//   selectedCategorySlug,
//   formCategoryId,
//   setFormCategoryId,
//   formSlug,
//   setFormSlug,
//   formName,
//   setFormName,
//   formDesc,
//   setFormDesc,
//   formIcon,
//   setFormIcon,
//   formSortOrder,
//   setFormSortOrder,
//   formActive,
//   setFormActive,
//   formMetadataText,
//   setFormMetadataText,
//   formError,
//   detailLoading,
//   isSaving,
//   onSave,
// }: {
//   isOpen: boolean;
//   onClose: () => void;
//   editingItem: MasterItem | null;
//   categories: MasterCategory[];
//   categorySlugById: Record<string, string>;
//   selectedCategorySlug: string;
//   formCategoryId: string;
//   setFormCategoryId: (v: string) => void;
//   formSlug: string;
//   setFormSlug: (v: string) => void;
//   formName: string;
//   setFormName: (v: string) => void;
//   formDesc: string;
//   setFormDesc: (v: string) => void;
//   formIcon: string;
//   setFormIcon: (v: string) => void;
//   formSortOrder: string;
//   setFormSortOrder: (v: string) => void;
//   formActive: boolean;
//   setFormActive: (fn: (v: boolean) => boolean) => void;
//   formMetadataText: string;
//   setFormMetadataText: (v: string) => void;
//   formError: string | null;
//   detailLoading: boolean;
//   isSaving: boolean;
//   onSave: () => void;
// }) {
//   const activeMetadataHints = useMemo(() => {
//     const catSlug =
//       categorySlugById[formCategoryId] ||
//       (selectedCategorySlug !== 'all' ? selectedCategorySlug : '');
//     return CATEGORY_METADATA_HINTS[catSlug] || [];
//   }, [categorySlugById, formCategoryId, selectedCategorySlug]);

//   const parsedMetadataPreview = useMemo(() => {
//     try {
//       const parsed = JSON.parse(formMetadataText) as unknown;
//       if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
//         return parsed as Record<string, unknown>;
//       }
//     } catch {
//       // ignore invalid live draft
//     }
//     return {};
//   }, [formMetadataText]);

//   const applyMetadataHint = (key: string, value: string) => {
//     const next = { ...parsedMetadataPreview, [key]: value };
//     setFormMetadataText(JSON.stringify(next, null, 2));
//   };

//   return (
//     <Modal
//       isOpen={isOpen}
//       onClose={onClose}
//       title={editingItem ? `Edit · ${editingItem.slug}` : 'Add Master Item'}
//       size="lg"
//       footer={
//         <div className="flex justify-end" style={{ gap: 'var(--token-primitive-spacing-2)' }}>
//           <Button variant="outline" size="sm" onClick={onClose}>
//             Cancel
//           </Button>
//           <Button variant="primary" size="sm" isLoading={isSaving} onClick={onSave}>
//             {editingItem ? 'Save Changes' : 'Create Item'}
//           </Button>
//         </div>
//       }
//     >
//       <div className="space-y-3">
//         {formError ? (
//           <Typography variant="caption" color="danger">
//             {formError}
//           </Typography>
//         ) : null}

//         {detailLoading ? <Skeleton height={40} /> : null}

//         <div className="space-y-1">
//           <label
//             className="block font-semibold"
//             style={{
//               fontSize: 'var(--token-semantic-typography-caption-size)',
//               color: 'var(--token-semantic-colors-text-secondary)',
//             }}
//           >
//             Master Category *
//           </label>
//           <select
//             disabled={Boolean(editingItem)}
//             value={formCategoryId}
//             onChange={(e) => setFormCategoryId(e.target.value)}
//             className="w-full rounded-lg border px-3"
//             style={{
//               minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//               fontSize: 'var(--token-semantic-typography-body-size)',
//               borderColor: 'var(--token-component-colors-input-border)',
//               backgroundColor: 'var(--token-component-colors-input-background)',
//               color: 'var(--token-component-colors-input-text)',
//             }}
//           >
//             <option value="">Select category…</option>
//             {categories.map((c) => (
//               <option key={c.id || c.slug} value={c.id || ''}>
//                 {c.name} ({c.slug})
//               </option>
//             ))}
//           </select>
//         </div>

//         <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//           <Input
//             label="Slug *"
//             disabled={Boolean(editingItem)}
//             placeholder="wifi_high_speed"
//             value={formSlug}
//             onChangeText={(v) => setFormSlug(v.toLowerCase())}
//           />
//           <Input
//             label="Display Name *"
//             placeholder="High-Speed Wi-Fi"
//             value={formName}
//             onChangeText={setFormName}
//           />
//         </div>

//         <Input label="Description" value={formDesc} onChangeText={setFormDesc} />

//         <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
//           <Input label="Icon Name" placeholder="wifi" value={formIcon} onChangeText={setFormIcon} />
//           <Input
//             label="Sort Order"
//             type="number"
//             min="0"
//             value={formSortOrder}
//             onChangeText={setFormSortOrder}
//           />
//           {!editingItem ? (
//             <div className="flex items-end">
//               <Button
//                 type="button"
//                 size="sm"
//                 fullWidth
//                 variant={formActive ? 'primary' : 'outline'}
//                 onClick={() => setFormActive((v) => !v)}
//               >
//                 {formActive ? 'Active' : 'Inactive'}
//               </Button>
//             </div>
//           ) : null}
//         </div>

//         {activeMetadataHints.length > 0 ? (
//           <div
//             className="space-y-2 rounded-lg border p-3"
//             style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
//           >
//             <Typography variant="caption" weight="semibold" color="textSecondary">
//               Metadata Helper
//             </Typography>
//             <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
//               {activeMetadataHints.map((hint) => (
//                 <Input
//                   key={hint.key}
//                   label={hint.label}
//                   placeholder={hint.placeholder}
//                   value={String(parsedMetadataPreview[hint.key] ?? '')}
//                   onChangeText={(v) => applyMetadataHint(hint.key, v)}
//                 />
//               ))}
//             </div>
//           </div>
//         ) : null}

//         <div className="space-y-1">
//           <label
//             className="block font-semibold"
//             style={{
//               fontSize: 'var(--token-semantic-typography-caption-size)',
//               color: 'var(--token-semantic-colors-text-secondary)',
//             }}
//           >
//             Metadata JSON
//           </label>
//           <textarea
//             rows={3}
//             value={formMetadataText}
//             onChange={(e) => setFormMetadataText(e.target.value)}
//             className="w-full rounded-lg border px-3 py-2 font-mono text-xs"
//             style={{
//               borderColor: 'var(--token-component-colors-input-border)',
//               backgroundColor: 'var(--token-component-colors-input-background)',
//               color: 'var(--token-component-colors-input-text)',
//             }}
//           />
//         </div>
//       </div>
//     </Modal>
//   );
// }

// export function buildCsvPreviewRows(
//   csvRawText: string,
//   categories: MasterCategory[],
//   csvDefaultCategoryId: string,
// ): CsvPreviewRow[] {
//   if (!csvRawText.trim()) return [];
//   const { rows } = parseCsvText(csvRawText);
//   const catBySlug: Record<string, string> = {};
//   categories.forEach((c) => {
//     if (c.slug && c.id) catBySlug[c.slug.toLowerCase()] = c.id;
//   });

//   return rows.map((row, idx) => {
//     const catSlug = (row.categorySlug || row.category || '').trim().toLowerCase();
//     const masterCategoryId =
//       row.masterCategoryId?.trim() || (catSlug ? catBySlug[catSlug] : '') || csvDefaultCategoryId;
//     let metadata: Record<string, unknown> | undefined;
//     if (row.metadata && row.metadata.trim()) {
//       try {
//         const parsedMeta = JSON.parse(row.metadata) as unknown;
//         if (parsedMeta && typeof parsedMeta === 'object' && !Array.isArray(parsedMeta)) {
//           metadata = parsedMeta as Record<string, unknown>;
//         }
//       } catch {
//         return { rowIndex: idx + 1, valid: false, error: 'Invalid JSON in metadata column' };
//       }
//     }

//     const candidate = {
//       masterCategoryId,
//       slug: (row.slug || '').trim().toLowerCase(),
//       name: (row.name || '').trim(),
//       description: row.description?.trim() || undefined,
//       icon: row.icon?.trim() || undefined,
//       sortOrder: Number.parseInt(row.sortOrder || '0', 10) || 0,
//       isActive: row.isActive?.toLowerCase() !== 'false',
//     };

//     const res = masterItemFormSchema.safeParse(candidate);
//     if (!res.success) {
//       return {
//         rowIndex: idx + 1,
//         valid: false,
//         error: res.error.issues[0]?.message || 'Invalid row',
//       };
//     }
//     return {
//       rowIndex: idx + 1,
//       valid: true,
//       payload: { ...res.data, metadata },
//     };
//   });
// }

// export function MasterCsvImportModal({
//   isOpen,
//   onClose,
//   categories,
//   csvDefaultCategoryId,
//   setCsvDefaultCategoryId,
//   csvRawText,
//   setCsvRawText,
//   csvPreviewRows,
//   csvImporting,
//   onRunImport,
// }: {
//   isOpen: boolean;
//   onClose: () => void;
//   categories: MasterCategory[];
//   csvDefaultCategoryId: string;
//   setCsvDefaultCategoryId: (v: string) => void;
//   csvRawText: string;
//   setCsvRawText: (v: string) => void;
//   csvPreviewRows: CsvPreviewRow[];
//   csvImporting: boolean;
//   onRunImport: () => void;
// }) {
//   const validCount = csvPreviewRows.filter((r) => r.valid).length;

//   const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     setCsvRawText(await file.text());
//   };

//   return (
//     <Modal
//       isOpen={isOpen}
//       onClose={onClose}
//       title="Import Master Items (CSV)"
//       size="xl"
//       footer={
//         <div className="flex justify-end" style={{ gap: 'var(--token-primitive-spacing-2)' }}>
//           <Button variant="outline" size="sm" onClick={onClose}>
//             Cancel
//           </Button>
//           <Button
//             variant="primary"
//             size="sm"
//             isLoading={csvImporting}
//             disabled={validCount === 0}
//             onClick={onRunImport}
//           >
//             Import {validCount} Valid
//           </Button>
//         </div>
//       }
//     >
//       <div className="space-y-3">
//         <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
//           <div className="space-y-1">
//             <label
//               className="block font-semibold"
//               style={{
//                 fontSize: 'var(--token-semantic-typography-caption-size)',
//                 color: 'var(--token-semantic-colors-text-secondary)',
//               }}
//             >
//               Default Category
//             </label>
//             <select
//               value={csvDefaultCategoryId}
//               onChange={(e) => setCsvDefaultCategoryId(e.target.value)}
//               className="w-full rounded-lg border px-3"
//               style={{
//                 minHeight: 'var(--token-semantic-sizes-touch-target-min)',
//                 fontSize: 'var(--token-semantic-typography-body-size)',
//                 borderColor: 'var(--token-component-colors-input-border)',
//                 backgroundColor: 'var(--token-component-colors-input-background)',
//                 color: 'var(--token-component-colors-input-text)',
//               }}
//             >
//               {categories.map((c) => (
//                 <option key={c.id || c.slug} value={c.id || ''}>
//                   {c.name} ({c.slug})
//                 </option>
//               ))}
//             </select>
//           </div>
//           <div className="space-y-1">
//             <label
//               className="block font-semibold"
//               style={{
//                 fontSize: 'var(--token-semantic-typography-caption-size)',
//                 color: 'var(--token-semantic-colors-text-secondary)',
//               }}
//             >
//               Upload .csv File
//             </label>
//             <input
//               type="file"
//               accept=".csv,text/csv"
//               onChange={(e) => void handleFileUpload(e)}
//               className="block w-full text-xs"
//               style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
//             />
//           </div>
//         </div>

//         <div className="space-y-1">
//           <label
//             className="block font-semibold"
//             style={{
//               fontSize: 'var(--token-semantic-typography-caption-size)',
//               color: 'var(--token-semantic-colors-text-secondary)',
//             }}
//           >
//             CSV Rows (slug, name, categorySlug, description, icon, sortOrder, isActive, metadata)
//           </label>
//           <textarea
//             rows={5}
//             placeholder="slug,name,description,sortOrder,isActive"
//             value={csvRawText}
//             onChange={(e) => setCsvRawText(e.target.value)}
//             className="w-full rounded-lg border px-3 py-2 font-mono text-xs"
//             style={{
//               borderColor: 'var(--token-component-colors-input-border)',
//               backgroundColor: 'var(--token-component-colors-input-background)',
//               color: 'var(--token-component-colors-input-text)',
//             }}
//           />
//         </div>

//         {csvPreviewRows.length > 0 ? (
//           <div
//             className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2.5"
//             style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
//           >
//             {csvPreviewRows.map((row) => (
//               <div key={row.rowIndex} className="flex items-center justify-between gap-2 text-xs">
//                 <span className="truncate">
//                   Row {row.rowIndex}:{' '}
//                   {row.valid ? `${row.payload?.name} (${row.payload?.slug})` : row.error}
//                 </span>
//                 <Badge variant={row.valid ? 'success' : 'danger'} size="sm">
//                   {row.valid ? 'VALID' : 'ERROR'}
//                 </Badge>
//               </div>
//             ))}
//           </div>
//         ) : null}
//       </div>
//     </Modal>
//   );
// }

// export function MasterAuditModal({
//   isOpen,
//   onClose,
//   logs,
//   isLoading,
// }: {
//   isOpen: boolean;
//   onClose: () => void;
//   logs?: AuditLog[];
//   isLoading: boolean;
// }) {
//   return (
//     <Modal isOpen={isOpen} onClose={onClose} title="Master Audit Log" size="lg">
//       {isLoading ? (
//         <Skeleton height={160} />
//       ) : !logs || logs.length === 0 ? (
//         <EmptyState
//           compact
//           icon="clock"
//           title="No Audit Records"
//           description="Administrative changes to master lists appear here."
//         />
//       ) : (
//         <div
//           className="max-h-96 divide-y overflow-y-auto"
//           style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
//         >
//           {logs.map((log) => (
//             <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
//               <div className="min-w-0">
//                 <p
//                   className="truncate font-semibold"
//                   style={{
//                     fontSize: 'var(--token-semantic-typography-caption-size)',
//                     color: 'var(--token-semantic-colors-text-primary)',
//                   }}
//                 >
//                   {log.action} · {log.entityType}
//                 </p>
//                 <p
//                   className="truncate"
//                   style={{
//                     fontSize: 'var(--token-semantic-typography-overline-size)',
//                     color: 'var(--token-semantic-colors-text-secondary)',
//                   }}
//                 >
//                   {log.adminEmail || log.adminId} · {log.entityId}
//                 </p>
//               </div>
//               <span
//                 style={{
//                   fontSize: 'var(--token-semantic-typography-overline-size)',
//                   color: 'var(--token-semantic-colors-text-tertiary)',
//                 }}
//               >
//                 {formatDate(log.createdAt)}
//               </span>
//             </div>
//           ))}
//         </div>
//       )}
//     </Modal>
//   );
// }

// export function ColumnToggleButton({
//   visible,
//   onToggle,
// }: {
//   visible: boolean;
//   onToggle: () => void;
// }) {
//   return (
//     <Button
//       type="button"
//       size="sm"
//       variant={visible ? 'primary' : 'outline'}
//       onClick={onToggle}
//       leftIcon={<AppIcon name="sliders" size={14} />}
//     >
//       Columns
//     </Button>
//   );
// }
