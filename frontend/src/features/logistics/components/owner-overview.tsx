'use client';

import { ArrowRight, CheckCircle2, Clock, MapPin, Truck } from 'lucide-react';
import { clsx } from 'clsx';
import type { OwnerSection, VehicleOwnerOverview } from '@/types/vehicle-owner';
import { formatCurrency, formatDateTime, formatShortDate } from '../constants';

type OwnerOverviewProps = {
  overview: VehicleOwnerOverview | null;
  fallbackName: string;
  loading: boolean;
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

export function OwnerOverview({ overview, fallbackName, loading, onNavigate }: OwnerOverviewProps) {
  const fullName = overview?.owner.name || fallbackName;
  const firstName = fullName.trim().split(/\s+/)[0] || 'Owner';
  const currency = overview?.currency || 'LKR';
  const activeRental = overview?.activeRental ?? null;
  const isVerified = overview?.owner.verificationStatus === 'verified';
  const regionLabel = [overview?.owner.city, overview?.owner.district].filter(Boolean).join(', ');

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Welcome back, {firstName}!</h1>
          <p className="drv-page-sub">
            Monitor your registered vehicles, incoming rental requests, and recorded rental payouts.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Fleet Network'}</span>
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
        <section className="drv-active-banner" aria-label="No active rental">
          <div>
            <p className="drv-banner-eyebrow">Fleet Ready</p>
            <h2 className="drv-banner-title">No active vehicle rental in progress</h2>
            <p className="drv-banner-meta" style={{ margin: 0 }}>
              Register and list your agricultural transport vehicles to receive verified driver
              rental requests.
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
              {overview?.totalVehicles ?? 0}{' '}
              {(overview?.totalVehicles ?? 0) === 1 ? 'Vehicle' : 'Vehicles'}
            </span>
          </div>
          <div className="drv-kpi-sub">
            {overview?.availableVehicles ?? 0} available · {overview?.rentedOutVehicles ?? 0} rented
            out
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Pending Rental Requests</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {overview?.pendingRequestsCount ?? 0}{' '}
              {(overview?.pendingRequestsCount ?? 0) === 1 ? 'New Request' : 'New Requests'}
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
                : `${overview.pendingVehicles} vehicle(s) pending doc review`
              : 'Add your first vehicle to begin'}
          </div>
        </div>
      </div>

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
