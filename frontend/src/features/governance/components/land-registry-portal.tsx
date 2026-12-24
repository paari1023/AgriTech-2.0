'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  HelpCircle,
  History,
  LayoutDashboard,
  Plus,
  ShieldCheck,
  XCircle,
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
import type { LandOwnershipTransferRecord, LandVerificationRecord } from '@/types/sub-admin';
import {
  useLandRegistryOverview,
  useLandTransfers,
  useLandVerificationHistory,
  useRecordLandVerification,
  useRegisteredLandPlots,
  useUpdateLandTransfer,
} from '../sub-admin/api/hooks';
import { formatSubAdminDateTime, sanitizeCsvCell } from '../sub-admin/constants';
import {
  recordLandVerificationSchema,
  updateLandTransferSchema,
  type RecordLandVerificationFormValues,
  type UpdateLandTransferFormValues,
} from '../sub-admin/schemas';
import {
  SubAdminFilterBar,
  SubAdminKpiGrid,
  SubAdminShell,
  type SubAdminKpiItem,
  type SubAdminNavItem,
} from './sub-admin-shell';

type LandRegistryTabId = 'overview' | 'verifications' | 'transfers' | 'history';

const LAND_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All verification statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'verified', label: 'Verified' },
  { value: 'info_requested', label: 'Info Requested' },
  { value: 'rejected', label: 'Rejected' },
];

const LAND_DECISION_OPTIONS: DropdownOption[] = [
  { value: 'verified', label: 'Verify Deed & Boundaries' },
  { value: 'info_requested', label: 'Request Additional Documents' },
  { value: 'rejected', label: 'Reject Verification' },
];

const TRANSFER_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All transfer statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'info_requested', label: 'Info Requested' },
  { value: 'rejected', label: 'Rejected' },
];

const TRANSFER_DECISION_OPTIONS: DropdownOption[] = [
  { value: 'approved', label: 'Approve Transfer' },
  { value: 'info_requested', label: 'Request Additional Info' },
  { value: 'rejected', label: 'Reject Transfer' },
  { value: 'pending', label: 'Keep Pending' },
];

const DISPUTE_FILTER_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All transfers' },
  { value: 'true', label: 'Disputed only' },
];

function badgeVariantForLandStatus(
  status: string,
): 'default' | 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status.toLowerCase()) {
    case 'verified':
    case 'approved':
      return 'success';
    case 'pending':
    case 'info_requested':
      return 'warning';
    case 'rejected':
      return 'danger';
    default:
      return 'neutral';
  }
}

function downloadLandHistoryCsv(rows: LandVerificationRecord[]) {
  const headers = [
    'Plot Label',
    'Plot ID',
    'Owner',
    'District',
    'Deed Number',
    'Extent (Acres)',
    'Boundary Verified',
    'Decision',
    'Registry Reference',
    'Verified At',
  ];
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.plotLabel,
        r.plotId,
        r.ownerName,
        r.district,
        r.deedNumber,
        r.extentAcres,
        r.boundaryVerified ? 'Yes' : 'No',
        r.decisionStatus,
        r.registryReference,
        r.verifiedAt,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agritech-land-verification-history-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

type LandRegistryPortalProps = {
  user: UserProfile;
  roles: RoleCode[];
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
};

function LandRegistryPortalInner({ user, roles, onSwitchRole, onLogout }: LandRegistryPortalProps) {
  const [activeTab, setActiveTab] = useState<LandRegistryTabId>('overview');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Filters
  const [verifSearch, setVerifSearch] = useState('');
  const [verifStatus, setVerifStatus] = useState('');
  const [transferSearch, setTransferSearch] = useState('');
  const [transferStatus, setTransferStatus] = useState('');
  const [disputeOnly, setDisputeOnly] = useState('');

  // Dialogs
  const [recordDeedOpen, setRecordDeedOpen] = useState(false);
  const [selectedTransfer, setSelectedTransfer] = useState<LandOwnershipTransferRecord | null>(
    null,
  );

  // Queries
  const overviewQuery = useLandRegistryOverview();
  const registeredPlotsQuery = useRegisteredLandPlots();
  const verificationsQuery = useLandVerificationHistory({
    q: verifSearch || undefined,
    status: verifStatus || undefined,
    limit: 50,
  });
  const transfersQuery = useLandTransfers({
    q: transferSearch || undefined,
    status: transferStatus || undefined,
    disputeOnly: disputeOnly === 'true' ? true : undefined,
    limit: 50,
  });

  // Mutations
  const recordDeedMut = useRecordLandVerification();
  const updateTransferMut = useUpdateLandTransfer();

  // Forms
  const deedForm = useForm<RecordLandVerificationFormValues>({
    resolver: zodResolver(recordLandVerificationSchema),
    defaultValues: {
      plotId: '',
      plotLabel: '',
      ownerName: '',
      district: '',
      deedNumber: '',
      extentAcres: 0,
      boundaryVerified: true,
      decisionStatus: 'verified',
      officerNotes: '',
    },
  });

  const transferForm = useForm<UpdateLandTransferFormValues>({
    resolver: zodResolver(updateLandTransferSchema),
    defaultValues: {
      transferStatus: 'approved',
      disputeFlag: false,
      disputeSummary: '',
      officerNotes: '',
    },
  });

  useEffect(() => {
    if (selectedTransfer) {
      transferForm.reset({
        transferStatus: selectedTransfer.transferStatus,
        disputeFlag: selectedTransfer.disputeFlag,
        disputeSummary: selectedTransfer.disputeSummary,
        officerNotes: selectedTransfer.officerNotes,
      });
    }
  }, [selectedTransfer, transferForm]);

  const overview = overviewQuery.data?.data;
  const verificationRows = verificationsQuery.data?.data ?? [];
  const transferRows = transfersQuery.data?.data ?? [];

  const navItems: SubAdminNavItem<LandRegistryTabId>[] = [
    {
      id: 'overview',
      label: 'Overview',
      description: 'Verification KPIs',
      icon: LayoutDashboard,
    },
    {
      id: 'verifications',
      label: 'Deed Verifications',
      description: 'Deed, extent & boundary checks',
      icon: FileCheck2,
      badgeCount: overview?.pendingVerifications ?? 0,
    },
    {
      id: 'transfers',
      label: 'Transfers & Disputes',
      description: 'Ownership transfer queue',
      icon: ArrowLeftRight,
      badgeCount: overview?.pendingTransfers ?? 0,
    },
    {
      id: 'history',
      label: 'Verification History',
      description: 'Immutable registry ledger',
      icon: History,
    },
  ];

  const kpis: SubAdminKpiItem[] = [
    {
      id: 'pending-verifications',
      label: 'Pending Verifications',
      value: overview?.pendingVerifications ?? 0,
      meta: 'Awaiting deed & boundary review',
      icon: Clock,
      tone: (overview?.pendingVerifications ?? 0) > 0 ? 'warning' : 'default',
    },
    {
      id: 'verified-lands',
      label: 'Verified Lands',
      value: overview?.verifiedLands ?? 0,
      meta: 'Shared with Agriculture & Bank portals',
      icon: CheckCircle2,
      tone: 'success',
    },
    {
      id: 'rejected-lands',
      label: 'Rejected Lands',
      value: overview?.rejectedLands ?? 0,
      meta: 'Deed or boundary mismatch',
      icon: XCircle,
      tone: (overview?.rejectedLands ?? 0) > 0 ? 'danger' : 'default',
    },
    {
      id: 'info-requested',
      label: 'Info Requested',
      value: overview?.infoRequestedVerifications ?? 0,
      meta: 'Awaiting landowner clarification',
      icon: HelpCircle,
      tone: (overview?.infoRequestedVerifications ?? 0) > 0 ? 'warning' : 'default',
    },
  ];

  const isRefreshing =
    overviewQuery.isFetching || verificationsQuery.isFetching || transfersQuery.isFetching;

  const registeredPlots = registeredPlotsQuery.data ?? [];
  const plotDropdownOptions: DropdownOption[] = registeredPlots.map((plot) => ({
    value: plot.id,
    label: `${plot.title}${plot.deedReference ? ` · ${plot.deedReference}` : ''}${plot.regionName ? ` (${plot.regionName})` : ''}`,
  }));

  const handleSelectRegisteredPlot = (plotId: string) => {
    deedForm.setValue('plotId', plotId, { shouldValidate: true });
    const match = registeredPlots.find((p) => p.id === plotId);
    if (match) {
      if (match.title) deedForm.setValue('plotLabel', match.title, { shouldValidate: true });
      if (match.regionName)
        deedForm.setValue('district', match.regionName, { shouldValidate: true });
      if (match.deedReference) {
        deedForm.setValue('deedNumber', match.deedReference, { shouldValidate: true });
      }
      if (typeof match.extent === 'number' && !Number.isNaN(match.extent)) {
        deedForm.setValue('extentAcres', match.extent, { shouldValidate: true });
      }
    }
  };

  const refreshAll = () => {
    void overviewQuery.refetch();
    void registeredPlotsQuery.refetch();
    void verificationsQuery.refetch();
    void transfersQuery.refetch();
  };

  const verificationColumns: DataTableColumnDef<LandVerificationRecord>[] = [
    {
      accessorKey: 'plotLabel',
      header: 'Plot / District',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">
            {row.original.plotLabel || row.original.plotId}
          </p>
          <p className="text-xs text-[#5b6656]">{row.original.district || '—'}</p>
        </div>
      ),
    },
    {
      accessorKey: 'deedNumber',
      header: 'Deed & Extent',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium text-[#1a241d]">{row.original.deedNumber}</p>
          <p className="text-[#5b6656]">
            {row.original.extentAcres.toFixed(2)} ac ·{' '}
            {row.original.boundaryVerified ? 'Boundary confirmed' : 'Boundary unverified'}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'ownerName',
      header: 'Owner',
      cell: ({ row }) => row.original.ownerName || '—',
    },
    {
      accessorKey: 'decisionStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={badgeVariantForLandStatus(row.original.decisionStatus)}>
          {row.original.decisionStatus.replace(/_/g, ' ')}
        </Badge>
      ),
    },
    {
      accessorKey: 'registryReference',
      header: 'Registry Ref',
      cell: ({ row }) => (
        <span className="font-mono text-xs text-[#334033]">
          {row.original.registryReference || '—'}
        </span>
      ),
    },
    {
      accessorKey: 'verifiedAt',
      header: 'Recorded',
      cell: ({ row }) => formatSubAdminDateTime(row.original.verifiedAt),
    },
  ];

  const transferColumns: DataTableColumnDef<LandOwnershipTransferRecord>[] = [
    {
      accessorKey: 'plotLabel',
      header: 'Plot / Deed',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">{row.original.plotLabel}</p>
          <p className="text-xs text-[#5b6656]">
            {row.original.deedNumber} · {row.original.district}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'fromOwnerName',
      header: 'Ownership Transfer',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium text-[#1a241d]">
            {row.original.fromOwnerName} → {row.original.toOwnerName}
          </p>
          <p className="capitalize text-[#5b6656]">
            {row.original.transferType.replace(/_/g, ' ')}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'disputeFlag',
      header: 'Dispute Status',
      cell: ({ row }) =>
        row.original.disputeFlag ? (
          <Badge variant="danger">Dispute Flagged</Badge>
        ) : (
          <Badge variant="neutral">Clear</Badge>
        ),
    },
    {
      accessorKey: 'transferStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={badgeVariantForLandStatus(row.original.transferStatus)}>
          {row.original.transferStatus.replace(/_/g, ' ')}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Action',
      cell: ({ row }) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedTransfer(row.original)}>
          Review
        </Button>
      ),
    },
  ];

  const submitDeedVerification = deedForm.handleSubmit(async (values) => {
    setFeedback(null);
    try {
      const res = await recordDeedMut.mutateAsync({
        plotId: values.plotId,
        payload: {
          plotLabel: values.plotLabel,
          ownerName: values.ownerName,
          district: values.district,
          deedNumber: values.deedNumber,
          extentAcres: values.extentAcres,
          boundaryVerified: values.boundaryVerified,
          decisionStatus: values.decisionStatus,
          officerNotes: values.officerNotes,
        },
      });
      setFeedback({
        kind: 'success',
        message: `Deed verification recorded (${res.data.registryReference || 'simulated approval'}).`,
      });
      setRecordDeedOpen(false);
      deedForm.reset();
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  const submitTransferReview = transferForm.handleSubmit(async (values) => {
    if (!selectedTransfer) return;
    setFeedback(null);
    try {
      await updateTransferMut.mutateAsync({
        transferId: selectedTransfer.id,
        payload: values,
      });
      setFeedback({ kind: 'success', message: 'Ownership transfer status updated.' });
      setSelectedTransfer(null);
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  return (
    <SubAdminShell
      user={user}
      roles={roles}
      activeRole="land_registry_officer"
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
            title="Land Registry & Tenure Overview"
            description="Verify land deeds, parcel extents, and boundaries under simulated institutional approval, manage ownership transfers, and maintain the verification history shared with Agriculture Officers and Banks."
            actions={
              <Button size="sm" onClick={() => setRecordDeedOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Record Deed Verification
              </Button>
            }
          />
          {overviewQuery.isError ? (
            <Alert variant="error">{getErrorMessage(overviewQuery.error)}</Alert>
          ) : null}
          <SubAdminKpiGrid items={kpis} isLoading={overviewQuery.isLoading} />
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-[#093B18]" />
                  Cross-Institutional Verification Assurance
                </CardTitle>
                <CardDescription>
                  Verified deed status and registry references are exposed read-only to authorized
                  Agriculture Officers and Partner Bank Officers for cultivation and credit
                  underwriting.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setActiveTab('verifications')}>
                  Deed Verification Queue
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('history')}>
                  Verification History
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Transfers & Title Disputes
                </CardTitle>
                <CardDescription>
                  {overview?.pendingTransfers ?? 0} pending ownership transfers ·{' '}
                  {overview?.activeDisputes ?? 0} active title disputes flagged.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('transfers')}>
                  Manage Transfers & Disputes
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === 'verifications' ? (
        <div className="space-y-5">
          <PageHeader
            title="Deed, Extent & Boundary Verification"
            description="Record simulated institutional deed verification decisions with boundary confirmation."
            actions={
              <Button size="sm" onClick={() => setRecordDeedOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Record Verification
              </Button>
            }
          />
          <SubAdminFilterBar
            searchValue={verifSearch}
            onSearchChange={setVerifSearch}
            searchPlaceholder="Search deed number, plot label, owner, or district..."
            filters={
              <Dropdown
                value={verifStatus}
                onChange={setVerifStatus}
                options={LAND_STATUS_OPTIONS}
                placeholder="Status"
              />
            }
          />
          <DataTable
            columns={verificationColumns}
            data={verificationRows}
            isLoading={verificationsQuery.isLoading}
            emptyTitle="No land verification records match the current filters."
          />
        </div>
      ) : null}

      {activeTab === 'transfers' ? (
        <div className="space-y-5">
          <PageHeader
            title="Ownership Transfers & Dispute Status"
            description="Review land sale, inheritance, lease assignment, and partition transfers and flag active title disputes."
          />
          <SubAdminFilterBar
            searchValue={transferSearch}
            onSearchChange={setTransferSearch}
            searchPlaceholder="Search deed number, plot, or owner names..."
            filters={
              <>
                <Dropdown
                  value={transferStatus}
                  onChange={setTransferStatus}
                  options={TRANSFER_STATUS_OPTIONS}
                  placeholder="Status"
                />
                <Dropdown
                  value={disputeOnly}
                  onChange={setDisputeOnly}
                  options={DISPUTE_FILTER_OPTIONS}
                  placeholder="Disputes"
                />
              </>
            }
          />
          <DataTable
            columns={transferColumns}
            data={transferRows}
            isLoading={transfersQuery.isLoading}
            emptyTitle="No ownership transfers match the current filters."
          />
        </div>
      ) : null}

      {activeTab === 'history' ? (
        <div className="space-y-5">
          <PageHeader
            title="Immutable Verification History"
            description="Complete chronological ledger of deed and boundary verification decisions shared with authorized Agriculture Officers and Partner Banks."
            actions={
              <Button
                size="sm"
                variant="secondary"
                disabled={verificationRows.length === 0}
                onClick={() => downloadLandHistoryCsv(verificationRows)}
              >
                <Download className="mr-1.5 h-4 w-4" />
                Export CSV
              </Button>
            }
          />
          <DataTable
            columns={verificationColumns}
            data={verificationRows}
            isLoading={verificationsQuery.isLoading}
            emptyTitle="No verification history recorded yet."
          />
        </div>
      ) : null}

      {/* Record Simulated Institutional Deed Verification Dialog */}
      <Dialog open={recordDeedOpen} onOpenChange={setRecordDeedOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Deed & Boundary Verification</DialogTitle>
            <DialogDescription>
              Executes the simulated institutional Land Registry check and appends an immutable
              verification record.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitDeedVerification} className="space-y-4">
            {plotDropdownOptions.length > 0 ? (
              <FormField
                label="Registered Land Plot"
                hint="Selecting a registered plot auto-fills its label, district, deed number, and extent."
                error={deedForm.formState.errors.plotId?.message}
              >
                <Controller
                  control={deedForm.control}
                  name="plotId"
                  render={({ field }) => (
                    <Dropdown
                      value={field.value}
                      onChange={handleSelectRegisteredPlot}
                      options={plotDropdownOptions}
                      placeholder="Select a registered land plot..."
                    />
                  )}
                />
              </FormField>
            ) : (
              <FormField
                label="Registered Plot ID"
                hint="No registered plots found yet. Register a plot in Cropland, or paste its Plot ID here."
                error={deedForm.formState.errors.plotId?.message}
              >
                <Input
                  placeholder="e.g. 55555555-5555-4555-8555-555555555555"
                  hasError={Boolean(deedForm.formState.errors.plotId)}
                  {...deedForm.register('plotId')}
                />
              </FormField>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Plot Label" error={deedForm.formState.errors.plotLabel?.message}>
                <Input
                  placeholder="e.g. North Paddy Block A-12"
                  hasError={Boolean(deedForm.formState.errors.plotLabel)}
                  {...deedForm.register('plotLabel')}
                />
              </FormField>
              <FormField label="Owner Name" error={deedForm.formState.errors.ownerName?.message}>
                <Input
                  placeholder="e.g. Sunil Wijesinghe"
                  hasError={Boolean(deedForm.formState.errors.ownerName)}
                  {...deedForm.register('ownerName')}
                />
              </FormField>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="District" error={deedForm.formState.errors.district?.message}>
                <Input
                  placeholder="e.g. Anuradhapura"
                  hasError={Boolean(deedForm.formState.errors.district)}
                  {...deedForm.register('district')}
                />
              </FormField>
              <FormField label="Deed Number" error={deedForm.formState.errors.deedNumber?.message}>
                <Input
                  placeholder="e.g. DEED-ANR-2026-091"
                  hasError={Boolean(deedForm.formState.errors.deedNumber)}
                  {...deedForm.register('deedNumber')}
                />
              </FormField>
              <FormField
                label="Extent (Acres)"
                error={deedForm.formState.errors.extentAcres?.message}
              >
                <Input
                  type="number"
                  step="0.01"
                  placeholder="e.g. 4.50"
                  hasError={Boolean(deedForm.formState.errors.extentAcres)}
                  {...deedForm.register('extentAcres', { valueAsNumber: true })}
                />
              </FormField>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334033]">Decision</label>
                <Controller
                  control={deedForm.control}
                  name="decisionStatus"
                  render={({ field }) => (
                    <Dropdown
                      value={field.value}
                      onChange={field.onChange}
                      options={LAND_DECISION_OPTIONS}
                    />
                  )}
                />
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium text-[#1a241d]">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-[#093B18]/30"
                  {...deedForm.register('boundaryVerified')}
                />
                Boundary survey confirmed
              </label>
            </div>
            {deedForm.formState.errors.boundaryVerified ? (
              <p className="text-xs text-red-700">
                {deedForm.formState.errors.boundaryVerified.message}
              </p>
            ) : null}
            <FormField
              label="Officer Notes"
              error={deedForm.formState.errors.officerNotes?.message}
            >
              <Textarea
                rows={3}
                placeholder="e.g. Deed extract and Survey Plan #4412 confirmed against boundary markers."
                hasError={Boolean(deedForm.formState.errors.officerNotes)}
                {...deedForm.register('officerNotes')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setRecordDeedOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={recordDeedMut.isPending}>
                Submit Verification
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Review Ownership Transfer & Dispute Dialog */}
      <Dialog
        open={Boolean(selectedTransfer)}
        onOpenChange={(open) => !open && setSelectedTransfer(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Ownership Transfer & Dispute</DialogTitle>
            <DialogDescription>
              {selectedTransfer?.plotLabel} ({selectedTransfer?.deedNumber}) ·{' '}
              {selectedTransfer?.fromOwnerName} → {selectedTransfer?.toOwnerName}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitTransferReview} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334033]">
                Transfer Decision
              </label>
              <Controller
                control={transferForm.control}
                name="transferStatus"
                render={({ field }) => (
                  <Dropdown
                    value={field.value}
                    onChange={field.onChange}
                    options={TRANSFER_DECISION_OPTIONS}
                  />
                )}
              />
              {transferForm.formState.errors.transferStatus ? (
                <p className="mt-1 text-xs text-red-700">
                  {transferForm.formState.errors.transferStatus.message}
                </p>
              ) : null}
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-[#1a241d]">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-[#093B18]/30"
                {...transferForm.register('disputeFlag')}
              />
              Flag active ownership / boundary dispute
            </label>
            <FormField
              label="Dispute Summary"
              error={transferForm.formState.errors.disputeSummary?.message}
            >
              <Textarea
                rows={2}
                placeholder="e.g. Adjacent parcel holder filed an eastern boundary encroachment objection."
                hasError={Boolean(transferForm.formState.errors.disputeSummary)}
                {...transferForm.register('disputeSummary')}
              />
            </FormField>
            <FormField
              label="Officer Notes"
              error={transferForm.formState.errors.officerNotes?.message}
            >
              <Textarea
                rows={3}
                placeholder="e.g. Succession affidavit verified; awaiting final divisional sign-off."
                hasError={Boolean(transferForm.formState.errors.officerNotes)}
                {...transferForm.register('officerNotes')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setSelectedTransfer(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateTransferMut.isPending}>
                Save Update
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SubAdminShell>
  );
}

export function LandRegistryPortal(props: LandRegistryPortalProps) {
  return (
    <EnsureQueryProvider>
      <LandRegistryPortalInner {...props} />
    </EnsureQueryProvider>
  );
}
