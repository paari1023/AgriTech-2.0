'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, FileText, MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import { formatMonthYear, formatShortDate, verificationStatusLabel } from '../constants';
import { driverProfileSchema } from '../schemas';
import { useDriverProfile, useUpdateDriverProfile } from '../api/hooks';

type DriverProfileViewProps = {
  regionLabel: string;
  refreshKey: number;
  onUpdated: () => void;
};

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function DriverProfileView({ regionLabel, onUpdated }: DriverProfileViewProps) {
  const profileQuery = useDriverProfile();
  const updateProfileMutation = useUpdateDriverProfile();
  const profile = profileQuery.data?.profile ?? null;
  const [draft, setDraft] = useState<{
    name?: string;
    email?: string;
    licenceNo?: string;
    issuingAuthority?: string;
    vehicleClass?: string;
    licenceExpiry?: string;
  }>({});
  const name = draft.name ?? profile?.name ?? '';
  const email = draft.email ?? profile?.email ?? '';
  const licenceNo = draft.licenceNo ?? profile?.licenceNo ?? '';
  const issuingAuthority = draft.issuingAuthority ?? profile?.issuingAuthority ?? '';
  const vehicleClass = draft.vehicleClass ?? profile?.vehicleClass ?? '';
  const licenceExpiry = draft.licenceExpiry ?? profile?.licenceExpiry ?? '';
  const setName = (value: string) => setDraft((prev) => ({ ...prev, name: value }));
  const setEmail = (value: string) => setDraft((prev) => ({ ...prev, email: value }));
  const setLicenceNo = (value: string) => setDraft((prev) => ({ ...prev, licenceNo: value }));
  const setIssuingAuthority = (value: string) =>
    setDraft((prev) => ({ ...prev, issuingAuthority: value }));
  const setVehicleClass = (value: string) => setDraft((prev) => ({ ...prev, vehicleClass: value }));
  const setLicenceExpiry = (value: string) =>
    setDraft((prev) => ({ ...prev, licenceExpiry: value }));
  const loading = profileQuery.isPending;
  const saving = updateProfileMutation.isPending;
  const [actionError, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');
  const error =
    actionError ||
    (profileQuery.error
      ? getErrorMessage(profileQuery.error, 'Unable to load driver profile.')
      : '');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFeedback('');
    setFieldErrors({});

    const parsed = driverProfileSchema.safeParse({
      name,
      email,
      licenceNo,
      issuingAuthority,
      vehicleClass,
      licenceExpiry,
    });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    try {
      await updateProfileMutation.mutateAsync({
        name: parsed.data.name,
        email: parsed.data.email,
        licenceNo: parsed.data.licenceNo,
        issuingAuthority: parsed.data.issuingAuthority,
        vehicleClass: parsed.data.vehicleClass,
        licenceExpiry: parsed.data.licenceExpiry || null,
      });
      setDraft({});
      setFeedback('Driver profile and commercial license details saved.');
      onUpdated();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to save driver profile.'));
    }
  }

  const isVerified = profile?.verificationStatus === 'verified';

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Profile &amp; License Verification</h1>
          <p className="drv-page-sub">
            Manage your driver information, commercial license details, and verification status.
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

      {/* Verification Status Banner */}
      <section
        className="drv-active-banner"
        style={!isVerified ? { background: '#fef4e2', borderColor: '#e6cfa3' } : undefined}
        aria-label="License verification status"
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>Verification Status:</strong>
            <span className={clsx('drv-pill', isVerified ? 'green' : 'amber')}>
              {isVerified ? (
                <CheckCircle2 size={13} aria-hidden="true" />
              ) : (
                <Clock size={13} aria-hidden="true" />
              )}
              <span>
                {verificationStatusLabel(profile?.verificationStatus ?? 'pending').toUpperCase()}
              </span>
            </span>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: '#4c5e50' }}>
            {isVerified
              ? `Your commercial driver's license was verified${
                  profile?.verifiedAt ? ` on ${formatShortDate(profile.verifiedAt)}` : ''
                }${profile?.issuingAuthority ? ` by ${profile.issuingAuthority}` : ''}.${
                  profile?.licenceExpiry
                    ? ` Next renewal: ${formatMonthYear(profile.licenceExpiry)}.`
                    : ''
                }`
              : 'License verification is controlled by AgriTech administrators after document review. Keep your details accurate below.'}
          </p>
        </div>
      </section>

      <div className="drv-split-profile">
        {/* Left Personal & License Form */}
        <section className="drv-card" aria-label="Personal and license details">
          <h2 className="drv-section-title">Personal Information</h2>

          <div className="drv-user-row" style={{ marginTop: 14 }}>
            <span className="drv-avatar" aria-hidden="true">
              {initialsOf(name || profile?.name || 'DR')}
            </span>
            <div className="drv-user-meta">
              <strong>{name || profile?.name || 'Driver Account'}</strong>
              <small>Verified mobile identity</small>
            </div>
          </div>

          <form onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div className="drv-form-grid">
              <div className="drv-field full">
                <label htmlFor="drv-full-name">Full Name</label>
                <input
                  id="drv-full-name"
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
                <label htmlFor="drv-phone">Phone Number</label>
                <input
                  id="drv-phone"
                  className="drv-input"
                  value={profile?.mobile || ''}
                  readOnly
                />
              </div>

              <div className="drv-field">
                <label htmlFor="drv-email">Email Address</label>
                <input
                  id="drv-email"
                  type="email"
                  className="drv-input"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="driver@example.lk"
                  disabled={loading}
                />
                {fieldErrors.email ? (
                  <span className="drv-field-error">{fieldErrors.email}</span>
                ) : null}
              </div>
            </div>

            <h2 className="drv-section-title" style={{ marginTop: 22 }}>
              License Details
            </h2>

            <div className="drv-form-grid">
              <div className="drv-field">
                <label htmlFor="drv-licence-no">License Number</label>
                <input
                  id="drv-licence-no"
                  className="drv-input"
                  value={licenceNo}
                  onChange={(event) => setLicenceNo(event.target.value)}
                  placeholder="e.g. B12345678"
                  disabled={loading}
                />
                {fieldErrors.licenceNo ? (
                  <span className="drv-field-error">{fieldErrors.licenceNo}</span>
                ) : null}
              </div>

              <div className="drv-field">
                <label htmlFor="drv-issuing-authority">Issuing Authority</label>
                <input
                  id="drv-issuing-authority"
                  className="drv-input"
                  value={issuingAuthority}
                  onChange={(event) => setIssuingAuthority(event.target.value)}
                  placeholder="Department of Motor Traffic, Sri Lanka"
                  disabled={loading}
                />
              </div>

              <div className="drv-field">
                <label htmlFor="drv-vehicle-class">License Class / Categories</label>
                <input
                  id="drv-vehicle-class"
                  className="drv-input"
                  value={vehicleClass}
                  onChange={(event) => setVehicleClass(event.target.value)}
                  placeholder="e.g. Class B, C1 (Commercial Vehicles)"
                  disabled={loading}
                />
              </div>

              <div className="drv-field">
                <label htmlFor="drv-licence-expiry">Expiry Date</label>
                <input
                  id="drv-licence-expiry"
                  type="date"
                  className="drv-input"
                  value={licenceExpiry}
                  onChange={(event) => setLicenceExpiry(event.target.value)}
                  disabled={loading}
                />
                {fieldErrors.licenceExpiry ? (
                  <span className="drv-field-error">{fieldErrors.licenceExpiry}</span>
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

        {/* Right License Documents Card */}
        <section className="drv-card" aria-label="License verification documents">
          <h2 className="drv-section-title">License Documents</h2>

          {profile && profile.documents.length > 0 ? (
            <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
              {profile.documents.map((doc) => (
                <div key={doc.id} className="drv-doc-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                    <FileText size={20} color="#5f6f62" aria-hidden="true" />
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
            <div className="drv-empty" style={{ padding: '26px 12px' }}>
              <FileText size={26} aria-hidden="true" />
              <h3>No verification documents on file</h3>
              <p style={{ margin: 0, fontSize: 12.5 }}>
                Submitted license scans reviewed by AgriTech Logistics will appear here.
              </p>
            </div>
          )}

          <p style={{ margin: '16px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
            Documents are securely stored and verified by authorized staff. To update expired
            documents, contact Driver Support.
          </p>
        </section>
      </div>
    </div>
  );
}
