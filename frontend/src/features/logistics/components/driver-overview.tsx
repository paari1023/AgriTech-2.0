'use client';

import { ArrowRight, CheckCircle2, Clock, MapPin, RefreshCw, ShieldCheck, Truck } from 'lucide-react';
import { clsx } from 'clsx';
import { Badge, Button } from '@/components/ui';
import type { DriverSection, DriverWorkspaceOverview } from '@/types/driver';
import {
  deliveryStatusLabel,
  formatCurrency,
  formatDistanceKm,
  formatMonthYear,
  formatQuantityKg,
  formatShortDate,
  isLicenceExpired,
  resolveDriverVerificationDisplay,
} from '../constants';
import { useDriverJobs } from '../api/hooks';

type DriverOverviewProps = {
  overview: DriverWorkspaceOverview | null;
  fallbackName: string;
  loading: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => void;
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
  isRefreshing = false,
  onRefresh,
  onNavigate,
  onOpenStatusUpdate,
}: DriverOverviewProps) {
  const fullName = overview?.driver.name || fallbackName;
  const firstName = fullName.trim().split(/\s+/)[0] || 'Driver';
  const activeRoute = overview?.activeRoute ?? null;
  const currency = overview?.currency || 'LKR';
  const regionLabel = [overview?.driver.city, overview?.driver.district].filter(Boolean).join(', ');
  const jobsQuery = useDriverJobs();
  const openOffers = (jobsQuery.data?.available ?? []).slice(0, 3);
  const activeInTransit =
    activeRoute && (activeRoute.status === 'in_transit' || activeRoute.status === 'arrived');
  const availabilityLabel =
    loading && !overview
      ? 'Loading...'
      : activeInTransit
        ? 'On Delivery'
        : activeRoute
          ? 'Awaiting Pickup'
          : overview?.driver.isAvailable
            ? 'Available'
            : 'Off Duty';
  const availabilityVariant =
    loading && !overview
      ? 'neutral'
      : activeInTransit
        ? 'warning'
        : activeRoute
          ? 'default'
          : overview?.driver.isAvailable
            ? 'success'
            : 'neutral';

  const progressPct =
    activeRoute && activeRoute.stopCount > 0
      ? Math.round((activeRoute.completedStops / activeRoute.stopCount) * 100)
      : 0;

  const verificationDisplay = resolveDriverVerificationDisplay(overview?.driver);

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Welcome back, {firstName}!</h1>
          <p className="drv-page-sub">
            Drive safely today. Track your assignments, routes, and earnings.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Badge variant={availabilityVariant}>{availabilityLabel}</Badge>
          <div className="drv-region-pill">
            <MapPin size={14} aria-hidden="true" />
            <span>{regionLabel || 'Sri Lanka Logistics Network'}</span>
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
          Loading your driver overview...
        </div>
      ) : null}

      {/* Eligibility Blocker Banner (shown even when an active delivery exists) */}
      {overview?.eligibility && !overview.eligibility.eligible ? (
        <div
          className="drv-alert info"
          role="status"
          style={{ marginBottom: 16, background: '#fef4e2', borderColor: '#e6cfa3', color: '#6b4210' }}
        >
          <span>
            <strong>Job eligibility:</strong>{' '}
            {overview.eligibility.primaryMessage ||
              'Complete your license verification and go On Duty to accept new jobs.'}
          </span>
          <button
            type="button"
            className="drv-btn-link"
            onClick={() => onNavigate('profile')}
          >
            Review Profile &amp; License
          </button>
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
        <section className="drv-active-banner" aria-label="Driver eligibility and job status">
          <div>
            <p className="drv-banner-eyebrow">
              {overview?.eligibility && !overview.eligibility.eligible
                ? 'Action Required Before Accepting Jobs'
                : 'Ready for Dispatch'}
            </p>
            <h2 className="drv-banner-title">
              {overview?.eligibility && !overview.eligibility.eligible
                ? overview.eligibility.primaryMessage ||
                  'Complete verification and go On Duty to accept jobs'
                : 'No active route in transit right now'}
            </h2>
            <p className="drv-banner-meta" style={{ margin: 0 }}>
              {overview?.eligibility && !overview.eligibility.eligible
                ? 'You can view and complete your Driver workspace now. Offers become acceptable once all requirements are met.'
                : 'Review open transport offers in My Jobs to accept your next assignment.'}
            </p>
          </div>
          <div className="drv-banner-actions">
            {overview?.eligibility &&
            !overview.eligibility.eligible &&
            (overview.eligibility.primaryBlocker === 'profile_incomplete' ||
              overview.eligibility.primaryBlocker === 'verification_pending' ||
              overview.eligibility.primaryBlocker === 'verification_rejected' ||
              overview.eligibility.primaryBlocker === 'licence_expired') ? (
              <button
                type="button"
                className="drv-btn-primary"
                onClick={() => onNavigate('profile')}
              >
                Review Profile &amp; License
              </button>
            ) : (
              <button type="button" className="drv-btn-primary" onClick={() => onNavigate('jobs')}>
                Browse Available Offers
              </button>
            )}
          </div>
        </section>
      ) : null}

      {/* 4 KPI Cards */}
      <div className="drv-kpi-grid-4">
        <div className="drv-card">
          <div className="drv-kpi-label">Active Job</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {loading && !overview ? '—' : activeRoute ? activeRoute.batchCode : 'None'}
            </span>
            {activeRoute ? (
              <span className="drv-pill green">{deliveryStatusLabel(activeRoute.status)}</span>
            ) : null}
          </div>
          <div className="drv-kpi-sub">
            {loading && !overview
              ? 'Loading assignment...'
              : activeRoute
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
              {loading && !overview
                ? '—'
                : `${overview?.availableOffersCount ?? 0} New Offers`}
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
              {loading && !overview ? '—' : formatCurrency(overview?.todayEarnings ?? 0, currency)}
            </span>
          </div>
          <div className="drv-kpi-sub">
            {loading && !overview
              ? 'Loading earnings...'
              : `+ ${formatCurrency(overview?.pendingEarnings ?? 0, currency)} pending`}
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">License Status</div>
          <div className="drv-kpi-row">
            <span
              className="drv-kpi-value"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 20 }}
            >
              {loading && !overview ? (
                <Clock size={20} color="#5f6f62" aria-hidden="true" />
              ) : verificationDisplay.state === 'verified' ? (
                <CheckCircle2 size={20} color="#2f8539" aria-hidden="true" />
              ) : (
                <Clock size={20} color="#9c5b10" aria-hidden="true" />
              )}
              <span>{loading && !overview ? 'Loading...' : verificationDisplay.label}</span>
            </span>
          </div>
          <div className="drv-kpi-sub">
            {overview?.driver.licenceExpiry ? (
              isLicenceExpired(overview.driver.licenceExpiry) ? (
                <span style={{ color: '#b42318', fontWeight: 600 }}>
                  Expired {formatMonthYear(overview.driver.licenceExpiry)}
                </span>
              ) : (
                `Valid until ${formatMonthYear(overview.driver.licenceExpiry)}`
              )
            ) : (
              'Add license expiry in Profile'
            )}
          </div>
        </div>
      </div>

      {/* Available Job Opportunities when no active route */}
      {!activeRoute && openOffers.length > 0 ? (
        <section
          className="drv-card"
          aria-labelledby="drv-open-offers-heading"
          style={{ marginBottom: 18 }}
        >
          <div className="drv-toolbar">
            <h2 id="drv-open-offers-heading" className="drv-section-title">
              Available Job Opportunities
            </h2>
            <button type="button" className="drv-btn-link" onClick={() => onNavigate('jobs')}>
              <span>Browse All Jobs</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {openOffers.map((offer) => (
              <div
                key={offer.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-[#dce4dc] bg-[#fbfaf4] p-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-xs text-[#093B18]">{offer.shipmentCode}</strong>
                    <Badge variant="default">
                      {formatCurrency(offer.offeredFee, offer.currency || currency)}
                    </Badge>
                  </div>
                  <p className="m-0 text-xs font-medium text-[#1a241d]">
                    {offer.pickupLabel} → {offer.dropLabel}
                  </p>
                  <p className="m-0 text-[11px] text-[#556358]">
                    {offer.produceSummary || 'Agricultural cargo'}
                    {offer.cargoQty > 0 ? ` · ${formatQuantityKg(offer.cargoQty)}` : ''}
                    {offer.distanceKm > 0 ? ` · ${formatDistanceKm(offer.distanceKm)}` : ''}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => onNavigate('jobs')}>
                  Review Offer
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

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

      {overview && verificationDisplay.state !== 'verified' ? (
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
