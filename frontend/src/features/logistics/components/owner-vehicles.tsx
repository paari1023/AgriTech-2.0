'use client';

import { useState, type FormEvent } from 'react';
import { Plus, Truck, X } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import type { FleetVehicle, OwnerSection } from '@/types/vehicle-owner';
import { formatCurrency, formatDateTime, formatQuantityKg } from '../constants';
import { vehicleUpsertSchema } from '../schemas';
import {
  useCreateOwnerVehicle,
  useOwnerVehicles,
  useSetOwnerVehicleAvailability,
  useUpdateOwnerVehicle,
} from '../api/hooks';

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
  const [form, setForm] = useState<VehicleFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const saving = createVehicleMutation.isPending || updateVehicleMutation.isPending;
  const [actionError, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const error =
    actionError ||
    (vehiclesQuery.error
      ? getErrorMessage(vehiclesQuery.error, 'Unable to load your vehicles.')
      : '');

  function openAddModal() {
    setEditingVehicle(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setError('');
    setModalOpen(true);
  }

  function openEditModal(vehicle: FleetVehicle) {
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setError('');
    setFeedback('');

    const parsed = vehicleUpsertSchema.safeParse({
      vehicleName: form.vehicleName,
      vehicleNo: form.vehicleNo,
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

    try {
      if (editingVehicle) {
        await updateVehicleMutation.mutateAsync({
          vehicleId: editingVehicle.id,
          payload: parsed.data,
        });
        setFeedback(`Updated ${parsed.data.vehicleName} (${parsed.data.vehicleNo.toUpperCase()}).`);
      } else {
        await createVehicleMutation.mutateAsync(parsed.data);
        setFeedback(
          `Added ${parsed.data.vehicleName} (${parsed.data.vehicleNo.toUpperCase()}) — pending document verification.`,
        );
      }
      setModalOpen(false);
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to save vehicle details.'));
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
                    {isRented ? <span className="drv-pill amber">Rented Out</span> : null}
                    {isPendingDocs ? (
                      <span className="drv-pill amber">Docs Pending Review</span>
                    ) : null}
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
                  ) : isPendingDocs ? (
                    <>
                      <span style={{ fontSize: 13, color: '#5f6f62' }}>
                        Target Rate: {formatCurrency(vehicle.dailyRate, vehicle.currency)} / day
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
                          onClick={() => onNavigate('profile')}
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

      {modalOpen ? (
        <div
          className="drv-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-vehicle-modal-title"
        >
          <div className="drv-modal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 id="owner-vehicle-modal-title" className="drv-section-title">
                {editingVehicle ? 'Manage Vehicle' : 'Add Vehicle'}
              </h2>
              <button
                type="button"
                className="drv-notif-btn"
                aria-label="Close modal"
                onClick={() => setModalOpen(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(event) => void handleSubmit(event)}
              style={{ marginTop: 14, display: 'grid', gap: 12 }}
              noValidate
            >
              <div className="drv-form-grid" style={{ marginTop: 0 }}>
                <div className="drv-field full">
                  <label htmlFor="veh-name">Vehicle Make &amp; Model</label>
                  <input
                    id="veh-name"
                    className="drv-input"
                    value={form.vehicleName}
                    onChange={(event) => setForm({ ...form, vehicleName: event.target.value })}
                    placeholder="e.g. Mitsubishi Canter"
                  />
                  {fieldErrors.vehicleName ? (
                    <span className="drv-field-error">{fieldErrors.vehicleName}</span>
                  ) : null}
                </div>

                <div className="drv-field">
                  <label htmlFor="veh-no">Registration Plate</label>
                  <input
                    id="veh-no"
                    className="drv-input"
                    value={form.vehicleNo}
                    onChange={(event) => setForm({ ...form, vehicleNo: event.target.value })}
                    placeholder="e.g. WP LF-4821"
                  />
                  {fieldErrors.vehicleNo ? (
                    <span className="drv-field-error">{fieldErrors.vehicleNo}</span>
                  ) : null}
                </div>

                <div className="drv-field">
                  <label htmlFor="veh-type">Vehicle Type</label>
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
                  <label htmlFor="veh-cap">Capacity (kg)</label>
                  <input
                    id="veh-cap"
                    type="number"
                    min="1"
                    className="drv-input"
                    value={form.capacityKg}
                    onChange={(event) => setForm({ ...form, capacityKg: event.target.value })}
                    placeholder="e.g. 1500"
                  />
                  {fieldErrors.capacityKg ? (
                    <span className="drv-field-error">{fieldErrors.capacityKg}</span>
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
                    onChange={(event) => setForm({ ...form, dailyRate: event.target.value })}
                    placeholder="e.g. 6500"
                  />
                  {fieldErrors.dailyRate ? (
                    <span className="drv-field-error">{fieldErrors.dailyRate}</span>
                  ) : null}
                </div>

                <div className="drv-field full">
                  <label htmlFor="veh-region">Operating Region</label>
                  <input
                    id="veh-region"
                    className="drv-input"
                    value={form.operatingRegion}
                    onChange={(event) => setForm({ ...form, operatingRegion: event.target.value })}
                    placeholder="e.g. Western & Central Provinces"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button
                  type="button"
                  className="drv-btn-outline"
                  onClick={() => setModalOpen(false)}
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
