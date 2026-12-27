'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import {
  formatMonthYear,
  formatShortDate,
  isLicenceExpired,
  resolveDriverVerificationDisplay,
} from '../constants';
import { driverProfileSchema } from '../schemas';
import { driverApi } from '../services/driver-api';
import { useDriverProfile, useUpdateDriverProfile } from '../api/hooks';
import { DocumentUploadCard } from './document-upload-card';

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
  const savedExpiry = profile?.licenceExpiry ?? '';
  const savedExpiryIsPast = isLicenceExpired(savedExpiry);
  const loadError = profileQuery.error
    ? getErrorMessage(profileQuery.error, 'Unable to load driver profile.')
    : '';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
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

    const nextExpiry = parsed.data.licenceExpiry;
    if (nextExpiry && nextExpiry !== savedExpiry && isLicenceExpired(nextExpiry)) {
      setFieldErrors({ licenceExpiry: 'License expiry date cannot be in the past.' });
      return;
    }

    try {
      await updateProfileMutation.mutateAsync({
        name: parsed.data.name,
        email: parsed.data.email,
        licenceNo: parsed.data.licenceNo,
        issuingAuthority: parsed.data.issuingAuthority,
        vehicleClass: parsed.data.vehicleClass,
        licenceExpiry: nextExpiry || null,
      });
      setDraft({});
      setFeedback('Driver profile and commercial license details saved.');
      onUpdated();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to save driver profile.'));
    }
  }

  const isVerified = profile?.verificationStatus === 'verified';
  const verificationDisplay = resolveDriverVerificationDisplay(profile);
  const hasFrontDoc = Boolean(profile?.documents?.some((d) => d.documentType === 'licence_front'));
  const hasBackDoc = Boolean(profile?.documents?.some((d) => d.documentType === 'licence_back'));
  const hasLicenceDetails = Boolean(profile?.licenceNo?.trim() && profile?.licenceExpiry?.trim());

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

      {loadError ? (
        <div className="drv-alert error" role="alert">
          {loadError}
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
            <span
              className={clsx(
                'drv-pill',
                verificationDisplay.chipClass === 'verified'
                  ? 'green'
                  : verificationDisplay.chipClass === 'rejected'
                    ? 'danger'
                    : 'amber',
              )}
            >
              {isVerified ? (
                <CheckCircle2 size={13} aria-hidden="true" />
              ) : (
                <Clock size={13} aria-hidden="true" />
              )}
              <span>
                {loading && !profile ? 'LOADING...' : verificationDisplay.label.toUpperCase()}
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
              : verificationDisplay.missing && verificationDisplay.missing.length > 0
                ? `Missing: ${verificationDisplay.missing.join(', ')}. Complete these items to submit for review.`
                : 'License verification is controlled by AgriTech administrators after document review. Keep your details accurate below.'}
          </p>
        </div>
      </section>

      {/* Verification Checklist (DRV-02) */}
      <section
        className="drv-card"
        aria-label="Driver verification checklist"
        style={{ marginBottom: 18 }}
      >
        <h2 className="drv-section-title" style={{ marginBottom: 10 }}>
          Verification Checklist
        </h2>
        <div className="grid gap-2 sm:grid-cols-5">
          {[
            { label: 'Personal details', done: Boolean(profile?.name && profile?.mobile) },
            { label: 'License details', done: hasLicenceDetails },
            { label: 'License documents', done: hasFrontDoc && hasBackDoc },
            {
              label: 'Submitted',
              done:
                hasLicenceDetails &&
                hasFrontDoc &&
                hasBackDoc &&
                profile?.verificationStatus !== 'rejected',
            },
            { label: 'Approved', done: isVerified },
          ].map((step) => (
            <div
              key={step.label}
              className="flex items-center gap-2 rounded-lg border border-[#dce4dc] bg-[#fbfaf4] px-3 py-2 text-xs font-medium text-[#093B18]"
            >
              {step.done ? (
                <CheckCircle2 size={15} color="#2f8539" aria-hidden="true" />
              ) : (
                <Clock size={15} color="#9c5b10" aria-hidden="true" />
              )}
              <span>{step.label}</span>
            </div>
          ))}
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
                  aria-invalid={Boolean(fieldErrors.licenceExpiry) || undefined}
                  aria-describedby={
                    fieldErrors.licenceExpiry
                      ? 'drv-licence-expiry-error'
                      : savedExpiryIsPast && licenceExpiry === savedExpiry
                        ? 'drv-licence-expiry-warning'
                        : undefined
                  }
                  onChange={(event) => {
                    setLicenceExpiry(event.target.value);
                    if (fieldErrors.licenceExpiry) {
                      setFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.licenceExpiry;
                        return next;
                      });
                    }
                  }}
                  disabled={loading}
                />
                {fieldErrors.licenceExpiry ? (
                  <span id="drv-licence-expiry-error" className="drv-field-error" role="alert">
                    {fieldErrors.licenceExpiry}
                  </span>
                ) : savedExpiryIsPast && licenceExpiry === savedExpiry ? (
                  <span
                    id="drv-licence-expiry-warning"
                    style={{ fontSize: 12, color: '#9c5b10', fontWeight: 500 }}
                  >
                    This saved license expired ({formatMonthYear(savedExpiry)}). You can still edit
                    other fields, or update to a current expiry date.
                  </span>
                ) : null}
              </div>
            </div>

            <div
              style={{
                marginTop: 18,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <button type="submit" className="drv-btn-primary" disabled={loading || saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              {feedback ? (
                <div
                  className="drv-alert success"
                  role="status"
                  style={{ margin: 0, flex: '1 1 220px' }}
                >
                  {feedback}
                </div>
              ) : null}
              {actionError ? (
                <div
                  className="drv-alert error"
                  role="alert"
                  style={{ margin: 0, flex: '1 1 220px' }}
                >
                  {actionError}
                </div>
              ) : null}
            </div>
          </form>
        </section>

        {/* Right License Documents Card (DRV-01) */}
        <section className="drv-card" aria-label="License verification documents">
          <h2 className="drv-section-title">License Documents</h2>
          <p style={{ margin: '4px 0 14px', fontSize: 12.5, color: '#5f6f62' }}>
            Upload clear photos or PDF scans of both sides of your commercial driver&apos;s license
            (JPG, PNG, or PDF, max 5 MB each). Files are stored privately.
          </p>

          <div style={{ display: 'grid', gap: 12 }}>
            {(
              [
                {
                  type: 'licence_front' as const,
                  label: 'License — Front Side',
                  desc: 'Photo, name, license number, and categories.',
                },
                {
                  type: 'licence_back' as const,
                  label: 'License — Back Side',
                  desc: 'Issue/expiry dates and endorsements.',
                },
              ] as const
            ).map((slot) => {
              const existing =
                profile?.documents?.find((d) => d.documentType === slot.type) ?? null;
              return (
                <DocumentUploadCard
                  key={slot.type}
                  documentType={slot.type}
                  label={slot.label}
                  description={slot.desc}
                  existing={
                    existing
                      ? {
                          id: existing.id,
                          documentType: existing.documentType,
                          fileName:
                            existing.fileName &&
                            !/^[0-9a-f-]{16,}\.[a-z0-9]+$/i.test(existing.fileName)
                              ? existing.fileName
                              : slot.type === 'licence_front'
                                ? 'License front'
                                : 'License back',
                          status: existing.status,
                        }
                      : null
                  }
                  onUpload={async (file) => {
                    await driverApi.uploadDocument(slot.type, file);
                    await profileQuery.refetch();
                    onUpdated();
                  }}
                  onView={async (docId) => {
                    const res = await driverApi.getDocumentSignedUrl(docId);
                    return res.url;
                  }}
                  onDelete={async (docId) => {
                    await driverApi.deleteDocument(docId);
                    await profileQuery.refetch();
                    onUpdated();
                  }}
                />
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
