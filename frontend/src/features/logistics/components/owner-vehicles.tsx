'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, Truck, X } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import type { FleetVehicle, OwnerSection } from '@/types/vehicle-owner';
import {
  formatCurrency,
  formatDateTime,
  formatQuantityKg,
  resolveVehicleStatus,
} from '../constants';
import { normalizeSriLankanPlate, vehicleUpsertSchema } from '../schemas';
import {
  useOwnerVehicles,
  useSetOwnerVehicleAvailability,
  useCreateOwnerVehicle,
  useUpdateOwnerVehicle,
} from '../api/hooks';
import { vehicleOwnerApi } from '../services/vehicle-owner-api';
import { useModalHistory } from '../hooks/use-modal-history';
import { DocumentUploadCard, type UploadedDocItem } from './document-upload-card';

type OwnerVehiclesProps = {
  refreshKey: number;
  onChanged: () => void;
  onNavigate: (
    section: OwnerSection,
    options?: { rentalsTab?: 'all' | 'pending' | 'active' },
  ) => void;
};

type VehicleFormState = {
  vehicleName: string;
  vehicleNo: string;
  vehicleType: string;
  capacityKg: string;
  operatingRegion: string;
  dailyRate: string;
  availability: boolean;
};

const EMPTY_FORM: VehicleFormState = {
  vehicleName: '',
  vehicleNo: '',
  vehicleType: 'Covered Lorry',
  capacityKg: '',
  operatingRegion: '',
  dailyRate: '',
  availability: false,
};

export function OwnerVehicles({ onChanged, onNavigate }: OwnerVehiclesProps) {
  const vehiclesQuery = useOwnerVehicles();
  const availabilityMutation = useSetOwnerVehicleAvailability();
  const createVehicleMutation = useCreateOwnerVehicle();
  const updateVehicleMutation = useUpdateOwnerVehicle();
  const vehicles = vehiclesQuery.data?.vehicles ?? [];
  const loading = vehiclesQuery.isPending;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<FleetVehicle | null>(null);
  const [docsVehicle, setDocsVehicle] = useState<FleetVehicle | null>(null);
  const [vehicleDocs, setVehicleDocs] = useState<UploadedDocItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState('');

  async function openDocsPanel(vehicle: FleetVehicle) {
    setDocsVehicle(vehicle);
    setDocsLoading(true);
    setDocsError('');
    try {
      const res = await vehicleOwnerApi.listVehicleDocuments(vehicle.id);
      setVehicleDocs(res.documents ?? []);
    } catch (problem) {
      setDocsError(getErrorMessage(problem, 'Unable to load vehicle documents.'));
      setVehicleDocs([]);
    } finally {
      setDocsLoading(false);
    }
  }
  const [form, setForm] = useState<VehicleFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [modalError, setModalError] = useState('');
  const saving = createVehicleMutation.isPending || updateVehicleMutation.isPending;
  const [actionError, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const error =
    actionError ||
    (vehiclesQuery.error
      ? getErrorMessage(vehiclesQuery.error, 'Unable to load your vehicles.')
      : '');

  const closeModal = useCallback(() => {
    if (saving) return;
    setModalOpen(false);
    setModalError('');
    setFieldErrors({});
    window.requestAnimationFrame(() => {
      previousFocusRef.current?.focus();
    });
  }, [saving]);

  useModalHistory(modalOpen, saving, closeModal);
  const closeDocsModal = useCallback(() => setDocsVehicle(null), []);
  useModalHistory(Boolean(docsVehicle), false, closeDocsModal);

  useEffect(() => {
    if (!modalOpen) return;
    const modal = modalRef.current;
    const focusables = modal?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    focusables?.[0]?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!saving) {
          event.preventDefault();
          closeModal();
        }
        return;
      }
      if (event.key === 'Tab' && modal) {
        const items = Array.from(
          modal.querySelectorAll<HTMLElement>(
            'button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [modalOpen, saving, closeModal]);

  function openAddModal() {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditingVehicle(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setModalError('');
    setError('');
    setModalOpen(true);
  }

  function openEditModal(vehicle: FleetVehicle) {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditingVehicle(vehicle);
    setForm({
      vehicleName: vehicle.vehicleName,
      vehicleNo: vehicle.vehicleNo,
      vehicleType: vehicle.vehicleType,
      capacityKg: String(vehicle.capacityKg),
      operatingRegion: vehicle.operatingRegion,
      dailyRate: String(vehicle.dailyRate),
      availability: vehicle.availability,
    });
    setFieldErrors({});
    setModalError('');
    setError('');
    setModalOpen(true);
  }

  async function handleToggleListing(vehicle: FleetVehicle) {
    setBusyId(vehicle.id);
    setError('');
    setFeedback('');
    try {
      const res = await availabilityMutation.mutateAsync({
        vehicleId: vehicle.id,
        available: !vehicle.availability,
      });
      setFeedback(
        res.vehicle.availability
          ? `${vehicle.vehicleName} (${vehicle.vehicleNo}) is now listed for rent.`
          : `${vehicle.vehicleName} (${vehicle.vehicleNo}) has been unlisted.`,
      );
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to update vehicle rental listing.'));
    } finally {
      setBusyId(null);
    }
  }

  const isUnchangedLegacyPlate = Boolean(
    editingVehicle &&
    form.vehicleNo.trim().toLowerCase() === editingVehicle.vehicleNo.trim().toLowerCase() &&
    normalizeSriLankanPlate(form.vehicleNo) === null,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFieldErrors({});
    setModalError('');
    setFeedback('');

    const parsed = vehicleUpsertSchema.safeParse({
      vehicleName: form.vehicleName,
      vehicleNo: isUnchangedLegacyPlate ? 'WP LF-4821' : form.vehicleNo,
      vehicleType: form.vehicleType,
      capacityKg: form.capacityKg,
      operatingRegion: form.operatingRegion,
      dailyRate: form.dailyRate,
      availability: form.availability,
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

    const payload = {
      ...parsed.data,
      vehicleNo:
        isUnchangedLegacyPlate && editingVehicle ? editingVehicle.vehicleNo : parsed.data.vehicleNo,
    };

    try {
      if (editingVehicle) {
        await updateVehicleMutation.mutateAsync({
          vehicleId: editingVehicle.id,
          payload,
        });
        setFeedback(`Updated ${payload.vehicleName} (${payload.vehicleNo.toUpperCase()}).`);
      } else {
        await createVehicleMutation.mutateAsync(payload);
        setFeedback(
          `Added ${payload.vehicleName} (${payload.vehicleNo.toUpperCase()}) — pending document verification.`,
        );
      }
      closeModal();
      onChanged();
    } catch (problem) {
      const msg = getErrorMessage(problem, 'Unable to save vehicle details.');
      if (/registration number|plate|already registered|duplicate/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, vehicleNo: msg }));
      } else if (/region/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, operatingRegion: msg }));
      } else {
        setModalError(msg);
      }
    }
  }

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">My Vehicles</h1>
          <p className="drv-page-sub">
            Manage your registered agricultural transport vehicles, daily rates, and rental
            availability.
          </p>
        </div>
        <button type="button" className="drv-btn-primary" onClick={openAddModal}>
          <Plus size={15} aria-hidden="true" />
          <span>Add Vehicle</span>
        </button>
      </div>

      {error ? (
        <div className="drv-alert error" role="alert">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div className="drv-alert success" role="status">
          {feedback}
        </div>
      ) : null}

      {loading && vehicles.length === 0 ? (
        <div className="drv-card drv-empty" role="status">
          Loading your registered fleet...
        </div>
      ) : vehicles.length === 0 ? (
        <div className="drv-card drv-empty">
          <Truck size={28} aria-hidden="true" />
          <h3>No vehicles registered yet</h3>
          <p style={{ margin: '0 0 16px' }}>
            Register your first lorry, open-bed truck, or mini truck to start receiving rental
            requests.
          </p>
          <button type="button" className="drv-btn-primary" onClick={openAddModal}>
            <Plus size={15} aria-hidden="true" />
            <span>Add Vehicle</span>
          </button>
        </div>
      ) : (
        <div className="drv-job-list">
          {vehicles.map((vehicle) => {
            const st = resolveVehicleStatus(vehicle);
            const isRented = vehicle.rentalState === 'rented_out';
            const isPendingDocs = vehicle.rentalState === 'docs_pending';
            const isAvailable = vehicle.rentalState === 'available';

            return (
              <article key={vehicle.id} className="drv-vehicle-card">
                <div className="drv-vehicle-top">
                  <div>
                    <h2 className="drv-section-title" style={{ fontSize: 16.5 }}>
                      {vehicle.vehicleName} · {vehicle.vehicleNo}
                    </h2>
                    <p style={{ margin: '4px 0 0', fontSize: 13, color: '#5f6f62' }}>
                      {vehicle.vehicleType} · {formatQuantityKg(vehicle.capacityKg)} capacity
                      {vehicle.operatingRegion ? ` · ${vehicle.operatingRegion}` : ''}
                    </p>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <span
                      className={clsx(
                        'drv-pill',
                        st.variant === 'success'
                          ? 'green'
                          : st.variant === 'danger'
                            ? 'danger'
                            : st.variant === 'warning'
                              ? 'amber'
                              : 'neutral',
                      )}
                    >
                      {st.label}
                    </span>
                    {!isPendingDocs ? (
                      <span style={{ fontSize: 17, fontWeight: 700, color: '#144d2a' }}>
                        {formatCurrency(vehicle.dailyRate, vehicle.currency)}{' '}
                        <span style={{ fontSize: 12.5, fontWeight: 500, color: '#5f6f62' }}>
                          / day
                        </span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="drv-vehicle-bottom">
                  {isRented ? (
                    <>
                      <span style={{ fontSize: 13, color: '#5f6f62' }}>
                        Current Renter:{' '}
                        <strong style={{ color: '#1b281e' }}>
                          {vehicle.currentRenterName || 'Active Renter'}
                        </strong>
                        {vehicle.currentReturnDueAt
                          ? ` · Until ${formatDateTime(vehicle.currentReturnDueAt)}`
                          : ''}
                      </span>
                      <button
                        type="button"
                        className="drv-btn-outline"
                        onClick={() => onNavigate('rentals', { rentalsTab: 'active' })}
                      >
                        View Rental Details
                      </button>
                    </>
                  ) : isPendingDocs || st.label === 'Documents needed' ? (
                    <>
                      <span style={{ fontSize: 13, color: '#5f6f62' }}>
                        {st.nextAction} · Target Rate:{' '}
                        {formatCurrency(vehicle.dailyRate, vehicle.currency)} / day
                      </span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="drv-btn-outline"
                          onClick={() => openEditModal(vehicle)}
                        >
                          Edit Details
                        </button>
                        <button
                          type="button"
                          className="drv-btn-outline"
                          onClick={() => void openDocsPanel(vehicle)}
                        >
                          Complete Documents
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className={clsx('drv-pill', isAvailable ? 'green' : 'neutral')}>
                        {isAvailable ? 'Available for Rent' : 'Not Listed'}
                      </span>
                      <div
                        style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}
                      >
                        <label
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: 13,
                            fontWeight: 500,
                            cursor: 'pointer',
                          }}
                        >
                          <button
                            type="button"
                            role="switch"
                            aria-checked={vehicle.availability}
                            aria-label={`List ${vehicle.vehicleName} for rent`}
                            disabled={busyId === vehicle.id}
                            className={clsx('drv-switch', vehicle.availability && 'on')}
                            onClick={() => void handleToggleListing(vehicle)}
                          >
                            <span className="drv-switch-knob" />
                          </button>
                          <span>Listed for Rent</span>
                        </label>
                        <button
                          type="button"
                          className="drv-btn-outline"
                          onClick={() => openEditModal(vehicle)}
                        >
                          Manage Vehicle
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {docsVehicle ? (
        <div
          className="drv-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-vehicle-docs-title"
        >
          <div className="drv-modal" style={{ maxWidth: 640 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 id="owner-vehicle-docs-title" className="drv-section-title">
                  Documents — {docsVehicle.vehicleName} ({docsVehicle.vehicleNo})
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: '#5f6f62' }}>
                  Upload registration book, insurance, and revenue license (JPG, PNG, or PDF, max 5
                  MB).
                </p>
              </div>
              <button
                type="button"
                className="drv-notif-btn"
                aria-label="Close documents modal"
                onClick={() => setDocsVehicle(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            {docsError ? (
              <div className="drv-alert error" role="alert" style={{ marginTop: 12 }}>
                {docsError}
              </div>
            ) : null}
            {docsLoading ? (
              <p className="drv-empty" role="status">
                Loading documents...
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
                {(
                  [
                    { type: 'registration_book' as const, label: 'Registration Book (CR)' },
                    { type: 'insurance' as const, label: 'Insurance Certificate' },
                    { type: 'revenue_license' as const, label: 'Revenue License' },
                  ] as const
                ).map((slot) => {
                  const existing = vehicleDocs.find((d) => d.documentType === slot.type) ?? null;
                  return (
                    <DocumentUploadCard
                      key={slot.type}
                      documentType={slot.type}
                      label={slot.label}
                      requireExpiry
                      expiryRequired={slot.type !== 'registration_book'}
                      existing={existing}
                      onUpload={async (file, expiryDate) => {
                        await vehicleOwnerApi.uploadVehicleDocument(
                          docsVehicle.id,
                          slot.type,
                          file,
                          expiryDate,
                        );
                        await openDocsPanel(docsVehicle);
                        onChanged();
                      }}
                      onView={async (docId) => {
                        const res = await vehicleOwnerApi.getVehicleDocumentSignedUrl(
                          docsVehicle.id,
                          docId,
                        );
                        return res.url;
                      }}
                      onDelete={async (docId) => {
                        await vehicleOwnerApi.deleteVehicleDocument(docsVehicle.id, docId);
                        await openDocsPanel(docsVehicle);
                        onChanged();
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {modalOpen ? (
        <div
          className="drv-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-vehicle-modal-title"
        >
          <div ref={modalRef} className="drv-modal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 id="owner-vehicle-modal-title" className="drv-section-title">
                {editingVehicle ? 'Manage Vehicle' : 'Add Vehicle'}
              </h2>
              <button
                type="button"
                className="drv-notif-btn"
                aria-label="Close modal"
                disabled={saving}
                onClick={closeModal}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(event) => void handleSubmit(event)}
              style={{ marginTop: 14, display: 'grid', gap: 12 }}
              noValidate
            >
              {modalError ? (
                <div className="drv-alert error" role="alert" style={{ marginBottom: 0 }}>
                  {modalError}
                </div>
              ) : null}

              <div className="drv-form-grid" style={{ marginTop: 0 }}>
                <div className="drv-field full">
                  <label htmlFor="veh-name">Vehicle Make &amp; Model *</label>
                  <input
                    id="veh-name"
                    className="drv-input"
                    value={form.vehicleName}
                    aria-invalid={Boolean(fieldErrors.vehicleName) || undefined}
                    onChange={(event) => setForm({ ...form, vehicleName: event.target.value })}
                    placeholder="e.g. Mitsubishi Canter"
                  />
                  {fieldErrors.vehicleName ? (
                    <span className="drv-field-error" role="alert">
                      {fieldErrors.vehicleName}
                    </span>
                  ) : null}
                </div>

                <div className="drv-field">
                  <label htmlFor="veh-no">Registration Plate *</label>
                  <input
                    id="veh-no"
                    className="drv-input"
                    value={form.vehicleNo}
                    aria-invalid={Boolean(fieldErrors.vehicleNo) || undefined}
                    aria-describedby={fieldErrors.vehicleNo ? 'veh-no-error' : undefined}
                    onChange={(event) => {
                      setForm({ ...form, vehicleNo: event.target.value });
                      if (fieldErrors.vehicleNo) {
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next.vehicleNo;
                          return next;
                        });
                      }
                    }}
                    placeholder="e.g. WP LF-4821"
                  />
                  {fieldErrors.vehicleNo ? (
                    <span id="veh-no-error" className="drv-field-error" role="alert">
                      {fieldErrors.vehicleNo}
                    </span>
                  ) : isUnchangedLegacyPlate ? (
                    <span style={{ fontSize: 12, color: '#9c5b10', fontWeight: 500 }}>
                      Please check this plate — it does not match standard Sri Lankan formats. You
                      can still save other edits.
                    </span>
                  ) : null}
                </div>

                <div className="drv-field">
                  <label htmlFor="veh-type">Vehicle Type *</label>
                  <select
                    id="veh-type"
                    className="drv-select"
                    value={form.vehicleType}
                    onChange={(event) => setForm({ ...form, vehicleType: event.target.value })}
                  >
                    <option value="Covered Lorry">Covered Lorry</option>
                    <option value="Open Bed">Open Bed</option>
                    <option value="Mini Truck">Mini Truck</option>
                    <option value="Refrigerated Van">Refrigerated Van</option>
                    <option value="Heavy Truck">Heavy Truck</option>
                  </select>
                </div>

                <div className="drv-field">
                  <label htmlFor="veh-cap">Capacity (kg) *</label>
                  <input
                    id="veh-cap"
                    type="number"
                    min="1"
                    className="drv-input"
                    value={form.capacityKg}
                    aria-invalid={Boolean(fieldErrors.capacityKg) || undefined}
                    onChange={(event) => setForm({ ...form, capacityKg: event.target.value })}
                    placeholder="e.g. 1500"
                  />
                  {fieldErrors.capacityKg ? (
                    <span className="drv-field-error" role="alert">
                      {fieldErrors.capacityKg}
                    </span>
                  ) : null}
                </div>

                <div className="drv-field">
                  <label htmlFor="veh-rate">Daily Rate (LKR)</label>
                  <input
                    id="veh-rate"
                    type="number"
                    min="0"
                    className="drv-input"
                    value={form.dailyRate}
                    aria-invalid={Boolean(fieldErrors.dailyRate) || undefined}
                    onChange={(event) => setForm({ ...form, dailyRate: event.target.value })}
                    placeholder="e.g. 6500"
                  />
                  {fieldErrors.dailyRate ? (
                    <span className="drv-field-error" role="alert">
                      {fieldErrors.dailyRate}
                    </span>
                  ) : null}
                </div>

                <div className="drv-field full">
                  <label htmlFor="veh-region">Operating Region *</label>
                  <input
                    id="veh-region"
                    className="drv-input"
                    value={form.operatingRegion}
                    aria-invalid={Boolean(fieldErrors.operatingRegion) || undefined}
                    onChange={(event) => setForm({ ...form, operatingRegion: event.target.value })}
                    placeholder="e.g. Western & Central Provinces"
                  />
                  {fieldErrors.operatingRegion ? (
                    <span className="drv-field-error" role="alert">
                      {fieldErrors.operatingRegion}
                    </span>
                  ) : null}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button
                  type="button"
                  className="drv-btn-outline"
                  onClick={closeModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="drv-btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editingVehicle ? 'Save Changes' : 'Register Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
