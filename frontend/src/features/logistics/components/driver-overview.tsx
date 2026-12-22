'use client';

import { ArrowRight, CheckCircle2, Clock, MapPin, ShieldCheck, Truck } from 'lucide-react';
import { clsx } from 'clsx';
import type { DriverSection, DriverWorkspaceOverview } from '@/types/driver';
import {
  deliveryStatusLabel,
  formatCurrency,
  formatDistanceKm,
  formatMonthYear,
  formatQuantityKg,
  formatShortDate,
  verificationStatusLabel,
} from '../constants';

type DriverOverviewProps = {
  overview: DriverWorkspaceOverview | null;
  fallbackName: string;
  loading: boolean;
  onNavigate: (section: DriverSection) => void;
  onOpenStatusUpdate: (delivery: {
    deliveryId: string;
    shipmentCode: string;
    status: string;
    cargoQty?: number;
  }) => void;
};

export function DriverOverview({
  overview,
  fallbackName,
  loading,
  onNavigate,
  onOpenStatusUpdate,
}: DriverOverviewProps) {
  const fullName = overview?.driver.name || fallbackName;
  const firstName = fullName.trim().split(/\s+/)[0] || 'Driver';
  const activeRoute = overview?.activeRoute ?? null;
  const currency = overview?.currency || 'LKR';
  const regionLabel = [overview?.driver.city, overview?.driver.district].filter(Boolean).join(', ');

  const progressPct =
    activeRoute && activeRoute.stopCount > 0
      ? Math.round((activeRoute.completedStops / activeRoute.stopCount) * 100)
      : 0;

  const verificationStatus = overview?.driver.verificationStatus || 'pending';

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Welcome back, {firstName}!</h1>
          <p className="drv-page-sub">
            Drive safely today. Track your assignments, routes, and earnings.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Logistics Network'}</span>
        </div>
      </div>

      {loading && !overview ? (
        <div className="drv-card drv-empty" role="status">
          Loading your driver overview...
        </div>
      ) : null}

      {/* Active Route Banner */}
      {activeRoute ? (
        <section className="drv-active-banner" aria-label="Active route">
          <div>
            <p className="drv-banner-eyebrow">
              Active Route · {deliveryStatusLabel(activeRoute.status)}
            </p>
            <h2 className="drv-banner-title">
              {activeRoute.batchCode} · {activeRoute.title}
              {activeRoute.totalDistanceKm > 0
                ? ` (${formatDistanceKm(activeRoute.totalDistanceKm)})`
                : ''}
            </h2>
            <div className="drv-banner-meta">
              <span>
                Produce: {activeRoute.produceSummary || 'Assigned cargo'}
                {activeRoute.totalCargoKg > 0
                  ? ` · ${formatQuantityKg(activeRoute.totalCargoKg)}`
                  : ''}
              </span>
              <span className="drv-pill green">{deliveryStatusLabel(activeRoute.status)}</span>
              {activeRoute.activeStop ? (
                <span>
                  Current Stop: Stop {activeRoute.activeStop.stopOrder}:{' '}
                  {activeRoute.activeStop.locationLabel}
                  {activeRoute.nextStop ? ` (Next: ${activeRoute.nextStop.locationLabel})` : ''}
                </span>
              ) : null}
            </div>
          </div>

          <div className="drv-banner-actions">
            <button type="button" className="drv-btn-primary" onClick={() => onNavigate('routes')}>
              View Route Map
            </button>
            {activeRoute.activeStop ? (
              <button
                type="button"
                className="drv-btn-outline"
                onClick={() =>
                  onOpenStatusUpdate({
                    deliveryId: activeRoute.activeStop!.deliveryId,
                    shipmentCode: activeRoute.activeStop!.shipmentCode,
                    status: activeRoute.activeStop!.status,
                    cargoQty: activeRoute.activeStop!.cargoQty,
                  })
                }
              >
                Update Delivery Status
              </button>
            ) : null}
          </div>
        </section>
      ) : !loading ? (
        <section className="drv-active-banner" aria-label="No active route">
          <div>
            <p className="drv-banner-eyebrow">Ready for Dispatch</p>
            <h2 className="drv-banner-title">No active route in transit right now</h2>
            <p className="drv-banner-meta" style={{ margin: 0 }}>
              Review open transport offers in My Jobs to accept your next assignment.
            </p>
          </div>
          <div className="drv-banner-actions">
            <button type="button" className="drv-btn-primary" onClick={() => onNavigate('jobs')}>
              Browse Available Offers
            </button>
          </div>
        </section>
      ) : null}

      {/* 4 KPI Cards */}
      <div className="drv-kpi-grid-4">
        <div className="drv-card">
          <div className="drv-kpi-label">Active Job</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">{activeRoute ? activeRoute.batchCode : 'None'}</span>
            {activeRoute ? (
              <span className="drv-pill green">{deliveryStatusLabel(activeRoute.status)}</span>
            ) : null}
          </div>
          <div className="drv-kpi-sub">
            {activeRoute
              ? `${activeRoute.completedStops}/${activeRoute.stopCount} stops completed`
              : 'No active batch assigned'}
          </div>
          <div className="drv-progress-track" aria-hidden="true">
            <div className="drv-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Available Offers</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {overview ? `${overview.availableOffersCount} New Offers` : '0 New Offers'}
            </span>
          </div>
          <div className="drv-kpi-sub">
            <button type="button" className="drv-btn-link" onClick={() => onNavigate('jobs')}>
              <span>View Jobs</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Today&apos;s Earnings</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {formatCurrency(overview?.todayEarnings ?? 0, currency)}
            </span>
          </div>
          <div className="drv-kpi-sub">
            + {formatCurrency(overview?.pendingEarnings ?? 0, currency)} pending
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">License Status</div>
          <div className="drv-kpi-row">
            <span
              className="drv-kpi-value"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 20 }}
            >
              {verificationStatus === 'verified' ? (
                <CheckCircle2 size={20} color="#2f8539" aria-hidden="true" />
              ) : (
                <Clock size={20} color="#9c5b10" aria-hidden="true" />
              )}
              <span>{verificationStatusLabel(verificationStatus)}</span>
            </span>
          </div>
          <div className="drv-kpi-sub">
            {overview?.driver.licenceExpiry
              ? `Valid until ${formatMonthYear(overview.driver.licenceExpiry)}`
              : 'Add license expiry in Profile'}
          </div>
        </div>
      </div>

      {/* Recent Deliveries & Earnings Table */}
      <section className="drv-card" aria-labelledby="drv-recent-heading">
        <div className="drv-toolbar">
          <h2 id="drv-recent-heading" className="drv-section-title">
            Recent Deliveries &amp; Earnings
          </h2>
          <button type="button" className="drv-btn-link" onClick={() => onNavigate('earnings')}>
            <span>Full Ledger</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>

        {overview && overview.recentDeliveries.length > 0 ? (
          <div className="drv-table-wrap">
            <table className="drv-table">
              <thead>
                <tr>
                  <th>Route / Job ID</th>
                  <th>Date</th>
                  <th>Route</th>
                  <th>Quantity</th>
                  <th>Status</th>
                  <th className="right">Earnings</th>
                </tr>
              </thead>
              <tbody>
                {overview.recentDeliveries.map((entry) => (
                  <tr key={entry.id}>
                    <td style={{ fontWeight: 600 }}>{entry.shipmentCode}</td>
                    <td>{formatShortDate(entry.date)}</td>
                    <td>{entry.routeLabel}</td>
                    <td>{formatQuantityKg(entry.cargoQty)}</td>
                    <td>
                      <span
                        className={clsx(
                          'drv-pill',
                          entry.status === 'completed' && 'green',
                          entry.status === 'paid_out' && 'blue',
                          entry.status !== 'completed' && entry.status !== 'paid_out' && 'amber',
                        )}
                      >
                        {deliveryStatusLabel(entry.status)}
                      </span>
                    </td>
                    <td className="right" style={{ fontWeight: 600 }}>
                      {formatCurrency(entry.amount, entry.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="drv-empty">
            <Truck size={28} aria-hidden="true" />
            <h3>No delivery history yet</h3>
            <p style={{ margin: 0 }}>
              Completed and active deliveries linked to your driver account will appear here.
            </p>
          </div>
        )}
      </section>

      {verificationStatus !== 'verified' ? (
        <div className="drv-alert info" style={{ marginTop: 18, marginBottom: 0 }} role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={16} aria-hidden="true" />
            Keep your commercial license details updated in Profile &amp; License for verification.
          </span>
          <button type="button" className="drv-btn-link" onClick={() => onNavigate('profile')}>
            Review License
          </button>
        </div>
      ) : null}
    </div>
  );
}
