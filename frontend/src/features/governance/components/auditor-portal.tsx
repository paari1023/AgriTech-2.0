'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Download,
  Eye,
  FileCheck2,
  FileSearch,
  Landmark,
  LayoutDashboard,
  ReceiptText,
  ShieldCheck,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Dropdown,
  PageHeader,
  RefreshButton,
  type DataTableColumnDef,
  type DropdownOption,
} from '@/components/ui';
import { AUDIT_ACTION_LABELS } from '@/features/super-admin/constants';
import { formatCurrency, getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode, UserProfile } from '@/types/auth';
import type {
  AuditorLedgerTransaction,
  ComplianceAssuranceReport,
  GovernanceAnomaly,
  GovernanceAuditEvent,
} from '@/types/sub-admin';
import {
  useAuditorAnomalies,
  useAuditorAuditLogs,
  useAuditorComplianceReports,
  useAuditorOverview,
  useAuditorTransactions,
} from '../sub-admin/api/hooks';
import { formatSubAdminDateTime, sanitizeCsvCell } from '../sub-admin/constants';
import {
  SubAdminFilterBar,
  SubAdminKpiGrid,
  SubAdminShell,
  type SubAdminKpiItem,
  type SubAdminNavItem,
} from './sub-admin-shell';

type AuditorTabId = 'overview' | 'audit-logs' | 'ledger' | 'reports';

const EXTENDED_AUDIT_LABELS: Record<string, string> = {
  ...AUDIT_ACTION_LABELS,
  'staff.login': 'Sub-Admin staff sign-in',
  'dept_admin.staff_suspended': 'Unit staff suspended',
  'dept_admin.staff_restored': 'Unit staff restored',
  'dept_admin.request_approved': 'Institutional request approved',
  'dept_admin.request_rejected': 'Institutional request rejected',
  'market.price_record_created': 'Price benchmark published',
  'market.price_record_updated': 'Price benchmark updated',
  'market.price_overridden': 'Regulated price override enforced',
  'governance.demand_threshold_set': 'Demand threshold configured',
  'governance.dispute_updated': 'Order dispute adjudicated',
};

const AUDIT_EVENT_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All governance events' },
  ...Object.entries(EXTENDED_AUDIT_LABELS).map(([value, label]) => ({ value, label })),
];

const TX_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All ledger statuses' },
  { value: 'completed', label: 'Completed' },
  { value: 'settled', label: 'Settled' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
];

const REPORT_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All report statuses' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Draft' },
  { value: 'archived', label: 'Archived' },
];

const ANOMALY_SEVERITY_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All severities' },
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

function downloadSafeCsv(filename: string, headers: string[], rows: unknown[][]) {
  if (typeof window === 'undefined') return;
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((cols) => cols.map(sanitizeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function ledgerStatusBadge(
  status: string,
): 'default' | 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status.toLowerCase()) {
    case 'completed':
    case 'settled':
    case 'paid':
    case 'released':
    case 'published':
    case 'resolved':
      return 'success';
    case 'pending':
    case 'held':
    case 'open':
    case 'medium':
      return 'warning';
    case 'failed':
    case 'refunded':
    case 'critical':
    case 'high':
      return 'danger';
    default:
      return 'neutral';
  }
}

export type AuditorPortalProps = {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: 'auditor';
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
};

export function AuditorPortal(props: AuditorPortalProps) {
  return (
    <EnsureQueryProvider>
      <AuditorPortalContent {...props} />
    </EnsureQueryProvider>
  );
}

function AuditorPortalContent({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onLogout,
}: AuditorPortalProps) {
  const [activeTab, setActiveTab] = useState<AuditorTabId>('overview');

  // Audit log filters
  const [auditPage, setAuditPage] = useState(1);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionType, setAuditActionType] = useState('');
  const [selectedAuditEvent, setSelectedAuditEvent] = useState<GovernanceAuditEvent | null>(null);

  // Transaction ledger filters
  const [txPage, setTxPage] = useState(1);
  const [txSearch, setTxSearch] = useState('');
  const [txStatus, setTxStatus] = useState('');

  // Compliance reports & anomalies filters
  const [reportPage, setReportPage] = useState(1);
  const [reportSearch, setReportSearch] = useState('');
  const [reportStatus, setReportStatus] = useState('');
  const [selectedReport, setSelectedReport] = useState<ComplianceAssuranceReport | null>(null);

  const [anomalyPage, setAnomalyPage] = useState(1);
  const [anomalySeverity, setAnomalySeverity] = useState('');

  const overviewQuery = useAuditorOverview();
  const auditLogsQuery = useAuditorAuditLogs({
    page: auditPage,
    limit: 20,
    q: auditSearch || undefined,
    actionType: auditActionType || undefined,
  });
  const transactionsQuery = useAuditorTransactions({
    page: txPage,
    limit: 20,
    q: txSearch || undefined,
    status: txStatus || undefined,
  });
  const reportsQuery = useAuditorComplianceReports({
    page: reportPage,
    limit: 20,
    q: reportSearch || undefined,
    status: reportStatus || undefined,
  });
  const anomaliesQuery = useAuditorAnomalies({
    page: anomalyPage,
    limit: 20,
    severity: anomalySeverity || undefined,
  });

  useEffect(() => {
    const syncHash = () => {
      const hash = window.location.hash.replace(/^#auditor-/, '');
      if (hash === 'overview' || hash === 'audit-logs' || hash === 'ledger' || hash === 'reports') {
        setActiveTab(hash);
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  function handleTabChange(next: AuditorTabId) {
    setActiveTab(next);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#auditor-${next}`);
    }
  }

  const stats = overviewQuery.data?.data;
  const auditRows = auditLogsQuery.data?.data ?? [];
  const txRows = transactionsQuery.data?.data ?? [];
  const reportRows = reportsQuery.data?.data ?? [];
  const anomalyRows = anomaliesQuery.data?.data ?? [];

  const navItems: SubAdminNavItem<AuditorTabId>[] = [
    {
      id: 'overview',
      label: 'Assurance Overview',
      icon: LayoutDashboard,
    },
    {
      id: 'audit-logs',
      label: 'Governance Audit Logs',
      icon: FileSearch,
    },
    {
      id: 'ledger',
      label: 'Transaction Ledger',
      icon: ReceiptText,
    },
    {
      id: 'reports',
      label: 'Compliance Reports',
      icon: FileCheck2,
      badgeCount: stats?.openAnomalies ?? 0,
    },
  ];

  const kpiItems: SubAdminKpiItem[] = [
    {
      id: 'audit-events',
      label: 'Immutable Audit Events',
      value: stats?.totalAuditEvents ?? 0,
      meta: `${stats?.auditEvents24h ?? 0} recorded in last 24h`,
      icon: ShieldCheck,
    },
    {
      id: 'ledger-tx',
      label: 'Platform Transactions',
      value: stats?.totalTransactions ?? 0,
      meta: `Settled volume: ${formatCurrency(stats?.settledVolumeLkr ?? 0)}`,
      icon: Landmark,
      tone: 'success',
    },
    {
      id: 'escrow-refunds',
      label: 'Active Escrow Holds',
      value: stats?.heldEscrowCount ?? 0,
      meta: `${stats?.pendingRefundCount ?? 0} pending refund review(s)`,
      icon: Activity,
    },
    {
      id: 'compliance-anomalies',
      label: 'Open Governance Anomalies',
      value: stats?.openAnomalies ?? 0,
      meta: `${stats?.publishedReports ?? 0} assurance report(s) on file`,
      icon: AlertOctagon,
      tone: (stats?.openAnomalies ?? 0) > 0 ? 'warning' : 'default',
    },
  ];

  const auditColumns: DataTableColumnDef<GovernanceAuditEvent>[] = [
    {
      accessorKey: 'actionTime',
      header: 'Timestamp',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-[#556358]">
          {formatSubAdminDateTime(row.original.actionTime)}
        </span>
      ),
    },
    {
      accessorKey: 'actorName',
      header: 'Actor',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#093B18]">{row.original.actorName}</p>
          {row.original.actorEmail ? (
            <p className="text-xs text-[#556358]">{row.original.actorEmail}</p>
          ) : null}
        </div>
      ),
    },
    {
      accessorKey: 'actionType',
      header: 'Governance Event',
      cell: ({ row }) => (
        <Badge>{EXTENDED_AUDIT_LABELS[row.original.actionType] ?? row.original.actionType}</Badge>
      ),
    },
    {
      accessorKey: 'entityReference',
      header: 'Target Resource',
      cell: ({ row }) => <code className="text-xs">{row.original.entityReference || '—'}</code>,
    },
    {
      id: 'inspect',
      header: 'Snapshot',
      enableSorting: false,
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={() => setSelectedAuditEvent(row.original)}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Inspect
        </Button>
      ),
    },
  ];

  const transactionColumns: DataTableColumnDef<AuditorLedgerTransaction>[] = [
    {
      accessorKey: 'timestamp',
      header: 'Timestamp',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-[#556358]">
          {formatSubAdminDateTime(row.original.timestamp)}
        </span>
      ),
    },
    {
      id: 'reference',
      header: 'Transaction / Receipt',
      cell: ({ row }) => (
        <div>
          <code className="text-xs font-semibold text-[#093B18]">
            {row.original.receiptNumber || row.original.id.slice(0, 12)}
          </code>
          <p className="text-xs text-[#556358]">{row.original.referenceType}</p>
        </div>
      ),
    },
    {
      id: 'parties',
      header: 'Payer → Payee',
      cell: ({ row }) => (
        <div className="text-xs">
          <span className="font-medium text-[#1d2b21]">
            {row.original.payerName || row.original.payerId.slice(0, 8)}
          </span>
          <span className="mx-1 text-[#556358]">→</span>
          <span className="font-medium text-[#1d2b21]">
            {row.original.payeeName || row.original.payeeId.slice(0, 8)}
          </span>
        </div>
      ),
    },
    {
      accessorKey: 'amount',
      header: 'Amount',
      cell: ({ row }) => (
        <span className="whitespace-nowrap font-semibold text-[#093B18]">
          {formatCurrency(row.original.amount, row.original.currency)}
        </span>
      ),
    },
    {
      accessorKey: 'paymentMethod',
      header: 'Method',
      cell: ({ row }) => <Badge variant="neutral">{row.original.paymentMethod}</Badge>,
    },
    {
      accessorKey: 'status',
      header: 'Tx Status',
      cell: ({ row }) => (
        <Badge variant={ledgerStatusBadge(row.original.status)}>{row.original.status}</Badge>
      ),
    },
    {
      id: 'assuranceState',
      header: 'Escrow / Settlement',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.escrowStatus ? (
            <Badge variant={ledgerStatusBadge(row.original.escrowStatus)}>
              Escrow: {row.original.escrowStatus}
            </Badge>
          ) : null}
          {row.original.settlementStatus ? (
            <Badge variant={ledgerStatusBadge(row.original.settlementStatus)}>
              Settle: {row.original.settlementStatus}
            </Badge>
          ) : null}
          {row.original.refundStatus ? (
            <Badge variant="danger">Refund: {row.original.refundStatus}</Badge>
          ) : null}
          {!row.original.escrowStatus &&
          !row.original.settlementStatus &&
          !row.original.refundStatus ? (
            <span className="text-xs text-[#6b776e]">Direct</span>
          ) : null}
        </div>
      ),
    },
  ];

  const reportColumns: DataTableColumnDef<ComplianceAssuranceReport>[] = [
    {
      accessorKey: 'reportType',
      header: 'Assurance Report Type',
      cell: ({ row }) => <strong className="text-[#093B18]">{row.original.reportType}</strong>,
    },
    {
      accessorKey: 'subjectRef',
      header: 'Subject / Scope',
      cell: ({ row }) => <code className="text-xs">{row.original.subjectRef || 'Platform'}</code>,
    },
    {
      accessorKey: 'period',
      header: 'Coverage Period',
      cell: ({ row }) => <span className="text-xs">{row.original.period || '—'}</span>,
    },
    {
      accessorKey: 'reportStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={ledgerStatusBadge(row.original.reportStatus)}>
          {row.original.reportStatus}
        </Badge>
      ),
    },
    {
      accessorKey: 'generatedDate',
      header: 'Generated On',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-[#556358]">
          {formatSubAdminDateTime(row.original.generatedDate)}
        </span>
      ),
    },
    {
      id: 'inspect',
      header: 'Findings',
      enableSorting: false,
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={() => setSelectedReport(row.original)}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          View Findings
        </Button>
      ),
    },
  ];

  const anomalyColumns: DataTableColumnDef<GovernanceAnomaly>[] = [
    {
      accessorKey: 'detectedDate',
      header: 'Detected',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-[#556358]">
          {formatSubAdminDateTime(row.original.detectedDate)}
        </span>
      ),
    },
    {
      accessorKey: 'anomalyType',
      header: 'Anomaly Classification',
      cell: ({ row }) => <strong className="text-[#093B18]">{row.original.anomalyType}</strong>,
    },
    {
      accessorKey: 'subjectRef',
      header: 'Affected Reference',
      cell: ({ row }) => <code className="text-xs">{row.original.subjectRef || '—'}</code>,
    },
    {
      accessorKey: 'severity',
      header: 'Severity',
      cell: ({ row }) => (
        <Badge variant={ledgerStatusBadge(row.original.severity)}>{row.original.severity}</Badge>
      ),
    },
    {
      accessorKey: 'resolutionStatus',
      header: 'Resolution Status',
      cell: ({ row }) => (
        <Badge variant={ledgerStatusBadge(row.original.resolutionStatus)}>
          {row.original.resolutionStatus}
        </Badge>
      ),
    },
  ];

  return (
    <SubAdminShell
      user={user}
      roles={roles}
      activeRole={activeRole}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={handleTabChange}
      onSwitchRole={onSwitchRole}
      onLogout={onLogout}
    >
      {activeTab === 'overview' ? (
        <div>
          <PageHeader
            eyebrow="Independent Governance & Financial Assurance"
            title="Auditor Assurance Overview"
            description="Read-only inspection of immutable governance audit logs, platform escrow and settlement transactions, and compliance assurance findings."
            actions={
              <RefreshButton
                isRefreshing={overviewQuery.isFetching || auditLogsQuery.isFetching}
                onClick={() => {
                  void overviewQuery.refetch();
                  void auditLogsQuery.refetch();
                }}
              />
            }
          />

          {overviewQuery.error ? (
            <div className="mb-5">
              <Alert variant="error">
                {getErrorMessage(overviewQuery.error, 'Could not load Auditor assurance metrics.')}
              </Alert>
            </div>
          ) : null}

          <SubAdminKpiGrid items={kpiItems} isLoading={overviewQuery.isPending} />

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Immutable Governance Events</CardTitle>
                <CardDescription>
                  Live stream from <code>governance.audit_logs</code> (append-only; non-editable).
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => handleTabChange('audit-logs')}>
                Inspect Full Audit Trail
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={auditColumns}
                data={auditRows.slice(0, 6)}
                isLoading={auditLogsQuery.isPending}
                error={
                  auditLogsQuery.error
                    ? getErrorMessage(auditLogsQuery.error, 'Could not load recent audit logs.')
                    : null
                }
                emptyTitle="No governance events recorded yet"
                emptyDescription="Administrative and regulatory operations appear here automatically."
                className="rounded-none border-0"
              />
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === 'audit-logs' ? (
        <div>
          <PageHeader
            eyebrow="Read-Only Governance Ledger"
            title="Governance Audit Logs"
            description="Append-only record of Super Admin, Department Admin, and regulatory officer operations across AgriTech."
            actions={
              <>
                <RefreshButton
                  isRefreshing={auditLogsQuery.isFetching}
                  onClick={() => void auditLogsQuery.refetch()}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={auditRows.length === 0}
                  onClick={() =>
                    downloadSafeCsv(
                      'agritech-governance-audit-logs.csv',
                      ['Timestamp', 'Actor', 'Email', 'ActionType', 'EntityReference'],
                      auditRows.map((row) => [
                        row.actionTime,
                        row.actorName,
                        row.actorEmail ?? '',
                        row.actionType,
                        row.entityReference,
                      ]),
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export CSV
                </Button>
              </>
            }
          />

          <DataTable
            columns={auditColumns}
            data={auditRows}
            isLoading={auditLogsQuery.isPending}
            error={
              auditLogsQuery.error
                ? getErrorMessage(auditLogsQuery.error, 'Could not load governance audit logs.')
                : null
            }
            pageMeta={auditLogsQuery.data?.meta}
            onPageChange={setAuditPage}
            emptyTitle="No audit events match your filters"
            emptyDescription="Adjust event type or search query to inspect historical records."
            toolbar={
              <SubAdminFilterBar
                searchValue={auditSearch}
                onSearchChange={(val) => {
                  setAuditSearch(val);
                  setAuditPage(1);
                }}
                searchPlaceholder="Search resource reference or action code…"
                searchAriaLabel="Search governance audit logs"
                hasActiveFilters={Boolean(auditSearch || auditActionType)}
                onReset={() => {
                  setAuditSearch('');
                  setAuditActionType('');
                  setAuditPage(1);
                }}
                filters={
                  <Dropdown
                    aria-label="Filter by governance event type"
                    value={auditActionType}
                    options={AUDIT_EVENT_OPTIONS}
                    onChange={(val) => {
                      setAuditActionType(val);
                      setAuditPage(1);
                    }}
                  />
                }
                summary={
                  <span>{auditLogsQuery.data?.meta?.totalItems ?? auditRows.length} event(s)</span>
                }
              />
            }
          />
        </div>
      ) : null}

      {activeTab === 'ledger' ? (
        <div>
          <PageHeader
            eyebrow="Read-Only Financial Assurance"
            title="Platform Transaction Ledger"
            description="Independent read-only visibility into marketplace orders, logistics deliveries, storage bookings, escrow holds, settlements, and refunds."
            actions={
              <>
                <RefreshButton
                  isRefreshing={transactionsQuery.isFetching}
                  onClick={() => void transactionsQuery.refetch()}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={txRows.length === 0}
                  onClick={() =>
                    downloadSafeCsv(
                      'agritech-auditor-transaction-ledger.csv',
                      [
                        'Timestamp',
                        'TransactionID',
                        'ReceiptNumber',
                        'ReferenceType',
                        'Amount',
                        'Currency',
                        'PaymentMethod',
                        'Status',
                        'EscrowStatus',
                        'SettlementStatus',
                      ],
                      txRows.map((tx) => [
                        tx.timestamp,
                        tx.id,
                        tx.receiptNumber ?? '',
                        tx.referenceType,
                        tx.amount,
                        tx.currency,
                        tx.paymentMethod,
                        tx.status,
                        tx.escrowStatus ?? '',
                        tx.settlementStatus ?? '',
                      ]),
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export CSV
                </Button>
              </>
            }
          />

          <DataTable
            columns={transactionColumns}
            data={txRows}
            isLoading={transactionsQuery.isPending}
            error={
              transactionsQuery.error
                ? getErrorMessage(
                    transactionsQuery.error,
                    'Could not load platform transaction ledger.',
                  )
                : null
            }
            pageMeta={transactionsQuery.data?.meta}
            onPageChange={setTxPage}
            emptyTitle="No ledger transactions found"
            emptyDescription="Transactions matching your status or receipt query will appear here."
            toolbar={
              <SubAdminFilterBar
                searchValue={txSearch}
                onSearchChange={(val) => {
                  setTxSearch(val);
                  setTxPage(1);
                }}
                searchPlaceholder="Search transaction ID, receipt, or payment method…"
                searchAriaLabel="Search transaction ledger"
                hasActiveFilters={Boolean(txSearch || txStatus)}
                onReset={() => {
                  setTxSearch('');
                  setTxStatus('');
                  setTxPage(1);
                }}
                filters={
                  <Dropdown
                    aria-label="Filter by transaction status"
                    value={txStatus}
                    options={TX_STATUS_OPTIONS}
                    onChange={(val) => {
                      setTxStatus(val);
                      setTxPage(1);
                    }}
                  />
                }
                summary={
                  <span>
                    {transactionsQuery.data?.meta?.totalItems ?? txRows.length} transaction(s)
                  </span>
                }
              />
            }
          />
        </div>
      ) : null}

      {activeTab === 'reports' ? (
        <div className="space-y-8">
          <PageHeader
            eyebrow="Read-Only Assurance & Compliance"
            title="Compliance Assurance Reports & Anomalies"
            description="Review generated compliance assurance reports and inspect flagged governance anomalies in read-only assurance mode."
            actions={
              <RefreshButton
                isRefreshing={reportsQuery.isFetching || anomaliesQuery.isFetching}
                onClick={() => {
                  void reportsQuery.refetch();
                  void anomaliesQuery.refetch();
                }}
              />
            }
          />

          <section aria-labelledby="auditor-reports-heading" className="space-y-3">
            <h2
              id="auditor-reports-heading"
              className="font-serif text-lg font-semibold text-[#093B18]"
            >
              Compliance Assurance Reports
            </h2>
            <DataTable
              columns={reportColumns}
              data={reportRows}
              isLoading={reportsQuery.isPending}
              error={
                reportsQuery.error
                  ? getErrorMessage(
                      reportsQuery.error,
                      'Could not load compliance assurance reports.',
                    )
                  : null
              }
              pageMeta={reportsQuery.data?.meta}
              onPageChange={setReportPage}
              emptyTitle="No compliance assurance reports found"
              emptyDescription="Generated sector and governance assurance reports appear here."
              toolbar={
                <SubAdminFilterBar
                  searchValue={reportSearch}
                  onSearchChange={(val) => {
                    setReportSearch(val);
                    setReportPage(1);
                  }}
                  searchPlaceholder="Search report type or subject…"
                  searchAriaLabel="Search compliance reports"
                  hasActiveFilters={Boolean(reportSearch || reportStatus)}
                  onReset={() => {
                    setReportSearch('');
                    setReportStatus('');
                    setReportPage(1);
                  }}
                  filters={
                    <Dropdown
                      aria-label="Filter by compliance report status"
                      value={reportStatus}
                      options={REPORT_STATUS_OPTIONS}
                      onChange={(val) => {
                        setReportStatus(val);
                        setReportPage(1);
                      }}
                    />
                  }
                  summary={
                    <span>
                      {reportsQuery.data?.meta?.totalItems ?? reportRows.length} report(s)
                    </span>
                  }
                />
              }
            />
          </section>

          <section aria-labelledby="auditor-anomalies-heading" className="space-y-3">
            <h2
              id="auditor-anomalies-heading"
              className="font-serif text-lg font-semibold text-[#093B18]"
            >
              Flagged Governance Anomalies
            </h2>
            <DataTable
              columns={anomalyColumns}
              data={anomalyRows}
              isLoading={anomaliesQuery.isPending}
              error={
                anomaliesQuery.error
                  ? getErrorMessage(anomaliesQuery.error, 'Could not load governance anomalies.')
                  : null
              }
              pageMeta={anomaliesQuery.data?.meta}
              onPageChange={setAnomalyPage}
              emptyTitle="No governance anomalies flagged"
              emptyDescription="Platform anomaly checks have not raised any matching alerts."
              toolbar={
                <SubAdminFilterBar
                  hasActiveFilters={Boolean(anomalySeverity)}
                  onReset={() => {
                    setAnomalySeverity('');
                    setAnomalyPage(1);
                  }}
                  filters={
                    <Dropdown
                      aria-label="Filter anomalies by severity"
                      value={anomalySeverity}
                      options={ANOMALY_SEVERITY_OPTIONS}
                      onChange={(val) => {
                        setAnomalySeverity(val);
                        setAnomalyPage(1);
                      }}
                    />
                  }
                  summary={
                    <span>
                      {anomaliesQuery.data?.meta?.totalItems ?? anomalyRows.length} anomaly
                      record(s)
                    </span>
                  }
                />
              }
            />
          </section>
        </div>
      ) : null}

      {/* Read-Only Audit Event Snapshot Dialog */}
      <Dialog
        open={Boolean(selectedAuditEvent)}
        onOpenChange={(open) => {
          if (!open) setSelectedAuditEvent(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Immutable Audit Event Snapshot</DialogTitle>
            <DialogDescription>
              {selectedAuditEvent
                ? `${EXTENDED_AUDIT_LABELS[selectedAuditEvent.actionType] ?? selectedAuditEvent.actionType} · ${formatSubAdminDateTime(selectedAuditEvent.actionTime)}`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {selectedAuditEvent ? (
            <div className="space-y-3 text-xs">
              <div className="border-[#093B18]/12 rounded-lg border bg-[#f4f7f1] p-3">
                <p>
                  <strong>Actor:</strong> {selectedAuditEvent.actorName}{' '}
                  {selectedAuditEvent.actorEmail ? `(${selectedAuditEvent.actorEmail})` : ''}
                </p>
                <p className="mt-1">
                  <strong>Target Resource:</strong>{' '}
                  <code>{selectedAuditEvent.entityReference || '—'}</code>
                </p>
              </div>
              {selectedAuditEvent.oldValue ? (
                <div>
                  <p className="mb-1 font-semibold text-[#093B18]">Previous State (JSON)</p>
                  <pre className="max-h-40 overflow-auto rounded-lg border border-[#dce4dc] bg-white p-3 text-[11px]">
                    {JSON.stringify(selectedAuditEvent.oldValue, null, 2)}
                  </pre>
                </div>
              ) : null}
              {selectedAuditEvent.newValue ? (
                <div>
                  <p className="mb-1 font-semibold text-[#093B18]">Recorded State (JSON)</p>
                  <pre className="max-h-48 overflow-auto rounded-lg border border-[#dce4dc] bg-white p-3 text-[11px]">
                    {JSON.stringify(selectedAuditEvent.newValue, null, 2)}
                  </pre>
                </div>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedAuditEvent(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Read-Only Compliance Report Findings Dialog */}
      <Dialog
        open={Boolean(selectedReport)}
        onOpenChange={(open) => {
          if (!open) setSelectedReport(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Compliance Assurance Report Findings</DialogTitle>
            <DialogDescription>
              {selectedReport
                ? `${selectedReport.reportType} · ${selectedReport.subjectRef || 'Platform'}`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {selectedReport ? (
            <div className="space-y-3 text-xs">
              <div className="border-[#093B18]/12 rounded-lg border bg-[#f4f7f1] p-3">
                <p>
                  <strong>Status:</strong> {selectedReport.reportStatus}
                </p>
                <p className="mt-1">
                  <strong>Generated:</strong> {formatSubAdminDateTime(selectedReport.generatedDate)}
                </p>
                {selectedReport.period ? (
                  <p className="mt-1">
                    <strong>Period:</strong> {selectedReport.period}
                  </p>
                ) : null}
              </div>
              <div>
                <p className="mb-1 font-semibold text-[#093B18]">Assurance Findings</p>
                <pre className="max-h-56 overflow-auto rounded-lg border border-[#dce4dc] bg-white p-3 text-[11px]">
                  {selectedReport.findings
                    ? JSON.stringify(selectedReport.findings, null, 2)
                    : 'No structured JSON findings attached.'}
                </pre>
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedReport(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SubAdminShell>
  );
}
