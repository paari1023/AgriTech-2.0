'use client';

import clsx from 'clsx';
import { useState } from 'react';
import { Lock, RefreshCw, Save } from 'lucide-react';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import { useRolesAndPermissions, useSetRolePermissions } from '../api/hooks';
import type { RoleDefinition } from '@/types/super-admin';
import { ADMIN_ROLE_LABELS, ASSIGNABLE_PERMISSIONS } from '../constants';

export function RolesPermissionsView() {
  return (
    <EnsureQueryProvider>
      <RolesPermissionsContent />
    </EnsureQueryProvider>
  );
}

function RolesPermissionsContent() {
  const rolesQuery = useRolesAndPermissions();
  const savePermissionsMutation = useSetRolePermissions();
  const catalog = rolesQuery.data;
  const [selectedRoleCode, setSelectedRoleCode] = useState('');
  const selectedRole = catalog?.roles.find((role) => role.code === selectedRoleCode) ?? null;
  const [draftPermissions, setDraftPermissions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const loading = rolesQuery.isPending;
  const saving = savePermissionsMutation.isPending;

  const loadError = rolesQuery.error
    ? getErrorMessage(rolesQuery.error, 'Failed to load roles and permissions.')
    : null;

  function selectRole(role: RoleDefinition) {
    setSelectedRoleCode(role.code);
    setDraftPermissions([...role.permissions]);
    setNotice(null);
    setError(null);
  }

  async function refreshRoles() {
    const result = await rolesQuery.refetch();
    const refreshedRole =
      result.data?.roles.find((role) => role.code === selectedRoleCode) ?? null;
    if (refreshedRole) setDraftPermissions([...refreshedRole.permissions]);
  }

  async function handleSave() {
    if (!selectedRole || selectedRole.code === 'super_admin') return;
    setError(null);
    setNotice(null);
    try {
      await savePermissionsMutation.mutateAsync({
        roleCode: selectedRole.code,
        permissions: draftPermissions,
      });
      setNotice(
        `Updated default permissions for ${ADMIN_ROLE_LABELS[selectedRole.code] ?? selectedRole.code}.`,
      );
    } catch (problem) {
      setError(getErrorMessage(problem, 'Could not update role permissions.'));
    }
  }

  return (
    <div>
      <div className="sa-page-head">
        <div>
          <h1>Roles & Permissions</h1>
          <p className="sa-page-sub">
            Enforce least-privilege access across all canonical AgriTech administrative roles.
            Platform-level governance permissions remain strictly restricted to Super Admins.
          </p>
        </div>
        <button
          type="button"
          className="sa-btn"
          onClick={() => void refreshRoles()}
          disabled={rolesQuery.isFetching}
        >
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>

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

      <div className="sa-grid-2">
        <section className="sa-panel">
          <div className="sa-panel-head">
            <h2>Administrative Role Matrix</h2>
          </div>
          {loading ? (
            <div className="sa-empty">Loading role definitions…</div>
          ) : (
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>Role</th>
                    <th>Enabled Sectors</th>
                    <th>Permissions</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(catalog?.roles ?? []).map((role) => (
                    <tr key={role.code}>
                      <td>
                        <strong>{ADMIN_ROLE_LABELS[role.code] ?? role.code}</strong>
                        <div className="sa-help">
                          <code>{role.code}</code>
                        </div>
                      </td>
                      <td>
                        <div className="sa-pill-list">
                          {role.code === 'super_admin' ? (
                            <span className="sa-badge sa-badge-active">Platform-wide</span>
                          ) : role.sectorCodes.length > 0 ? (
                            role.sectorCodes.map((sc) => (
                              <span key={sc} className="sa-chip">
                                {sc}
                              </span>
                            ))
                          ) : (
                            <span className="sa-help">Not mapped</span>
                          )}
                        </div>
                      </td>
                      <td>{role.permissions.length}</td>
                      <td>
                        <button
                          type="button"
                          className={clsx(
                            'sa-btn sa-btn-sm',
                            selectedRole?.code === role.code && 'sa-btn-primary',
                          )}
                          onClick={() => selectRole(role)}
                        >
                          {role.code === 'super_admin' ? 'Inspect' : 'Configure'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="sa-panel">
          <div className="sa-panel-head">
            <div>
              <h2>
                {selectedRole
                  ? (ADMIN_ROLE_LABELS[selectedRole.code] ?? selectedRole.code)
                  : 'Select a Role'}
              </h2>
              <p className="sa-help">
                {selectedRole
                  ? selectedRole.code === 'super_admin'
                    ? 'Platform-level authority is fixed by backend security policy.'
                    : 'Configure default sector/unit permissions granted to this role.'
                  : 'Choose a role from the matrix to inspect or adjust its least-privilege scope.'}
              </p>
            </div>
          </div>
          <div className="sa-panel-body">
            {!selectedRole ? (
              <div className="sa-empty">
                Select any role on the left to review its backend-enforced permissions.
              </div>
            ) : selectedRole.code === 'super_admin' ? (
              <div>
                <div className="sa-alert sa-alert-warn">
                  <Lock size={14} style={{ display: 'inline', marginRight: 6 }} />
                  Super Admin permissions are immutable in the UI to prevent accidental lockout or
                  privilege tampering.
                </div>
                <div className="sa-pill-list">
                  {selectedRole.permissions.map((perm) => (
                    <span key={perm} className="sa-chip">
                      {perm}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <div className="sa-checkbox-grid">
                  {ASSIGNABLE_PERMISSIONS.map((perm) => (
                    <label key={perm.code} className="sa-checkbox-item">
                      <input
                        type="checkbox"
                        checked={draftPermissions.includes(perm.code)}
                        onChange={() =>
                          setDraftPermissions((prev) =>
                            prev.includes(perm.code)
                              ? prev.filter((p) => p !== perm.code)
                              : [...prev, perm.code],
                          )
                        }
                      />
                      <span>
                        <strong>{perm.label}</strong>
                        <div className="sa-help">
                          {perm.category} · <code>{perm.code}</code>
                        </div>
                      </span>
                    </label>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
                  <button
                    type="button"
                    className="sa-btn sa-btn-primary"
                    disabled={saving}
                    onClick={() => void handleSave()}
                  >
                    <Save size={14} />
                    {saving ? 'Saving…' : 'Save Role Permissions'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
