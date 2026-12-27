'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, MapPin, Plus, RefreshCw, Truck } from 'lucide-react';
import { clsx } from 'clsx';
import { Badge, Button } from '@/components/ui';
import type { OwnerSection, VehicleOwnerOverview } from '@/types/vehicle-owner';
import {
  formatCurrency,
  formatDateTime,
  formatShortDate,
  resolveVehicleStatus,
} from '../constants';
import { useOwnerRentals, useOwnerVehicles } from '../api/hooks';

type OwnerOverviewProps = {
  overview: VehicleOwnerOverview | null;
  fallbackName: string;
  loading: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  driverModeBusy?: boolean;
  driverModeError?: string;
  driverModeErrorCode?: string;
  driverModeInfo?: string;
  onToggleDriverMode?: () => void;
  onSwitchToDriver?: () => void;
  onNavigate: (
    section: OwnerSection,
    options?: { rentalsTab?: 'all' | 'pending' | 'active' },
  ) => void;
};

function formatPeriodRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${formatShortDate(startIso)} - ${formatShortDate(endIso)}`;
  }
  const fmt = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' });
  return `${fmt.format(start)} - ${fmt.format(end)}`;
}

function rentalStatusLabel(status: string): string {
  switch (status) {
    case 'active':
      return 'In Progress';
    case 'completed':
      return 'Completed';
    case 'pending':
      return 'Pending';
    case 'declined':
      return 'Declined';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status;
  }
}

export function OwnerOverview({
  overview,
  fallbackName,
  loading,
  isRefreshing = false,
  onRefresh,
  driverModeBusy = false,
  driverModeError = '',
  driverModeErrorCode = '',
  driverModeInfo = '',
  onToggleDriverMode,
  onSwitchToDriver,
  onNavigate,
}: OwnerOverviewProps) {
  const [confirmDisableDriver, setConfirmDisableDriver] = useState(false);
  const fullName = overview?.owner.name || fallbackName;
  const firstName = fullName.trim().split(/\s+/)[0] || 'Owner';
  const currency = overview?.currency || 'LKR';
  const activeRental = overview?.activeRental ?? null;
  const isVerified = overview?.owner.verificationStatus === 'verified';
  const regionLabel = [overview?.owner.city, overview?.owner.district].filter(Boolean).join(', ');
  const vehiclesQuery = useOwnerVehicles();
  const rentalsQuery = useOwnerRentals();
  const fleetPreview = (vehiclesQuery.data?.vehicles ?? []).slice(0, 4);
  const pendingRentals = (rentalsQuery.data?.pending ?? []).slice(0, 3);
  const driverModeEnabled = Boolean(overview?.owner.alsoActAsDriver);

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Welcome back, {firstName}!</h1>
          <p className="drv-page-sub">
            Monitor your registered vehicles, incoming rental requests, and recorded rental payouts.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Badge variant={isVerified ? 'success' : 'warning'}>
            {isVerified ? 'Verified Owner' : 'Verification Pending'}
          </Badge>
          <div className="drv-region-pill">
            <MapPin size={14} aria-hidden="true" />
            <span>{regionLabel || 'Sri Lanka Fleet Network'}</span>
          </div>
          {onRefresh ? (
            <Button variant="outline" size="sm" disabled={isRefreshing} onClick={onRefresh}>
              <RefreshCw
                size={14}
                aria-hidden="true"
                className={clsx(isRefreshing && 'animate-spin')}
              />
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {loading && !overview ? (
        <div className="drv-card drv-empty" role="status">
          Loading your vehicle owner overview...
        </div>
      ) : null}

      {/* Active Rental Banner */}
      {activeRental ? (
        <section className="drv-active-banner" aria-label="Active rental in progress">
          <div>
            <p className="drv-banner-eyebrow">Active Rental · In Progress</p>
            <h2 className="drv-banner-title">
              {activeRental.rentalCode} · {activeRental.vehicleName} ({activeRental.vehicleNo})
            </h2>
            <p className="drv-banner-meta" style={{ margin: 0 }}>
              Rented by {activeRental.renterName} · Return due {formatDateTime(activeRental.endAt)}
            </p>
          </div>
          <div className="drv-banner-actions">
            <button
              type="button"
              className="drv-btn-primary"
              onClick={() => onNavigate('rentals', { rentalsTab: 'active' })}
            >
              View Active Rental
            </button>
            <button
              type="button"
              className="drv-btn-outline"
              onClick={() => onNavigate('vehicles')}
            >
              Manage Fleet
            </button>
          </div>
        </section>
      ) : !loading ? (
        <section className="drv-active-banner" aria-label="Fleet status summary">
          <div>
            <p className="drv-banner-eyebrow">
              {(overview?.availableVehicles ?? 0) > 0 ? 'Fleet Ready' : 'Needs Attention'}
            </p>
            <h2 className="drv-banner-title">
              {(overview?.availableVehicles ?? 0) > 0
                ? 'No active vehicle rental in progress'
                : (overview?.pendingVehicles ?? 0) > 0
                  ? `${overview?.pendingVehicles} ${(overview?.pendingVehicles ?? 0) === 1 ? 'vehicle needs' : 'vehicles need'} verification before listing`
                  : 'Register your first vehicle to start receiving rentals'}
            </h2>
            <p className="drv-banner-meta" style={{ margin: 0 }}>
              {(overview?.availableVehicles ?? 0) > 0
                ? 'Your verified vehicles are available for rental requests.'
                : 'Complete vehicle details and verification documents so drivers can rent your fleet.'}
            </p>
          </div>
          <div className="drv-banner-actions">
            <button
              type="button"
              className="drv-btn-primary"
              onClick={() => onNavigate('vehicles')}
            >
              Manage Fleet
            </button>
            <button
              type="button"
              className="drv-btn-outline"
              onClick={() => onNavigate('rentals', { rentalsTab: 'pending' })}
            >
              Review Requests
            </button>
          </div>
        </section>
      ) : null}

      {/* 4 KPI Cards */}
      <div className="drv-kpi-grid-4">
        <div className="drv-card">
          <div className="drv-kpi-label">Registered Vehicles</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {loading && !overview
                ? '—'
                : `${overview?.totalVehicles ?? 0} ${(overview?.totalVehicles ?? 0) === 1 ? 'Vehicle' : 'Vehicles'}`}
            </span>
          </div>
          <div className="drv-kpi-sub">
            {loading && !overview
              ? 'Loading fleet...'
              : `${overview?.availableVehicles ?? 0} available · ${overview?.rentedOutVehicles ?? 0} rented out`}
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Pending Rental Requests</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {loading && !overview
                ? '—'
                : `${overview?.pendingRequestsCount ?? 0} ${(overview?.pendingRequestsCount ?? 0) === 1 ? 'New Request' : 'New Requests'}`}
            </span>
          </div>
          <div className="drv-kpi-sub">
            {overview?.latestPendingRequest ? (
              <button
                type="button"
                className="drv-btn-link"
                onClick={() => onNavigate('rentals', { rentalsTab: 'pending' })}
              >
                <span>
                  {overview.latestPendingRequest.rentalCode} ·{' '}
                  {overview.latestPendingRequest.vehicleNo}
                </span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            ) : (
              'No requests awaiting approval'
            )}
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Recorded Rental Income</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {formatCurrency(overview?.recordedRentalIncome ?? 0, currency)}
            </span>
          </div>
          <div className="drv-kpi-sub">
            + {formatCurrency(overview?.heldAmount ?? 0, currency)} held
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Verification Status</div>
          <div className="drv-kpi-row">
            <span
              className="drv-kpi-value"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 19 }}
            >
              {isVerified ? (
                <CheckCircle2 size={20} color="#2f8539" aria-hidden="true" />
              ) : (
                <Clock size={20} color="#9c5b10" aria-hidden="true" />
              )}
              <span>{isVerified ? 'Verified Owner' : 'Pending Review'}</span>
            </span>
          </div>
          <div className="drv-kpi-sub">
            {overview && overview.totalVehicles > 0
              ? overview.pendingVehicles === 0
                ? 'All fleet docs active'
                : `${overview.pendingVehicles} ${overview.pendingVehicles === 1 ? 'vehicle' : 'vehicles'} pending doc review`
              : 'Add your first vehicle to begin'}
          </div>
        </div>
      </div>

      {/* Driver Access Section */}
      {onToggleDriverMode ? (
        <section
          className="drv-card"
          aria-labelledby="owner-driver-access-heading"
          style={{ marginBottom: 18 }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="owner-driver-access-heading" className="drv-section-title m-0">
                  Driver Access
                </h2>
                <Badge variant={driverModeEnabled ? 'success' : 'neutral'}>
                  {driverModeEnabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
              <p className="m-0 text-xs text-[#556358]">
                Enable your account to use the Driver workspace and accept delivery assignments once
                verified. Driver availability (Available / Off Duty) is managed separately inside
                the Driver workspace.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {driverModeEnabled && onSwitchToDriver ? (
                <button type="button" className="drv-btn-outline" onClick={onSwitchToDriver}>
                  Open Driver Workspace
                </button>
              ) : null}
              {!confirmDisableDriver ? (
                <button
                  type="button"
                  className={driverModeEnabled ? 'drv-btn-outline' : 'drv-btn-primary'}
                  disabled={driverModeBusy || !overview}
                  onClick={() => {
                    if (driverModeEnabled) {
                      setConfirmDisableDriver(true);
                    } else {
                      onToggleDriverMode();
                    }
                  }}
                >
                  {driverModeBusy
                    ? 'Updating...'
                    : driverModeEnabled
                      ? 'Disable Driver Access'
                      : 'Enable Driver Access'}
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#9c5b10]">
                    Disable Driver Access? You will stop receiving new offers, while your profile
                    and history are kept.
                  </span>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={driverModeBusy}
                    onClick={() => {
                      setConfirmDisableDriver(false);
                      onToggleDriverMode();
                    }}
                  >
                    {driverModeBusy ? 'Disabling...' : 'Confirm Disable'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={driverModeBusy}
                    onClick={() => setConfirmDisableDriver(false)}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          </div>
          {driverModeInfo ? (
            <div
              className="drv-alert success"
              role="status"
              style={{ marginTop: 12, marginBottom: 0 }}
            >
              <span>{driverModeInfo}</span>
            </div>
          ) : null}
          {driverModeError ? (
            <div
              className="drv-alert error"
              role="alert"
              style={{ marginTop: 12, marginBottom: 0 }}
            >
              <span>{driverModeError}</span>
              {driverModeErrorCode === 'ACTIVE_DELIVERY_IN_PROGRESS' && onSwitchToDriver ? (
                <button type="button" className="drv-btn-link" onClick={onSwitchToDriver}>
                  View Active Delivery
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* My Fleet Preview */}
      <section
        className="drv-card"
        aria-labelledby="owner-fleet-heading"
        style={{ marginBottom: 18 }}
      >
        <div className="drv-toolbar">
          <h2 id="owner-fleet-heading" className="drv-section-title">
            My Fleet
          </h2>
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={() => onNavigate('vehicles')}>
              <Plus size={14} aria-hidden="true" />
              <span>Add Vehicle</span>
            </Button>
            <button type="button" className="drv-btn-link" onClick={() => onNavigate('vehicles')}>
              <span>Manage Fleet</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
        {fleetPreview.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {fleetPreview.map((v) => {
              const st = resolveVehicleStatus(v);
              return (
                <div
                  key={v.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-[#dce4dc] bg-[#fbfaf4] p-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-xs text-[#093B18]">{v.vehicleNo}</strong>
                      <Badge variant={st.variant}>{st.label}</Badge>
                    </div>
                    <p className="m-0 text-xs font-medium text-[#1a241d]">{v.vehicleName}</p>
                    <p className="m-0 text-[11px] text-[#556358]">
                      {v.vehicleType} · {v.capacityKg} kg · {st.nextAction}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => onNavigate('vehicles')}>
                    Manage Vehicle
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="m-0 text-xs text-[#556358]">
            No vehicles registered yet. Click <strong>Add Vehicle</strong> to list your first
            agricultural transport vehicle.
          </p>
        )}
      </section>

      {/* Incoming Rental Requests */}
      {pendingRentals.length > 0 ? (
        <section
          className="drv-card"
          aria-labelledby="owner-incoming-requests-heading"
          style={{ marginBottom: 18 }}
        >
          <div className="drv-toolbar">
            <h2 id="owner-incoming-requests-heading" className="drv-section-title">
              Incoming Rental Requests ({pendingRentals.length})
            </h2>
            <button
              type="button"
              className="drv-btn-link"
              onClick={() => onNavigate('rentals', { rentalsTab: 'pending' })}
            >
              <span>Review All Requests</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pendingRentals.map((req) => (
              <div
                key={req.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-[#dce4dc] bg-[#fbfaf4] p-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-xs text-[#093B18]">{req.rentalCode}</strong>
                    <Badge variant="warning">Pending</Badge>
                  </div>
                  <p className="m-0 text-xs font-medium text-[#1a241d]">
                    {req.vehicleName} ({req.vehicleNo})
                  </p>
                  <p className="m-0 text-[11px] text-[#556358]">
                    {req.renterName} · {formatPeriodRange(req.startAt, req.endAt)} ·{' '}
                    {formatCurrency(req.totalAmount, req.currency || currency)}
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onNavigate('rentals', { rentalsTab: 'pending' })}
                >
                  Review Request
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Recent Rentals & Activity Table */}
      <section className="drv-card" aria-labelledby="owner-recent-heading">
        <div className="drv-toolbar">
          <h2 id="owner-recent-heading" className="drv-section-title">
            Recent Rentals &amp; Activity
          </h2>
          <button type="button" className="drv-btn-link" onClick={() => onNavigate('rentals')}>
            <span>View All Rentals</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>

        {overview && overview.recentRentals.length > 0 ? (
          <div className="drv-table-wrap">
            <table className="drv-table">
              <thead>
                <tr>
                  <th>Rental ID</th>
                  <th>Vehicle</th>
                  <th>Renter</th>
                  <th>Period</th>
                  <th>Status</th>
                  <th className="right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {overview.recentRentals.map((rt) => (
                  <tr key={rt.id}>
                    <td style={{ fontWeight: 600 }}>{rt.rentalCode}</td>
                    <td>
                      {rt.vehicleName} ({rt.vehicleNo})
                    </td>
                    <td>{rt.renterName}</td>
                    <td>{formatPeriodRange(rt.startAt, rt.endAt)}</td>
                    <td>
                      <span
                        className={clsx(
                          'drv-pill',
                          (rt.status === 'active' || rt.status === 'completed') && 'green',
                          rt.status === 'pending' && 'amber',
                          (rt.status === 'declined' || rt.status === 'cancelled') && 'neutral',
                        )}
                      >
                        {rentalStatusLabel(rt.status)}
                      </span>
                    </td>
                    <td className="right" style={{ fontWeight: 600 }}>
                      {formatCurrency(rt.totalAmount, rt.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="drv-empty">
            <Truck size={28} aria-hidden="true" />
            <h3>No rental activity yet</h3>
            <p style={{ margin: 0 }}>
              Incoming rental requests, active handovers, and completed vehicle rentals will appear
              here.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
