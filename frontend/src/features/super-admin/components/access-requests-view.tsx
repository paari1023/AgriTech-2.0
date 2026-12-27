'use client';

import clsx from 'clsx';
import { useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { Dropdown } from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import { useAccessRequests, useReviewAccessRequest, useUnits } from '../api/hooks';
import type { AccessRequest } from '@/types/super-admin';
import { ADMIN_ROLE_LABELS, ASSIGNABLE_PERMISSIONS, formatAdminDate } from '../constants';

const REQUEST_TABS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: '', label: 'All' },
] as const;

export function AccessRequestsView({ embedded = false }: { embedded?: boolean } = {}) {
  return (
    <EnsureQueryProvider>
      <AccessRequestsContent embedded={embedded} />
    </EnsureQueryProvider>
  );
}

function AccessRequestsContent({ embedded }: { embedded: boolean }) {
  const [statusFilter, setStatusFilter] = useState('pending');
  const requestsQuery = useAccessRequests(statusFilter || undefined);
  const unitsQuery = useUnits();
  const reviewMutation = useReviewAccessRequest();
  const requests = requestsQuery.data?.requests ?? [];
  const units = (unitsQuery.data?.units ?? []).filter((unit) => unit.status === 'active');
  const loading = requestsQuery.isPending || unitsQuery.isPending;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [approveTarget, setApproveTarget] = useState<AccessRequest | null>(null);
  const [approveScope, setApproveScope] = useState<'sector' | 'unit'>('sector');
  const [approveUnitId, setApproveUnitId] = useState('');
  const [approvePermissions, setApprovePermissions] = useState<string[]>([
    'records.read',
    'reports.read',
  ]);

  const [rejectTarget, setRejectTarget] = useState<AccessRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const busy = reviewMutation.isPending;
  const loadError =
    requestsQuery.error || unitsQuery.error
      ? getErrorMessage(
          requestsQuery.error ?? unitsQuery.error,
          'Failed to load staff access requests.',
        )
      : null;

  const sectorUnitsForApproval = useMemo(
    () =>
      approveTarget ? units.filter((u) => u.sectorId === approveTarget.requestedSectorId) : [],
    [approveTarget, units],
  );

  function openApprove(req: AccessRequest) {
    setApproveTarget(req);
    setApproveScope(req.requestedUnitId ? 'unit' : 'sector');
    setApproveUnitId(req.requestedUnitId ?? '');
    setApprovePermissions(
      req.requestedRoleCode === 'auditor'
        ? ['records.read', 'reports.read', 'audit.logs.read']
        : ['records.read', 'records.create', 'records.update', 'requests.review', 'reports.read'],
    );
  }

  async function handleConfirmApprove() {
    if (!approveTarget) return;
    if (approveScope === 'unit' && !approveUnitId) {
      setError('Select an active unit for unit-level approval.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await reviewMutation.mutateAsync({
        requestId: approveTarget.id,
        payload: {
          decision: 'approve',
          scopeLevel: approveScope,
          assignedUnitId: approveScope === 'unit' ? approveUnitId : undefined,
          permissions: approvePermissions,
        },
      });
      setApproveTarget(null);
      setNotice('Access request approved and administrative role activated.');
    } catch (problem) {
      setError(getErrorMessage(problem, 'Could not approve request.'));
    }
  }

  async function handleConfirmReject() {
    if (!rejectTarget) return;
    setError(null);
    setNotice(null);
    try {
      await reviewMutation.mutateAsync({
        requestId: rejectTarget.id,
        payload: {
          decision: 'reject',
          rejectionReason: rejectionReason.trim(),
        },
      });
      setRejectTarget(null);
      setRejectionReason('');
      setNotice('Access request rejected and recorded in audit logs.');
    } catch (problem) {
      setError(getErrorMessage(problem, 'Could not reject request.'));
    }
  }

  return (
    <div>
      {!embedded ? (
        <div className="sa-page-head">
          <div>
            <h1>Staff Access Requests</h1>
            <p className="sa-page-sub">
              Review requests initiated by existing AgriTech users seeking administrative access.
              Keep this workflow distinct from Super Admin-initiated invitations.
            </p>
          </div>
          <button
            type="button"
            className="sa-btn"
            onClick={() => void Promise.all([requestsQuery.refetch(), unitsQuery.refetch()])}
            disabled={loading}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>
      ) : null}

      {error || loadError ? (
        <div className="sa-alert sa-alert-error" role="alert">
          {error || loadError}
        </div>
      ) : null}
      {notice ? (
        <div className="sa-alert sa-alert-success" role="status">
          {notice}
        </div>
      ) : null}

      <section className="sa-panel">
        <div className="sa-toolbar" style={{ justifyContent: 'space-between' }}>
          <div className="sa-tabs" role="tablist" aria-label="Filter access requests by status">
            {REQUEST_TABS.map((tab) => (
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
            <span className="sa-help">{requests.length} request(s)</span>
            {embedded ? (
              <button
                type="button"
                className="sa-btn sa-btn-sm"
                onClick={() => void Promise.all([requestsQuery.refetch(), unitsQuery.refetch()])}
                disabled={loading}
              >
                <RefreshCw size={13} />
                Refresh
              </button>
            ) : null}
          </div>
        </div>

        {loading ? (
          <div className="sa-empty">Loading access requests…</div>
        ) : requests.length === 0 ? (
          <div className="sa-empty">
            <strong>No access requests in this queue</strong>
            When authenticated staff submit access requests from their AgriTech workspace, they
            appear here for review.
          </div>
        ) : (
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Requested Sector & Role</th>
                  <th>Justification</th>
                  <th>Status</th>
                  <th>Submitted</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((req) => (
                  <tr key={req.id}>
                    <td>
                      <strong>{req.requesterName}</strong>
                      <div className="sa-help">{req.requesterEmail}</div>
                      {req.requesterMobile ? (
                        <div className="sa-help">{req.requesterMobile}</div>
                      ) : null}
                    </td>
                    <td>
                      <div>{req.requestedSectorName}</div>
                      <div className="sa-help">
                        {ADMIN_ROLE_LABELS[req.requestedRoleCode] ?? req.requestedRoleCode}
                        {req.requestedUnitName ? ` · ${req.requestedUnitName}` : ''}
                      </div>
                    </td>
                    <td style={{ maxWidth: 280 }}>
                      <div>{req.justification || '—'}</div>
                      {req.rejectionReason ? (
                        <div className="sa-help" style={{ color: '#9c3822', marginTop: 4 }}>
                          Rejection reason: {req.rejectionReason}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span className={`sa-badge sa-badge-${req.status}`}>{req.status}</span>
                      {req.reviewedByName ? (
                        <div className="sa-help" style={{ marginTop: 4 }}>
                          By {req.reviewedByName}
                        </div>
                      ) : null}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatAdminDate(req.createdAt)}</td>
                    <td>
                      {req.status === 'pending' ? (
                        <div className="sa-actions-row">
                          <button
                            type="button"
                            className="sa-btn sa-btn-primary sa-btn-sm"
                            onClick={() => openApprove(req)}
                          >
                            <CheckCircle2 size={12} />
                            Approve
                          </button>
                          <button
                            type="button"
                            className="sa-btn sa-btn-danger sa-btn-sm"
                            onClick={() => {
                              setRejectTarget(req);
                              setRejectionReason('');
                            }}
                          >
                            <XCircle size={12} />
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="sa-help">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {approveTarget ? (
        <div
          className="sa-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-req-title"
        >
          <div className="sa-modal">
            <div className="sa-modal-head">
              <h3 id="approve-req-title">Approve Access Request — {approveTarget.requesterName}</h3>
            </div>
            <div className="sa-modal-body">
              <p className="sa-help" style={{ marginBottom: 14 }}>
                Granting{' '}
                <strong>
                  {ADMIN_ROLE_LABELS[approveTarget.requestedRoleCode] ??
                    approveTarget.requestedRoleCode}
                </strong>{' '}
                in <strong>{approveTarget.requestedSectorName}</strong>.
              </p>
              <div className="sa-form-grid">
                <div className="sa-field">
                  <label htmlFor="req-scope">Access scope</label>
                  <Dropdown
                    id="req-scope"
                    fullWidth
                    value={approveScope}
                    onChange={(val) => {
                      const next = val as 'sector' | 'unit';
                      setApproveScope(next);
                      if (next === 'sector') setApproveUnitId('');
                    }}
                    options={[
                      { value: 'sector', label: 'Sector-level' },
                      { value: 'unit', label: 'Unit-level' },
                    ]}
                  />
                </div>

                <div className="sa-field">
                  <label htmlFor="req-unit">Assigned unit</label>
                  <Dropdown
                    id="req-unit"
                    fullWidth
                    disabled={approveScope !== 'unit'}
                    value={approveUnitId}
                    onChange={setApproveUnitId}
                    placeholder="Select active unit…"
                    options={[
                      { value: '', label: 'Select active unit…' },
                      ...sectorUnitsForApproval.map((u) => ({
                        value: u.id,
                        label: `${u.unitType} — ${u.name}`,
                      })),
                    ]}
                  />
                </div>

                <div className="sa-field sa-field-full">
                  <span className="sa-field-label">Assigned permissions</span>
                  <div className="sa-checkbox-grid">
                    {ASSIGNABLE_PERMISSIONS.map((perm) => (
                      <label key={perm.code} className="sa-checkbox-item">
                        <input
                          type="checkbox"
                          checked={approvePermissions.includes(perm.code)}
                          onChange={() =>
                            setApprovePermissions((prev) =>
                              prev.includes(perm.code)
                                ? prev.filter((p) => p !== perm.code)
                                : [...prev, perm.code],
                            )
                          }
                        />
                        <span>
                          <strong>{perm.label}</strong>
                          <div className="sa-help">{perm.code}</div>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="sa-modal-foot">
              <button
                type="button"
                className="sa-btn"
                disabled={busy}
                onClick={() => setApproveTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="sa-btn sa-btn-primary"
                disabled={busy}
                onClick={() => void handleConfirmApprove()}
              >
                {busy ? 'Approving…' : 'Confirm Approval'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {rejectTarget ? (
        <div
          className="sa-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-req-title"
        >
          <div className="sa-modal" style={{ width: 'min(480px, 100%)' }}>
            <div className="sa-modal-head">
              <h3 id="reject-req-title">Reject Access Request</h3>
            </div>
            <div className="sa-modal-body">
              <div className="sa-field">
                <label htmlFor="reject-reason">Rejection reason (recorded in audit log)</label>
                <textarea
                  id="reject-reason"
                  className="sa-textarea"
                  placeholder="Provide a concise institutional justification for rejecting this request…"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                />
              </div>
            </div>
            <div className="sa-modal-foot">
              <button
                type="button"
                className="sa-btn"
                disabled={busy}
                onClick={() => setRejectTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="sa-btn sa-btn-danger"
                disabled={busy}
                onClick={() => void handleConfirmReject()}
              >
                {busy ? 'Rejecting…' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
