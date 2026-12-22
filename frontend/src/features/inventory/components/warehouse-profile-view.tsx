'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, FileText, MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import { verificationLabel } from '../constants';
import { operatorProfileSchema } from '../schemas';
import { useUpdateWarehouseProfile, useWarehouseProfile } from '../api/hooks';

type WarehouseProfileViewProps = {
  regionLabel: string;
  onUpdated: () => void;
};

export function WarehouseProfileView({
  regionLabel,
  onUpdated,
}: WarehouseProfileViewProps) {
  const profileQuery = useWarehouseProfile();
  const updateProfileMutation = useUpdateWarehouseProfile();
  const profile = profileQuery.data?.profile;
  const loading = profileQuery.isPending;
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadError = profileQuery.error
    ? getErrorMessage(profileQuery.error, 'Unable to load operator profile.')
    : '';
  const saving = updateProfileMutation.isPending;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setError('');
    setFeedback('');

    const formData = new FormData(event.currentTarget);
    const name = formData.get('name');
    const email = formData.get('email');
    const parsed = operatorProfileSchema.safeParse({
      name: typeof name === 'string' ? name : '',
      email: typeof email === 'string' ? email : '',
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
      await updateProfileMutation.mutateAsync(parsed.data);
      setFeedback('Warehouse operator profile saved.');
      onUpdated();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to save operator profile.'));
    }
  }

  const isVerified = profile?.verificationStatus === 'verified';

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Profile &amp; Verification</h1>
          <p className="drv-page-sub">
            Manage your warehouse operator details and authority verification documents.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Storage Network'}</span>
        </div>
      </div>

      {error || loadError ? (
        <div className="drv-alert error" role="alert">
          {error || loadError}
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
        aria-label="Operator verification status"
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 15 }}>Authority Verification:</strong>
            <span className={clsx('drv-pill', isVerified ? 'green' : 'amber')}>
              {isVerified ? (
                <CheckCircle2 size={13} aria-hidden="true" />
              ) : (
                <Clock size={13} aria-hidden="true" />
              )}
              <span>{verificationLabel(profile?.verificationStatus ?? 'pending')}</span>
            </span>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: '#4c5e50' }}>
            Consumer Affairs authority verification status is read-only and updated by authorized
            reviewers.
          </p>
        </div>
      </section>

      <div className="drv-split-profile">
        <section className="drv-card" aria-label="Operator information">
          <h2 className="drv-section-title">Operator Details</h2>
          <form
            key={`${profile?.name ?? ''}:${profile?.email ?? ''}`}
            onSubmit={(event) => void handleSubmit(event)}
            noValidate
          >
            <div className="drv-form-grid">
              <div className="drv-field full">
                <label htmlFor="op-name">Full Name</label>
                <input
                  id="op-name"
                  name="name"
                  className="drv-input"
                  defaultValue={profile?.name || ''}
                  disabled={loading}
                />
                {fieldErrors.name ? (
                  <span className="drv-field-error">{fieldErrors.name}</span>
                ) : null}
              </div>

              <div className="drv-field">
                <label htmlFor="op-phone">Phone Number</label>
                <input id="op-phone" className="drv-input" value={profile?.mobile || ''} readOnly />
              </div>

              <div className="drv-field">
                <label htmlFor="op-email">Email Address</label>
                <input
                  id="op-email"
                  name="email"
                  type="email"
                  className="drv-input"
                  defaultValue={profile?.email || ''}
                  placeholder="operator@example.lk"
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

        <section className="drv-card" aria-label="Warehouse verification documents">
          <h2 className="drv-section-title">Warehouse Documents</h2>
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
                    {verificationLabel(doc.status)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="drv-empty" style={{ padding: '24px 12px' }}>
              <FileText size={26} aria-hidden="true" />
              <h3>No verification documents on file</h3>
              <p style={{ margin: 0, fontSize: 12.5 }}>
                Facility registration certificates, cold-chain compliance permits, and Consumer
                Affairs approvals will appear here.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
