'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ArrowUpRight, CheckCircle2, Clock, FileText, MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import { verificationStatusLabel } from '../constants';
import { ownerProfileSchema } from '../schemas';
import { useOwnerProfile, useUpdateOwnerProfile } from '../api/hooks';

type OwnerProfileViewProps = {
  mode: 'profile' | 'settings';
  regionLabel: string;
  refreshKey: number;
  driverModeBusy: boolean;
  driverModeError?: string;
  driverModeErrorCode?: string;
  driverModeInfo?: string;
  onToggleDriverMode: () => void;
  onSwitchToDriver?: () => void;
  onUpdated: () => void;
};

export function OwnerProfileView({
  mode,
  regionLabel,
  driverModeBusy,
  driverModeError = '',
  driverModeErrorCode = '',
  driverModeInfo = '',
  onToggleDriverMode,
  onSwitchToDriver,
  onUpdated,
}: OwnerProfileViewProps) {
  const [confirmDisable, setConfirmDisable] = useState(false);
  const profileQuery = useOwnerProfile();
  const updateProfileMutation = useUpdateOwnerProfile();
  const profile = profileQuery.data?.profile ?? null;
  const [draft, setDraft] = useState<{ name?: string; email?: string }>({});
  const name = draft.name ?? profile?.name ?? '';
  const email = draft.email ?? profile?.email ?? '';
  const setName = (value: string) => setDraft((prev) => ({ ...prev, name: value }));
  const setEmail = (value: string) => setDraft((prev) => ({ ...prev, email: value }));
  const loading = profileQuery.isPending;
  const saving = updateProfileMutation.isPending;
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [actionError, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const error =
    actionError ||
    (profileQuery.error
      ? getErrorMessage(profileQuery.error, 'Unable to load owner profile.')
      : '');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setError('');
    setFeedback('');

    const parsed = ownerProfileSchema.safeParse({ name, email });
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
      await updateProfileMutation.mutateAsync(parsed.data);
      setDraft({});
      setFeedback('Vehicle owner profile saved.');
      onUpdated();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to save owner profile.'));
    }
  }

  if (mode === 'settings') {
    return (
      <div>
        <div className="drv-page-header">
          <div>
            <h1 className="drv-page-title">Settings</h1>
            <p className="drv-page-sub">
              Manage dual Vehicle Owner + Driver access and workspace preferences.
            </p>
          </div>
          <div className="drv-region-pill">
            <MapPin size={14} aria-hidden="true" />
            <span>{regionLabel || 'Sri Lanka Fleet Network'}</span>
          </div>
        </div>

        <div className="drv-card" style={{ maxWidth: 720, display: 'grid', gap: 16 }}>
          <h2 className="drv-section-title">Driver Access</h2>
          <div className="drv-toggle-row">
            <div>
              <strong style={{ display: 'block', fontSize: 14 }}>Driver Access</strong>
              <span style={{ fontSize: 12.5, color: '#5f6f62' }}>
                Enable your account to use the Driver workspace and accept delivery assignments once
                verified.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(profile?.alsoActAsDriver)}
              aria-label="Driver Access"
              disabled={driverModeBusy || !profile}
              className={clsx('drv-switch', profile?.alsoActAsDriver && 'on')}
              onClick={() => {
                if (profile?.alsoActAsDriver) {
                  setConfirmDisable(true);
                } else {
                  onToggleDriverMode();
                }
              }}
            >
              <span className="drv-switch-knob" />
            </button>
          </div>
          {confirmDisable ? (
            <div className="drv-alert info" role="status" style={{ margin: 0 }}>
              <span>
                Disable Driver Access? You will stop receiving new offers, while your driver profile
                and history are kept.
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="drv-btn-primary"
                  disabled={driverModeBusy}
                  onClick={() => {
                    setConfirmDisable(false);
                    onToggleDriverMode();
                  }}
                >
                  {driverModeBusy ? 'Disabling...' : 'Confirm Disable'}
                </button>
                <button
                  type="button"
                  className="drv-btn-outline"
                  disabled={driverModeBusy}
                  onClick={() => setConfirmDisable(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
          {driverModeInfo ? (
            <div className="drv-alert success" role="status" style={{ margin: 0 }}>
              <span>{driverModeInfo}</span>
            </div>
          ) : null}
          {driverModeError ? (
            <div className="drv-alert error" role="alert" style={{ margin: 0 }}>
              <span>{driverModeError}</span>
              {driverModeErrorCode === 'ACTIVE_DELIVERY_IN_PROGRESS' && onSwitchToDriver ? (
                <button type="button" className="drv-btn-link" onClick={onSwitchToDriver}>
                  View Active Delivery
                </button>
              ) : null}
            </div>
          ) : null}
          <div>
            <Link href="/" className="drv-btn-outline">
              <span>Back to public website</span>
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isVerified = profile?.verificationStatus === 'verified';

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Profile &amp; Verification</h1>
          <p className="drv-page-sub">
            Manage your vehicle owner contact details and fleet verification documents.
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

      <section
        className="drv-active-banner"
        style={!isVerified ? { background: '#fef4e2', borderColor: '#e6cfa3' } : undefined}
        aria-label="Owner verification status"
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 15 }}>Owner Verification Status:</strong>
            <span className={clsx('drv-pill', isVerified ? 'green' : 'amber')}>
              {isVerified ? (
                <CheckCircle2 size={13} aria-hidden="true" />
              ) : (
                <Clock size={13} aria-hidden="true" />
              )}
              <span>{isVerified ? 'VERIFIED OWNER' : 'PENDING REVIEW'}</span>
            </span>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: '#4c5e50' }}>
            {profile
              ? `${profile.verifiedVehiclesCount} of ${profile.totalVehiclesCount} registered vehicles verified by AgriTech Logistics.`
              : 'Fleet verification is managed by authorized AgriTech Logistics reviewers.'}
          </p>
        </div>
      </section>

      <div className="drv-split-profile">
        <section className="drv-card" aria-label="Owner personal information">
          <h2 className="drv-section-title">Owner Information</h2>
          <form onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div className="drv-form-grid">
              <div className="drv-field full">
                <label htmlFor="owner-name">Full Name</label>
                <input
                  id="owner-name"
                  className="drv-input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  disabled={loading}
                />
                {fieldErrors.name ? (
                  <span className="drv-field-error">{fieldErrors.name}</span>
                ) : null}
              </div>

              <div className="drv-field">
                <label htmlFor="owner-phone">Phone Number</label>
                <input
                  id="owner-phone"
                  className="drv-input"
                  value={profile?.mobile || ''}
                  readOnly
                />
              </div>

              <div className="drv-field">
                <label htmlFor="owner-email">Email Address</label>
                <input
                  id="owner-email"
                  type="email"
                  className="drv-input"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="owner@example.lk"
                  disabled={loading}
                />
                {fieldErrors.email ? (
                  <span className="drv-field-error">{fieldErrors.email}</span>
                ) : null}
              </div>
            </div>

            <div style={{ marginTop: 18 }}>
              <button type="submit" className="drv-btn-primary" disabled={loading || saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </section>

        <section className="drv-card" aria-label="Fleet verification documents">
          <h2 className="drv-section-title">Verification Documents</h2>
          {profile && profile.documents.length > 0 ? (
            <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
              {profile.documents.map((doc) => (
                <div key={doc.id} className="drv-doc-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <FileText size={19} color="#5f6f62" aria-hidden="true" />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, color: '#5f6f62' }}>
                        {doc.documentType.replace(/_/g, ' ')}
                      </div>
                      <strong
                        style={{
                          display: 'block',
                          fontSize: 13.5,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {doc.fileName}
                      </strong>
                    </div>
                  </div>
                  <span
                    className={clsx(
                      'drv-pill',
                      doc.status === 'verified'
                        ? 'green'
                        : doc.status === 'rejected'
                          ? 'danger'
                          : 'amber',
                    )}
                  >
                    {verificationStatusLabel(doc.status)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="drv-empty" style={{ padding: '24px 12px' }}>
              <FileText size={26} aria-hidden="true" />
              <h3>No fleet documents on file</h3>
              <p style={{ margin: 0, fontSize: 12.5 }}>
                Vehicle registration books, insurance certificates, and revenue licenses reviewed by
                AgriTech will appear here.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
