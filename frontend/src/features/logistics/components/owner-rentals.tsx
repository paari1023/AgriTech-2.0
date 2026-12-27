'use client';

import { useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Calendar,
  CircleDollarSign,
  FileText,
  Gauge,
  MapPin,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import type { VehicleRental } from '@/types/vehicle-owner';
import { formatCurrency, formatDateTime } from '../constants';
import { completeReturnSchema } from '../schemas';
import {
  useApproveRental,
  useCompleteRentalReturn,
  useDeclineRental,
  useOwnerRentals,
} from '../api/hooks';

type RentalFilterTab = 'all' | 'pending' | 'active';

type OwnerRentalsProps = {
  regionLabel: string;
  refreshKey: number;
  initialTab?: RentalFilterTab;
  onChanged: () => void;
};

function rentalDayCount(startIso: string, endIso: string): number {
  const diff = Date.parse(endIso) - Date.parse(startIso);
  if (Number.isNaN(diff) || diff <= 0) return 1;
  return Math.max(1, Math.ceil(diff / 86400000));
}

export function OwnerRentals({ regionLabel, initialTab = 'all', onChanged }: OwnerRentalsProps) {
  const [tab, setTab] = useState<RentalFilterTab>(initialTab);
  const rentalsQuery = useOwnerRentals();
  const approveMutation = useApproveRental();
  const declineMutation = useDeclineRental();
  const completeReturnMutation = useCompleteRentalReturn();
  const rentals = rentalsQuery.data ?? null;
  const loading = rentalsQuery.isPending;
  const [busyId, setBusyId] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'approve' | 'decline';
    rental: VehicleRental;
  } | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [returnTarget, setReturnTarget] = useState<VehicleRental | null>(null);
  const [odometerKm, setOdometerKm] = useState('');
  const [conditionNote, setConditionNote] = useState('');
  const returnSaving = completeReturnMutation.isPending;
  const [actionError, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const error =
    actionError ||
    (rentalsQuery.error
      ? getErrorMessage(rentalsQuery.error, 'Unable to load vehicle rentals.')
      : '');

  async function handleApprove(rental: VehicleRental) {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusyId(rental.id);
    setError('');
    setFeedback('');
    try {
      await approveMutation.mutateAsync(rental.id);
      setFeedback(`Approved rental ${rental.rentalCode}. Vehicle marked as active rental.`);
      setConfirmAction(null);
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to approve rental request.'));
    } finally {
      inFlightRef.current = false;
      setBusyId(null);
    }
  }

  async function handleDecline(rental: VehicleRental, reason?: string) {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusyId(rental.id);
    setError('');
    setFeedback('');
    try {
      await declineMutation.mutateAsync({
        rentalId: rental.id,
        reason: reason?.trim() || undefined,
      });
      setFeedback(`Declined rental request ${rental.rentalCode}.`);
      setConfirmAction(null);
      setDeclineReason('');
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to decline rental request.'));
    } finally {
      inFlightRef.current = false;
      setBusyId(null);
    }
  }

  async function handleCompleteReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!returnTarget || inFlightRef.current) return;
    inFlightRef.current = true;
    setError('');
    setFeedback('');

    const parsed = completeReturnSchema.safeParse({ odometerKm, conditionNote });
    if (!parsed.success) {
      inFlightRef.current = false;
      setError(parsed.error.issues[0]?.message ?? 'Please check your return inspection input.');
      return;
    }

    let numericOdo: number | undefined;
    if (odometerKm.trim() !== '') {
      const val = Number(odometerKm);
      if (!Number.isFinite(val) || val < 0) {
        inFlightRef.current = false;
        setError('Odometer reading must be 0 or greater.');
        return;
      }
      numericOdo = val;
    }

    try {
      await completeReturnMutation.mutateAsync({
        rentalId: returnTarget.id,
        payload: {
          odometerKm: numericOdo,
          conditionNote: parsed.data.conditionNote || undefined,
        },
      });
      setFeedback(
        `Completed return for ${returnTarget.rentalCode}. Funds released and vehicle marked available.`,
      );
      setReturnTarget(null);
      setOdometerKm('');
      setConditionNote('');
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to complete vehicle return.'));
    } finally {
      inFlightRef.current = false;
    }
  }

  const list: VehicleRental[] =
    tab === 'pending'
      ? (rentals?.pending ?? [])
      : tab === 'active'
        ? (rentals?.active ?? [])
        : (rentals?.all ?? []);

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Rentals</h1>
          <p className="drv-page-sub">
            Review incoming vehicle rental requests and manage active rentals.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Fleet Network'}</span>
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

      <div className="drv-segmented" role="tablist" aria-label="Rental status filter">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'all'}
          className={clsx('drv-seg-btn', tab === 'all' && 'active')}
          onClick={() => setTab('all')}
        >
          All Rentals ({rentals?.counts.all ?? 0})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'pending'}
          className={clsx('drv-seg-btn', tab === 'pending' && 'active')}
          onClick={() => setTab('pending')}
        >
          Pending Requests ({rentals?.counts.pending ?? 0})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'active'}
          className={clsx('drv-seg-btn', tab === 'active' && 'active')}
          onClick={() => setTab('active')}
        >
          Active Rentals ({rentals?.counts.active ?? 0})
        </button>
      </div>

      {loading && !rentals ? (
        <div className="drv-card drv-empty" role="status">
          Loading vehicle rentals...
        </div>
      ) : list.length === 0 ? (
        <div className="drv-card drv-empty">
          <FileText size={28} aria-hidden="true" />
          <h3>
            {tab === 'pending'
              ? 'No pending rental requests'
              : tab === 'active'
                ? 'No active rentals right now'
                : 'No incoming or active rentals'}
          </h3>
          <p style={{ margin: 0 }}>
            When verified drivers request to rent one of your listed vehicles, requests will appear
            here for approval.
          </p>
        </div>
      ) : (
        <div className="drv-job-list">
          {list.map((rental) => {
            const isPending = rental.status === 'pending';
            const isActive = rental.status === 'active';
            const days = rentalDayCount(rental.startAt, rental.endAt);
            const isBusy = busyId === rental.id;

            return (
              <article key={rental.id} className="drv-rental-card">
                <div className="drv-vehicle-top">
                  <h2 className="drv-section-title" style={{ fontSize: 16 }}>
                    {isPending
                      ? `Incoming Rental Request · ${rental.rentalCode}`
                      : `Active Rental · In Progress · ${rental.rentalCode}`}
                  </h2>
                  <span className="drv-pill green">
                    {isPending
                      ? rental.renterVerified
                        ? 'New request · driver verified'
                        : 'New request'
                      : 'Active'}
                  </span>
                </div>

                <div className="drv-rental-meta">
                  <div className="drv-rental-meta-row">
                    <Truck aria-hidden="true" />
                    <span>
                      Vehicle: <strong>{rental.vehicleName}</strong> ({rental.vehicleNo})
                    </span>
                  </div>

                  <div className="drv-rental-meta-row">
                    <Users aria-hidden="true" />
                    {isPending ? (
                      <span>
                        Requester: <strong>{rental.renterName}</strong>
                        {rental.renterVerified ? ' (Verified Driver' : ' (Registered Driver'}
                        {rental.renterRating ? ` · ${rental.renterRating}★` : ''}
                        {')'}
                      </span>
                    ) : (
                      <span>
                        Rented by: <strong>{rental.renterName}</strong>
                        {rental.handoverAt
                          ? ` · Handover completed ${formatDateTime(rental.handoverAt)}`
                          : ''}
                        {` · Return due ${formatDateTime(rental.endAt)}`}
                      </span>
                    )}
                  </div>

                  {isPending ? (
                    <>
                      <div className="drv-rental-meta-row">
                        <Calendar aria-hidden="true" />
                        <span>
                          Period: <strong>{formatDateTime(rental.startAt)}</strong> →{' '}
                          <strong>{formatDateTime(rental.endAt)}</strong> ({days}{' '}
                          {days === 1 ? 'Day' : 'Days'})
                        </span>
                      </div>
                      {rental.purpose ? (
                        <div className="drv-rental-meta-row">
                          <ArrowRight aria-hidden="true" />
                          <span>Purpose: {rental.purpose}</span>
                        </div>
                      ) : null}
                      <div className="drv-rental-meta-row">
                        <CircleDollarSign aria-hidden="true" />
                        <span>
                          Offered Fee:{' '}
                          <strong style={{ color: '#144d2a' }}>
                            {formatCurrency(rental.totalAmount, rental.currency)}
                          </strong>{' '}
                          ({formatCurrency(rental.dailyRate, rental.currency)}/day · protected
                          booking)
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="drv-rental-meta-row">
                      <Gauge aria-hidden="true" />
                      <span>Return inspection &amp; handover tracking active</span>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {isPending ? (
                    <>
                      <button
                        type="button"
                        className="drv-btn-primary"
                        disabled={isBusy}
                        onClick={() => setConfirmAction({ type: 'approve', rental })}
                      >
                        {isBusy ? 'Approving...' : 'Approve Rental'}
                      </button>
                      <button
                        type="button"
                        className="drv-btn-outline"
                        disabled={isBusy}
                        onClick={() => {
                          setDeclineReason('');
                          setConfirmAction({ type: 'decline', rental });
                        }}
                      >
                        Decline
                      </button>
                    </>
                  ) : isActive ? (
                    <button
                      type="button"
                      className="drv-btn-outline"
                      onClick={() => {
                        setReturnTarget(rental);
                        setOdometerKm('');
                        setConditionNote('');
                      }}
                    >
                      Inspect / Complete Return
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {returnTarget ? (
        <div
          className="drv-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-return-title"
        >
          <div className="drv-modal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 id="owner-return-title" className="drv-section-title">
                  Inspect &amp; Complete Return
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
                  {returnTarget.rentalCode} · {returnTarget.vehicleName} ({returnTarget.vehicleNo})
                </p>
                <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#144d2a', fontWeight: 600 }}>
                  {formatDateTime(returnTarget.startAt)} → {formatDateTime(returnTarget.endAt)} (
                  {rentalDayCount(returnTarget.startAt, returnTarget.endAt)}{' '}
                  {rentalDayCount(returnTarget.startAt, returnTarget.endAt) === 1 ? 'Day' : 'Days'}) ·{' '}
                  {formatCurrency(returnTarget.totalAmount, returnTarget.currency)}
                </p>
              </div>
              <button
                type="button"
                className="drv-notif-btn"
                aria-label="Close modal"
                onClick={() => setReturnTarget(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(event) => void handleCompleteReturn(event)}
              style={{ marginTop: 16, display: 'grid', gap: 14 }}
            >
              <div className="drv-field">
                <label htmlFor="ret-odometer">Return Odometer Reading (km, optional)</label>
                <input
                  id="ret-odometer"
                  type="number"
                  min="0"
                  step="0.1"
                  className="drv-input"
                  value={odometerKm}
                  onChange={(event) => setOdometerKm(event.target.value)}
                  placeholder="e.g. 45210"
                />
              </div>

              <div className="drv-field">
                <label htmlFor="ret-condition">Vehicle Condition Note (optional)</label>
                <textarea
                  id="ret-condition"
                  className="drv-textarea"
                  rows={3}
                  maxLength={300}
                  value={conditionNote}
                  onChange={(event) => setConditionNote(event.target.value)}
                  placeholder="Vehicle inspected and returned in good working condition..."
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="drv-btn-outline"
                  onClick={() => setReturnTarget(null)}
                  disabled={returnSaving}
                >
                  Cancel
                </button>
                <button type="submit" className="drv-btn-primary" disabled={returnSaving}>
                  {returnSaving ? 'Completing...' : 'Confirm Vehicle Return'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {confirmAction ? (
        <div
          className="drv-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-rental-confirm-title"
        >
          <div className="drv-modal" style={{ maxWidth: 460 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 id="owner-rental-confirm-title" className="drv-section-title">
                {confirmAction.type === 'approve'
                  ? 'Confirm Rental Approval'
                  : 'Confirm Rental Decline'}
              </h2>
              <button
                type="button"
                className="drv-notif-btn"
                aria-label="Close confirmation modal"
                disabled={busyId !== null}
                onClick={() => setConfirmAction(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 13.5, color: '#4c5e50' }}>
              {confirmAction.rental.rentalCode} · {confirmAction.rental.vehicleName} (
              {confirmAction.rental.vehicleNo})
            </p>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: '#144d2a', fontWeight: 600 }}>
              {formatDateTime(confirmAction.rental.startAt)} →{' '}
              {formatDateTime(confirmAction.rental.endAt)} (
              {rentalDayCount(confirmAction.rental.startAt, confirmAction.rental.endAt)}{' '}
              {rentalDayCount(confirmAction.rental.startAt, confirmAction.rental.endAt) === 1
                ? 'Day'
                : 'Days'}
              ) · {formatCurrency(confirmAction.rental.totalAmount, confirmAction.rental.currency)}
            </p>
            {confirmAction.type === 'decline' ? (
              <div className="drv-field" style={{ marginTop: 14 }}>
                <label htmlFor="decline-reason">Reason for declining (optional)</label>
                <textarea
                  id="decline-reason"
                  className="drv-textarea"
                  rows={2}
                  maxLength={240}
                  value={declineReason}
                  onChange={(event) => setDeclineReason(event.target.value)}
                  placeholder="Optional note for the requester..."
                />
              </div>
            ) : null}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button
                type="button"
                className="drv-btn-outline"
                disabled={busyId !== null}
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="drv-btn-primary"
                disabled={busyId !== null}
                onClick={() => {
                  if (confirmAction.type === 'approve') {
                    void handleApprove(confirmAction.rental);
                  } else {
                    void handleDecline(confirmAction.rental, declineReason);
                  }
                }}
              >
                {busyId !== null
                  ? confirmAction.type === 'approve'
                    ? 'Approving...'
                    : 'Declining...'
                  : confirmAction.type === 'approve'
                    ? 'Confirm Approve'
                    : 'Confirm Decline'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
