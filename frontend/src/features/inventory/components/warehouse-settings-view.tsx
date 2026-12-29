'use client';

import { useState, type ChangeEvent, type FormEvent } from 'react';
import { CheckCircle2, Clock, FileText, Pencil, Plus, Upload, X } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Dropdown,
  Input,
  type DropdownOption,
} from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type {
  OperatorDocument,
  WarehouseRecord,
  WarehouseSection,
  WarehouseSettingsOverview,
} from '@/types/warehouse';
import {
  useCreateWarehouse,
  useSaveWarehouseSettings,
  useUploadWarehouseDocument,
} from '../api/hooks';
import { formatFullDate, formatTonnes, verificationLabel } from '../constants';
import { warehouseSettingsSchema } from '../schemas';

const MIN_COLD_TEMP = -25;
const MAX_COLD_TEMP = 20;

const COLD_TEMP_OPTIONS: DropdownOption[] = Array.from(
  { length: MAX_COLD_TEMP - MIN_COLD_TEMP + 1 },
  (_, index) => {
    const temp = MIN_COLD_TEMP + index;
    return { value: String(temp), label: `${temp} °C` };
  },
);

const WAREHOUSE_DOCUMENT_SLOTS = [
  { type: 'warehouse_registration', label: 'Warehouse Registration Certificate' },
  { type: 'cold_chain_certificate', label: 'Cold-Chain Compliance Permit' },
  { type: 'consumer_affairs_permit', label: 'Consumer Affairs Approval' },
  { type: 'business_license', label: 'Business License' },
] as const;

const DEFAULT_MIN_TEMP = '2';
const DEFAULT_MAX_TEMP = '8';

function parseColdTempRange(range?: string): { min: string; max: string } {
  if (!range) return { min: DEFAULT_MIN_TEMP, max: DEFAULT_MAX_TEMP };
  const matches = range.match(/-?\d+/g);
  if (matches && matches.length >= 2) {
    const minNum = Number(matches[0]);
    const maxNum = Number(matches[1]);
    if (
      Number.isInteger(minNum) &&
      Number.isInteger(maxNum) &&
      minNum >= MIN_COLD_TEMP &&
      minNum <= MAX_COLD_TEMP &&
      maxNum >= MIN_COLD_TEMP &&
      maxNum <= MAX_COLD_TEMP
    ) {
      return { min: String(minNum), max: String(maxNum) };
    }
  }
  return { min: DEFAULT_MIN_TEMP, max: DEFAULT_MAX_TEMP };
}

type WarehouseSettingsViewProps = {
  overview: WarehouseSettingsOverview | null;
  loading: boolean;
  selectedWarehouseId?: string;
  onSelectWarehouse?: (warehouseId: string) => void;
  onSaved: (next: WarehouseSettingsOverview) => void;
  onNavigate: (section: WarehouseSection) => void;
};

type WarehouseFormProps = {
  mode: 'initial' | 'additional' | 'edit';
  initialWarehouse?: WarehouseRecord | null;
  existingDocuments: OperatorDocument[];
  loading: boolean;
  onSaved: (next: WarehouseSettingsOverview) => void;
  onError: (msg: string) => void;
  onFeedback: (msg: string) => void;
  onClose?: () => void;
};

function WarehouseForm({
  mode,
  initialWarehouse,
  existingDocuments,
  loading,
  onSaved,
  onError,
  onFeedback,
  onClose,
}: WarehouseFormProps) {
  const saveMutation = useSaveWarehouseSettings();
  const createMutation = useCreateWarehouse();
  const uploadDocMutation = useUploadWarehouseDocument();
  const saving =
    saveMutation.isPending || createMutation.isPending || uploadDocMutation.isPending;

  const isEdit = mode === 'edit' && Boolean(initialWarehouse);
  const parsedRange = isEdit
    ? parseColdTempRange(initialWarehouse?.coldTempRange)
    : { min: DEFAULT_MIN_TEMP, max: DEFAULT_MAX_TEMP };

  const [warehouseName, setWarehouseName] = useState(
    isEdit ? (initialWarehouse?.warehouseName ?? '') : '',
  );
  const [address, setAddress] = useState(isEdit ? (initialWarehouse?.address ?? '') : '');
  const [coldCapacityTonnes, setColdCapacityTonnes] = useState(
    isEdit && initialWarehouse ? String(initialWarehouse.coldCapacityTonnes) : '',
  );
  const [dryCapacityTonnes, setDryCapacityTonnes] = useState(
    isEdit && initialWarehouse ? String(initialWarehouse.dryCapacityTonnes) : '',
  );
  const [coldTempMin, setColdTempMin] = useState(parsedRange.min);
  const [coldTempMax, setColdTempMax] = useState(parsedRange.max);
  const [pendingDocsByType, setPendingDocsByType] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function resetFields() {
    setWarehouseName('');
    setAddress('');
    setColdCapacityTonnes('');
    setDryCapacityTonnes('');
    setColdTempMin(DEFAULT_MIN_TEMP);
    setColdTempMax(DEFAULT_MAX_TEMP);
    setPendingDocsByType({});
    setFieldErrors({});
  }

  function handleSlotFileChange(docType: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPendingDocsByType((prev) => ({ ...prev, [docType]: file.name }));
    event.target.value = '';
  }

  function handleClearPendingDoc(docType: string) {
    setPendingDocsByType((prev) => {
      const next = { ...prev };
      delete next[docType];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    onError('');
    onFeedback('');

    const minVal = Number(coldTempMin);
    const maxVal = Number(coldTempMax);
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || minVal >= maxVal) {
      setFieldErrors({
        coldTempRange: 'Lowest temperature must be less than highest temperature.',
      });
      return;
    }

    const coldTempRange = `${minVal}–${maxVal} °C`;

    const parsed = warehouseSettingsSchema.safeParse({
      warehouseName,
      operatorOrganization: isEdit ? (initialWarehouse?.operatorOrganization ?? '') : '',
      address,
      registrationNumber: '',
      coldCapacityTonnes,
      dryCapacityTonnes,
      coldTempRange,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    try {
      const updated =
        mode === 'additional'
          ? await createMutation.mutateAsync(parsed.data)
          : await saveMutation.mutateAsync({
              ...parsed.data,
              warehouseId: isEdit ? initialWarehouse?.id : undefined,
            });

      const entries = Object.entries(pendingDocsByType);
      if (entries.length > 0) {
        for (const [documentType, fileName] of entries) {
          await uploadDocMutation.mutateAsync({ documentType, fileName });
        }
      }

      if (!isEdit) {
        resetFields();
      } else {
        setPendingDocsByType({});
      }

      onFeedback(
        isEdit
          ? 'Warehouse details updated.'
          : 'Warehouse and capacity settings saved.',
      );
      onSaved(updated);
      onClose?.();
    } catch (problem) {
      onError(getErrorMessage(problem, 'Unable to save warehouse settings.'));
    }
  }

  const isVerified = initialWarehouse?.verificationStatus === 'verified';

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate>
      <div className="drv-form-grid" style={{ marginTop: 18 }}>
        <div className="drv-field">
          <label htmlFor={`wh-name-${mode}`}>Warehouse name</label>
          <Input
            id={`wh-name-${mode}`}
            value={warehouseName}
            onChange={(event) => setWarehouseName(event.target.value)}
            placeholder="e.g. Dambulla Cold Store"
            disabled={loading}
          />
          {fieldErrors.warehouseName ? (
            <span className="drv-field-error">{fieldErrors.warehouseName}</span>
          ) : null}
        </div>

        <div className="drv-field">
          <label htmlFor={`wh-address-${mode}`}>Address</label>
          <Input
            id={`wh-address-${mode}`}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="e.g. 12 Market Road, Dambulla"
            disabled={loading}
          />
        </div>

        <div className="drv-field">
          <label htmlFor={`wh-cold-cap-${mode}`}>Cold capacity (tonnes)</label>
          <Input
            id={`wh-cold-cap-${mode}`}
            type="number"
            step="0.1"
            min="0"
            value={coldCapacityTonnes}
            onChange={(event) => setColdCapacityTonnes(event.target.value)}
            placeholder="e.g. 10.0"
            disabled={loading}
          />
          {fieldErrors.coldCapacityTonnes ? (
            <span className="drv-field-error">{fieldErrors.coldCapacityTonnes}</span>
          ) : null}
        </div>

        <div className="drv-field">
          <label htmlFor={`wh-dry-cap-${mode}`}>Dry capacity (tonnes · ambient)</label>
          <Input
            id={`wh-dry-cap-${mode}`}
            type="number"
            step="0.1"
            min="0"
            value={dryCapacityTonnes}
            onChange={(event) => setDryCapacityTonnes(event.target.value)}
            placeholder="e.g. 20.0"
            disabled={loading}
          />
          {fieldErrors.dryCapacityTonnes ? (
            <span className="drv-field-error">{fieldErrors.dryCapacityTonnes}</span>
          ) : null}
        </div>

        {/* Cold storage lowest & highest temperature on ONE line (1 °C steps) */}
        <div className="drv-field full">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label
                htmlFor={`wh-temp-min-${mode}`}
                style={{ display: 'block', marginBottom: 6 }}
              >
                Cold storage lowest temperature
              </label>
              <Dropdown
                id={`wh-temp-min-${mode}`}
                aria-label="Cold storage lowest temperature"
                fullWidth
                value={coldTempMin}
                onChange={setColdTempMin}
                options={COLD_TEMP_OPTIONS}
                disabled={loading}
                hasError={Boolean(fieldErrors.coldTempRange)}
              />
            </div>

            <div>
              <label
                htmlFor={`wh-temp-max-${mode}`}
                style={{ display: 'block', marginBottom: 6 }}
              >
                Cold storage highest temperature
              </label>
              <Dropdown
                id={`wh-temp-max-${mode}`}
                aria-label="Cold storage highest temperature"
                fullWidth
                value={coldTempMax}
                onChange={setColdTempMax}
                options={COLD_TEMP_OPTIONS}
                disabled={loading}
                hasError={Boolean(fieldErrors.coldTempRange)}
              />
            </div>
          </div>
          {fieldErrors.coldTempRange ? (
            <span className="drv-field-error">{fieldErrors.coldTempRange}</span>
          ) : null}
        </div>

        {/* Verification Document Upload — all 4 document slots available at once */}
        <div className="drv-field full">
          <label>Verification documents (upload up to all 4 at once)</label>
          <div style={{ display: 'grid', gap: 8, marginTop: 4 }}>
            {WAREHOUSE_DOCUMENT_SLOTS.map((slot) => {
              const pendingFileName = pendingDocsByType[slot.type];
              const existingDoc = existingDocuments.find((d) => d.documentType === slot.type);
              const inputId = `wh-doc-${mode}-${slot.type}`;

              return (
                <div
                  key={slot.type}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid #d6e0d7',
                    background: '#fffdf8',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#1b281e' }}>
                      {slot.label}
                    </span>
                    {pendingFileName ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 12,
                          color: '#093B18',
                        }}
                      >
                        <FileText size={13} aria-hidden="true" />
                        <span>Selected: {pendingFileName}</span>
                      </span>
                    ) : existingDoc ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 12,
                          color: '#4c5e50',
                        }}
                      >
                        <FileText size={13} aria-hidden="true" />
                        <span>
                          Uploaded: {existingDoc.fileName} ({verificationLabel(existingDoc.status)})
                        </span>
                      </span>
                    ) : (
                      <span style={{ fontSize: 12, color: '#5f6f62' }}>No file uploaded yet</span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {pendingFileName ? (
                      <button
                        type="button"
                        aria-label={`Remove ${pendingFileName}`}
                        onClick={() => handleClearPendingDoc(slot.type)}
                        style={{
                          background: 'transparent',
                          border: 0,
                          cursor: 'pointer',
                          color: '#5f6f62',
                          padding: 4,
                        }}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    ) : null}
                    <label
                      htmlFor={inputId}
                      className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#093B18]/25 bg-white px-3 text-[12.5px] font-medium text-[#093B18] transition-colors hover:bg-[#edf5e1]"
                    >
                      <Upload size={13} aria-hidden="true" />
                      <span>{pendingFileName || existingDoc ? 'Replace' : 'Choose file'}</span>
                      <input
                        id={inputId}
                        aria-label={slot.label}
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg"
                        style={{ display: 'none' }}
                        onChange={(event) => handleSlotFileChange(slot.type, event)}
                        disabled={loading || saving}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="drv-vehicle-bottom" style={{ marginTop: 20, paddingTop: 16 }}>
        <p style={{ margin: 0, fontSize: 12.5, color: '#5f6f62', maxWidth: 460 }}>
          {isVerified
            ? `Read-only authority status${
                initialWarehouse?.verifiedAt
                  ? ` · verified ${formatFullDate(initialWarehouse.verifiedAt)}`
                  : ''
              }.`
            : 'Upload warehouse registration or compliance documents for authority review.'}
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <Button type="submit" variant="primary" disabled={loading || saving}>
            {saving
              ? 'Saving...'
              : isEdit
                ? 'Save Warehouse Changes'
                : 'Save Warehouse & Capacity Settings'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function WarehouseSettingsContent({
  overview,
  loading,
  selectedWarehouseId,
  onSelectWarehouse,
  onSaved,
}: WarehouseSettingsViewProps) {
  const wh = overview?.warehouse ?? null;
  const warehouses = overview?.warehouses ?? (wh ? [wh] : []);
  const documents = overview?.operator.documents ?? [];
  const cap = overview?.capacity;
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);

  const isVerified = wh?.verificationStatus === 'verified';
  const isRejected = wh?.verificationStatus === 'rejected';
  const hasDocuments = documents.length > 0;
  const hasMultipleWarehouses = warehouses.length > 1;
  const currentWarehouseId = selectedWarehouseId ?? wh?.id ?? '';

  const verificationBadgeLabel = isVerified
    ? 'Verified'
    : isRejected
      ? 'Needs Attention'
      : hasDocuments
        ? 'Verification Pending'
        : 'Upload Documents';

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Warehouse Settings</h1>
          <p className="drv-page-sub">
            Manage your registered warehouse details, operational capacities, and authority
            verification.
          </p>
        </div>

        {wh ? (
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              setError('');
              setFeedback('');
              setRegisterModalOpen(true);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Register Warehouse</span>
          </Button>
        ) : null}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}

      {/* Top 3 Summary Cards */}
      <div className="drv-kpi-grid-3">
        <div className="drv-card">
          <div className="drv-kpi-label">Warehouse</div>
          {hasMultipleWarehouses ? (
            <div style={{ marginTop: 8 }}>
              <Dropdown
                aria-label="Select warehouse"
                fullWidth
                value={currentWarehouseId}
                onChange={(nextId) => onSelectWarehouse?.(nextId)}
                options={warehouses.map((item) => ({
                  value: item.id,
                  label: item.warehouseName,
                }))}
              />
            </div>
          ) : (
            <div className="drv-kpi-row">
              <span className="drv-kpi-value">{wh?.warehouseName || 'Unregistered'}</span>
            </div>
          )}
          <div className="drv-kpi-sub">
            {wh
              ? wh.address || 'Active warehouse'
              : 'Register your warehouse below'}
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Total capacity</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">{formatTonnes(cap?.totalCapacityTonnes ?? 0)}</span>
          </div>
          <div className="drv-kpi-sub">
            {formatTonnes(cap?.coldTotalTonnes ?? 0)} cold ·{' '}
            {formatTonnes(cap?.dryTotalTonnes ?? 0)} dry
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Current occupancy</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">{cap?.totalOccupancyPercent ?? 0}%</span>
          </div>
          <div className="drv-kpi-sub">
            {formatTonnes(cap?.totalUsedTonnes ?? 0)} /{' '}
            {formatTonnes(cap?.totalCapacityTonnes ?? 0)} utilized
          </div>
        </div>
      </div>

      {/* Inline Register Warehouse Card (shown only before first warehouse is registered; no verification pending badge) */}
      {!wh ? (
        <section className="drv-card" aria-labelledby="wh-register-heading">
          <div className="drv-vehicle-top">
            <div>
              <h2 id="wh-register-heading" className="drv-section-title">
                Register warehouse
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
                Enter your warehouse registration details and operational storage capacity
              </p>
            </div>
          </div>

          <WarehouseForm
            mode="initial"
            existingDocuments={documents}
            loading={loading}
            onSaved={onSaved}
            onError={setError}
            onFeedback={setFeedback}
          />
        </section>
      ) : (
        <section className="drv-card" aria-label="Registered warehouse summary">
          <div className="drv-vehicle-top">
            <div>
              <h2 className="drv-section-title">{wh.warehouseName}</h2>
              <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
                {[wh.address, wh.coldTempRange ? `Cold: ${wh.coldTempRange}` : '']
                  .filter(Boolean)
                  .join(' · ') || 'Registered warehouse facility'}
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
              <Badge variant={isVerified ? 'success' : 'warning'} style={{ gap: 5 }}>
                {isVerified ? (
                  <CheckCircle2 size={13} aria-hidden="true" />
                ) : hasDocuments ? (
                  <Clock size={13} aria-hidden="true" />
                ) : (
                  <Upload size={13} aria-hidden="true" />
                )}
                <span>{verificationBadgeLabel}</span>
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setError('');
                  setFeedback('');
                  setEditModalOpen(true);
                }}
              >
                <Pencil size={14} aria-hidden="true" />
                <span>Edit Warehouse</span>
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Register Additional Warehouse Dialog */}
      <Dialog open={registerModalOpen} onOpenChange={setRegisterModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Register warehouse</DialogTitle>
            <DialogDescription>
              Enter your warehouse details, cold/dry capacity, and verification documents.
            </DialogDescription>
          </DialogHeader>
          <WarehouseForm
            mode="additional"
            existingDocuments={documents}
            loading={loading}
            onSaved={onSaved}
            onError={setError}
            onFeedback={setFeedback}
            onClose={() => setRegisterModalOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Edit Existing Warehouse Dialog */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit warehouse</DialogTitle>
            <DialogDescription>
              Update warehouse details, cold/dry capacities, or upload verification documents.
            </DialogDescription>
          </DialogHeader>
          <WarehouseForm
            key={wh?.id ?? 'edit'}
            mode="edit"
            initialWarehouse={wh}
            existingDocuments={documents}
            loading={loading}
            onSaved={onSaved}
            onError={setError}
            onFeedback={setFeedback}
            onClose={() => setEditModalOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function WarehouseSettingsView(props: WarehouseSettingsViewProps) {
  return (
    <EnsureQueryProvider>
      <WarehouseSettingsContent {...props} />
    </EnsureQueryProvider>
  );
}
