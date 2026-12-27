'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Download,
  Droplets,
  FileBadge2,
  LayoutDashboard,
  MessageSquareWarning,
  Plus,
  ShieldAlert,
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
  FormField,
  Input,
  PageHeader,
  RefreshButton,
  Textarea,
  type DataTableColumnDef,
  type DropdownOption,
} from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode, UserProfile } from '@/types/auth';
import type {
  EnvironmentalInspectionRecord,
  EnvironmentalMonitoringRecord,
  EnvironmentalPermitRecord,
  EnvironmentalReportRow,
  EnvironmentalViolationRecord,
} from '@/types/sub-admin';
import {
  useCreateEnvironmentalInspection,
  useCreateEnvironmentalMonitoring,
  useEnvironmentalInspections,
  useEnvironmentalMonitoring,
  useEnvironmentalOverview,
  useEnvironmentalPermits,
  useEnvironmentalReports,
  useEnvironmentalViolations,
  useUpdateEnvironmentalPermit,
  useUpdateEnvironmentalViolation,
} from '../sub-admin/api/hooks';
import {
  formatSubAdminDate,
  formatSubAdminDateTime,
  sanitizeCsvCell,
} from '../sub-admin/constants';
import {
  createEnvInspectionSchema,
  createEnvMonitoringSchema,
  updateEnvPermitSchema,
  updateEnvViolationSchema,
  type CreateEnvInspectionFormValues,
  type CreateEnvMonitoringFormValues,
  type UpdateEnvPermitFormValues,
  type UpdateEnvViolationFormValues,
} from '../sub-admin/schemas';
import {
  SubAdminFilterBar,
  SubAdminKpiGrid,
  SubAdminShell,
  type SubAdminKpiItem,
  type SubAdminNavItem,
} from './sub-admin-shell';

type EnvTabId = 'overview' | 'permits' | 'inspections' | 'monitoring' | 'violations' | 'reports';

const PERMIT_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All permit statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'info_requested', label: 'Info Requested' },
  { value: 'rejected', label: 'Rejected' },
];

const PERMIT_DECISION_OPTIONS: DropdownOption[] = [
  { value: 'approved', label: 'Approve Permit' },
  { value: 'info_requested', label: 'Request Additional Info' },
  { value: 'rejected', label: 'Reject Permit' },
  { value: 'pending', label: 'Keep Pending' },
];

const INSPECTION_SCOPE_OPTIONS: DropdownOption[] = [
  { value: 'chemical_compliance', label: 'Chemical Compliance' },
  { value: 'water_quality', label: 'Water Quality' },
  { value: 'soil_health', label: 'Soil Health' },
  { value: 'protected_buffer', label: 'Protected Area Buffer' },
  { value: 'waste_audit', label: 'Waste Management Audit' },
];

const MONITORING_CATEGORY_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All categories' },
  { value: 'water', label: 'Water' },
  { value: 'soil', label: 'Soil' },
  { value: 'chemical', label: 'Chemical' },
];

const MONITORING_STATUS_OPTIONS: DropdownOption[] = [
  { value: 'compliant', label: 'Compliant' },
  { value: 'warning', label: 'Warning' },
  { value: 'exceeded', label: 'Exceeded Limit' },
];

const VIOLATION_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All statuses' },
  { value: 'open', label: 'Open' },
  { value: 'investigating', label: 'Investigating' },
  { value: 'remediation_ordered', label: 'Remediation Ordered' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

const SEVERITY_OPTIONS: DropdownOption[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
];

function envBadgeVariant(status: string): 'default' | 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status.toLowerCase()) {
    case 'approved':
    case 'compliant':
    case 'completed':
    case 'resolved':
      return 'success';
    case 'pending':
    case 'scheduled':
    case 'warning':
    case 'investigating':
    case 'info_requested':
    case 'remediation_ordered':
      return 'warning';
    case 'rejected':
    case 'exceeded':
    case 'non_compliant':
    case 'high':
    case 'critical':
      return 'danger';
    default:
      return 'neutral';
  }
}

function downloadEnvReportCsv(rows: EnvironmentalReportRow[]) {
  const headers = [
    'District',
    'Approved Permits',
    'Pending Permits',
    'Completed Inspections',
    'Compliant Checks',
    'Exceeded Readings',
    'Open Violations',
  ];
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.district,
        r.approvedPermits,
        r.pendingPermits,
        r.completedInspections,
        r.compliantChecks,
        r.exceededReadings,
        r.openViolations,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agritech-environmental-compliance-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

type EnvironmentalOfficerPortalProps = {
  user: UserProfile;
  roles: RoleCode[];
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
};

function EnvironmentalOfficerPortalInner({
  user,
  roles,
  onSwitchRole,
  onLogout,
}: EnvironmentalOfficerPortalProps) {
  const [activeTab, setActiveTab] = useState<EnvTabId>('overview');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  );

  const [permitSearch, setPermitSearch] = useState('');
  const [permitStatus, setPermitStatus] = useState('');
  const [monitorCategory, setMonitorCategory] = useState('');
  const [violationSearch, setViolationSearch] = useState('');
  const [violationStatus, setViolationStatus] = useState('');

  const [selectedPermit, setSelectedPermit] = useState<EnvironmentalPermitRecord | null>(null);
  const [createInspOpen, setCreateInspOpen] = useState(false);
  const [createMonitorOpen, setCreateMonitorOpen] = useState(false);
  const [selectedViolation, setSelectedViolation] = useState<EnvironmentalViolationRecord | null>(
    null,
  );

  const overviewQuery = useEnvironmentalOverview();
  const permitsQuery = useEnvironmentalPermits({
    q: permitSearch || undefined,
    status: permitStatus || undefined,
    limit: 50,
  });
  const inspectionsQuery = useEnvironmentalInspections({ limit: 50 });
  const monitoringQuery = useEnvironmentalMonitoring({
    category: monitorCategory || undefined,
    limit: 50,
  });
  const violationsQuery = useEnvironmentalViolations({
    q: violationSearch || undefined,
    status: violationStatus || undefined,
    limit: 50,
  });
  const reportsQuery = useEnvironmentalReports();

  const updatePermitMut = useUpdateEnvironmentalPermit();
  const createInspMut = useCreateEnvironmentalInspection();
  const createMonitorMut = useCreateEnvironmentalMonitoring();
  const updateViolationMut = useUpdateEnvironmentalViolation();

  const permitForm = useForm<UpdateEnvPermitFormValues>({
    resolver: zodResolver(updateEnvPermitSchema),
    defaultValues: {
      permitStatus: 'approved',
      conditionsSummary: '',
      officerNotes: '',
      validUntil: '',
    },
  });

  const inspForm = useForm<CreateEnvInspectionFormValues>({
    resolver: zodResolver(createEnvInspectionSchema),
    defaultValues: {
      plotLabel: '',
      district: '',
      inspectionScope: 'chemical_compliance',
      scheduledDate: new Date().toISOString().slice(0, 10),
      findings: '',
    },
  });

  const monitorForm = useForm<CreateEnvMonitoringFormValues>({
    resolver: zodResolver(createEnvMonitoringSchema),
    defaultValues: {
      plotLabel: '',
      district: '',
      metricCategory: 'water',
      parameterName: '',
      measuredValue: 0,
      unit: 'mg/L',
      thresholdLimit: 0,
      complianceStatus: 'compliant',
      notes: '',
    },
  });

  const violationForm = useForm<UpdateEnvViolationFormValues>({
    resolver: zodResolver(updateEnvViolationSchema),
    defaultValues: {
      severity: 'medium',
      investigationStatus: 'investigating',
      resolutionNotes: '',
    },
  });

  useEffect(() => {
    if (selectedPermit) {
      permitForm.reset({
        permitStatus: selectedPermit.permitStatus,
        conditionsSummary: selectedPermit.conditionsSummary,
        officerNotes: selectedPermit.officerNotes,
        validUntil: selectedPermit.validUntil ?? '',
      });
    }
  }, [selectedPermit, permitForm]);

  useEffect(() => {
    if (selectedViolation) {
      violationForm.reset({
        severity: selectedViolation.severity,
        investigationStatus: selectedViolation.investigationStatus,
        resolutionNotes: selectedViolation.resolutionNotes,
      });
    }
  }, [selectedViolation, violationForm]);

  const overview = overviewQuery.data?.data;
  const permitRows = permitsQuery.data?.data ?? [];
  const inspectionRows = inspectionsQuery.data?.data ?? [];
  const monitoringRows = monitoringQuery.data?.data ?? [];
  const violationRows = violationsQuery.data?.data ?? [];
  const reportRows = reportsQuery.data?.data ?? [];

  const navItems: SubAdminNavItem<EnvTabId>[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'permits',
      label: 'Permits',
      icon: FileBadge2,
      badgeCount: overview?.pendingPermits ?? 0,
    },
    {
      id: 'inspections',
      label: 'Inspections',
      icon: CalendarClock,
      badgeCount: overview?.pendingInspections ?? 0,
    },
    { id: 'monitoring', label: 'Water / Soil / Chemical', icon: Droplets },
    {
      id: 'violations',
      label: 'Violations & Complaints',
      icon: ShieldAlert,
      badgeCount: (overview?.reportedViolations ?? 0) + (overview?.activeComplaints ?? 0),
    },
    { id: 'reports', label: 'Compliance Reports', icon: BarChart3 },
  ];

  const kpis: SubAdminKpiItem[] = [
    {
      id: 'pending-inspections',
      label: 'Pending Inspections',
      value: overview?.pendingInspections ?? 0,
      meta: 'Scheduled site audits',
      icon: CalendarClock,
      tone: (overview?.pendingInspections ?? 0) > 0 ? 'warning' : 'default',
    },
    {
      id: 'compliance-status',
      label: 'Compliance Rate',
      value: `${Math.round(overview?.complianceRatePct ?? 0)}%`,
      meta: `${overview?.exceededMonitorLogs ?? 0} readings exceeded limits`,
      icon: CheckCircle2,
      tone: 'success',
    },
    {
      id: 'reported-violations',
      label: 'Reported Violations',
      value: overview?.reportedViolations ?? 0,
      meta: 'Land clearing, waste & protected areas',
      icon: ShieldAlert,
      tone: (overview?.reportedViolations ?? 0) > 0 ? 'danger' : 'default',
    },
    {
      id: 'pending-permits',
      label: 'Pending Permits',
      value: overview?.pendingPermits ?? 0,
      meta: `${overview?.activeComplaints ?? 0} active public complaints`,
      icon: MessageSquareWarning,
      tone: (overview?.pendingPermits ?? 0) > 0 ? 'warning' : 'default',
    },
  ];

  const isRefreshing =
    overviewQuery.isFetching ||
    permitsQuery.isFetching ||
    inspectionsQuery.isFetching ||
    monitoringQuery.isFetching ||
    violationsQuery.isFetching ||
    reportsQuery.isFetching;

  const refreshAll = () => {
    void overviewQuery.refetch();
    void permitsQuery.refetch();
    void inspectionsQuery.refetch();
    void monitoringQuery.refetch();
    void violationsQuery.refetch();
    void reportsQuery.refetch();
  };

  const permitColumns: DataTableColumnDef<EnvironmentalPermitRecord>[] = [
    {
      accessorKey: 'applicantName',
      header: 'Applicant / Plot',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">{row.original.applicantName}</p>
          <p className="text-xs text-[#5b6656]">
            {row.original.plotLabel} · {row.original.district}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'permitType',
      header: 'Permit Type',
      cell: ({ row }) => (
        <span className="text-xs capitalize text-[#4b5646]">
          {row.original.permitType.replace(/_/g, ' ')} · {row.original.permitReference || '—'}
        </span>
      ),
    },
    {
      accessorKey: 'permitStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={envBadgeVariant(row.original.permitStatus)}>
          {row.original.permitStatus.replace(/_/g, ' ')}
        </Badge>
      ),
    },
    {
      accessorKey: 'validUntil',
      header: 'Valid Until',
      cell: ({ row }) => formatSubAdminDate(row.original.validUntil),
    },
    {
      id: 'actions',
      header: 'Action',
      cell: ({ row }) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedPermit(row.original)}>
          Review
        </Button>
      ),
    },
  ];

  const inspectionColumns: DataTableColumnDef<EnvironmentalInspectionRecord>[] = [
    {
      accessorKey: 'plotLabel',
      header: 'Plot / District',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">{row.original.plotLabel}</p>
          <p className="text-xs text-[#5b6656]">{row.original.district}</p>
        </div>
      ),
    },
    {
      accessorKey: 'inspectionScope',
      header: 'Scope',
      cell: ({ row }) => (
        <span className="text-xs capitalize text-[#4b5646]">
          {row.original.inspectionScope.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      accessorKey: 'scheduledDate',
      header: 'Scheduled',
      cell: ({ row }) => formatSubAdminDate(row.original.scheduledDate),
    },
    {
      accessorKey: 'complianceOutcome',
      header: 'Outcome',
      cell: ({ row }) => (
        <Badge variant={envBadgeVariant(row.original.complianceOutcome)}>
          {row.original.complianceOutcome.replace(/_/g, ' ')}
        </Badge>
      ),
    },
  ];

  const monitoringColumns: DataTableColumnDef<EnvironmentalMonitoringRecord>[] = [
    {
      accessorKey: 'plotLabel',
      header: 'Plot / District',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">{row.original.plotLabel}</p>
          <p className="text-xs text-[#5b6656]">{row.original.district}</p>
        </div>
      ),
    },
    {
      accessorKey: 'metricCategory',
      header: 'Category',
      cell: ({ row }) => (
        <span className="text-xs font-medium capitalize text-[#334033]">
          {row.original.metricCategory}
        </span>
      ),
    },
    {
      accessorKey: 'parameterName',
      header: 'Reading vs Limit',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-semibold text-[#1a241d]">{row.original.parameterName}</p>
          <p className="text-[#5b6656]">
            {row.original.measuredValue} {row.original.unit} (limit: {row.original.thresholdLimit}{' '}
            {row.original.unit})
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'complianceStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={envBadgeVariant(row.original.complianceStatus)}>
          {row.original.complianceStatus}
        </Badge>
      ),
    },
    {
      accessorKey: 'recordedAt',
      header: 'Recorded',
      cell: ({ row }) => formatSubAdminDateTime(row.original.recordedAt),
    },
  ];

  const violationColumns: DataTableColumnDef<EnvironmentalViolationRecord>[] = [
    {
      accessorKey: 'summary',
      header: 'Case / Plot',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">{row.original.summary}</p>
          <p className="text-xs text-[#5b6656]">
            {row.original.plotLabel} · {row.original.district} ·{' '}
            {row.original.violationCategory.replace(/_/g, ' ')}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'severity',
      header: 'Severity',
      cell: ({ row }) => (
        <Badge variant={envBadgeVariant(row.original.severity)}>{row.original.severity}</Badge>
      ),
    },
    {
      accessorKey: 'investigationStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={envBadgeVariant(row.original.investigationStatus)}>
          {row.original.investigationStatus.replace(/_/g, ' ')}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Action',
      cell: ({ row }) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedViolation(row.original)}>
          Investigate
        </Button>
      ),
    },
  ];

  const reportColumns: DataTableColumnDef<EnvironmentalReportRow>[] = [
    { accessorKey: 'district', header: 'District' },
    { accessorKey: 'approvedPermits', header: 'Approved Permits' },
    { accessorKey: 'pendingPermits', header: 'Pending Permits' },
    { accessorKey: 'completedInspections', header: 'Inspections Done' },
    { accessorKey: 'compliantChecks', header: 'Compliant' },
    { accessorKey: 'exceededReadings', header: 'Exceeded Readings' },
    { accessorKey: 'openViolations', header: 'Open Violations' },
  ];

  const submitPermitReview = permitForm.handleSubmit(async (values) => {
    if (!selectedPermit) return;
    setFeedback(null);
    try {
      await updatePermitMut.mutateAsync({
        permitId: selectedPermit.id,
        payload: { ...values, validUntil: values.validUntil || undefined },
      });
      setFeedback({ kind: 'success', message: 'Environmental permit decision saved.' });
      setSelectedPermit(null);
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  const submitCreateInspection = inspForm.handleSubmit(async (values) => {
    setFeedback(null);
    try {
      await createInspMut.mutateAsync(values);
      setFeedback({ kind: 'success', message: 'Compliance inspection scheduled.' });
      setCreateInspOpen(false);
      inspForm.reset();
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  const submitCreateMonitoring = monitorForm.handleSubmit(async (values) => {
    setFeedback(null);
    try {
      await createMonitorMut.mutateAsync(values);
      setFeedback({ kind: 'success', message: 'Environmental monitoring reading logged.' });
      setCreateMonitorOpen(false);
      monitorForm.reset();
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  const submitViolationUpdate = violationForm.handleSubmit(async (values) => {
    if (!selectedViolation) return;
    setFeedback(null);
    try {
      await updateViolationMut.mutateAsync({ violationId: selectedViolation.id, payload: values });
      setFeedback({ kind: 'success', message: 'Violation investigation updated.' });
      setSelectedViolation(null);
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  return (
    <SubAdminShell
      user={user}
      roles={roles}
      activeRole="environmental_officer"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onSwitchRole={onSwitchRole}
      onLogout={onLogout}
      headerActions={<RefreshButton onClick={refreshAll} isRefreshing={isRefreshing} />}
      banner={
        feedback ? (
          <Alert variant={feedback.kind === 'error' ? 'error' : 'success'}>
            {feedback.message}
          </Alert>
        ) : null
      }
    >
      {activeTab === 'overview' ? (
        <div className="space-y-6">
          <PageHeader
            title="Environmental Authority & Sustainability Overview"
            description="Review environmental permits, schedule site compliance inspections, monitor water/soil/chemical limits, and investigate violations or complaints."
          />
          {overviewQuery.isError ? (
            <Alert variant="error">{getErrorMessage(overviewQuery.error)}</Alert>
          ) : null}
          <SubAdminKpiGrid items={kpis} isLoading={overviewQuery.isLoading} />
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Droplets className="h-4 w-4 text-[#093B18]" />
                  Permits & Environmental Monitoring
                </CardTitle>
                <CardDescription>
                  Adjudicate water extraction and agrochemical permits and record water, soil, and
                  chemical usage readings.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setActiveTab('permits')}>
                  Review Permits
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('monitoring')}>
                  Monitoring Logs
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Violations & Compliance Reporting
                </CardTitle>
                <CardDescription>
                  Investigate land clearing, waste, and protected-area violations and export
                  district compliance summaries.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setActiveTab('violations')}>
                  Violations Queue
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('reports')}>
                  Compliance Reports
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === 'permits' ? (
        <div className="space-y-5">
          <PageHeader
            title="Environmental Permit Review"
            description="Approve, reject, or request clarifications on cultivation clearance, water extraction, and agrochemical permits."
          />
          <SubAdminFilterBar
            searchValue={permitSearch}
            onSearchChange={setPermitSearch}
            searchPlaceholder="Search applicant, plot, permit ref, or district..."
            filters={
              <Dropdown
                value={permitStatus}
                onChange={setPermitStatus}
                options={PERMIT_STATUS_OPTIONS}
                placeholder="Status"
              />
            }
          />
          <DataTable
            columns={permitColumns}
            data={permitRows}
            isLoading={permitsQuery.isLoading}
            emptyTitle="No environmental permits match the current filters."
          />
        </div>
      ) : null}

      {activeTab === 'inspections' ? (
        <div className="space-y-5">
          <PageHeader
            title="Compliance & Site Inspections"
            description="Schedule environmental site audits for chemical compliance, water quality, soil health, and protected buffers."
            actions={
              <Button size="sm" onClick={() => setCreateInspOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Schedule Inspection
              </Button>
            }
          />
          <DataTable
            columns={inspectionColumns}
            data={inspectionRows}
            isLoading={inspectionsQuery.isLoading}
            emptyTitle="No environmental inspections scheduled yet."
          />
        </div>
      ) : null}

      {activeTab === 'monitoring' ? (
        <div className="space-y-5">
          <PageHeader
            title="Water, Soil & Chemical Usage Monitoring"
            description="Track field measurements against statutory sustainability and residue thresholds."
            actions={
              <Button size="sm" onClick={() => setCreateMonitorOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Log Reading
              </Button>
            }
          />
          <SubAdminFilterBar
            filters={
              <Dropdown
                value={monitorCategory}
                onChange={setMonitorCategory}
                options={MONITORING_CATEGORY_OPTIONS}
                placeholder="Category"
              />
            }
          />
          <DataTable
            columns={monitoringColumns}
            data={monitoringRows}
            isLoading={monitoringQuery.isLoading}
            emptyTitle="No environmental monitoring readings recorded yet."
          />
        </div>
      ) : null}

      {activeTab === 'violations' ? (
        <div className="space-y-5">
          <PageHeader
            title="Violation & Complaint Investigation"
            description="Investigate illegal land clearing, waste disposal, protected-area encroachment, and public complaints."
          />
          <SubAdminFilterBar
            searchValue={violationSearch}
            onSearchChange={setViolationSearch}
            searchPlaceholder="Search summary, plot, or district..."
            filters={
              <Dropdown
                value={violationStatus}
                onChange={setViolationStatus}
                options={VIOLATION_STATUS_OPTIONS}
                placeholder="Status"
              />
            }
          />
          <DataTable
            columns={violationColumns}
            data={violationRows}
            isLoading={violationsQuery.isLoading}
            emptyTitle="No environmental violations or complaints found."
          />
        </div>
      ) : null}

      {activeTab === 'reports' ? (
        <div className="space-y-5">
          <PageHeader
            title="District Environmental Compliance Reports"
            description="District summary of permits, completed inspections, exceeded readings, and open violations."
            actions={
              <Button
                size="sm"
                variant="secondary"
                disabled={reportRows.length === 0}
                onClick={() => downloadEnvReportCsv(reportRows)}
              >
                <Download className="mr-1.5 h-4 w-4" />
                Export CSV
              </Button>
            }
          />
          <DataTable
            columns={reportColumns}
            data={reportRows}
            isLoading={reportsQuery.isLoading}
            emptyTitle="No compliance report rows available yet."
          />
        </div>
      ) : null}

      {/* Permit Review Dialog */}
      <Dialog
        open={Boolean(selectedPermit)}
        onOpenChange={(open) => !open && setSelectedPermit(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Environmental Permit</DialogTitle>
            <DialogDescription>
              {selectedPermit?.applicantName} · {selectedPermit?.permitReference}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitPermitReview} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Decision">
                <Controller
                  control={permitForm.control}
                  name="permitStatus"
                  render={({ field }) => (
                    <Dropdown
                      value={field.value}
                      onChange={field.onChange}
                      options={PERMIT_DECISION_OPTIONS}
                    />
                  )}
                />
              </FormField>
              <FormField
                label="Valid Until"
                error={permitForm.formState.errors.validUntil?.message}
              >
                <Input type="date" {...permitForm.register('validUntil')} />
              </FormField>
            </div>
            <FormField label="Permit Conditions">
              <Textarea
                rows={2}
                placeholder="e.g. Maintain 20m stream buffer and log monthly agrochemical applications."
                {...permitForm.register('conditionsSummary')}
              />
            </FormField>
            <FormField
              label="Officer Notes"
              error={permitForm.formState.errors.officerNotes?.message}
            >
              <Textarea
                rows={3}
                placeholder="e.g. Site hydrology assessment reviewed and approved."
                hasError={Boolean(permitForm.formState.errors.officerNotes)}
                {...permitForm.register('officerNotes')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setSelectedPermit(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updatePermitMut.isPending}>
                Save Decision
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Schedule Inspection Dialog */}
      <Dialog open={createInspOpen} onOpenChange={setCreateInspOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Environmental Inspection</DialogTitle>
            <DialogDescription>
              Assign a site compliance audit for water, soil, chemical, or buffer verification.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCreateInspection} className="space-y-4">
            <FormField label="Plot Label" error={inspForm.formState.errors.plotLabel?.message}>
              <Input
                placeholder="e.g. North Paddy Block A-12"
                {...inspForm.register('plotLabel')}
              />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="District" error={inspForm.formState.errors.district?.message}>
                <Input placeholder="e.g. Anuradhapura" {...inspForm.register('district')} />
              </FormField>
              <FormField
                label="Scheduled Date"
                error={inspForm.formState.errors.scheduledDate?.message}
              >
                <Input type="date" {...inspForm.register('scheduledDate')} />
              </FormField>
            </div>
            <FormField label="Inspection Scope">
              <Controller
                control={inspForm.control}
                name="inspectionScope"
                render={({ field }) => (
                  <Dropdown
                    value={field.value}
                    onChange={field.onChange}
                    options={INSPECTION_SCOPE_OPTIONS}
                  />
                )}
              />
            </FormField>
            <FormField label="Initial Checklist / Notes">
              <Textarea
                rows={2}
                placeholder="e.g. Collect canal runoff samples and inspect agrochemical storage."
                {...inspForm.register('findings')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setCreateInspOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createInspMut.isPending}>
                Schedule
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Log Monitoring Reading Dialog */}
      <Dialog open={createMonitorOpen} onOpenChange={setCreateMonitorOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Water / Soil / Chemical Reading</DialogTitle>
            <DialogDescription>
              Record a field measurement and compare it against regulatory thresholds.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCreateMonitoring} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Plot Label" error={monitorForm.formState.errors.plotLabel?.message}>
                <Input
                  placeholder="e.g. North Paddy Block A-12"
                  {...monitorForm.register('plotLabel')}
                />
              </FormField>
              <FormField label="District" error={monitorForm.formState.errors.district?.message}>
                <Input placeholder="e.g. Anuradhapura" {...monitorForm.register('district')} />
              </FormField>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Category">
                <Controller
                  control={monitorForm.control}
                  name="metricCategory"
                  render={({ field }) => (
                    <Dropdown
                      value={field.value}
                      onChange={field.onChange}
                      options={MONITORING_CATEGORY_OPTIONS.filter((o) => o.value !== '')}
                    />
                  )}
                />
              </FormField>
              <FormField
                label="Parameter Name"
                error={monitorForm.formState.errors.parameterName?.message}
              >
                <Input
                  placeholder="e.g. Nitrate Concentration"
                  {...monitorForm.register('parameterName')}
                />
              </FormField>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Measured Value">
                <Input
                  type="number"
                  step="0.01"
                  {...monitorForm.register('measuredValue', { valueAsNumber: true })}
                />
              </FormField>
              <FormField label="Unit" error={monitorForm.formState.errors.unit?.message}>
                <Input placeholder="e.g. mg/L" {...monitorForm.register('unit')} />
              </FormField>
              <FormField label="Limit">
                <Input
                  type="number"
                  step="0.01"
                  {...monitorForm.register('thresholdLimit', { valueAsNumber: true })}
                />
              </FormField>
            </div>
            <FormField label="Compliance Status">
              <Controller
                control={monitorForm.control}
                name="complianceStatus"
                render={({ field }) => (
                  <Dropdown
                    value={field.value}
                    onChange={field.onChange}
                    options={MONITORING_STATUS_OPTIONS}
                  />
                )}
              />
            </FormField>
            <FormField label="Notes">
              <Textarea
                rows={2}
                placeholder="e.g. Sampled at eastern canal outlet."
                {...monitorForm.register('notes')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setCreateMonitorOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMonitorMut.isPending}>
                Log Reading
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Investigate Violation Dialog */}
      <Dialog
        open={Boolean(selectedViolation)}
        onOpenChange={(open) => !open && setSelectedViolation(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Investigate Violation / Complaint</DialogTitle>
            <DialogDescription>
              {selectedViolation?.plotLabel} · {selectedViolation?.district}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitViolationUpdate} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Severity">
                <Controller
                  control={violationForm.control}
                  name="severity"
                  render={({ field }) => (
                    <Dropdown
                      value={field.value}
                      onChange={field.onChange}
                      options={SEVERITY_OPTIONS}
                    />
                  )}
                />
              </FormField>
              <FormField label="Investigation Status">
                <Controller
                  control={violationForm.control}
                  name="investigationStatus"
                  render={({ field }) => (
                    <Dropdown
                      value={field.value}
                      onChange={field.onChange}
                      options={VIOLATION_STATUS_OPTIONS.filter((o) => o.value !== '')}
                    />
                  )}
                />
              </FormField>
            </div>
            <FormField
              label="Resolution / Remediation Notes"
              error={violationForm.formState.errors.resolutionNotes?.message}
            >
              <Textarea
                rows={3}
                placeholder="e.g. Remediation notice issued; 14-day buffer restoration scheduled."
                hasError={Boolean(violationForm.formState.errors.resolutionNotes)}
                {...violationForm.register('resolutionNotes')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setSelectedViolation(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateViolationMut.isPending}>
                Save Investigation
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SubAdminShell>
  );
}

export function EnvironmentalOfficerPortal(props: EnvironmentalOfficerPortalProps) {
  return (
    <EnsureQueryProvider>
      <EnvironmentalOfficerPortalInner {...props} />
    </EnsureQueryProvider>
  );
}
