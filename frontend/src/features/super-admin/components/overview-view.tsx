'use client';

import Link from 'next/link';
import { Building2, ClipboardCheck, Layers, MailPlus, RefreshCw, Users } from 'lucide-react';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import { useSuperAdminOverview } from '../api/hooks';
import { AUDIT_ACTION_LABELS, formatAdminDate } from '../constants';

export function OverviewView() {
  return (
    <EnsureQueryProvider>
      <OverviewContent />
    </EnsureQueryProvider>
  );
}

function OverviewContent() {
  const { data, isPending, isFetching, error, refetch } = useSuperAdminOverview();
  const loading = isPending;

  const stats = data?.stats;

  return (
    <div>
      <div className="sa-page-head">
        <div>
          <h1>Administrative Overview</h1>
          <p className="sa-page-sub">
            Central status of AgriTech sectors, institutional units, appointed administrators,
            invitations, and governance accountability.
          </p>
        </div>
        <div className="sa-actions-row">
          <button
            type="button"
            className="sa-btn"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
          <Link
            href="/super-admin/administrators?tab=invitations&new=1"
            className="sa-btn sa-btn-primary"
          >
            <MailPlus size={14} />
            Invite Administrator
          </Link>
        </div>
      </div>

      {error ? (
        <div className="sa-alert sa-alert-error" role="alert">
          {getErrorMessage(error, 'Could not load Super Admin overview data.')}
        </div>
      ) : null}

      <div className="sa-kpi-grid" aria-label="Platform administrative metrics">
        <div className="sa-kpi">
          <div className="sa-kpi-label">Total Administrators</div>
          <div className="sa-kpi-value">{loading ? '—' : (stats?.totalAdministrators ?? 0)}</div>
          <div className="sa-kpi-meta">
            {loading
              ? 'Loading…'
              : `${stats?.activeAdministrators ?? 0} active · ${stats?.suspendedAdministrators ?? 0} suspended`}
          </div>
        </div>
        <div className="sa-kpi">
          <div className="sa-kpi-label">Pending Invitations</div>
          <div className="sa-kpi-value">{loading ? '—' : (stats?.pendingInvitations ?? 0)}</div>
          <div className="sa-kpi-meta">Awaiting verified onboarding</div>
        </div>
        <div className="sa-kpi">
          <div className="sa-kpi-label">Pending Access Requests</div>
          <div className="sa-kpi-value">{loading ? '—' : (stats?.pendingAccessRequests ?? 0)}</div>
          <div className="sa-kpi-meta">Staff requests awaiting review</div>
        </div>
        <div className="sa-kpi">
          <div className="sa-kpi-label">Active Sectors</div>
          <div className="sa-kpi-value">{loading ? '—' : (stats?.activeSectors ?? 0)}</div>
          <div className="sa-kpi-meta">Configured governance domains</div>
        </div>
        <div className="sa-kpi">
          <div className="sa-kpi-label">Administrative Units</div>
          <div className="sa-kpi-value">{loading ? '—' : (stats?.totalUnits ?? 0)}</div>
          <div className="sa-kpi-meta">Active sector units</div>
        </div>
      </div>

      <div className="sa-grid-2">
        <section className="sa-panel" aria-labelledby="recent-activity-heading">
          <div className="sa-panel-head">
            <div>
              <h2 id="recent-activity-heading">Recent Governance Activity</h2>
              <p className="sa-help">Recorded directly from the immutable governance audit log.</p>
            </div>
            <Link href="/super-admin/audit-logs" className="sa-btn sa-btn-sm">
              View all logs
            </Link>
          </div>

          {loading ? (
            <div className="sa-empty">Loading recent audit events…</div>
          ) : !data?.recentActivity?.length ? (
            <div className="sa-empty">
              <strong>No recorded administrative activity yet</strong>
              Privileged events such as invitations, role assignments, and sector edits appear here
              automatically.
            </div>
          ) : (
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Actor</th>
                    <th>Resource</th>
                    <th>Date & Time</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentActivity.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <strong>{AUDIT_ACTION_LABELS[entry.actionType] ?? entry.actionType}</strong>
                      </td>
                      <td>
                        <div>{entry.actorName}</div>
                        {entry.actorEmail ? (
                          <div className="sa-help">{entry.actorEmail}</div>
                        ) : null}
                      </td>
                      <td>
                        <code>{entry.entityReference || '—'}</code>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatAdminDate(entry.actionTime)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="sa-panel" aria-labelledby="quick-actions-heading">
          <div className="sa-panel-head">
            <div>
              <h2 id="quick-actions-heading">Quick Administrative Actions</h2>
              <p className="sa-help">Direct access to core Super Admin workflows.</p>
            </div>
          </div>
          <div className="sa-panel-body" style={{ display: 'grid', gap: 10 }}>
            <Link
              href="/super-admin/administrators?tab=invitations&new=1"
              className="sa-btn sa-btn-primary"
              style={{ justifyContent: 'flex-start' }}
            >
              <MailPlus size={15} />
              Invite Administrator by Work Email
            </Link>
            <Link
              href="/super-admin/administrators"
              className="sa-btn"
              style={{ justifyContent: 'flex-start' }}
            >
              <Users size={15} />
              Manage Administrators & Permissions
            </Link>
            <Link
              href="/super-admin/sectors"
              className="sa-btn"
              style={{ justifyContent: 'flex-start' }}
            >
              <Layers size={15} />
              Manage Administrative Sectors
            </Link>
            <Link
              href="/super-admin/units"
              className="sa-btn"
              style={{ justifyContent: 'flex-start' }}
            >
              <Building2 size={15} />
              Manage Sector Units & Hierarchy
            </Link>
            <Link
              href="/super-admin/administrators?tab=access-requests"
              className="sa-btn"
              style={{ justifyContent: 'flex-start' }}
            >
              <ClipboardCheck size={15} />
              Review Pending Staff Access Requests
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
