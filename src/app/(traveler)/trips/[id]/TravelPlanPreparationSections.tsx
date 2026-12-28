'use client';

import React, { useMemo, useState } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import {
  useAddChecklistItem,
  useAddContact,
  useAddDocument,
  useAddPackingItem,
  useAssignPackingItem,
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
  useVerifyDocument,
} from '@/hooks/useTravelPlan';
import { visiblePackingCategories, packingCounts, packingRowId, packingMutationReceipt, confirmsPackingAssignment } from '@/lib/plannerPackingScope';
import { getActiveQueryScope, getActiveQueryScopeRevision } from '@/lib/queryScope';
import { formatShortDate } from '@/lib/formatters';
import { showConfirmDialog } from '@/stores/dialog.store';
import { showToast } from '@/stores/toast.store';
import {
  cleanContactField,
  currentContactRows,
  getContactDirectionsHref,
  getContactMailHref,
  getContactTelHref,
  partitionTravelPlanContacts,
} from './travelPlanContactUtils';
import { ownsTravelDocument, visibleTravelDocuments } from './travelPlanDocumentPrivacy';
import type {
  IChecklistItem,
  IContact,
  IDocumentDetail,
  IPackingCategory,
  ITravelPlan,
} from '@/types/travelPlan.types';
import type { ITripMember } from '@/types/trip.types';
import { AppIcon } from '@/design-system/components/AppIcon';
import { Badge } from '@/design-system/components/Badge';
import { Button } from '@/design-system/components/Button';
import { GlassCard } from '@/design-system/components/GlassCard';
import { Input } from '@/design-system/components/Input';
import { Modal } from '@/design-system/components/Modal';
import { Typography } from '@/design-system/components/Typography';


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
  members?: ITripMember[];
  canEdit: boolean;
}

export function TravelPlanChecklistPanel({
  tripId,
  checklist,
  members = [],
  canEdit,
}: ChecklistPanelProps) {
  const [mountTimestamp] = useState(() => Date.now());
  const urgentItems = useMemo(() => {
    const threeDaysFromNow = mountTimestamp + 3 * 24 * 60 * 60 * 1000;
    return checklist.filter(
      (item) =>
        !item.checked &&
        item.priority === 'high' &&
        Boolean(item.dueDate) &&
        new Date(item.dueDate as string).getTime() <= threeDaysFromNow,
    );
  }, [checklist, mountTimestamp]);
  const addMutation = useAddChecklistItem(tripId);
  const toggleMutation = useToggleChecklistItem(tripId);
  const updateMutation = useUpdateChecklistItem(tripId);
  const deleteMutation = useDeleteChecklistItem(tripId);

  const [newItemText, setNewItemText] = useState('');
  const [newPriority, setNewPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [newCategory, setNewCategory] = useState<'before-trip' | 'during-trip' | 'after-trip'>(
    'before-trip',
  );
  const [newAssignedTo, setNewAssignedTo] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [editingItem, setEditingItem] = useState<IChecklistItem | null>(null);
  const [editDraft, setEditDraft] = useState({
    item: '',
    priority: 'medium' as 'low' | 'medium' | 'high',
    category: 'before-trip' as 'before-trip' | 'during-trip' | 'after-trip',
    assignedTo: '',
    dueDate: '',
  });

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive !== false),
    [members],
  );

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of activeMembers) {
      const id = m.userId || m.id || '';
      const name = m.displayName || m.name || 'Member';
      if (id) map.set(id, name);
    }
    return map;
  }, [activeMembers]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newItemText.trim();
    if (!trimmed) return;
    const assignedName = newAssignedTo ? memberNameById.get(newAssignedTo) : undefined;
    try {
      await addMutation.mutateAsync({
        item: trimmed,
        priority: newPriority,
        category: newCategory,
        ...(newAssignedTo ? { assignedTo: newAssignedTo, assignedToName: assignedName } : {}),
        ...(newDueDate ? { dueDate: newDueDate } : {}),
      });
      setNewItemText('');
      setNewAssignedTo('');
      setNewDueDate('');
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
      assignedTo: entry.assignedTo || '',
      dueDate: entry.dueDate ? entry.dueDate.slice(0, 10) : '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const itemId = editingItem?._id || editingItem?.id;
    if (!itemId || !editDraft.item.trim()) return;
    const assignedName = editDraft.assignedTo
      ? memberNameById.get(editDraft.assignedTo)
      : undefined;
    try {
      await updateMutation.mutateAsync({
        itemId,
        data: {
          item: editDraft.item.trim(),
          priority: editDraft.priority,
          category: editDraft.category,
          assignedTo: editDraft.assignedTo || null,
          assignedToName: assignedName || null,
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
    <GlassCard padding="md" className="space-y-3">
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
          <Badge variant="danger" size="sm" label={`${urgentItems.length} urgent`} />
        ) : null}
      </div>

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
          <details className="rounded-xl border px-3 py-2" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
            <summary
              className="cursor-pointer text-xs font-semibold select-none"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Optional details (assignee, due date, priority, phase)
            </summary>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[11px] font-semibold" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                Assigned to
                <select
                  aria-label="Assigned to"
                  value={newAssignedTo}
                  onChange={(e) => setNewAssignedTo(e.target.value)}
                  className="rounded-lg border bg-transparent px-2.5 py-1.5 text-xs"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  <option value="">Unassigned (Needs owner)</option>
                  {activeMembers.map((m) => (
                    <option key={m.userId || m.id} value={m.userId || m.id}>
                      {m.displayName || m.name || 'Member'}
                    </option>
                  ))}
                </select>
              </label>
              <Input
                label="Due date"
                type="date"
                value={newDueDate}
                onChangeText={setNewDueDate}
              />
              <label className="flex flex-col gap-1 text-[11px] font-semibold" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                Priority
                <select
                  aria-label="Priority"
                  value={newPriority}
                  onChange={(e) =>
                    setNewPriority(e.target.value as 'low' | 'medium' | 'high')
                  }
                  className="rounded-lg border bg-transparent px-2.5 py-1.5 text-xs"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  <option value="low">Low priority</option>
                  <option value="medium">Medium priority</option>
                  <option value="high">High priority</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] font-semibold" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                Trip phase
                <select
                  aria-label="Phase"
                  value={newCategory}
                  onChange={(e) =>
                    setNewCategory(
                      e.target.value as 'before-trip' | 'during-trip' | 'after-trip',
                    )
                  }
                  className="rounded-lg border bg-transparent px-2.5 py-1.5 text-xs"
                  style={{
                    borderColor: 'var(--token-semantic-colors-border-default)',
                    color: 'var(--token-semantic-colors-text-primary)',
                  }}
                >
                  <option value="before-trip">Before trip</option>
                  <option value="during-trip">During trip</option>
                  <option value="after-trip">After trip</option>
                </select>
              </label>
            </div>
          </details>
        </form>
      ) : null}

      <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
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
            const ownerName =
              entry.assignedToName ||
              (entry.assignedTo ? memberNameById.get(entry.assignedTo) : undefined);

            return (
              <div
                key={cid || `${entry.item}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-xl border p-2.5 backdrop-blur-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  backgroundColor: 'color-mix(in oklab, var(--token-semantic-colors-surface-background) 56%, transparent)',
                }}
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
                  <span className="min-w-0 flex-1 space-y-0.5">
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
                    <span className="flex flex-wrap items-center gap-1.5 text-[11px]" style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                      {ownerName ? (
                        <span className="font-medium" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
                          {ownerName}
                        </span>
                      ) : !entry.checked ? (
                        <span style={{ color: 'var(--token-semantic-colors-feedback-warning-text)' }}>
                          Needs owner
                        </span>
                      ) : null}
                      {entry.dueDate ? <span>· Due {formatShortDate(entry.dueDate)}</span> : null}
                      {entry.priority === 'high' ? <span>· High</span> : null}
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
              Assigned to
              <select
                value={editDraft.assignedTo}
                onChange={(e) => setEditDraft((p) => ({ ...p, assignedTo: e.target.value }))}
                className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <option value="">Unassigned</option>
                {activeMembers.map((m) => (
                  <option key={m.userId || m.id} value={m.userId || m.id}>
                    {m.displayName || m.name || 'Member'}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Due date (optional)"
              type="date"
              value={editDraft.dueDate}
              onChangeText={(val) => setEditDraft((p) => ({ ...p, dueDate: val }))}
            />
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
            <label
              className="flex flex-col gap-1.5 text-sm font-semibold"
              style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
            >
              Phase
              <select
                value={editDraft.category}
                onChange={(e) =>
                  setEditDraft((p) => ({
                    ...p,
                    category: e.target.value as 'before-trip' | 'during-trip' | 'after-trip',
                  }))
                }
                className="min-h-11 rounded-xl border bg-transparent px-3 text-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-default)',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                <option value="before-trip">Before trip</option>
                <option value="during-trip">During trip</option>
                <option value="after-trip">After trip</option>
              </select>
            </label>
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
  members?: ITripMember[];
}

export function TravelPlanPackingAndDocs({
  tripId,
  plan,
  canEdit,
  members = [],
}: PackingAndDocsProps) {
  const { user } = useAuth();
  const currentUserIds = useMemo(
    () =>
      new Set(
        [user?._id, user?.id, user?.firebaseUid]
          .filter((v): v is string => Boolean(v))
          .map(String),
      ),
    [user?._id, user?.id, user?.firebaseUid],
  );
  const account = getActiveQueryScope();
  const revision = getActiveQueryScopeRevision();
  const packingAuthorized = plan.tripId === tripId && currentUserIds.has(account.userId);
  const stillCurrent = () => packingAuthorized && getActiveQueryScopeRevision() === revision &&
    getActiveQueryScope().userId === account.userId && getActiveQueryScope().region === account.region;
  const activeMembers = (packingAuthorized ? members : []).filter(m => m.isActive === true && typeof m.userId === 'string' && m.userId.trim() === m.userId);
  const currentMember = activeMembers.find(m => currentUserIds.has(m.userId));
  const manager = currentMember?.role === 'owner' || currentMember?.role === 'admin';
  const assignmentOptions = manager ? activeMembers : currentMember ? [currentMember] : [];
  const expiringQuery = useExpiringDocuments(tripId);
  const expiringDocs = expiringQuery.isSuccess && !expiringQuery.isError && !expiringQuery.isPlaceholderData && !expiringQuery.isFetching
    ? visibleTravelDocuments(expiringQuery.data, currentUserIds) : [];
  const initPackingMutation = useInitializePackingList(tripId);
  const addPackingMutation = useAddPackingItem(tripId);
  const assignPackingMutation = useAssignPackingItem(tripId);
  const togglePackingMutation = useTogglePackingItem(tripId);
  const deletePackingMutation = useDeletePackingItem(tripId);

  const addDocMutation = useAddDocument(tripId);
  const verifyDocMutation = useVerifyDocument(tripId);

  const [packingScope, setPackingScope] = useState<'personal' | 'shared'>('personal');
  const [packScopeFilter, setPackScopeFilter] = useState<'personal' | 'shared'>('personal');
  const [packingModalOpen, setPackingModalOpen] = useState(false);
  const [packCategory, setPackCategory] = useState('Essentials');
  const [packName, setPackName] = useState('');
  const [packQty, setPackQty] = useState('1');
  const [packAssignee, setPackAssignee] = useState('');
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
    isPrivate: true,
  });

  const allPacking = useMemo<IPackingCategory[]>(() => packingAuthorized
    ? visiblePackingCategories(plan.packingList, currentUserIds) : [], [plan.packingList, packingAuthorized, currentUserIds]);
  const packingCategories = useMemo<IPackingCategory[]>(() => packingAuthorized
    ? visiblePackingCategories(allPacking, currentUserIds, packScopeFilter) : [], [allPacking, currentUserIds, packingAuthorized, packScopeFilter]);
  const counts = packingCounts(packingCategories);
  const personalCount = packingCounts(visiblePackingCategories(allPacking, currentUserIds, 'personal')).total;
  const allPackingCounts = packingCounts(allPacking);

  const handleInitPacking = async () => {
    if (!canEdit || !stillCurrent() || initPackingMutation.isPending) return;
    try {
      const result = await initPackingMutation.mutateAsync();
      if (!stillCurrent()) return;
      if (!packingMutationReceipt(result, tripId)) throw new Error('Starter list could not be confirmed.');
      showToast.success('Starter packing list ready', 'Standard personal categories added.');
    } catch (err) {
      showToast.fromError(err, 'Could not initialize packing list');
    }
  };

  const handleAddPacking = async (e: React.FormEvent) => {
    e.preventDefault();
    const quantity = Number(packQty);
    if (!canEdit || !stillCurrent() || !packName.trim() || !packCategory.trim() ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 9999 || addPackingMutation.isPending) return;
    if (packingScope === 'shared' && packAssignee && !assignmentOptions.some(m => m.userId === packAssignee)) return;
    try {
      const result = await addPackingMutation.mutateAsync({
        category: packCategory.trim(),
        name: packName.trim(),
        quantity,
        priority: packPriority,
        scope: packingScope,
        ...(packingScope === 'shared' && packAssignee ? { assignedTo: packAssignee } : {}),
      });
      if (!stillCurrent()) return;
      if (!packingMutationReceipt(result, tripId)) throw new Error('Packing item could not be confirmed.');
      setPackName('');
      setPackQty('1');
      setPackAssignee('');
      setPackScopeFilter(packingScope);
      setPackingModalOpen(false);
      showToast.success('Packing item added');
    } catch (err) {
      if (stillCurrent()) showToast.fromError(err, 'Could not add packing item');
    }
  };

  const handleAssignment = async (categoryId: string, itemId: string, assignedTo: string | null, expectedAssignedTo: string | null) => {
    if (!canEdit || !stillCurrent() || !categoryId || !itemId || assignPackingMutation.isPending ||
        (assignedTo && !assignmentOptions.some(m => m.userId === assignedTo))) return;
    try {
      const result = await assignPackingMutation.mutateAsync({ categoryId, itemId, assignedTo, expectedAssignedTo });
      if (!stillCurrent()) return;
      if (!confirmsPackingAssignment(result, tripId, categoryId, itemId, assignedTo)) throw new Error('Assignment could not be confirmed.');
      showToast.success('Assignment saved');
    } catch (err) {
      if (stillCurrent()) showToast.fromError(err, 'Could not assign shared gear. Refresh and try again.');
    }
  };

  const handlePackingAction = async (categoryId: string, itemId: string, action: 'toggle' | 'delete') => {
    if (!canEdit || !stillCurrent() || !categoryId || !itemId || togglePackingMutation.isPending || deletePackingMutation.isPending) return;
    try {
      const mutation = action === 'toggle' ? togglePackingMutation : deletePackingMutation;
      const result = await mutation.mutateAsync({ categoryId, itemId });
      if (stillCurrent() && !packingMutationReceipt(result, tripId)) throw new Error('Packing change could not be confirmed.');
    } catch (err) {
      if (stillCurrent()) showToast.fromError(err, 'Packing change unavailable. Refresh before retrying.');
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || plan.tripId !== tripId || !currentUserIds.size || !docDraft.name.trim()) return;
    try {
      await addDocMutation.mutateAsync({
        name: docDraft.name.trim(),
        type: docDraft.type,
        isPrivate: true,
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
        isPrivate: true,
      });
      setDocModalOpen(false);
      showToast.success('Document saved', 'Private documents never appear in the shared itinerary.');
    } catch (err) {
      showToast.fromError(err, 'Could not add document');
    }
  };

  const docs = plan.tripId === tripId ? visibleTravelDocuments(plan.documents, currentUserIds) : [];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Packing List (My Packing vs Shared Gear) */}
      <GlassCard padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <Typography variant="subtitle" weight="bold" color="textPrimary">
              Packing list
            </Typography>
            <div className="flex items-center gap-1.5">
              {(['personal', 'shared'] as const).map((scopeKey) => {
                const active = packScopeFilter === scopeKey;
                return (
                  <button
                    key={scopeKey}
                    type="button"
                    onClick={() => setPackScopeFilter(scopeKey)}
                    className="cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors"
                    style={{
                      borderColor: active
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'var(--token-semantic-colors-border-subtle)',
                      backgroundColor: active
                        ? 'var(--token-semantic-colors-interaction-primary-soft)'
                        : 'transparent',
                      color: active
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    {scopeKey === 'personal' ? 'My packing' : 'Shared gear'}
                  </button>
                );
              })}
            </div>
          </div>
          {canEdit && packingAuthorized ? (
            <div className="flex flex-wrap items-center gap-2">
              {packScopeFilter === 'personal' && personalCount === 0 ? (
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
                onClick={() => {
                  setPackingScope(packScopeFilter);
                  setPackAssignee('');
                  setPackingModalOpen(true);
                }}
                leftIcon={<AppIcon name="plus" size={14} />}
              >
                Add item
              </Button>
            </div>
          ) : null}
        </div>

        {packingAuthorized ? <p className="text-xs" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
          {counts.done}/{counts.total} packed in this list · {counts.essentialRemaining} essentials remaining · {allPackingCounts.percent}% readiness across my packing and shared gear
        </p> : null}
        {packingCategories.length === 0 ? (
          <p
            className="rounded-xl border border-dashed px-4 py-6 text-center text-sm"
            style={{
              borderColor: 'var(--token-semantic-colors-border-subtle)',
              color: 'var(--token-semantic-colors-text-tertiary)',
            }}
          >
            {!packingAuthorized ? 'Packing is unavailable for this account.' : packScopeFilter === 'shared'
              ? 'No shared group gear added yet (e.g. first-aid kit, charger hub).'
              : 'No personal packing items here yet. Generate a starter list or add an item.'}
          </p>
        ) : (
          <div className="max-h-[380px] space-y-3 overflow-y-auto pr-1">
            {packingCategories.map((cat) => {
              const categoryId = packingRowId(cat);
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
                      label={`${cat.items.filter((i) => i.checked === true).length}/${cat.items.length}`}
                    />
                  </div>
                  <div className="space-y-1.5">
                    {cat.items.map((item, idx) => {
                      const itemId = packingRowId(item);
                      const assignedTo = typeof item.assignedTo === 'string' ? item.assignedTo : null;
                      const assignee = activeMembers.find(m => m.userId === assignedTo);
                      const canAssign = item.scope === 'shared' && canEdit && packingAuthorized && categoryId && itemId &&
                        Boolean(currentMember && (manager || (!assignedTo || assignedTo === currentMember.userId)));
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
                            disabled={!canEdit || !packingAuthorized || !categoryId || !itemId || togglePackingMutation.isPending}
                            onClick={() => void handlePackingAction(categoryId, itemId, 'toggle')}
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
                          {item.scope === 'shared' ? (
                            <div className="min-w-0 shrink-0 text-[11px]">
                              <span>{assignedTo ? (assignee?.displayName || assignee?.name || 'Assigned traveler') : 'Unassigned'}</span>
                              {canAssign ? (
                                <details>
                                  <summary className="cursor-pointer">Assign gear</summary>
                                  <form onSubmit={e => {
                                    e.preventDefault();
                                    const value = String(new FormData(e.currentTarget).get('assignee') || '');
                                    void handleAssignment(categoryId, itemId, value || null, assignedTo);
                                  }}>
                                    <select aria-label={`Assign ${item.name} to`} name="assignee" defaultValue={assignedTo || ''} key={assignedTo || 'unassigned'} className="max-w-[130px] rounded border bg-transparent">
                                      <option value="">Unassigned</option>
                                      {assignmentOptions.map(m => <option key={m.userId} value={m.userId}>{m.displayName || m.name || (m.userId === currentMember?.userId ? 'Me' : 'Traveler')}</option>)}
                                      {assignedTo && !assignmentOptions.some(m => m.userId === assignedTo) ? <option value={assignedTo} disabled>Previous assignee</option> : null}
                                    </select>
                                    <button disabled={assignPackingMutation.isPending} type="submit" className="ml-1 underline">Save</button>
                                  </form>
                                </details>
                              ) : null}
                            </div>
                          ) : null}
                          {canEdit && packingAuthorized && categoryId && itemId ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Remove ${item.name}`}
                              loading={deletePackingMutation.isPending}
                              onClick={() => void handlePackingAction(categoryId, itemId, 'delete')}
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

      {/* Private Documents */}
      <GlassCard padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Typography variant="subtitle" weight="bold" color="textPrimary">
                Private documents ({docs.length})
              </Typography>
              <Badge variant="neutral" size="sm" label="Private by default" />
            </div>
            <Typography variant="caption" color="textSecondary">
              Passports, visas &amp; personal IDs stay private to you and never appear in the shared itinerary.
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
          <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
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
                    {canEdit && ownsTravelDocument(doc, currentUserIds) && doc._id && !doc.verified ? (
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
          <div className="grid grid-cols-2 gap-2">
            {(['personal', 'shared'] as const).map((sKey) => (
              <button
                key={sKey}
                type="button"
                onClick={() => { setPackingScope(sKey); setPackAssignee(''); }}
                className="cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold text-left"
                style={{
                  borderColor:
                    packingScope === sKey
                      ? 'var(--token-semantic-colors-interaction-primary-default)'
                      : 'var(--token-semantic-colors-border-default)',
                  backgroundColor:
                    packingScope === sKey
                      ? 'var(--token-semantic-colors-interaction-primary-soft)'
                      : 'transparent',
                  color: 'var(--token-semantic-colors-text-primary)',
                }}
              >
                {sKey === 'personal' ? 'My packing (private)' : 'Shared gear (group)'}
              </button>
            ))}
          </div>
          {packingScope === 'shared' && assignmentOptions.length > 0 ? (
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Assigned traveler (optional)
              <select aria-label="Assigned traveler" value={packAssignee} onChange={e => setPackAssignee(e.target.value)} className="rounded-xl border bg-transparent p-2">
                <option value="">Unassigned</option>
                {assignmentOptions.map(m => <option key={m.userId} value={m.userId}>{m.displayName || m.name || (m.userId === currentMember?.userId ? 'Me' : 'Traveler')}</option>)}
              </select>
            </label>
          ) : null}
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
              max={9999}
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
  canEdit: boolean;
}

export function TravelPlanContactsPanel({
  tripId,
  canEdit,
}: ContactsSectionProps) {
  const contactsQuery = useGetContacts(tripId);
  const addMutation = useAddContact(tripId);
  const updateMutation = useUpdateContact(tripId);
  const deleteMutation = useDeleteContact(tripId);
  const setPrimaryMutation = useSetPrimaryContact(tripId);

  const rawContacts = currentContactRows(contactsQuery);
  const contactsReady = contactsQuery.isSuccess && !contactsQuery.isError && !contactsQuery.isPlaceholderData && !contactsQuery.isFetching;
  const { savedContacts, suggestedContacts } = useMemo(
    () => partitionTravelPlanContacts(rawContacts),
    [rawContacts],
  );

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
    if (!canEdit || !contactsReady) return;
    setEditingId(contact?._id || contact?.id || null);
    setDraft({
      type: contact?.type ?? 'emergency',
      name: contact?.name ?? '',
      phone: cleanContactField(contact?.phone),
      email: cleanContactField(contact?.email),
      relation: cleanContactField(contact?.relation),
      provider: cleanContactField(contact?.provider),
      policyNo: cleanContactField(contact?.policyNo),
      address: cleanContactField(contact?.address),
      notes: cleanContactField(contact?.notes),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !contactsReady || !draft.name.trim()) return;
    const cleanedPhone = cleanContactField(draft.phone);
    const cleanedEmail = cleanContactField(draft.email);
    const cleanedAddress = cleanContactField(draft.address);
    if ((cleanedPhone && !getContactTelHref(cleanedPhone)) ||
        (cleanedEmail && !getContactMailHref(cleanedEmail)) ||
        (cleanedAddress && !getContactDirectionsHref(cleanedAddress))) {
      showToast.warning('Check contact details', 'Use a valid phone number, email or address.');
      return;
    }
    if (!cleanedPhone && !cleanedEmail && !cleanedAddress) {
      showToast.warning('Contact details required', 'Enter a phone number, email or address.');
      return;
    }
    if (editingId && !rawContacts.some(c => (c._id || c.id) === editingId)) return;
    const payload: Partial<IContact> = {
      type: draft.type,
      name: draft.name.trim(),
      phone: cleanedPhone,
      email: cleanedEmail,
      relation: cleanContactField(draft.relation),
      provider: cleanContactField(draft.provider),
      policyNo: cleanContactField(draft.policyNo),
      address: cleanedAddress,
      notes: cleanContactField(draft.notes),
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
    if (!canEdit || !contactsReady || !rawContacts.some(c => (c._id || c.id) === contactId)) return;
    const reviewedScope = getActiveQueryScope();
    showConfirmDialog({
      title: 'Delete contact',
      message: `Remove ${name} from trip contacts?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        const current = getActiveQueryScope();
        if (current.userId !== reviewedScope.userId || current.region !== reviewedScope.region) return;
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
            {savedContacts.length} saved {savedContacts.length === 1 ? 'contact' : 'contacts'}
          </Typography>
          <Typography variant="caption" color="textSecondary">
            Usable contacts with phone numbers or addresses get direct Call and Directions actions.
          </Typography>
        </div>
        {canEdit && contactsReady ? (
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

      {!contactsReady ? (
        <p role="status" className="px-4 py-5 text-center text-sm">
          {contactsQuery.isError ? 'Could not load current trip contacts. Please refresh.' : 'Loading current trip contacts…'}
        </p>
      ) : savedContacts.length === 0 ? (
        <p
          className="rounded-xl border border-dashed px-4 py-5 text-center text-xs"
          style={{
            borderColor: 'var(--token-semantic-colors-border-subtle)',
            color: 'var(--token-semantic-colors-text-tertiary)',
          }}
        >
          No contacts with phone numbers or addresses saved yet.
        </p>
      ) : (
        <div className="grid max-h-[380px] grid-cols-1 gap-3 overflow-y-auto pr-1 md:grid-cols-2">
          {savedContacts.map((contact, idx) => {
            const cid = contact._id || contact.id || '';
            const cType = contact.type || 'emergency';
            const cleanPhone = cleanContactField(contact.phone);
            const cleanEmail = cleanContactField(contact.email);
            const cleanAddress = cleanContactField(contact.address);
            const telHref = getContactTelHref(contact.phone);
            const mailHref = getContactMailHref(contact.email);
            const directionsHref = getContactDirectionsHref(contact.address);

            return (
              <article
                key={cid || `${contact.name}-${idx}`}
                className="space-y-2 rounded-2xl border p-3.5 backdrop-blur-sm"
                style={{
                  borderColor: 'var(--token-semantic-colors-border-subtle)',
                  backgroundColor: 'color-mix(in oklab, var(--token-semantic-colors-surface-background) 60%, transparent)',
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
                      {[cType, cleanContactField(contact.relation), cleanContactField(contact.provider)]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                {cleanPhone ? (
                  <p
                    className="flex items-center gap-1.5 text-xs font-medium"
                    style={{ color: 'var(--token-semantic-colors-text-primary)' }}
                  >
                    <AppIcon name="phone" size={13} />
                    {cleanPhone}
                  </p>
                ) : null}
                {cleanEmail ? (
                  <p
                    className="text-xs"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    {cleanEmail}
                  </p>
                ) : null}
                {cleanAddress ? (
                  <p
                    className="flex items-start gap-1.5 text-xs"
                    style={{ color: 'var(--token-semantic-colors-text-secondary)' }}
                  >
                    <AppIcon name="map-pin" size={12} className="mt-0.5 shrink-0" />
                    <span>{cleanAddress}</span>
                  </p>
                ) : null}
                {cleanContactField(contact.notes) ? (
                  <p
                    className="text-xs italic"
                    style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}
                  >
                    {cleanContactField(contact.notes)}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 border-t pt-2" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
                  {telHref ? (
                    <a
                      href={telHref}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold hover:bg-surface-muted"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-default)',
                        color: 'var(--token-semantic-colors-interaction-primary-default)',
                      }}
                    >
                      <AppIcon name="phone" size={12} />
                      Call
                    </a>
                  ) : null}
                  {mailHref ? (
                    <a
                      href={mailHref}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold hover:bg-surface-muted"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-default)',
                        color: 'var(--token-semantic-colors-text-primary)',
                      }}
                    >
                      <AppIcon name="mail" size={12} />
                      Email
                    </a>
                  ) : null}
                  {directionsHref ? (
                    <a
                      href={directionsHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold hover:bg-surface-muted"
                      style={{
                        borderColor: 'var(--token-semantic-colors-border-default)',
                        color: 'var(--token-semantic-colors-text-primary)',
                      }}
                    >
                      <AppIcon name="map-pin" size={12} />
                      Directions
                    </a>
                  ) : null}
                  {canEdit && cid ? (
                    <>
                      {!contact.isPrimary ? (
                        <Button
                          variant="ghost"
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
                        >
                          Set primary
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openModal(contact)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={deleteMutation.isPending}
                        onClick={() => handleDelete(cid, contact.name)}
                      >
                        Delete
                      </Button>
                    </>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {suggestedContacts.length > 0 ? (
        <details className="rounded-xl border p-3" style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}>
          <summary className="cursor-pointer text-xs font-semibold select-none" style={{ color: 'var(--token-semantic-colors-text-secondary)' }}>
            Suggested contacts ({suggestedContacts.length} incomplete templates)
          </summary>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {suggestedContacts.map((placeholder, idx) => (
              <div
                key={placeholder._id || `${placeholder.name}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                style={{ borderColor: 'var(--token-semantic-colors-border-subtle)' }}
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold" style={{ color: 'var(--token-semantic-colors-text-primary)' }}>
                    {placeholder.name}
                  </p>
                  <p style={{ color: 'var(--token-semantic-colors-text-tertiary)' }}>
                    {placeholder.type || 'contact'} · missing details
                  </p>
                </div>
                {canEdit ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openModal(placeholder)}
                  >
                    Add details
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </details>
      ) : null}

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
            label="Address"
            placeholder="e.g. MG Road, Panaji, Goa, India"
            value={draft.address}
            onChangeText={(val) => setDraft((p) => ({ ...p, address: val }))}
          />
          <Input
            label="Notes (optional)"
            placeholder="Check-in instructions, desk hours, or reminders"
            value={draft.notes}
            onChangeText={(val) => setDraft((p) => ({ ...p, notes: val }))}
          />
        </form>
      </Modal>
    </GlassCard>
  );
}
