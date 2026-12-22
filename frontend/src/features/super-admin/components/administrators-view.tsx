'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Edit3, Eye, RefreshCw, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import {
  useAdministrators,
  useSectors,
  useSetAdministratorAccessStatus,
  useUnits,
  useUpdateAssignment,
} from '../api/hooks';
import type { AdminDirectoryEntry } from '@/types/super-admin';
import {
  ADMIN_ROLE_LABELS,
  ASSIGNABLE_ADMIN_ROLES,
  ASSIGNABLE_PERMISSIONS,
  formatAdminDate,
} from '../constants';
import { useSuperAdminUser } from './super-admin-shell';

export function AdministratorsView({ embedded = false }: { embedded?: boolean } = {}) {
  return (
    <EnsureQueryProvider>
      <AdministratorsContent embedded={embedded} />
    </EnsureQueryProvider>
  );
}

function AdministratorsContent({ embedded }: { embedded: boolean }) {
  const currentUser = useSuperAdminUser();
  const searchParams = useSearchParams();
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState(searchParams.get('sectorId') ?? '');
  const [unitFilter, setUnitFilter] = useState(searchParams.get('unitId') ?? '');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const administratorQuery = useAdministrators({
    search: submittedSearch || undefined,
    sectorId: sectorFilter || undefined,
    unitId: unitFilter || undefined,
    role: roleFilter || undefined,
    status: statusFilter || undefined,
  });
  const sectorsQuery = useSectors();
  const unitsQuery = useUnits();
  const updateAssignmentMutation = useUpdateAssignment();
  const accessStatusMutation = useSetAdministratorAccessStatus();
  const [localError, setLocalError] = useState<string | null>(null);
  const entries = administratorQuery.data?.administrators ?? [];
  const sectors = useMemo(() => sectorsQuery.data?.sectors ?? [], [sectorsQuery.data]);
  const units = useMemo(() => unitsQuery.data?.units ?? [], [unitsQuery.data]);
  const loading =
    administratorQuery.isPending || sectorsQuery.isPending || unitsQuery.isPending;
  const queryError =
    administratorQuery.error || sectorsQuery.error || unitsQuery.error
      ? getErrorMessage(
          administratorQuery.error ?? sectorsQuery.error ?? unitsQuery.error,
          'Could not load administrator directory.',
        )
      : null;
  const error = localError ?? queryError;

  // Modals
  const [inspectTarget, setInspectTarget] = useState<AdminDirectoryEntry | null>(null);
  const [editTarget, setEditTarget] = useState<AdminDirectoryEntry | null>(null);
  const [editSectorId, setEditSectorId] = useState('');
  const [editScope, setEditScope] = useState<'sector' | 'unit'>('sector');
  const [editUnitId, setEditUnitId] = useState('');
  const [editRoleCode, setEditRoleCode] = useState('');
  const [editPermissions, setEditPermissions] = useState<string[]>([]);

  const [statusModal, setStatusModal] = useState<{
    entry: AdminDirectoryEntry;
    action: 'suspend' | 'restore' | 'revoke';
  } | null>(null);
  const busy = updateAssignmentMutation.isPending || accessStatusMutation.isPending;

  function loadAll() {
    void Promise.all([
      administratorQuery.refetch(),
      sectorsQuery.refetch(),
      unitsQuery.refetch(),
    ]);
  }

  const editSector = useMemo(
    () => sectors.find((s) => s.id === editSectorId) ?? null,
    [sectors, editSectorId],
  );
  const editSectorUnits = useMemo(
    () => units.filter((u) => u.sectorId === editSectorId && u.status === 'active'),
    [units, editSectorId],
  );

  function openEditModal(entry: AdminDirectoryEntry) {
    setEditTarget(entry);
    setEditSectorId(entry.sectorId ?? '');
    setEditScope(entry.scopeLevel === 'unit' ? 'unit' : 'sector');
    setEditUnitId(entry.unitId ?? '');
    setEditRoleCode(entry.roleCode);
    setEditPermissions([...entry.permissions]);
  }

  async function handleSaveAssignment() {
    if (!editTarget?.assignmentId) return;
    if (!editSectorId || !editRoleCode) {
      setLocalError('Select an active sector and role enabled for that sector.');
      return;
    }
    if (editScope === 'unit' && !editUnitId) {
      setLocalError('Select an active unit for unit-level access.');
      return;
    }
    setLocalError(null);
    setNotice(null);
    try {
      await updateAssignmentMutation.mutateAsync({
        assignmentId: editTarget.assignmentId,
        payload: {
          roleCode: editRoleCode,
          sectorId: editSectorId,
          scopeLevel: editScope,
          unitId: editScope === 'unit' ? editUnitId : undefined,
          permissions: editPermissions,
        },
      });
      setEditTarget(null);
      setNotice('Administrator assignment and permissions updated.');
    } catch (problem) {
      setLocalError(getErrorMessage(problem, 'Could not update assignment.'));
    }
  }

  async function handleConfirmStatusChange() {
    if (!statusModal) return;
    setLocalError(null);
    setNotice(null);
    try {
      await accessStatusMutation.mutateAsync({
        userId: statusModal.entry.userId,
        payload: {
          action: statusModal.action,
          assignmentId: statusModal.entry.assignmentId || undefined,
        },
      });
      setStatusModal(null);
      setNotice(
        statusModal.action === 'restore'
          ? 'Administrator access restored.'
          : 'Administrator access updated and active sessions invalidated immediately.',
      );
    } catch (problem) {
      setLocalError(getErrorMessage(problem, 'Could not update access status.'));
    }
  }

  return (
    <div>
      {!embedded ? (
        <div className="sa-page-head">
          <div>
            <h1>Administrator Directory</h1>
            <p className="sa-page-sub">
              Central governance directory of all administrative users, role assignments, scoped
              permissions, and session status. Historical records are retained on revocation.
            </p>
          </div>
          <div className="sa-actions-row">
            <button
              type="button"
              className="sa-btn"
              onClick={loadAll}
              disabled={loading}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="sa-alert sa-alert-error" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="sa-alert sa-alert-success" role="status">
          {notice}
        </div>
      ) : null}

      <section className="sa-panel">
        <form
          className="sa-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            setSubmittedSearch(search.trim());
            if (submittedSearch === search.trim()) loadAll();
          }}
        >
          <input
            type="search"
            className="sa-input"
            style={{ minWidth: 220, flex: '1 1 220px' }}
            placeholder="Search name, work email, or mobile…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search administrators"
          />
          <select
            className="sa-select"
            value={sectorFilter}
            onChange={(e) => {
              setSectorFilter(e.target.value);
              setUnitFilter('');
            }}
            aria-label="Filter by sector"
          >
            <option value="">All sectors</option>
            {sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            className="sa-select"
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            aria-label="Filter by unit"
          >
            <option value="">All units</option>
            {units
              .filter((u) => !sectorFilter || u.sectorId === sectorFilter)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </select>
          <select
            className="sa-select"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter by role"
          >
            <option value="">All roles</option>
            <option value="super_admin">Super Admin</option>
            {ASSIGNABLE_ADMIN_ROLES.map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </select>
          <select
            className="sa-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="revoked">Revoked</option>
          </select>
          <button type="submit" className="sa-btn sa-btn-primary">
            Apply
          </button>
          {embedded ? (
            <button
              type="button"
              className="sa-btn"
              onClick={loadAll}
              disabled={loading}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          ) : null}
        </form>

        {loading ? (
          <div className="sa-empty">Loading administrators…</div>
        ) : entries.length === 0 ? (
          <div className="sa-empty">
            <strong>No administrators match these filters</strong>
            Adjust your filters or invite a new administrator from the Invitations tab.
          </div>
        ) : (
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Administrator</th>
                  <th>Role & Scope</th>
                  <th>Sector / Unit</th>
                  <th>Status</th>
                  <th>Last Activity</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  const isSelf = entry.userId === currentUser?.id;
                  const isSuperAdmin = entry.roleCode === 'super_admin';
                  return (
                    <tr key={`${entry.userId}-${entry.assignmentId || entry.roleCode}`}>
                      <td>
                        <strong>{entry.name}</strong>
                        <div className="sa-help">{entry.email || entry.mobile || '—'}</div>
                      </td>
                      <td>
                        <div>{ADMIN_ROLE_LABELS[entry.roleCode] ?? entry.roleCode}</div>
                        <div className="sa-help">{entry.scopeLevel}-level</div>
                      </td>
                      <td>
                        <div>{entry.sectorName || '—'}</div>
                        {entry.unitName ? (
                          <div className="sa-help">
                            {entry.unitType} · {entry.unitName}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <span className={`sa-badge sa-badge-${entry.assignmentStatus}`}>
                            {entry.assignmentStatus}
                          </span>
                          <span className="sa-help">Account: {entry.accountStatus}</span>
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {formatAdminDate(entry.lastActivityAt)}
                      </td>
                      <td>
                        <div className="sa-actions-row">
                          <button
                            type="button"
                            className="sa-btn sa-btn-sm"
                            onClick={() => setInspectTarget(entry)}
                          >
                            <Eye size={12} />
                            Inspect
                          </button>
                          {!isSuperAdmin &&
                          !isSelf &&
                          entry.assignmentId &&
                          entry.assignmentStatus !== 'revoked' ? (
                            <button
                              type="button"
                              className="sa-btn sa-btn-sm"
                              onClick={() => openEditModal(entry)}
                            >
                              <Edit3 size={12} />
                              Edit
                            </button>
                          ) : null}
                          {!isSuperAdmin && !isSelf && entry.assignmentStatus === 'active' ? (
                            <button
                              type="button"
                              className="sa-btn sa-btn-sm"
                              onClick={() => setStatusModal({ entry, action: 'suspend' })}
                            >
                              <ShieldOff size={12} />
                              Suspend
                            </button>
                          ) : null}
                          {!isSuperAdmin && !isSelf && entry.assignmentStatus === 'suspended' ? (
                            <button
                              type="button"
                              className="sa-btn sa-btn-primary sa-btn-sm"
                              onClick={() => setStatusModal({ entry, action: 'restore' })}
                            >
                              <ShieldCheck size={12} />
                              Restore
                            </button>
                          ) : null}
                          {!isSuperAdmin && !isSelf && entry.assignmentStatus !== 'revoked' ? (
                            <button
                              type="button"
                              className="sa-btn sa-btn-danger sa-btn-sm"
                              onClick={() => setStatusModal({ entry, action: 'revoke' })}
                            >
                              <ShieldAlert size={12} />
                              Revoke
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {inspectTarget ? (
        <div
          className="sa-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspect-admin-title"
        >
          <div className="sa-modal">
            <div className="sa-modal-head">
              <h3 id="inspect-admin-title">{inspectTarget.name}</h3>
              <button
                type="button"
                className="sa-btn sa-btn-sm"
                onClick={() => setInspectTarget(null)}
              >
                Close
              </button>
            </div>
            <div className="sa-modal-body" style={{ display: 'grid', gap: 10 }}>
              <div>
                <strong>Work Email:</strong> {inspectTarget.email || 'Not set'}
              </div>
              <div>
                <strong>Mobile:</strong> {inspectTarget.mobile || 'Not set'}
              </div>
              <div>
                <strong>Assigned Role:</strong>{' '}
                {ADMIN_ROLE_LABELS[inspectTarget.roleCode] ?? inspectTarget.roleCode} (
                {inspectTarget.scopeLevel}-level)
              </div>
              <div>
                <strong>Sector / Unit:</strong> {inspectTarget.sectorName}
                {inspectTarget.unitName
                  ? ` → ${inspectTarget.unitType}: ${inspectTarget.unitName}`
                  : ''}
              </div>
              <div>
                <strong>Account / Assignment Status:</strong> {inspectTarget.accountStatus} /{' '}
                {inspectTarget.assignmentStatus}
              </div>
              <div>
                <strong>Last Activity:</strong> {formatAdminDate(inspectTarget.lastActivityAt)}
              </div>
              <div>
                <strong>Assigned Scoped Permissions:</strong>
                <div className="sa-pill-list" style={{ marginTop: 6 }}>
                  {inspectTarget.permissions.length > 0 ? (
                    inspectTarget.permissions.map((perm) => (
                      <span key={perm} className="sa-chip">
                        {perm}
                      </span>
                    ))
                  ) : (
                    <span className="sa-help">Inherits default role permissions only.</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {editTarget ? (
        <div
          className="sa-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-asg-title"
        >
          <div className="sa-modal">
            <div className="sa-modal-head">
              <h3 id="edit-asg-title">Edit Assignment — {editTarget.name}</h3>
            </div>
            <div className="sa-modal-body">
              <div className="sa-form-grid">
                <div className="sa-field">
                  <label htmlFor="edit-sector">Sector</label>
                  <select
                    id="edit-sector"
                    className="sa-select"
                    value={editSectorId}
                    onChange={(e) => {
                      const nextSectorId = e.target.value;
                      setEditSectorId(nextSectorId);
                      setEditUnitId('');
                      const nextSec = sectors.find((s) => s.id === nextSectorId);
                      if (nextSec && !nextSec.roleCodes.includes(editRoleCode)) {
                        setEditRoleCode(nextSec.roleCodes[0] ?? '');
                      }
                    }}
                  >
                    {sectors
                      .filter((s) => s.status === 'active')
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="sa-field">
                  <label htmlFor="edit-role">Role</label>
                  <select
                    id="edit-role"
                    className="sa-select"
                    value={editRoleCode}
                    onChange={(e) => setEditRoleCode(e.target.value)}
                  >
                    {(editSector?.roleCodes ?? []).map((code) => (
                      <option key={code} value={code}>
                        {ADMIN_ROLE_LABELS[code] ?? code}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sa-field">
                  <label htmlFor="edit-scope">Scope</label>
                  <select
                    id="edit-scope"
                    className="sa-select"
                    value={editScope}
                    onChange={(e) => {
                      const next = e.target.value as 'sector' | 'unit';
                      setEditScope(next);
                      if (next === 'sector') setEditUnitId('');
                    }}
                  >
                    <option value="sector">Sector-level</option>
                    <option value="unit">Unit-level</option>
                  </select>
                </div>

                <div className="sa-field">
                  <label htmlFor="edit-unit">Unit</label>
                  <select
                    id="edit-unit"
                    className="sa-select"
                    disabled={editScope !== 'unit'}
                    value={editUnitId}
                    onChange={(e) => setEditUnitId(e.target.value)}
                  >
                    <option value="">Select unit…</option>
                    {editSectorUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.unitType} — {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sa-field sa-field-full">
                  <span className="sa-field-label">Scoped Permissions</span>
                  <div className="sa-checkbox-grid">
                    {ASSIGNABLE_PERMISSIONS.map((perm) => (
                      <label key={perm.code} className="sa-checkbox-item">
                        <input
                          type="checkbox"
                          checked={editPermissions.includes(perm.code)}
                          onChange={() =>
                            setEditPermissions((prev) =>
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
                onClick={() => setEditTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="sa-btn sa-btn-primary"
                disabled={busy}
                onClick={() => void handleSaveAssignment()}
              >
                {busy ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {statusModal ? (
        <div
          className="sa-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="status-confirm-title"
        >
          <div className="sa-modal" style={{ width: 'min(480px, 100%)' }}>
            <div className="sa-modal-head">
              <h3 id="status-confirm-title">
                {statusModal.action === 'suspend'
                  ? 'Suspend Administrator Access'
                  : statusModal.action === 'restore'
                    ? 'Restore Administrator Access'
                    : 'Revoke Administrative Role'}
              </h3>
            </div>
            <div className="sa-modal-body">
              <p>
                {statusModal.action === 'suspend'
                  ? `Suspending ${statusModal.entry.name} immediately revokes all active sessions and blocks sign-in until restored.`
                  : statusModal.action === 'restore'
                    ? `Restoring ${statusModal.entry.name} reactivates their account and suspended administrative assignment.`
                    : `Revoking ${statusModal.entry.name}'s ${ADMIN_ROLE_LABELS[statusModal.entry.roleCode] ?? statusModal.entry.roleCode} assignment removes the active role and invalidates all active sessions immediately. Historical records are preserved for audit accountability.`}
              </p>
            </div>
            <div className="sa-modal-foot">
              <button
                type="button"
                className="sa-btn"
                disabled={busy}
                onClick={() => setStatusModal(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={
                  statusModal.action === 'restore'
                    ? 'sa-btn sa-btn-primary'
                    : 'sa-btn sa-btn-danger'
                }
                disabled={busy}
                onClick={() => void handleConfirmStatusChange()}
              >
                {busy ? 'Applying…' : `Confirm ${statusModal.action}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
