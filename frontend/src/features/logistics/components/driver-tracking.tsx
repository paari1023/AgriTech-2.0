'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { MapPin, X } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import { formatCompassHeading, formatRelativeTime } from '../constants';
import { gpsIssueSchema } from '../schemas';
import {
  useDriverTracking,
  useRecordTrackingPing,
  useReportGPSIssue,
  useSetLocationSharing,
} from '../api/hooks';
import { useModalHistory } from '../hooks/use-modal-history';

const DynamicDriverMap = dynamic(() => import('./driver-map').then((mod) => mod.DriverMap), {
  ssr: false,
  loading: () => (
    <div className="drv-map-wrap drv-empty" role="status">
      Loading live tracking map...
    </div>
  ),
});

type DriverTrackingProps = {
  regionLabel: string;
  refreshKey: number;
  onChanged: () => void;
};

export function DriverTracking({ regionLabel, onChanged }: DriverTrackingProps) {
  const trackingQuery = useDriverTracking();
  const sharingMutation = useSetLocationSharing();
  const pingMutation = useRecordTrackingPing();
  const reportIssueMutation = useReportGPSIssue();
  const telemetry = trackingQuery.data ?? null;
  const loading = trackingQuery.isPending;
  const toggling = sharingMutation.isPending;
  const [testingGPS, setTestingGPS] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueType, setIssueType] = useState('gps_signal_loss');
  const [issueDescription, setIssueDescription] = useState('');
  const [issueError, setIssueError] = useState('');
  const issueSubmitting = reportIssueMutation.isPending;
  const [actionError, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const issueModalRef = useRef<HTMLDivElement>(null);
  const issueDescRef = useRef<HTMLTextAreaElement>(null);
  const issueTriggerRef = useRef<HTMLButtonElement>(null);

  const closeIssueModal = useCallback(() => {
    if (issueSubmitting) return;
    setIssueOpen(false);
    setIssueType('gps_signal_loss');
    setIssueDescription('');
    setIssueError('');
    window.requestAnimationFrame(() => {
      issueTriggerRef.current?.focus();
    });
  }, [issueSubmitting]);

  useModalHistory(issueOpen, issueSubmitting, closeIssueModal);

  useEffect(() => {
    if (!issueOpen) return;
    const modal = issueModalRef.current;
    const focusables = modal?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    focusables?.[0]?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!issueSubmitting) {
          event.preventDefault();
          closeIssueModal();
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
  }, [issueOpen, issueSubmitting, closeIssueModal]);
  const error =
    actionError ||
    (trackingQuery.error
      ? getErrorMessage(trackingQuery.error, 'Unable to load tracking telemetry.')
      : '');

  async function handleToggleSharing() {
    if (!telemetry) return;
    setError('');
    setFeedback('');
    try {
      const next = !telemetry.sharingEnabled;
      const res = await sharingMutation.mutateAsync(next);
      setFeedback(
        res.sharingEnabled ? 'Live location sharing enabled.' : 'Live location sharing paused.',
      );
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to update live location sharing.'));
    }
  }

  function handleTestGPS() {
    setError('');
    setFeedback('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }

    setTestingGPS(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const speedKmh =
          position.coords.speed !== null && Number.isFinite(position.coords.speed)
            ? Math.max(0, Math.round(position.coords.speed * 3.6 * 10) / 10)
            : undefined;
        const headingDeg =
          position.coords.heading !== null && Number.isFinite(position.coords.heading)
            ? position.coords.heading
            : undefined;

        void pingMutation
          .mutateAsync({
            deliveryId: telemetry?.activeDeliveryId || undefined,
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracyMeters: Math.round(position.coords.accuracy),
            speedKmh,
            headingDeg,
            signalLabel: 'Browser GPS Active',
            statusNote: 'GPS connection test verified',
          })
          .then(() => {
            setFeedback(
              `GPS verified (±${Math.round(position.coords.accuracy)}m) and logged to dispatch.`,
            );
          })
          .catch((problem: unknown) => {
            setError(
              getErrorMessage(
                problem,
                'GPS acquired, but an active delivery is required to log a ping.',
              ),
            );
          })
          .finally(() => setTestingGPS(false));
      },
      (geoErr) => {
        setTestingGPS(false);
        setError(geoErr.message || 'Location permission was denied by the browser.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function handleSubmitIssue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (issueSubmitting) return;
    setIssueError('');
    const parsed = gpsIssueSchema.safeParse({ issueType, description: issueDescription });
    if (!parsed.success) {
      setIssueError(parsed.error.issues[0]?.message ?? 'Please enter valid GPS issue details.');
      issueDescRef.current?.focus();
      return;
    }

    try {
      await reportIssueMutation.mutateAsync({
        deliveryId: telemetry?.activeDeliveryId || undefined,
        routeId: telemetry?.activeRoute?.id || undefined,
        issueType: parsed.data.issueType,
        description: parsed.data.description,
      });
      setIssueOpen(false);
      setIssueType('gps_signal_loss');
      setIssueDescription('');
      setIssueError('');
      setFeedback('GPS issue report submitted to AgriTech Logistics Dispatch.');
      window.requestAnimationFrame(() => {
        issueTriggerRef.current?.focus();
      });
    } catch (problem) {
      setIssueError(getErrorMessage(problem, 'Unable to submit GPS issue report.'));
      issueDescRef.current?.focus();
    }
  }

  const speedText =
    telemetry?.speedKmh !== null && telemetry?.speedKmh !== undefined
      ? `${Math.round(telemetry.speedKmh)} km/h`
      : 'Speed awaiting ping';
  const headingText = formatCompassHeading(telemetry?.headingDeg);
  const nextStopLabel =
    telemetry?.activeRoute?.nextStop?.locationLabel ??
    telemetry?.activeRoute?.activeStop?.locationLabel ??
    'No upcoming stop';

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Location &amp; Tracking</h1>
          <p className="drv-page-sub">
            Monitor live location sharing, GPS signal, and active transit tracking.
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

      <div className="drv-split-route">
        {/* Left Live Location Sharing Card */}
        <section className="drv-card" aria-label="Live location sharing controls">
          <h2 className="drv-section-title">Live Location Sharing</h2>
          <p
            style={{
              margin: '4px 0 14px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              fontSize: 12.5,
              color: telemetry?.sharingEnabled ? '#2f7a38' : '#5f6f62',
              fontWeight: 600,
            }}
          >
            <span className={clsx('drv-dot', !telemetry?.sharingEnabled && 'off')} />
            {telemetry?.sharingEnabled ? 'Active & Broadcasting' : 'Sharing Paused'}
          </p>

          <div className="drv-toggle-row">
            <span style={{ fontWeight: 600 }}>Share Live Location</span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(telemetry?.sharingEnabled)}
              aria-label="Share Live Location"
              disabled={loading || toggling || !telemetry}
              className={clsx('drv-switch', telemetry?.sharingEnabled && 'on')}
              onClick={() => void handleToggleSharing()}
            >
              <span className="drv-switch-knob" />
            </button>
          </div>

          <div className="drv-telemetry-list">
            <div className="drv-telemetry-item">
              <small>Current Status</small>
              <strong>{telemetry?.statusLabel || (loading ? 'Loading...' : 'Unavailable')}</strong>
            </div>

            <div className="drv-telemetry-item">
              <small>Associated Route</small>
              <strong>
                {telemetry?.activeRoute
                  ? `${telemetry.activeRoute.batchCode} · ${telemetry.activeRoute.title}`
                  : 'No active route assigned'}
              </strong>
            </div>

            <div className="drv-telemetry-item">
              <small>GPS Accuracy</small>
              <strong>
                {telemetry?.accuracyMeters !== null && telemetry?.accuracyMeters !== undefined
                  ? `GPS · ±${Math.round(telemetry.accuracyMeters)}m`
                  : 'Awaiting GPS reading'}
              </strong>
            </div>

            <div className="drv-telemetry-item">
              <small>Last Updated</small>
              <strong>{formatRelativeTime(telemetry?.lastUpdatedAt)}</strong>
            </div>

            <div className="drv-telemetry-item">
              <small>Speed / Direction</small>
              <strong>
                {speedText}
                {headingText ? ` · ${headingText}` : ''}
              </strong>
            </div>

            <div className="drv-telemetry-item">
              <small>Battery / Signal</small>
              <strong>
                {telemetry?.signalLabel || 'Not reported'}
                {telemetry?.batteryPercent !== null && telemetry?.batteryPercent !== undefined
                  ? ` · Battery ${telemetry.batteryPercent}%`
                  : ''}
              </strong>
            </div>
          </div>

          <div className="drv-notice-box">
            Location sharing is only active while on an assigned route. Authorized recipients:{' '}
            {(telemetry?.authorizedRecipients ?? ['AgriTech Logistics Dispatch']).join(', ')}.
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
            <button
              type="button"
              className="drv-btn-outline"
              style={{ flex: '1 1 130px' }}
              disabled={testingGPS}
              onClick={handleTestGPS}
            >
              {testingGPS ? 'Checking GPS...' : 'Test GPS Connection'}
            </button>
            <button
              ref={issueTriggerRef}
              type="button"
              className="drv-btn-outline"
              style={{ flex: '1 1 130px' }}
              onClick={() => {
                setIssueError('');
                setIssueOpen(true);
              }}
            >
              Report GPS Issue
            </button>
          </div>
        </section>

        {/* Right Live Tracking Map Card */}
        <section className="drv-card" aria-label="Live tracking map">
          <div className="drv-map-header">
            <h2 className="drv-section-title">Live Tracking Map</h2>
            <span className="drv-pill neutral">Live GPS Tracking</span>
          </div>

          <DynamicDriverMap
            stops={telemetry?.activeRoute?.stops ?? []}
            currentPosition={telemetry?.currentPosition}
            currentLabel={
              telemetry?.activeRoute
                ? `Current Location · ${telemetry.activeRoute.batchCode}`
                : 'Current Location'
            }
            overlayTitle={speedText}
            overlaySubtitle={`Next stop: ${nextStopLabel}`}
            ariaLabel="Interactive OpenStreetMap live GPS tracking map"
          />
        </section>
      </div>

      {issueOpen ? (
        <div
          className="drv-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drv-gps-issue-title"
        >
          <div ref={issueModalRef} className="drv-modal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 id="drv-gps-issue-title" className="drv-section-title">
                Report GPS Issue
              </h2>
              <button
                type="button"
                className="drv-notif-btn"
                aria-label="Close modal"
                disabled={issueSubmitting}
                onClick={closeIssueModal}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <form
              noValidate
              onSubmit={(event) => void handleSubmitIssue(event)}
              style={{ marginTop: 16, display: 'grid', gap: 14 }}
            >
              <div className="drv-field">
                <label htmlFor="drv-issue-type">Issue Type</label>
                <select
                  id="drv-issue-type"
                  className="drv-select"
                  value={issueType}
                  onChange={(event) => setIssueType(event.target.value)}
                >
                  <option value="gps_signal_loss">GPS Signal Loss</option>
                  <option value="inaccurate_location">Inaccurate Pin / Drift</option>
                  <option value="network_offline">Mobile Data / Network Drop</option>
                  <option value="route_mismatch">Route Stop Coordinate Mismatch</option>
                </select>
              </div>
              <div className="drv-field">
                <label htmlFor="drv-issue-desc">Details</label>
                <textarea
                  ref={issueDescRef}
                  id="drv-issue-desc"
                  className="drv-textarea"
                  rows={3}
                  value={issueDescription}
                  aria-invalid={Boolean(issueError) || undefined}
                  aria-describedby={issueError ? 'drv-issue-desc-error' : undefined}
                  onChange={(event) => {
                    setIssueDescription(event.target.value);
                    if (issueError) setIssueError('');
                  }}
                  placeholder="Describe what happened and your approximate landmark..."
                  maxLength={500}
                />
                {issueError ? (
                  <span id="drv-issue-desc-error" className="drv-field-error" role="alert">
                    {issueError}
                  </span>
                ) : null}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="drv-btn-outline"
                  onClick={closeIssueModal}
                  disabled={issueSubmitting}
                >
                  Cancel
                </button>
                <button type="submit" className="drv-btn-primary" disabled={issueSubmitting}>
                  {issueSubmitting ? 'Submitting...' : 'Submit Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
