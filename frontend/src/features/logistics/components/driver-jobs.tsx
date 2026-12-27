'use client';

import { useState } from 'react';
import { Briefcase, Calendar, Clock, MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import type { DeliveryJob } from '@/types/driver';
import {
  deliveryStatusLabel,
  formatColomboDateTime,
  formatCurrency,
  formatDateTime,
  formatDistanceKm,
  formatExpiryCountdown,
  formatQuantityKg,
} from '../constants';
import { useAcceptDriverOffer, useDeclineDriverOffer, useDriverJobs } from '../api/hooks';

type JobTab = 'available' | 'active' | 'completed';

type DriverJobsProps = {
  regionLabel: string;
  refreshKey: number;
  onChanged: () => void;
  onOpenStatusUpdate: (delivery: {
    deliveryId: string;
    shipmentCode: string;
    status: string;
    cargoQty?: number;
  }) => void;
};

export function DriverJobs({ regionLabel, onChanged, onOpenStatusUpdate }: DriverJobsProps) {
  const [userPickedTab, setUserPickedTab] = useState<JobTab | null>(() => {
    if (typeof window === 'undefined') return null;
    const param = new URLSearchParams(window.location.search).get('jobTab');
    return param === 'available' || param === 'active' || param === 'completed' ? param : null;
  });
  const jobsQuery = useDriverJobs();
  const acceptMutation = useAcceptDriverOffer();
  const declineMutation = useDeclineDriverOffer();
  const jobs = jobsQuery.data ?? null;
  const tab: JobTab =
    userPickedTab ?? (jobs && jobs.active.length > 0 ? 'active' : 'available');
  const setTab = (next: JobTab) => {
    setUserPickedTab(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('jobTab', next);
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  };
  const loading = jobsQuery.isPending;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [feedback, setFeedback] = useState('');
  const error =
    actionError ||
    (jobsQuery.error ? getErrorMessage(jobsQuery.error, 'Unable to load transport jobs.') : '');

  async function handleAccept(job: DeliveryJob) {
    setBusyId(job.id);
    setActionError('');
    setFeedback('');
    try {
      await acceptMutation.mutateAsync(job.id);
      setFeedback(`Accepted ${job.shipmentCode}. Moved to Assigned & Active.`);
      setTab('active');
      onChanged();
    } catch (problem) {
      setActionError(getErrorMessage(problem, 'Unable to accept this offer.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDecline(job: DeliveryJob) {
    setBusyId(job.id);
    setActionError('');
    setFeedback('');
    try {
      await declineMutation.mutateAsync({ deliveryId: job.id });
      setFeedback(`Declined ${job.shipmentCode}.`);
      onChanged();
    } catch (problem) {
      setActionError(getErrorMessage(problem, 'Unable to decline this offer.'));
    } finally {
      setBusyId(null);
    }
  }

  const list: DeliveryJob[] =
    tab === 'available'
      ? (jobs?.available ?? [])
      : tab === 'active'
        ? (jobs?.active ?? [])
        : (jobs?.completed ?? []);

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">My Jobs</h1>
          <p className="drv-page-sub">
            Review available transport offers, manage assigned shipments, and update delivery
            progress.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Logistics Network'}</span>
        </div>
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

      <div className="drv-tabs" role="tablist" aria-label="Job categories">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'available'}
          className={clsx('drv-tab-btn', tab === 'available' && 'active')}
          onClick={() => setTab('available')}
        >
          <span>Available Offers</span>
          <span className="drv-tab-count">{jobs?.counts.available ?? 0}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'active'}
          className={clsx('drv-tab-btn', tab === 'active' && 'active')}
          onClick={() => setTab('active')}
        >
          <span>Assigned &amp; Active</span>
          <span className="drv-tab-count">{jobs?.counts.active ?? 0}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'completed'}
          className={clsx('drv-tab-btn', tab === 'completed' && 'active')}
          onClick={() => setTab('completed')}
        >
          <span>Completed</span>
          <span className="drv-tab-count">{jobs?.counts.completed ?? 0}</span>
        </button>
      </div>

      {loading && !jobs ? (
        <div className="drv-card drv-empty" role="status">
          Loading transport jobs...
        </div>
      ) : list.length === 0 ? (
        <div className="drv-card drv-empty">
          <Briefcase size={28} aria-hidden="true" />
          <h3>
            {tab === 'available'
              ? 'No open transport offers right now'
              : tab === 'active'
                ? 'No assigned or active shipments'
                : 'No completed shipments yet'}
          </h3>
          <p style={{ margin: 0 }}>
            {tab === 'available'
              ? jobs?.eligibility && !jobs.eligibility.eligible
                ? jobs.eligibility.primaryMessage ||
                  'Complete verification and go On Duty to receive transport offers.'
                : 'New dispatch offers matching your operating region will appear here automatically.'
              : tab === 'active'
                ? 'Accept an available offer to begin a shipment.'
                : 'Completed handovers will be archived here with payout records.'}
          </p>
        </div>
      ) : (
        <div className="drv-job-list">
          {list.map((job) => {
            const expiryText =
              tab === 'available' ? formatExpiryCountdown(job.offerExpiresAt) : null;
            const isBusy = busyId === job.id;
            return (
              <article key={job.id} className="drv-job-card">
                <div style={{ minWidth: 0, flex: '1 1 360px' }}>
                  <div className="drv-job-pills">
                    <span className="drv-pill neutral" style={{ fontWeight: 700 }}>
                      {job.shipmentCode}
                    </span>
                    <span className="drv-pill neutral">{job.produceSummary}</span>
                    <span className="drv-pill neutral">
                      {formatQuantityKg(job.cargoQty)}
                      {job.crateCount ? ` (${job.crateCount} Crates)` : ''}
                    </span>
                    {expiryText ? (
                      <span className="drv-pill amber">
                        <Clock size={12} aria-hidden="true" />
                        <span>{expiryText}</span>
                      </span>
                    ) : null}
                    {tab !== 'available' ? (
                      <span
                        className={clsx('drv-pill', job.status === 'completed' ? 'green' : 'blue')}
                      >
                        {deliveryStatusLabel(job.status)}
                      </span>
                    ) : null}
                  </div>

                  <div className="drv-job-details">
                    <div>
                      <span className="drv-job-meta-label">Route</span>
                      <span className="drv-job-meta-val">
                        <MapPin size={14} aria-hidden="true" />
                        <span>
                          {job.pickupLabel} → {job.dropLabel}
                          {job.distanceKm > 0 ? ` (${formatDistanceKm(job.distanceKm)})` : ''}
                        </span>
                      </span>
                    </div>
                    <div>
                      <span className="drv-job-meta-label">
                        {tab === 'completed' ? 'Completed' : 'Pickup'}
                      </span>
                      <span className="drv-job-meta-val">
                        <Calendar size={14} aria-hidden="true" />
                        <span>
                          {tab === 'completed'
                            ? formatDateTime(job.completedAt)
                            : formatColomboDateTime(job.scheduledPickupAt)
                              ? `${formatColomboDateTime(job.scheduledPickupAt)} (Sri Lanka time)`
                              : 'Pickup time not set'}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="drv-job-right">
                  <div style={{ textAlign: 'right' }}>
                    <span className="drv-job-meta-label">
                      {tab === 'available' ? 'Offered Fee' : 'Transport Fee'}
                    </span>
                    <div className="drv-job-fee">
                      {job.offeredFee > 0
                        ? formatCurrency(job.offeredFee, job.currency)
                        : 'Fee not set'}
                    </div>
                  </div>

                  {tab === 'available' ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="drv-btn-primary"
                        disabled={isBusy}
                        onClick={() => void handleAccept(job)}
                      >
                        {isBusy ? 'Processing...' : 'Accept Job'}
                      </button>
                      <button
                        type="button"
                        className="drv-btn-outline"
                        disabled={isBusy}
                        onClick={() => void handleDecline(job)}
                      >
                        Decline
                      </button>
                    </div>
                  ) : tab === 'active' ? (
                    <button
                      type="button"
                      className="drv-btn-primary"
                      onClick={() =>
                        onOpenStatusUpdate({
                          deliveryId: job.id,
                          shipmentCode: job.shipmentCode,
                          status: job.status,
                          cargoQty: job.cargoQty,
                        })
                      }
                    >
                      Update Delivery Status
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
