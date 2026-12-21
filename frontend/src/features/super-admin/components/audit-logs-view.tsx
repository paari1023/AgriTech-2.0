'use client';

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { DataTable, type DataTableColumnDef } from '@/components/data-table/data-table';
import { Alert, Badge, Button, Select } from '@/components/ui';
import { EnsureQueryProvider } from '@/lib/query-client';
import { getErrorMessage } from '@/lib/format';
import type { AuditLogEntry } from '@/types/super-admin';
import { AUDIT_ACTION_LABELS, formatAdminDate } from '../constants';
import { useAuditLogs } from '../api/hooks';

const columns: DataTableColumnDef<AuditLogEntry>[] = [
  {
    accessorKey: 'actionTime',
    header: 'Date & Time',
    cell: ({ row }) => (
      <span style={{ whiteSpace: 'nowrap' }}>{formatAdminDate(row.original.actionTime)}</span>
    ),
  },
  {
    accessorKey: 'actorName',
    header: 'Actor',
    cell: ({ row }) => (
      <>
        <strong>{row.original.actorName}</strong>
        {row.original.actorEmail ? <div className="sa-help">{row.original.actorEmail}</div> : null}
      </>
    ),
  },
  {
    accessorKey: 'actionType',
    header: 'Action',
    cell: ({ row }) => (
      <Badge>{AUDIT_ACTION_LABELS[row.original.actionType] ?? row.original.actionType}</Badge>
    ),
  },
  {
    accessorKey: 'entityReference',
    header: 'Affected Resource',
    cell: ({ row }) => <code>{row.original.entityReference || '—'}</code>,
  },
  {
    id: 'details',
    header: 'Details',
    cell: ({ row }) =>
      row.original.newValue ? (
        <code style={{ fontSize: 11.5, wordBreak: 'break-word', maxWidth: 340, display: 'block' }}>
          {JSON.stringify(row.original.newValue)}
        </code>
      ) : (
        <span className="sa-help">—</span>
      ),
  },
];

function AuditLogsContent() {
  const [actionType, setActionType] = useState('');
  const { data, isLoading, isFetching, error, refetch } = useAuditLogs({
    actionType: actionType || undefined,
    limit: 150,
  });
  const logs = data?.logs ?? [];

  return (
    <div>
      <div className="sa-page-head">
        <div>
          <h1>Governance Audit Logs</h1>
          <p className="sa-page-sub">
            Append-only accountability ledger from <code>governance.audit_logs</code>. Records are
            immutable to ordinary administrators and reflect live backend operations.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          disabled={isLoading || isFetching}
        >
          <RefreshCw size={14} />
          Refresh
        </Button>
      </div>

      {error ? (
        <Alert variant="error">
          {getErrorMessage(error, 'Failed to load governance audit logs.')}
        </Alert>
      ) : null}

      <DataTable
        columns={columns}
        data={logs}
        isLoading={isLoading}
        emptyTitle="No audit records found"
        emptyDescription="Privileged administrative actions appear here automatically when executed."
        toolbar={
          <div className="sa-toolbar" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <label htmlFor="audit-action-filter" className="sa-field-label">
                Event Type:
              </label>
              <Select
                id="audit-action-filter"
                value={actionType}
                onChange={(e) => setActionType(e.target.value)}
              >
                <option value="">All administrative events</option>
                {Object.entries(AUDIT_ACTION_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <span className="sa-help">{logs.length} event(s)</span>
          </div>
        }
      />
    </div>
  );
}

export function AuditLogsView() {
  return (
    <EnsureQueryProvider>
      <AuditLogsContent />
    </EnsureQueryProvider>
  );
}
