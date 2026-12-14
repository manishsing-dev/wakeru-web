'use client';

import React, { useMemo, useState } from 'react';
import {
  useAddChecklistItem,
  useAddContact,
  useAddDocument,
  useAddPackingItem,
  useDeleteChecklistItem,
  useDeleteContact,
  useDeletePackingItem,
  useExpiringDocuments,
  useGetContacts,
  useInitializePackingList,
  useSetPrimaryContact,
  useToggleChecklistItem,
  useTogglePackingItem,
  useUpdateChecklistItem,
  useUpdateContact,
  useUrgentChecklist,
  useVerifyDocument,
} from '@/hooks/useTravelPlan';
import { formatShortDate } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import type {
  IChecklistItem,
  IContact,
  IDocumentDetail,
  IPackingCategory,
  IPackingItem,
  ITravelPlan,
} from '@/types/travelPlan.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';

function isPackingCategory(entry: IPackingCategory | IPackingItem): entry is IPackingCategory {
  return 'items' in entry && Array.isArray(entry.items);
}

const CONTACT_TYPES: Array<{
  value: NonNullable<IContact['type']>;
  label: string;
}> = [
  { value: 'emergency', label: 'Personal Emergency' },
  { value: 'hotel', label: 'Hotel / Host' },
  { value: 'insurance', label: 'Travel Insurance' },
  { value: 'embassy', label: 'Embassy / Consulate' },
  { value: 'localEmergency', label: 'Local Emergency' },
];

const DOCUMENT_TYPES: Array<{
  value: IDocumentDetail['type'];
  label: string;
}> = [
  { value: 'passport', label: 'Passport' },
  { value: 'visa', label: 'Visa' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'ticket', label: 'Ticket' },
  { value: 'reservation', label: 'Reservation' },
  { value: 'vaccination', label: 'Vaccination' },
  { value: 'other', label: 'Other' },
];

interface ChecklistPanelProps {
  tripId: string;
  checklist: IChecklistItem[];
  canEdit: boolean;
}

export function TravelPlanChecklistPanel({
  tripId,
  checklist,
  canEdit,
}: ChecklistPanelProps) {
  const { data: urgentItems = [] } = useUrgentChecklist(tripId);
  const addMutation = useAddChecklistItem(tripId);
  const toggleMutation = useToggleChecklistItem(tripId);
  const updateMutation = useUpdateChecklistItem(tripId);
  const deleteMutation = useDeleteChecklistItem(tripId);

  const [newItemText, setNewItemText] = useState('');
  const [newPriority, setNewPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [newCategory, setNewCategory] = useState<'before-trip' | 'during-trip' | 'after-trip'>(
    'before-trip',
  );
  const [editingItem, setEditingItem] = useState<IChecklistItem | null>(null);
  const [editDraft, setEditDraft] = useState({
    item: '',
    priority: 'medium' as 'low' | 'medium' | 'high',
    category: 'before-trip' as 'before-trip' | 'during-trip' | 'after-trip',
    dueDate: '',
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newItemText.trim();
    if (!trimmed) return;
    try {
      await addMutation.mutateAsync({
        item: trimmed,
        priority: newPriority,
        category: newCategory,
      });
      setNewItemText('');
      showToast.success('Checklist updated', 'Item added.');
    } catch (err) {
      showToast.fromError(err, 'Could not add checklist item');
    }
  };

  const openEditModal = (entry: IChecklistItem) => {
    setEditingItem(entry);
    setEditDraft({
      item: entry.item,
      priority: entry.priority || 'medium',
      category:
        entry.category === 'during-trip' || entry.category === 'after-trip'
          ? entry.category
          : 'before-trip',
      dueDate: entry.dueDate ? entry.dueDate.slice(0, 10) : '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const itemId = editingItem?._id || editingItem?.id;
    if (!itemId || !editDraft.item.trim()) return;
    try {
      await updateMutation.mutateAsync({
        itemId,
        data: {
          item: editDraft.item.trim(),
          priority: editDraft.priority,
          category: editDraft.category,
          ...(editDraft.dueDate ? { dueDate: editDraft.dueDate } : { dueDate: null }),
        },
      });
      setEditingItem(null);
      showToast.success('Checklist item updated');
    } catch (err) {
      showToast.fromError(err, 'Could not update checklist item');
    }
  };

  const handleDelete = (entry: IChecklistItem) => {
    const itemId = entry._id || entry.id;
    if (!itemId) return;
    showConfirmDialog({
      title: 'Delete checklist item',
      message: `Remove "${entry.item}" from the checklist?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        void deleteMutation
          .mutateAsync(itemId)
          .then(() => showToast.success('Item deleted'))
          .catch((err) => showToast.fromError(err, 'Could not delete item'));
      },
    });
  };

  const completedCount = checklist.filter((i) => i.checked).length;

  return (
    <GlassCard padding="lg" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Typography variant="subtitle" weight="bold" color="textPrimary">
            Trip checklist ({checklist.length})
          </Typography>
          <Typography variant="caption" color="textSecondary">
            {completedCount} of {checklist.length} completed
          </Typography>
        </div>
        {urgentItems.length > 0 ? (
          <Badge variant="danger" label={`${urgentItems.length} urgent`} />
        ) : null}
      </div>

      {urgentItems.length > 0 ? (
        <div
          className="rounded-xl border px-3 py-2 text-xs"
          style={{
            borderColor: 'var(--token-component-colors-badge-danger-border)',
            backgroundColor: 'var(--token-component-colors-badge-danger-background)',
            color: 'var(--token-component-colors-badge-danger-text)',
          }}
        >
          <strong>Urgent tasks:</strong>{' '}
          {urgentItems.map((u) => u.item).join(', ')}
        </div>
      ) : null}

      {canEdit ? (
        <form onSubmit={(e) => void handleAdd(e)} className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <Input
                placeholder="Add checklist item..."
                value={newItemText}
                onChangeText={setNewItemText}
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="shrink-0"
              loading={addMutation.isPending}
            >
              Add
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Priority"
              value={newPriority}
              onChange={(e) =>
                setNewPriority(e.target.value as 'low' | 'medium' | 'high')
              }
              className="rounded-lg border bg-transparent px-2.5 py-1 text-xs"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              <option value="low">Low priority</option>
              <option value="medium">Medium priority</option>
              <option value="high">High priority</option>
            </select>
            <select
              aria-label="Phase"
              value={newCategory}
              onChange={(e) =>
                setNewCategory(
                  e.target.value as 'before-trip' | 'during-trip' | 'after-trip',
                )
              }
              className="rounded-lg border bg-transparent px-2.5 py-1 text-xs"
              style={{
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-secondary)',
              }}
            >
              <option value="before-trip">Before trip</option>
              <option value="during-trip">During trip</option>
              <option value="after-trip">After trip</option>
            </select>
          </div>
        </form>
      ) : null}

      <div className="space-y-2">
        {checklist.length === 0 ? (
          <p
            className="rounded-xl border border-dashed px-3 py-4 text-center text-xs"
            style={{
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              color: 'var(--token-semantic-colors-text-tertiary)',
            }}
          >
            No checklist tasks yet.
          </p>
        ) : (
          checklist.map((entry, idx) => {
            const cid = entry._id || entry.id || '';
            return (
              <div
                key={cid || `${entry.item}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-xl border p-2.5"
                style={{ borderColor: 'var(--token-semantic-colors-border-default)' }}
              >
                <button
                  type="button"
                  disabled={!canEdit || !cid || toggleMutation.isPending}
                  onClick={() => cid && void toggleMutation.mutateAsync(cid)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left disabled:cursor-default"
                >
                  <AppIcon
                    name={entry.checked ? 'check-circle' : 'circle-dot'}
                    size={16}
                    color={
                      entry.checked
                        ? 'var(--token-semantic-colors-feedback-success)'
                        : 'var(--token-semantic-colors-text-tertiary)'
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate text-sm font-medium"
                      style={{
                        color: entry.checked
                          ? 'var(--token-semantic-colors-text-tertiary)'
                          : 'var(--token-semantic-colors-text-primary)',
                        textDecoration: entry.checked ? 'line-through' : undefined,
                      }}
                    >
                      {entry.item}
                    </span>
                    <span
                      className="block text-[11px]"
                      style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                    >
                      {[
                        entry.priority ? `${entry.priority} priority` : null,
                        entry.dueDate ? `Due ${formatShortDate(entry.dueDate)}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </button>
                {canEdit && cid ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Edit ${entry.item}`}
                      onClick={() => openEditModal(entry)}
                    >
                      <AppIcon name="pencil" size={13} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete ${entry.item}`}
                      loading={deleteMutation.isPending}
                      onClick={() => handleDelete(entry)}
                    >
                      <AppIcon name="trash-2" size={13} />
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <Modal
        isOpen={editingItem !== null}
        onClose={() => setEditingItem(null)}
        title="Edit checklist item"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditingItem(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="checklist-edit-form"
              variant="primary"
              size="sm"
              loading={updateMutation.isPending}
            >
              Save
            </Button>
          </>
        }
      >
        <form id="checklist-edit-form" onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3">
          <Input
            label="Task"
            value={editDraft.item}
            onChangeText={(val) => setEditDraft((p) => ({ ...p, item: val }))}
            required
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label
              className="flex flex-col gap-1.5 text-sm font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Priority
              <select
                value={editDraft.priority}
                onChange={(e) =>
                  setEditDraft((p) => ({
                    ...p,
                    priority: e.target.value as 'low' | 'medium' | 'high',
                  }))
                }
                className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <Input
              label="Due date (optional)"
              type="date"
              value={editDraft.dueDate}
              onChangeText={(val) => setEditDraft((p) => ({ ...p, dueDate: val }))}
            />
          </div>
        </form>
      </Modal>
    </GlassCard>
  );
}

interface PackingAndDocsProps {
  tripId: string;
  plan: ITravelPlan;
  canEdit: boolean;
}

export function TravelPlanPackingAndDocs({
  tripId,
  plan,
  canEdit,
}: PackingAndDocsProps) {
  const { data: expiringDocs = [] } = useExpiringDocuments(tripId);
  const initPackingMutation = useInitializePackingList(tripId);
  const addPackingMutation = useAddPackingItem(tripId);
  const togglePackingMutation = useTogglePackingItem(tripId);
  const deletePackingMutation = useDeletePackingItem(tripId);

  const addDocMutation = useAddDocument(tripId);
  const verifyDocMutation = useVerifyDocument(tripId);

  const [packingModalOpen, setPackingModalOpen] = useState(false);
  const [packCategory, setPackCategory] = useState('Essentials');
  const [packName, setPackName] = useState('');
  const [packQty, setPackQty] = useState('1');
  const [packPriority, setPackPriority] = useState<'essential' | 'recommended' | 'optional'>(
    'recommended',
  );

  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docDraft, setDocDraft] = useState({
    name: '',
    type: 'passport' as IDocumentDetail['type'],
    documentNumber: '',
    issueDate: '',
    expiryDate: '',
    issuingCountry: '',
    notes: '',
  });

  const packingCategories = useMemo<IPackingCategory[]>(() => {
    const raw = plan.packingList ?? [];
    if (raw.length === 0) return [];
    if (isPackingCategory(raw[0])) {
      return raw as IPackingCategory[];
    }
    return [{ category: 'Packing Items', items: raw as IPackingItem[] }];
  }, [plan.packingList]);

  const handleInitPacking = async () => {
    try {
      await initPackingMutation.mutateAsync();
      showToast.success('Starter packing list ready', 'Standard categories added.');
    } catch (err) {
      showToast.fromError(err, 'Could not initialize packing list');
    }
  };

  const handleAddPacking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packName.trim() || !packCategory.trim()) return;
    try {
      await addPackingMutation.mutateAsync({
        category: packCategory.trim(),
        name: packName.trim(),
        quantity: Math.max(1, Number.parseInt(packQty, 10) || 1),
        priority: packPriority,
      });
      setPackName('');
      setPackQty('1');
      setPackingModalOpen(false);
      showToast.success('Packing item added');
    } catch (err) {
      showToast.fromError(err, 'Could not add packing item');
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docDraft.name.trim()) return;
    try {
      await addDocMutation.mutateAsync({
        name: docDraft.name.trim(),
        type: docDraft.type,
        ...(docDraft.documentNumber.trim()
          ? { documentNumber: docDraft.documentNumber.trim() }
          : {}),
        ...(docDraft.issueDate ? { issueDate: docDraft.issueDate } : {}),
        ...(docDraft.expiryDate ? { expiryDate: docDraft.expiryDate } : {}),
        ...(docDraft.issuingCountry.trim()
          ? {
              issuingCountry: docDraft.issuingCountry
                .trim()
                .toUpperCase()
                .slice(0, 3),
            }
          : {}),
        ...(docDraft.notes.trim() ? { notes: docDraft.notes.trim() } : {}),
      });
      setDocDraft({
        name: '',
        type: 'passport',
        documentNumber: '',
        issueDate: '',
        expiryDate: '',
        issuingCountry: '',
        notes: '',
      });
      setDocModalOpen(false);
      showToast.success('Document added', 'Saved to trip documents.');
    } catch (err) {
      showToast.fromError(err, 'Could not add document');
    }
  };

  const docs = plan.documents ?? [];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Packing List */}
      <GlassCard padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Typography variant="subtitle" weight="bold" color="textPrimary">
              Packing list
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {plan.planningProgress?.packing ?? 0}% packed
            </Typography>
          </div>
          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              {packingCategories.length === 0 ? (
                <Button
                  variant="outline"
                  size="sm"
                  loading={initPackingMutation.isPending}
                  onClick={() => void handleInitPacking()}
                  leftIcon={<AppIcon name="sparkles" size={14} />}
                >
                  Starter list
                </Button>
              ) : null}
              <Button
                variant="primary"
                size="sm"
                onClick={() => setPackingModalOpen(true)}
                leftIcon={<AppIcon name="plus" size={14} />}
              >
                Add item
              </Button>
            </div>
          ) : null}
        </div>

        {packingCategories.length === 0 ? (
          <p
            className="rounded-xl border border-dashed px-4 py-6 text-center text-sm"
            style={{
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              color: 'var(--token-semantic-colors-text-tertiary)',
            }}
          >
            No packing categories yet. Generate a starter list or add an item.
          </p>
        ) : (
          <div className="space-y-3">
            {packingCategories.map((cat) => {
              const categoryId = cat._id || '';
              return (
                <div
                  key={categoryId || cat.category}
                  className="space-y-2 rounded-2xl border p-3"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="text-xs font-bold uppercase tracking-wider"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      {cat.category}
                    </span>
                    <Badge
                      variant="neutral"
                      size="sm"
                      label={`${cat.items.filter((i) => i.checked).length}/${cat.items.length}`}
                    />
                  </div>
                  <div className="space-y-1.5">
                    {cat.items.map((item, idx) => {
                      const itemId = item._id || item.id || '';
                      return (
                        <div
                          key={itemId || `${item.name}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5"
                          style={{
                            backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
                          }}
                        >
                          <button
                            type="button"
                            disabled={!canEdit || !categoryId || !itemId}
                            onClick={() =>
                              categoryId &&
                              itemId &&
                              void togglePackingMutation.mutateAsync({
                                categoryId,
                                itemId,
                              })
                            }
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-xs disabled:cursor-default"
                          >
                            <AppIcon
                              name={item.checked ? 'check-circle' : 'circle-dot'}
                              size={14}
                              color={
                                item.checked
                                  ? 'var(--token-semantic-colors-feedback-success)'
                                  : 'var(--token-semantic-colors-text-tertiary)'
                              }
                            />
                            <span
                              className="truncate font-medium"
                              style={{
                                color: item.checked
                                  ? 'var(--token-semantic-colors-text-tertiary)'
                                  : 'var(--token-semantic-colors-text-primary)',
                                textDecoration: item.checked ? 'line-through' : undefined,
                              }}
                            >
                              {item.name}
                              {item.quantity && item.quantity > 1
                                ? ` (×${item.quantity})`
                                : ''}
                            </span>
                          </button>
                          {canEdit && categoryId && itemId ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Remove ${item.name}`}
                              loading={deletePackingMutation.isPending}
                              onClick={() =>
                                void deletePackingMutation.mutateAsync({
                                  categoryId,
                                  itemId,
                                })
                              }
                            >
                              <AppIcon name="trash-2" size={12} />
                            </Button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Travel Documents */}
      <GlassCard padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Typography variant="subtitle" weight="bold" color="textPrimary">
              Documents ({docs.length})
            </Typography>
            <Typography variant="caption" color="textSecondary">
              Passports, visas, tickets &amp; verification
            </Typography>
          </div>
          {canEdit ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setDocModalOpen(true)}
              leftIcon={<AppIcon name="plus" size={14} />}
            >
              Add document
            </Button>
          ) : null}
        </div>

        {expiringDocs.length > 0 ? (
          <div
            className="rounded-xl border px-3 py-2 text-xs"
            style={{
              borderColor: 'var(--token-component-colors-badge-warning-border)',
              backgroundColor: 'var(--token-component-colors-badge-warning-background)',
              color: 'var(--token-component-colors-badge-warning-text)',
            }}
          >
            <strong>Expiring soon:</strong>{' '}
            {expiringDocs.map((d) => d.name).join(', ')}
          </div>
        ) : null}

        {docs.length === 0 ? (
          <p
            className="rounded-xl border border-dashed px-4 py-6 text-center text-sm"
            style={{
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              color: 'var(--token-semantic-colors-text-tertiary)',
            }}
          >
            No travel documents tracked yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {docs.map((doc, idx) => {
              const docNumber = doc.documentNumber || doc.number;
              return (
                <article
                  key={doc._id || `${doc.name}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3"
                  style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p
                        className="truncate text-sm font-bold"
                        style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                      >
                        {doc.name}
                      </p>
                      <Badge variant="neutral" size="sm" label={doc.type} />
                    </div>
                    <p
                      className="text-xs"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      {[
                        docNumber ? `#${docNumber}` : null,
                        doc.issuingCountry ? doc.issuingCountry : null,
                        doc.expiryDate ? `Exp ${formatShortDate(doc.expiryDate)}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'No metadata'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={doc.verified ? 'success' : 'warning'}
                      label={doc.verified ? 'Verified' : 'Unverified'}
                    />
                    {canEdit && doc._id && !doc.verified ? (
                      <Button
                        variant="outline"
                        size="sm"
                        loading={verifyDocMutation.isPending}
                        onClick={() =>
                          void verifyDocMutation
                            .mutateAsync(doc._id!)
                            .then(() => showToast.success('Document verified'))
                            .catch((err) =>
                              showToast.fromError(err, 'Could not verify document'),
                            )
                        }
                      >
                        Verify
                      </Button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Add Packing Item Modal */}
      <Modal
        isOpen={packingModalOpen}
        onClose={() => setPackingModalOpen(false)}
        title="Add packing item"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setPackingModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="plan-packing-form"
              variant="primary"
              size="sm"
              loading={addPackingMutation.isPending}
            >
              Add item
            </Button>
          </>
        }
      >
        <form id="plan-packing-form" onSubmit={(e) => void handleAddPacking(e)} className="space-y-3">
          <Input
            label="Category"
            placeholder="e.g. Clothing, Electronics, Essentials"
            value={packCategory}
            onChangeText={setPackCategory}
            required
          />
          <Input
            label="Item name"
            placeholder="e.g. Universal power adapter"
            value={packName}
            onChangeText={setPackName}
            required
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Quantity"
              type="number"
              min={1}
              value={packQty}
              onChangeText={setPackQty}
            />
            <label
              className="flex flex-col gap-1.5 text-sm font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Priority
              <select
                value={packPriority}
                onChange={(e) =>
                  setPackPriority(
                    e.target.value as 'essential' | 'recommended' | 'optional',
                  )
                }
                className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <option value="essential">Essential</option>
                <option value="recommended">Recommended</option>
                <option value="optional">Optional</option>
              </select>
            </label>
          </div>
        </form>
      </Modal>

      {/* Add Document Modal */}
      <Modal
        isOpen={docModalOpen}
        onClose={() => setDocModalOpen(false)}
        title="Add travel document"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDocModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="plan-doc-form"
              variant="primary"
              size="sm"
              loading={addDocMutation.isPending}
            >
              Save document
            </Button>
          </>
        }
      >
        <form id="plan-doc-form" onSubmit={(e) => void handleAddDocument(e)} className="space-y-3">
          <Input
            label="Document name"
            placeholder="e.g. Primary Passport"
            value={docDraft.name}
            onChangeText={(val) => setDocDraft((p) => ({ ...p, name: val }))}
            required
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label
              className="flex flex-col gap-1.5 text-sm font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Document type
              <select
                value={docDraft.type}
                onChange={(e) =>
                  setDocDraft((p) => ({
                    ...p,
                    type: e.target.value as IDocumentDetail['type'],
                  }))
                }
                className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {DOCUMENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Document number"
              value={docDraft.documentNumber}
              onChangeText={(val) =>
                setDocDraft((p) => ({ ...p, documentNumber: val }))
              }
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Issue date"
              type="date"
              value={docDraft.issueDate}
              onChangeText={(val) => setDocDraft((p) => ({ ...p, issueDate: val }))}
            />
            <Input
              label="Expiry date"
              type="date"
              value={docDraft.expiryDate}
              onChangeText={(val) => setDocDraft((p) => ({ ...p, expiryDate: val }))}
            />
            <Input
              label="Country (ISO-3)"
              maxLength={3}
              placeholder="IND"
              value={docDraft.issuingCountry}
              onChangeText={(val) =>
                setDocDraft((p) => ({
                  ...p,
                  issuingCountry: val.toUpperCase(),
                }))
              }
            />
          </div>
          <Input
            label="Notes"
            value={docDraft.notes}
            onChangeText={(val) => setDocDraft((p) => ({ ...p, notes: val }))}
          />
        </form>
      </Modal>
    </div>
  );
}

interface ContactsSectionProps {
  tripId: string;
  planContacts: IContact[];
  canEdit: boolean;
}

export function TravelPlanContactsPanel({
  tripId,
  planContacts,
  canEdit,
}: ContactsSectionProps) {
  const { data: fetchedContacts = [] } = useGetContacts(tripId);
  const addMutation = useAddContact(tripId);
  const updateMutation = useUpdateContact(tripId);
  const deleteMutation = useDeleteContact(tripId);
  const setPrimaryMutation = useSetPrimaryContact(tripId);

  const contacts = fetchedContacts.length > 0 ? fetchedContacts : planContacts;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    type: 'emergency' as NonNullable<IContact['type']>,
    name: '',
    phone: '',
    email: '',
    relation: '',
    provider: '',
    policyNo: '',
    address: '',
    notes: '',
  });

  const openModal = (contact?: IContact) => {
    setEditingId(contact?._id || contact?.id || null);
    setDraft({
      type: contact?.type ?? 'emergency',
      name: contact?.name ?? '',
      phone: contact?.phone ?? '',
      email: contact?.email ?? '',
      relation: contact?.relation ?? '',
      provider: contact?.provider ?? '',
      policyNo: contact?.policyNo ?? '',
      address: contact?.address ?? '',
      notes: contact?.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    const payload: Partial<IContact> = {
      type: draft.type,
      name: draft.name.trim(),
      phone: draft.phone.trim(),
      ...(draft.email.trim() ? { email: draft.email.trim() } : {}),
      ...(draft.relation.trim() ? { relation: draft.relation.trim() } : {}),
      ...(draft.provider.trim() ? { provider: draft.provider.trim() } : {}),
      ...(draft.policyNo.trim() ? { policyNo: draft.policyNo.trim() } : {}),
      ...(draft.address.trim() ? { address: draft.address.trim() } : {}),
      ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
    };

    try {
      if (editingId) {
        await updateMutation.mutateAsync({ contactId: editingId, data: payload });
        showToast.success('Contact updated');
      } else {
        await addMutation.mutateAsync(payload);
        showToast.success('Contact added');
      }
      setModalOpen(false);
    } catch (err) {
      showToast.fromError(err, 'Could not save contact');
    }
  };

  const handleDelete = (contactId: string, name: string) => {
    showConfirmDialog({
      title: 'Delete contact',
      message: `Remove ${name} from trip contacts?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        void deleteMutation
          .mutateAsync(contactId)
          .then(() => showToast.success('Contact removed'))
          .catch((err) => showToast.fromError(err, 'Could not delete contact'));
      },
    });
  };

  return (
    <GlassCard padding="md" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Typography variant="subtitle" weight="bold" color="textPrimary">
            Emergency &amp; important contacts ({contacts.length})
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Shared emergency contacts, hotels, embassies &amp; insurance
          </Typography>
        </div>
        {canEdit ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => openModal()}
            leftIcon={<AppIcon name="plus" size={14} />}
          >
            Add contact
          </Button>
        ) : null}
      </div>

      {contacts.length === 0 ? (
        <p
          className="rounded-xl border border-dashed px-4 py-6 text-center text-sm"
          style={{
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            color: 'var(--token-semantic-colors-text-tertiary)',
          }}
        >
          No important contacts saved yet.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {contacts.map((contact, idx) => {
            const cid = contact._id || contact.id || '';
            const cType = contact.type || 'emergency';
            return (
              <article
                key={cid || `${contact.name}-${idx}`}
                className="space-y-2 rounded-2xl border p-4"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'var(--token-semantic-colors-surface-background)',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <p
                        className="text-sm font-bold"
                        style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                      >
                        {contact.name}
                      </p>
                      {contact.isPrimary ? (
                        <Badge variant="gold" size="sm" label="Primary" />
                      ) : null}
                    </div>
                    <p
                      className="text-xs"
                      style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                    >
                      {[cType, contact.relation, contact.provider]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                {contact.phone ? (
                  <p
                    className="flex items-center gap-1.5 text-xs font-medium"
                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                  >
                    <AppIcon name="phone" size={13} />
                    {contact.phone}
                  </p>
                ) : null}
                {contact.email ? (
                  <p
                    className="text-xs"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    {contact.email}
                  </p>
                ) : null}
                {canEdit && cid ? (
                  <div className="flex flex-wrap gap-2 border-t pt-2" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                    {!contact.isPrimary ? (
                      <Button
                        variant="outline"
                        size="sm"
                        loading={setPrimaryMutation.isPending}
                        onClick={() =>
                          void setPrimaryMutation
                            .mutateAsync({ contactId: cid, type: cType })
                            .then(() => showToast.success('Set as primary contact'))
                            .catch((err) =>
                              showToast.fromError(err, 'Could not set primary'),
                            )
                        }
                        leftIcon={<AppIcon name="star" size={13} />}
                      >
                        Set primary
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openModal(contact)}
                      leftIcon={<AppIcon name="pencil" size={13} />}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={deleteMutation.isPending}
                      onClick={() => handleDelete(cid, contact.name)}
                      leftIcon={<AppIcon name="trash-2" size={13} />}
                    >
                      Delete
                    </Button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit contact' : 'Add contact'}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="plan-contact-form"
              variant="primary"
              size="sm"
              loading={addMutation.isPending || updateMutation.isPending}
            >
              Save contact
            </Button>
          </>
        }
      >
        <form id="plan-contact-form" onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label
              className="flex flex-col gap-1.5 text-sm font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Contact type
              <select
                value={draft.type}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    type: e.target.value as NonNullable<IContact['type']>,
                  }))
                }
                className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {CONTACT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Name"
              placeholder="e.g. Hotel Front Desk"
              value={draft.name}
              onChangeText={(val) => setDraft((p) => ({ ...p, name: val }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Phone"
              value={draft.phone}
              onChangeText={(val) => setDraft((p) => ({ ...p, phone: val }))}
            />
            <Input
              label="Email"
              type="email"
              value={draft.email}
              onChangeText={(val) => setDraft((p) => ({ ...p, email: val }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Relation / Role"
              value={draft.relation}
              onChangeText={(val) => setDraft((p) => ({ ...p, relation: val }))}
            />
            <Input
              label="Provider / Organization"
              value={draft.provider}
              onChangeText={(val) => setDraft((p) => ({ ...p, provider: val }))}
            />
          </div>
          <Input
            label="Address / Notes"
            value={draft.notes}
            onChangeText={(val) => setDraft((p) => ({ ...p, notes: val }))}
          />
        </form>
      </Modal>
    </GlassCard>
  );
}
