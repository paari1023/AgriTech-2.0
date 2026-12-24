'use client';

import clsx from 'clsx';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Check, Copy, MailPlus, RefreshCw, RotateCw, XCircle } from 'lucide-react';
import { Dropdown } from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import {
  useCreateInvitation,
  useInvitations,
  useResendInvitation,
  useRevokeInvitation,
  useRolesAndPermissions,
  useSectors,
  useUnits,
} from '../api/hooks';
import type { AdminInvitation, InvitationDispatchResult } from '@/types/super-admin';
import { ADMIN_ROLE_LABELS, ASSIGNABLE_PERMISSIONS, formatAdminDate } from '../constants';

const STATUS_TABS = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'expired', label: 'Expired' },
  { value: 'revoked', label: 'Revoked' },
] as const;

type InvitationsViewProps = {
  embedded?: boolean;
  inviteFormOpen?: boolean;
  onInviteFormOpenChange?: (open: boolean) => void;
};

export function InvitationsView({
  embedded = false,
  inviteFormOpen,
  onInviteFormOpenChange,
}: InvitationsViewProps = {}) {
  return (
    <EnsureQueryProvider>
      <InvitationsContent
        embedded={embedded}
        inviteFormOpen={inviteFormOpen}
        onInviteFormOpenChange={onInviteFormOpenChange}
      />
    </EnsureQueryProvider>
  );
}

function InvitationsContent({
  embedded,
  inviteFormOpen,
  onInviteFormOpenChange,
}: Required<Pick<InvitationsViewProps, 'embedded'>> & Omit<InvitationsViewProps, 'embedded'>) {
  const searchParams = useSearchParams();
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [dispatchNotice, setDispatchNotice] = useState<InvitationDispatchResult | null>(null);
  const [copied, setCopied] = useState(false);
  const invitationsQuery = useInvitations(statusFilter || undefined);
  const sectorsQuery = useSectors();
  const unitsQuery = useUnits();
  const rolesQuery = useRolesAndPermissions();
  const createInvitationMutation = useCreateInvitation();
  const resendInvitationMutation = useResendInvitation();
  const revokeInvitationMutation = useRevokeInvitation();
  const invitations = invitationsQuery.data?.invitations ?? [];
  const sectors = (sectorsQuery.data?.sectors ?? []).filter((sector) => sector.status === 'active');
  const units = (unitsQuery.data?.units ?? []).filter((unit) => unit.status === 'active');
  const roleDefs = rolesQuery.data?.roles ?? [];
  const loading =
    invitationsQuery.isPending ||
    sectorsQuery.isPending ||
    unitsQuery.isPending ||
    rolesQuery.isPending;
  const queryError =
    invitationsQuery.error || sectorsQuery.error || unitsQuery.error || rolesQuery.error;
  const loadError = queryError
    ? getErrorMessage(queryError, 'Failed to load administrator invitations.')
    : null;

  // Invite wizard state
  const [internalInviteForm, setInternalInviteForm] = useState(searchParams.get('new') === '1');
  const showInviteForm = inviteFormOpen ?? internalInviteForm;
  const setShowInviteForm = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(showInviteForm) : next;
    if (onInviteFormOpenChange) {
      onInviteFormOpenChange(resolved);
    } else {
      setInternalInviteForm(resolved);
    }
  };
  const [reviewStep, setReviewStep] = useState(false);
  const [email, setEmail] = useState('');
  const [sectorId, setSectorId] = useState('');
  const [scopeLevel, setScopeLevel] = useState<'sector' | 'unit'>('sector');
  const [unitId, setUnitId] = useState('');
  const [roleCode, setRoleCode] = useState('');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [revokeTarget, setRevokeTarget] = useState<AdminInvitation | null>(null);
  const submitting = createInvitationMutation.isPending || revokeInvitationMutation.isPending;

  function loadAll() {
    void Promise.all([
      invitationsQuery.refetch(),
      sectorsQuery.refetch(),
      unitsQuery.refetch(),
      rolesQuery.refetch(),
    ]);
  }

  const selectedSector = useMemo(
    () => sectors.find((s) => s.id === sectorId) ?? null,
    [sectors, sectorId],
  );
  const sectorUnits = useMemo(
    () => units.filter((u) => u.sectorId === sectorId),
    [units, sectorId],
  );
  const selectedUnit = useMemo(
    () => sectorUnits.find((u) => u.id === unitId) ?? null,
    [sectorUnits, unitId],
  );
  const availableRolesForSector = selectedSector?.roleCodes ?? [];

  function handleSectorChange(nextSectorId: string) {
    setSectorId(nextSectorId);
    setUnitId('');
    const sec = sectors.find((s) => s.id === nextSectorId);
    const defaultRole = sec?.roleCodes[0] ?? '';
    setRoleCode(defaultRole);
    applyRoleDefaults(defaultRole);
  }

  function applyRoleDefaults(code: string) {
    const def = roleDefs.find((r) => r.code === code);
    if (def) {
      setPermissions(def.permissions.filter((p) => !p.startsWith('admin.')));
    }
  }

  function togglePermission(code: string) {
    setPermissions((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code],
    );
  }

  function validateBeforeReview(): string | null {
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return 'Enter a valid administrator work email address.';
    }
    if (!sectorId) return 'Select an administrative sector.';
    if (scopeLevel === 'unit' && !unitId) return 'Select a unit for unit-level access.';
    if (!roleCode) return 'Select an administrative role enabled for this sector.';
    return null;
  }

  async function handleSendInvitation() {
    if (submitting) return;
    setError(null);
    try {
      const result = await createInvitationMutation.mutateAsync({
        email: email.trim(),
        sectorId,
        scopeLevel,
        unitId: scopeLevel === 'unit' ? unitId : undefined,
        roleCode,
        permissions,
      });
      setDispatchNotice(result);
      setCopied(false);
      setShowInviteForm(false);
      setReviewStep(false);
      setEmail('');
      setUnitId('');
      const nextFilter =
        statusFilter === '' || statusFilter === 'pending' ? statusFilter : 'pending';
      if (nextFilter !== statusFilter) {
        setStatusFilter(nextFilter);
      }
    } catch (problem) {
      setError(getErrorMessage(problem, 'Could not send invitation.'));
    }
  }

  async function handleResend(inv: AdminInvitation) {
    setError(null);
    try {
      const result = await resendInvitationMutation.mutateAsync(inv.id);
      setDispatchNotice(result);
      setCopied(false);
    } catch (problem) {
      setError(getErrorMessage(problem, 'Could not resend invitation.'));
    }
  }

  async function handleConfirmRevoke() {
    if (!revokeTarget) return;
    setError(null);
    try {
      await revokeInvitationMutation.mutateAsync(revokeTarget.id);
      setRevokeTarget(null);
    } catch (problem) {
      setError(getErrorMessage(problem, 'Could not revoke invitation.'));
    }
  }

  async function copyOnboardingLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div>
      {!embedded ? (
        <div className="sa-page-head">
          <div>
            <h1>Administrator Invitations</h1>
            <p className="sa-page-sub">
              Onboard Department Admins and sector officers via secure, time-limited email
              invitations without manually sharing passwords.
            </p>
          </div>
          <div className="sa-actions-row">
            <button type="button" className="sa-btn" onClick={loadAll} disabled={loading}>
              <RefreshCw size={14} />
              Refresh
            </button>
            <button
              type="button"
              className="sa-btn sa-btn-primary"
              onClick={() => {
                setShowInviteForm((prev) => !prev);
                setReviewStep(false);
                setError(null);
              }}
            >
              <MailPlus size={14} />
              {showInviteForm ? 'Close Invite Form' : 'Invite Administrator'}
            </button>
          </div>
        </div>
      ) : null}

      {error || loadError ? (
        <div className="sa-alert sa-alert-error" role="alert">
          {error || loadError}
        </div>
      ) : null}

      {dispatchNotice ? (
        <div
          className={`sa-alert ${
            dispatchNotice.deliveryStatus === 'sent'
              ? 'sa-alert-success'
              : dispatchNotice.deliveryStatus === 'quota_exceeded'
                ? 'sa-alert-error'
                : 'sa-alert-warn'
          }`}
          role="status"
        >
          <strong>
            Invitation created for {dispatchNotice.email} (expires{' '}
            {formatAdminDate(dispatchNotice.expiresAt)}).
          </strong>{' '}
          {dispatchNotice.deliveryStatus === 'sent'
            ? dispatchNotice.deliveryChannel === 'firebase_email_link'
              ? 'Secure sign-in link dispatched via Firebase Email Link. Note: the Firebase email link expires sooner than the 48-hour invitation — use Resend if the recipient needs a fresh link.'
              : 'Secure onboarding email dispatched via SMTP.'
            : dispatchNotice.deliveryDetail
              ? dispatchNotice.deliveryDetail
              : dispatchNotice.deliveryStatus === 'quota_exceeded'
                ? 'Firebase Email Link daily quota was reached (Spark plan allows 5 sign-in emails/day). Retry after quota resets, configure SMTP fallback, or upgrade Firebase to Blaze, then click Resend.'
                : dispatchNotice.deliveryStatus === 'firebase_not_configured'
                  ? 'Firebase Email Link delivery is selected, but FIREBASE_WEB_API_KEY is not configured in the backend environment.'
                  : dispatchNotice.deliveryStatus === 'smtp_not_configured'
                    ? 'Email delivery is not configured in this environment. Configure FIREBASE_WEB_API_KEY or SMTP_* variables in .env for automatic email delivery.'
                    : 'Invitation was saved, but email delivery failed. Verify your email provider configuration and click Resend.'}
          {dispatchNotice.onboardingUrl ? (
            <div
              style={{
                marginTop: 10,
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <code style={{ fontSize: 12, wordBreak: 'break-all' }}>
                {dispatchNotice.onboardingUrl}
              </code>
              <button
                type="button"
                className="sa-btn sa-btn-sm"
                onClick={() => void copyOnboardingLink(dispatchNotice.onboardingUrl!)}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? 'Copied' : 'Copy dev onboarding link'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {showInviteForm ? (
        <section
          className="sa-panel"
          aria-labelledby="invite-form-title"
          style={{ marginBottom: 20 }}
        >
          <div className="sa-panel-head">
            <div>
              <h2 id="invite-form-title">
                {reviewStep ? 'Review & Dispatch Invitation' : 'Invite New Administrator'}
              </h2>
              <p className="sa-help">
                {reviewStep
                  ? 'Confirm role, sector/unit scope, and least-privilege permissions before issuing the 48-hour invitation token.'
                  : 'Select the work email, sector, unit scope, role, and explicit permissions.'}
              </p>
            </div>
          </div>

          <div className="sa-panel-body">
            {!reviewStep ? (
              <div className="sa-form-grid">
                <div className="sa-field sa-field-full">
                  <label htmlFor="inv-email">Administrator work email</label>
                  <input
                    id="inv-email"
                    type="email"
                    className="sa-input"
                    placeholder="officer@institution.gov.lk"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div className="sa-field">
                  <label htmlFor="inv-sector">Sector</label>
                  <Dropdown
                    id="inv-sector"
                    fullWidth
                    value={sectorId}
                    onChange={handleSectorChange}
                    placeholder="Select a sector…"
                    options={[
                      { value: '', label: 'Select a sector…' },
                      ...sectors.map((sec) => ({ value: sec.id, label: sec.name })),
                    ]}
                  />
                </div>

                <div className="sa-field">
                  <label htmlFor="inv-role">Administrative role</label>
                  <Dropdown
                    id="inv-role"
                    fullWidth
                    value={roleCode}
                    disabled={!selectedSector}
                    onChange={(val) => {
                      setRoleCode(val);
                      applyRoleDefaults(val);
                    }}
                    placeholder="Select a role…"
                    options={[
                      { value: '', label: 'Select a role…' },
                      ...availableRolesForSector.map((code) => ({
                        value: code,
                        label: ADMIN_ROLE_LABELS[code] ?? code,
                      })),
                    ]}
                  />
                </div>

                <div className="sa-field">
                  <label htmlFor="inv-scope">Access scope</label>
                  <Dropdown
                    id="inv-scope"
                    fullWidth
                    value={scopeLevel}
                    onChange={(val) => {
                      const next = val as 'sector' | 'unit';
                      setScopeLevel(next);
                      if (next === 'sector') setUnitId('');
                    }}
                    options={[
                      { value: 'sector', label: 'Sector-level access' },
                      { value: 'unit', label: 'Unit-level access (specific unit)' },
                    ]}
                  />
                </div>

                <div className="sa-field">
                  <label htmlFor="inv-unit">
                    Unit {scopeLevel === 'unit' ? '(required)' : '(none for sector scope)'}
                  </label>
                  <Dropdown
                    id="inv-unit"
                    fullWidth
                    value={unitId}
                    disabled={scopeLevel !== 'unit' || !selectedSector}
                    onChange={setUnitId}
                    placeholder={
                      sectorUnits.length === 0
                        ? 'No active units in this sector yet'
                        : 'Select a unit…'
                    }
                    options={[
                      {
                        value: '',
                        label:
                          sectorUnits.length === 0
                            ? 'No active units in this sector yet'
                            : 'Select a unit…',
                      },
                      ...sectorUnits.map((unit) => ({
                        value: unit.id,
                        label: `${unit.unitType} — ${unit.name}`,
                      })),
                    ]}
                  />
                </div>

                <div className="sa-field sa-field-full">
                  <span className="sa-field-label">
                    Assigned permissions (least-privilege scope)
                  </span>
                  <div className="sa-checkbox-grid">
                    {ASSIGNABLE_PERMISSIONS.map((perm) => (
                      <label key={perm.code} className="sa-checkbox-item">
                        <input
                          type="checkbox"
                          checked={permissions.includes(perm.code)}
                          onChange={() => togglePermission(perm.code)}
                        />
                        <span>
                          <strong>{perm.label}</strong>
                          <div className="sa-help">{perm.code}</div>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <div
                  className="sa-field-full"
                  style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}
                >
                  <button type="button" className="sa-btn" onClick={() => setShowInviteForm(false)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="sa-btn sa-btn-primary"
                    onClick={() => {
                      const validationError = validateBeforeReview();
                      if (validationError) {
                        setError(validationError);
                        return;
                      }
                      setError(null);
                      setReviewStep(true);
                    }}
                  >
                    Review Invitation →
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div
                  style={{
                    display: 'grid',
                    gap: 8,
                    padding: 16,
                    border: '1px solid var(--sa-border)',
                    borderRadius: 8,
                    background: 'var(--sa-bg)',
                  }}
                >
                  <div>
                    <strong>Recipient Work Email:</strong> {email.trim().toLowerCase()}
                  </div>
                  <div>
                    <strong>Sector:</strong> {selectedSector?.name}
                  </div>
                  <div>
                    <strong>Scope:</strong>{' '}
                    {scopeLevel === 'unit' && selectedUnit
                      ? `Unit-level · ${selectedUnit.unitType} — ${selectedUnit.name}`
                      : 'Sector-level'}
                  </div>
                  <div>
                    <strong>Role:</strong> {ADMIN_ROLE_LABELS[roleCode] ?? roleCode}
                  </div>
                  <div>
                    <strong>Permissions:</strong>{' '}
                    {permissions.length > 0 ? permissions.join(', ') : 'Role defaults only'}
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                  <button
                    type="button"
                    className="sa-btn"
                    disabled={submitting}
                    onClick={() => setReviewStep(false)}
                  >
                    ← Edit Details
                  </button>
                  <button
                    type="button"
                    className="sa-btn sa-btn-primary"
                    disabled={submitting}
                    onClick={() => void handleSendInvitation()}
                  >
                    <MailPlus size={14} />
                    {submitting ? 'Sending…' : 'Confirm & Send Invitation'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      ) : null}

      <section className="sa-panel" aria-label="Invitation ledger">
        <div className="sa-toolbar" style={{ justifyContent: 'space-between' }}>
          <div className="sa-tabs" role="tablist" aria-label="Filter invitations by status">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.label}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.value}
                className={clsx('sa-tab', statusFilter === tab.value && 'active')}
                onClick={() => setStatusFilter(tab.value)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="sa-actions-row">
            <span className="sa-help">{invitations.length} invitation(s)</span>
            {embedded ? (
              <button
                type="button"
                className="sa-btn sa-btn-sm"
                onClick={loadAll}
                disabled={loading}
              >
                <RefreshCw size={13} />
                Refresh
              </button>
            ) : null}
          </div>
        </div>

        {loading ? (
          <div className="sa-empty">Loading invitations…</div>
        ) : invitations.length === 0 ? (
          <div className="sa-empty">
            <strong>No invitations in this view</strong>
            Use &ldquo;Invite Administrator&rdquo; to issue a secure onboarding invitation.
          </div>
        ) : (
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Work Email</th>
                  <th>Role & Scope</th>
                  <th>Sector / Unit</th>
                  <th>Status</th>
                  <th>Expires / Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <strong>{inv.email}</strong>
                      <div className="sa-help">Invited by {inv.invitedByName}</div>
                    </td>
                    <td>
                      <div>{ADMIN_ROLE_LABELS[inv.roleCode] ?? inv.roleCode}</div>
                      <div className="sa-help">{inv.scopeLevel}-level</div>
                    </td>
                    <td>
                      <div>{inv.sectorName}</div>
                      {inv.unitName ? (
                        <div className="sa-help">
                          {inv.unitType} · {inv.unitName}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span className={`sa-badge sa-badge-${inv.status}`}>{inv.status}</span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div>
                        {inv.status === 'accepted'
                          ? formatAdminDate(inv.acceptedAt)
                          : inv.status === 'revoked'
                            ? formatAdminDate(inv.revokedAt)
                            : formatAdminDate(inv.expiresAt)}
                      </div>
                    </td>
                    <td>
                      <div className="sa-actions-row">
                        {inv.status === 'pending' || inv.status === 'expired' ? (
                          <button
                            type="button"
                            className="sa-btn sa-btn-sm"
                            onClick={() => void handleResend(inv)}
                          >
                            <RotateCw size={12} />
                            Resend
                          </button>
                        ) : null}
                        {inv.status === 'pending' ? (
                          <button
                            type="button"
                            className="sa-btn sa-btn-danger sa-btn-sm"
                            onClick={() => setRevokeTarget(inv)}
                          >
                            <XCircle size={12} />
                            Cancel
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {revokeTarget ? (
        <div
          className="sa-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="revoke-inv-title"
        >
          <div className="sa-modal" style={{ width: 'min(460px, 100%)' }}>
            <div className="sa-modal-head">
              <h3 id="revoke-inv-title">Revoke Administrator Invitation</h3>
            </div>
            <div className="sa-modal-body">
              <p>
                Revoking the pending invitation for <strong>{revokeTarget.email}</strong>{' '}
                immediately invalidates its onboarding token and records the action in the audit
                log.
              </p>
            </div>
            <div className="sa-modal-foot">
              <button
                type="button"
                className="sa-btn"
                disabled={submitting}
                onClick={() => setRevokeTarget(null)}
              >
                Keep Invitation
              </button>
              <button
                type="button"
                className="sa-btn sa-btn-danger"
                disabled={submitting}
                onClick={() => void handleConfirmRevoke()}
              >
                {submitting ? 'Revoking…' : 'Confirm Revoke'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
