'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  AlertTriangle,
  BarChart3,
  Bug,
  CalendarClock,
  ClipboardCheck,
  Download,
  HandHelping,
  LayoutDashboard,
  Plus,
  Sprout,
  UserCheck,
  Users,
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
import { formatCurrency, getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode, UserProfile } from '@/types/auth';
import type {
  AssistanceRequestRecord,
  DistrictReportRow,
  FarmerVerificationRecord,
  FieldInspectionRecord,
} from '@/types/sub-admin';
import {
  useAgricultureOfficerOverview,
  useAssistanceRequests,
  useCreateFieldInspection,
  useDistrictReports,
  useFarmerVerifications,
  useFieldInspections,
  useUpdateAssistanceRequest,
  useUpdateFarmerVerification,
  useUpdateFieldInspection,
} from '../sub-admin/api/hooks';
import {
  formatSubAdminDate,
  formatSubAdminDateTime,
  sanitizeCsvCell,
} from '../sub-admin/constants';
import {
  createFieldInspectionSchema,
  updateAssistanceRequestSchema,
  updateFarmerVerificationSchema,
  updateFieldInspectionSchema,
  type CreateFieldInspectionFormValues,
  type UpdateAssistanceRequestFormValues,
  type UpdateFarmerVerificationFormValues,
  type UpdateFieldInspectionFormValues,
} from '../sub-admin/schemas';
import {
  SubAdminFilterBar,
  SubAdminKpiGrid,
  SubAdminShell,
  type SubAdminKpiItem,
  type SubAdminNavItem,
} from './sub-admin-shell';

type AgriTabId = 'overview' | 'farmers' | 'inspections' | 'assistance' | 'reports';

const VERIF_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'verified', label: 'Verified' },
  { value: 'info_requested', label: 'Info Requested' },
  { value: 'rejected', label: 'Rejected' },
];

const VERIF_DECISION_OPTIONS: DropdownOption[] = [
  { value: 'verified', label: 'Verify Farmer' },
  { value: 'info_requested', label: 'Request Additional Info' },
  { value: 'rejected', label: 'Reject Verification' },
  { value: 'pending', label: 'Keep Pending' },
];

const INSPECTION_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All inspection statuses' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const INSPECTION_TYPE_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All inspection types' },
  { value: 'land_verification', label: 'Land Verification' },
  { value: 'cultivation_check', label: 'Cultivation Check' },
  { value: 'disease_followup', label: 'Disease Follow-up' },
  { value: 'phi_compliance', label: 'PHI Compliance' },
];

const INSPECTION_TYPE_CREATE_OPTIONS: DropdownOption[] = INSPECTION_TYPE_OPTIONS.filter(
  (o) => o.value !== '',
);

const ASSISTANCE_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All request statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'disbursed', label: 'Disbursed' },
  { value: 'rejected', label: 'Rejected' },
];

const ASSISTANCE_TYPE_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All assistance types' },
  { value: 'fertilizer', label: 'Fertilizer' },
  { value: 'seeds', label: 'Seeds' },
  { value: 'subsidy', label: 'Subsidy' },
  { value: 'extension_support', label: 'Extension Support' },
];

const ASSISTANCE_DECISION_OPTIONS: DropdownOption[] = [
  { value: 'approved', label: 'Approve Assistance' },
  { value: 'disbursed', label: 'Mark Disbursed' },
  { value: 'rejected', label: 'Reject Request' },
  { value: 'pending', label: 'Keep Pending' },
];

function statusBadgeVariant(
  status: string,
): 'default' | 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status.toLowerCase()) {
    case 'verified':
    case 'approved':
    case 'disbursed':
    case 'completed':
      return 'success';
    case 'pending':
    case 'scheduled':
    case 'info_requested':
      return 'warning';
    case 'rejected':
    case 'cancelled':
      return 'danger';
    default:
      return 'neutral';
  }
}

function downloadDistrictCsv(rows: DistrictReportRow[]) {
  const headers = [
    'District',
    'Verified Farmers',
    'Pending Farmers',
    'Registered Plots',
    'Verified Plots',
    'Active Cultivations',
    'Reported Diseases',
    'Completed Inspections',
    'Approved Assistance (LKR)',
  ];
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.district,
        r.verifiedFarmers,
        r.pendingFarmers,
        r.registeredPlots,
        r.verifiedPlots,
        r.activeCultivations,
        r.reportedDiseases,
        r.completedInspections,
        r.approvedAssistanceLkr,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agritech-district-report-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

type AgricultureOfficerPortalProps = {
  user: UserProfile;
  roles: RoleCode[];
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
};

function AgricultureOfficerPortalInner({
  user,
  roles,
  onSwitchRole,
  onLogout,
}: AgricultureOfficerPortalProps) {
  const [activeTab, setActiveTab] = useState<AgriTabId>('overview');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Filters
  const [farmerSearch, setFarmerSearch] = useState('');
  const [farmerStatus, setFarmerStatus] = useState('');
  const [inspSearch, setInspSearch] = useState('');
  const [inspStatus, setInspStatus] = useState('');
  const [inspType, setInspType] = useState('');
  const [assistSearch, setAssistSearch] = useState('');
  const [assistStatus, setAssistStatus] = useState('');
  const [assistType, setAssistType] = useState('');

  // Dialogs
  const [selectedFarmer, setSelectedFarmer] = useState<FarmerVerificationRecord | null>(null);
  const [createInspOpen, setCreateInspOpen] = useState(false);
  const [selectedInspection, setSelectedInspection] = useState<FieldInspectionRecord | null>(null);
  const [selectedAssistance, setSelectedAssistance] = useState<AssistanceRequestRecord | null>(
    null,
  );

  // Queries
  const overviewQuery = useAgricultureOfficerOverview();
  const farmersQuery = useFarmerVerifications({
    q: farmerSearch || undefined,
    status: farmerStatus || undefined,
    limit: 50,
  });
  const inspectionsQuery = useFieldInspections({
    q: inspSearch || undefined,
    status: inspStatus || undefined,
    inspectionType: inspType || undefined,
    limit: 50,
  });
  const assistanceQuery = useAssistanceRequests({
    q: assistSearch || undefined,
    status: assistStatus || undefined,
    assistanceType: assistType || undefined,
    limit: 50,
  });
  const districtReportsQuery = useDistrictReports();

  // Mutations
  const updateFarmerMut = useUpdateFarmerVerification();
  const createInspMut = useCreateFieldInspection();
  const updateInspMut = useUpdateFieldInspection();
  const updateAssistMut = useUpdateAssistanceRequest();

  // Forms
  const farmerForm = useForm<UpdateFarmerVerificationFormValues>({
    resolver: zodResolver(updateFarmerVerificationSchema),
    defaultValues: {
      verificationStatus: 'verified',
      district: '',
      division: '',
      assignedArea: '',
      officerNotes: '',
    },
  });

  const createInspForm = useForm<CreateFieldInspectionFormValues>({
    resolver: zodResolver(createFieldInspectionSchema),
    defaultValues: {
      plotLabel: '',
      district: '',
      inspectionType: 'cultivation_check',
      scheduledDate: new Date().toISOString().slice(0, 10),
      findings: '',
      evidenceRefsText: '',
    },
  });

  const updateInspForm = useForm<UpdateFieldInspectionFormValues>({
    resolver: zodResolver(updateFieldInspectionSchema),
    defaultValues: {
      inspectionStatus: 'completed',
      scheduledDate: '',
      findings: '',
      evidenceRefsText: '',
    },
  });

  const assistForm = useForm<UpdateAssistanceRequestFormValues>({
    resolver: zodResolver(updateAssistanceRequestSchema),
    defaultValues: {
      requestStatus: 'approved',
      decisionNotes: '',
    },
  });

  useEffect(() => {
    if (selectedFarmer) {
      farmerForm.reset({
        verificationStatus: selectedFarmer.verificationStatus,
        district: selectedFarmer.district,
        division: selectedFarmer.division,
        assignedArea: selectedFarmer.assignedArea,
        officerNotes: selectedFarmer.officerNotes,
      });
    }
  }, [selectedFarmer, farmerForm]);

  useEffect(() => {
    if (selectedInspection) {
      updateInspForm.reset({
        inspectionStatus: selectedInspection.inspectionStatus,
        scheduledDate: selectedInspection.scheduledDate,
        findings: selectedInspection.findings,
        evidenceRefsText: (selectedInspection.evidenceRefs ?? []).join(', '),
      });
    }
  }, [selectedInspection, updateInspForm]);

  useEffect(() => {
    if (selectedAssistance) {
      assistForm.reset({
        requestStatus: selectedAssistance.requestStatus,
        decisionNotes: selectedAssistance.decisionNotes,
      });
    }
  }, [selectedAssistance, assistForm]);

  const overview = overviewQuery.data?.data;
  const farmerRows = farmersQuery.data?.data ?? [];
  const inspectionRows = inspectionsQuery.data?.data ?? [];
  const assistanceRows = assistanceQuery.data?.data ?? [];
  const districtRows = districtReportsQuery.data?.data ?? [];

  const navItems: SubAdminNavItem<AgriTabId>[] = [
    {
      id: 'overview',
      label: 'Overview',
      description: 'Field KPIs & summary',
      icon: LayoutDashboard,
    },
    {
      id: 'farmers',
      label: 'Farmer Verification',
      description: 'Identity & area assignment',
      icon: UserCheck,
      badgeCount: overview?.awaitingVerification ?? 0,
    },
    {
      id: 'inspections',
      label: 'Field Inspections',
      description: 'Cultivation & disease visits',
      icon: ClipboardCheck,
      badgeCount: overview?.upcomingInspections ?? 0,
    },
    {
      id: 'assistance',
      label: 'Gov. Assistance',
      description: 'Fertilizer, seeds & subsidies',
      icon: HandHelping,
      badgeCount: overview?.pendingRequests ?? 0,
    },
    {
      id: 'reports',
      label: 'District Reports',
      description: 'Regional rollups & CSV export',
      icon: BarChart3,
    },
  ];

  const kpis: SubAdminKpiItem[] = [
    {
      id: 'assigned-farmers',
      label: 'Assigned Farmers',
      value: overview?.assignedFarmers ?? 0,
      meta: 'Farmers under regional oversight',
      icon: Users,
    },
    {
      id: 'awaiting-verification',
      label: 'Awaiting Verification',
      value: overview?.awaitingVerification ?? 0,
      meta: 'Pending identity or document review',
      icon: UserCheck,
      tone: (overview?.awaitingVerification ?? 0) > 0 ? 'warning' : 'default',
    },
    {
      id: 'active-cultivations',
      label: 'Active Cultivations',
      value: overview?.activeCultivations ?? 0,
      meta: `${overview?.pendingPlanReviews ?? 0} cultivation plans awaiting review`,
      icon: Sprout,
      tone: 'success',
    },
    {
      id: 'upcoming-inspections',
      label: 'Upcoming Inspections',
      value: overview?.upcomingInspections ?? 0,
      meta: 'Scheduled field visits',
      icon: CalendarClock,
    },
    {
      id: 'reported-diseases',
      label: 'Reported Crop Diseases',
      value: overview?.reportedCropDiseases ?? 0,
      meta: 'Active disease/pest alerts',
      icon: Bug,
      tone: (overview?.reportedCropDiseases ?? 0) > 0 ? 'danger' : 'default',
    },
    {
      id: 'pending-assistance',
      label: 'Pending Assistance',
      value: overview?.pendingRequests ?? 0,
      meta: 'Fertilizer, seed & subsidy queue',
      icon: HandHelping,
      tone: (overview?.pendingRequests ?? 0) > 0 ? 'warning' : 'default',
    },
  ];

  const isRefreshing =
    overviewQuery.isFetching ||
    farmersQuery.isFetching ||
    inspectionsQuery.isFetching ||
    assistanceQuery.isFetching ||
    districtReportsQuery.isFetching;

  const refreshAll = () => {
    void overviewQuery.refetch();
    void farmersQuery.refetch();
    void inspectionsQuery.refetch();
    void assistanceQuery.refetch();
    void districtReportsQuery.refetch();
  };

  const farmerColumns: DataTableColumnDef<FarmerVerificationRecord>[] = [
    {
      accessorKey: 'farmerName',
      header: 'Farmer',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">{row.original.farmerName}</p>
          <p className="text-xs text-[#5b6656]">{row.original.nicOrRegNo || 'NIC on file'}</p>
        </div>
      ),
    },
    {
      accessorKey: 'district',
      header: 'District / Area',
      cell: ({ row }) => (
        <div>
          <p className="text-sm font-medium text-[#1a241d]">{row.original.district || '—'}</p>
          <p className="text-xs text-[#5b6656]">
            {row.original.assignedArea || row.original.division || 'Unassigned'}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'documentType',
      header: 'Document',
      cell: ({ row }) => (
        <span className="text-xs text-[#4b5646]">
          {row.original.documentType.replace(/_/g, ' ')} · {row.original.documentRef || '—'}
        </span>
      ),
    },
    {
      accessorKey: 'verificationStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={statusBadgeVariant(row.original.verificationStatus)}>
          {row.original.verificationStatus.replace(/_/g, ' ')}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Action',
      cell: ({ row }) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedFarmer(row.original)}>
          Review
        </Button>
      ),
    },
  ];

  const inspectionColumns: DataTableColumnDef<FieldInspectionRecord>[] = [
    {
      accessorKey: 'plotLabel',
      header: 'Plot / Location',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">{row.original.plotLabel}</p>
          <p className="text-xs text-[#5b6656]">{row.original.district}</p>
        </div>
      ),
    },
    {
      accessorKey: 'inspectionType',
      header: 'Type',
      cell: ({ row }) => (
        <span className="text-xs capitalize text-[#4b5646]">
          {row.original.inspectionType.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      accessorKey: 'scheduledDate',
      header: 'Scheduled',
      cell: ({ row }) => formatSubAdminDate(row.original.scheduledDate),
    },
    {
      accessorKey: 'inspectionStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={statusBadgeVariant(row.original.inspectionStatus)}>
          {row.original.inspectionStatus}
        </Badge>
      ),
    },
    {
      accessorKey: 'findings',
      header: 'Findings & Evidence',
      cell: ({ row }) => (
        <div className="max-w-xs truncate text-xs text-[#4b5646]">
          {row.original.findings || 'No findings logged yet'}
          {row.original.evidenceRefs.length > 0
            ? ` (${row.original.evidenceRefs.length} evidence refs)`
            : ''}
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Action',
      cell: ({ row }) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedInspection(row.original)}>
          Update
        </Button>
      ),
    },
  ];

  const assistanceColumns: DataTableColumnDef<AssistanceRequestRecord>[] = [
    {
      accessorKey: 'farmerName',
      header: 'Farmer',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">{row.original.farmerName}</p>
          <p className="text-xs text-[#5b6656]">{row.original.district}</p>
        </div>
      ),
    },
    {
      accessorKey: 'assistanceType',
      header: 'Support Type',
      cell: ({ row }) => (
        <span className="text-xs capitalize text-[#4b5646]">
          {row.original.assistanceType.replace(/_/g, ' ')} · {row.original.cropType || 'General'}
        </span>
      ),
    },
    {
      accessorKey: 'requestedQty',
      header: 'Quantity / Value',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium text-[#1a241d]">
            {row.original.requestedQty} {row.original.unit}
          </p>
          <p className="text-[#5b6656]">{formatCurrency(row.original.estimatedValueLkr)}</p>
        </div>
      ),
    },
    {
      accessorKey: 'requestStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={statusBadgeVariant(row.original.requestStatus)}>
          {row.original.requestStatus}
        </Badge>
      ),
    },
    {
      accessorKey: 'createdAt',
      header: 'Submitted',
      cell: ({ row }) => formatSubAdminDateTime(row.original.createdAt),
    },
    {
      id: 'actions',
      header: 'Action',
      cell: ({ row }) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedAssistance(row.original)}>
          Decide
        </Button>
      ),
    },
  ];

  const districtColumns: DataTableColumnDef<DistrictReportRow>[] = [
    { accessorKey: 'district', header: 'District' },
    { accessorKey: 'verifiedFarmers', header: 'Verified Farmers' },
    { accessorKey: 'pendingFarmers', header: 'Pending Farmers' },
    { accessorKey: 'registeredPlots', header: 'Plots' },
    { accessorKey: 'verifiedPlots', header: 'Verified Plots' },
    { accessorKey: 'activeCultivations', header: 'Active Crops' },
    { accessorKey: 'reportedDiseases', header: 'Disease Alerts' },
    { accessorKey: 'completedInspections', header: 'Inspections Done' },
    {
      accessorKey: 'approvedAssistanceLkr',
      header: 'Approved Assistance',
      cell: ({ row }) => formatCurrency(row.original.approvedAssistanceLkr),
    },
  ];

  const submitFarmerReview = farmerForm.handleSubmit(async (values) => {
    if (!selectedFarmer) return;
    setFeedback(null);
    try {
      await updateFarmerMut.mutateAsync({
        verificationId: selectedFarmer.id,
        payload: values,
      });
      setFeedback({ kind: 'success', message: 'Farmer verification updated.' });
      setSelectedFarmer(null);
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  const submitCreateInspection = createInspForm.handleSubmit(async (values) => {
    setFeedback(null);
    const evidenceRefs = values.evidenceRefsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await createInspMut.mutateAsync({
        plotLabel: values.plotLabel,
        district: values.district,
        inspectionType: values.inspectionType,
        scheduledDate: values.scheduledDate,
        findings: values.findings,
        evidenceRefs,
      });
      setFeedback({ kind: 'success', message: 'Field inspection scheduled.' });
      setCreateInspOpen(false);
      createInspForm.reset();
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  const submitUpdateInspection = updateInspForm.handleSubmit(async (values) => {
    if (!selectedInspection) return;
    setFeedback(null);
    const evidenceRefs = values.evidenceRefsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await updateInspMut.mutateAsync({
        inspectionId: selectedInspection.id,
        payload: {
          inspectionStatus: values.inspectionStatus,
          scheduledDate: values.scheduledDate || undefined,
          findings: values.findings,
          evidenceRefs,
        },
      });
      setFeedback({ kind: 'success', message: 'Field inspection updated.' });
      setSelectedInspection(null);
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  const submitAssistanceDecision = assistForm.handleSubmit(async (values) => {
    if (!selectedAssistance) return;
    setFeedback(null);
    try {
      await updateAssistMut.mutateAsync({
        requestId: selectedAssistance.id,
        payload: values,
      });
      setFeedback({ kind: 'success', message: 'Government assistance decision saved.' });
      setSelectedAssistance(null);
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  return (
    <SubAdminShell
      user={user}
      roles={roles}
      activeRole="agriculture_officer"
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
            title="Department of Agriculture Overview"
            description="Monitor farmer verifications, active cultivations, scheduled field inspections, crop disease alerts, and government assistance queues."
          />
          {overviewQuery.isError ? (
            <Alert variant="error">{getErrorMessage(overviewQuery.error)}</Alert>
          ) : null}
          <SubAdminKpiGrid items={kpis} isLoading={overviewQuery.isLoading} />
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Verification & Field Queues
                </CardTitle>
                <CardDescription>
                  Review farmer identity documents, assign regional divisions, and record field
                  inspection evidence.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setActiveTab('farmers')}>
                  Farmer Verifications
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('inspections')}>
                  Field Inspections
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <HandHelping className="h-4 w-4 text-[#093B18]" />
                  Assistance & District Reporting
                </CardTitle>
                <CardDescription>
                  Adjudicate fertilizer, seed, and subsidy requests and export district-level
                  compliance reports.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setActiveTab('assistance')}>
                  Gov. Assistance Queue
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('reports')}>
                  District Reports
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === 'farmers' ? (
        <div className="space-y-5">
          <PageHeader
            title="Farmer Identity & Document Verification"
            description="Verify farmer identity documents and assign district/division operational areas."
          />
          <SubAdminFilterBar
            searchValue={farmerSearch}
            onSearchChange={setFarmerSearch}
            searchPlaceholder="Search farmer name, NIC, or district..."
            filters={
              <Dropdown
                value={farmerStatus}
                onChange={setFarmerStatus}
                options={VERIF_STATUS_OPTIONS}
                placeholder="Status"
              />
            }
          />
          <DataTable
            columns={farmerColumns}
            data={farmerRows}
            isLoading={farmersQuery.isLoading}
            emptyTitle="No farmer verification records match the current filters."
          />
        </div>
      ) : null}

      {activeTab === 'inspections' ? (
        <div className="space-y-5">
          <PageHeader
            title="Field Inspections & Cultivation Evidence"
            description="Schedule on-site visits for land verification, cultivation checks, disease follow-up, and PHI compliance."
            actions={
              <Button size="sm" onClick={() => setCreateInspOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Schedule Inspection
              </Button>
            }
          />
          <SubAdminFilterBar
            searchValue={inspSearch}
            onSearchChange={setInspSearch}
            searchPlaceholder="Search plot label, district, or findings..."
            filters={
              <>
                <Dropdown
                  value={inspStatus}
                  onChange={setInspStatus}
                  options={INSPECTION_STATUS_OPTIONS}
                  placeholder="Status"
                />
                <Dropdown
                  value={inspType}
                  onChange={setInspType}
                  options={INSPECTION_TYPE_OPTIONS}
                  placeholder="Type"
                />
              </>
            }
          />
          <DataTable
            columns={inspectionColumns}
            data={inspectionRows}
            isLoading={inspectionsQuery.isLoading}
            emptyTitle="No field inspections scheduled yet."
          />
        </div>
      ) : null}

      {activeTab === 'assistance' ? (
        <div className="space-y-5">
          <PageHeader
            title="Government Assistance Requests"
            description="Approve, disburse, or reject farmer requests for fertilizer, seeds, subsidies, and extension support."
          />
          <SubAdminFilterBar
            searchValue={assistSearch}
            onSearchChange={setAssistSearch}
            searchPlaceholder="Search farmer, crop type, or district..."
            filters={
              <>
                <Dropdown
                  value={assistStatus}
                  onChange={setAssistStatus}
                  options={ASSISTANCE_STATUS_OPTIONS}
                  placeholder="Status"
                />
                <Dropdown
                  value={assistType}
                  onChange={setAssistType}
                  options={ASSISTANCE_TYPE_OPTIONS}
                  placeholder="Type"
                />
              </>
            }
          />
          <DataTable
            columns={assistanceColumns}
            data={assistanceRows}
            isLoading={assistanceQuery.isLoading}
            emptyTitle="No government assistance requests found."
          />
        </div>
      ) : null}

      {activeTab === 'reports' ? (
        <div className="space-y-5">
          <PageHeader
            title="District Operations Reports"
            description="District-level rollup of farmer verifications, plots, cultivations, disease alerts, inspections, and approved assistance."
            actions={
              <Button
                size="sm"
                variant="secondary"
                disabled={districtRows.length === 0}
                onClick={() => downloadDistrictCsv(districtRows)}
              >
                <Download className="mr-1.5 h-4 w-4" />
                Export CSV
              </Button>
            }
          />
          <DataTable
            columns={districtColumns}
            data={districtRows}
            isLoading={districtReportsQuery.isLoading}
            emptyTitle="No district report data available yet."
          />
        </div>
      ) : null}

      {/* Farmer Verification Review Dialog */}
      <Dialog
        open={Boolean(selectedFarmer)}
        onOpenChange={(open) => !open && setSelectedFarmer(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Farmer Verification</DialogTitle>
            <DialogDescription>
              {selectedFarmer?.farmerName} · {selectedFarmer?.documentType.replace(/_/g, ' ')} (
              {selectedFarmer?.documentRef || 'No reference'})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitFarmerReview} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334033]">Decision</label>
              <Controller
                control={farmerForm.control}
                name="verificationStatus"
                render={({ field }) => (
                  <Dropdown
                    value={field.value}
                    onChange={field.onChange}
                    options={VERIF_DECISION_OPTIONS}
                  />
                )}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="District" error={farmerForm.formState.errors.district?.message}>
                <Input
                  placeholder="e.g. Anuradhapura"
                  hasError={Boolean(farmerForm.formState.errors.district)}
                  {...farmerForm.register('district')}
                />
              </FormField>
              <FormField label="Division" error={farmerForm.formState.errors.division?.message}>
                <Input
                  placeholder="e.g. Mihintale"
                  hasError={Boolean(farmerForm.formState.errors.division)}
                  {...farmerForm.register('division')}
                />
              </FormField>
            </div>
            <FormField
              label="Assigned Area"
              error={farmerForm.formState.errors.assignedArea?.message}
            >
              <Input
                placeholder="e.g. Block B - Irrigation Zone"
                hasError={Boolean(farmerForm.formState.errors.assignedArea)}
                {...farmerForm.register('assignedArea')}
              />
            </FormField>
            <FormField
              label="Officer Notes"
              error={farmerForm.formState.errors.officerNotes?.message}
            >
              <Textarea
                rows={3}
                placeholder="e.g. National ID and Grama Niladhari residency confirmed."
                hasError={Boolean(farmerForm.formState.errors.officerNotes)}
                {...farmerForm.register('officerNotes')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setSelectedFarmer(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateFarmerMut.isPending}>
                Save Decision
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Schedule Field Inspection Dialog */}
      <Dialog open={createInspOpen} onOpenChange={setCreateInspOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Field Inspection</DialogTitle>
            <DialogDescription>
              Assign an on-site visit for land, cultivation, disease, or PHI compliance checks.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCreateInspection} className="space-y-4">
            <FormField
              label="Plot / Parcel Label"
              error={createInspForm.formState.errors.plotLabel?.message}
            >
              <Input
                placeholder="e.g. North Paddy Block A-12"
                hasError={Boolean(createInspForm.formState.errors.plotLabel)}
                {...createInspForm.register('plotLabel')}
              />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="District" error={createInspForm.formState.errors.district?.message}>
                <Input
                  placeholder="e.g. Anuradhapura"
                  hasError={Boolean(createInspForm.formState.errors.district)}
                  {...createInspForm.register('district')}
                />
              </FormField>
              <FormField
                label="Scheduled Date"
                error={createInspForm.formState.errors.scheduledDate?.message}
              >
                <Input
                  type="date"
                  hasError={Boolean(createInspForm.formState.errors.scheduledDate)}
                  {...createInspForm.register('scheduledDate')}
                />
              </FormField>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334033]">
                Inspection Type
              </label>
              <Controller
                control={createInspForm.control}
                name="inspectionType"
                render={({ field }) => (
                  <Dropdown
                    value={field.value}
                    onChange={field.onChange}
                    options={INSPECTION_TYPE_CREATE_OPTIONS}
                  />
                )}
              />
            </div>
            <FormField label="Initial Notes / Checklist">
              <Textarea
                rows={2}
                placeholder="e.g. Verify leaf blight treatment and irrigation channel status."
                {...createInspForm.register('findings')}
              />
            </FormField>
            <FormField label="Evidence References (comma-separated)">
              <Input
                placeholder="photo-001.jpg, gps-pin-anr"
                {...createInspForm.register('evidenceRefsText')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setCreateInspOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createInspMut.isPending}>
                Schedule Inspection
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update Field Inspection Dialog */}
      <Dialog
        open={Boolean(selectedInspection)}
        onOpenChange={(open) => !open && setSelectedInspection(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Field Inspection</DialogTitle>
            <DialogDescription>
              {selectedInspection?.plotLabel} · {selectedInspection?.district}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitUpdateInspection} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334033]">Status</label>
                <Controller
                  control={updateInspForm.control}
                  name="inspectionStatus"
                  render={({ field }) => (
                    <Dropdown
                      value={field.value}
                      onChange={field.onChange}
                      options={INSPECTION_STATUS_OPTIONS.filter((o) => o.value !== '')}
                    />
                  )}
                />
              </div>
              <FormField
                label="Scheduled Date"
                error={updateInspForm.formState.errors.scheduledDate?.message}
              >
                <Input
                  type="date"
                  hasError={Boolean(updateInspForm.formState.errors.scheduledDate)}
                  {...updateInspForm.register('scheduledDate')}
                />
              </FormField>
            </div>
            <FormField
              label="Inspection Findings"
              error={updateInspForm.formState.errors.findings?.message}
            >
              <Textarea
                rows={3}
                placeholder="e.g. Crop canopy uniform; PHI pre-harvest interval compliance confirmed."
                hasError={Boolean(updateInspForm.formState.errors.findings)}
                {...updateInspForm.register('findings')}
              />
            </FormField>
            <FormField label="Evidence References (comma-separated)">
              <Input
                placeholder="e.g. photo-001.jpg, gps-pin-anr"
                {...updateInspForm.register('evidenceRefsText')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setSelectedInspection(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateInspMut.isPending}>
                Save Update
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assistance Decision Dialog */}
      <Dialog
        open={Boolean(selectedAssistance)}
        onOpenChange={(open) => !open && setSelectedAssistance(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Government Assistance Request</DialogTitle>
            <DialogDescription>
              {selectedAssistance?.farmerName} ·{' '}
              {selectedAssistance?.assistanceType.replace(/_/g, ' ')} (
              {selectedAssistance?.requestedQty} {selectedAssistance?.unit})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitAssistanceDecision} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334033]">Decision</label>
              <Controller
                control={assistForm.control}
                name="requestStatus"
                render={({ field }) => (
                  <Dropdown
                    value={field.value}
                    onChange={field.onChange}
                    options={ASSISTANCE_DECISION_OPTIONS}
                  />
                )}
              />
            </div>
            <FormField
              label="Decision Notes"
              error={assistForm.formState.errors.decisionNotes?.message}
            >
              <Textarea
                rows={3}
                placeholder="e.g. Approved under regional Maha season fertilizer quota."
                hasError={Boolean(assistForm.formState.errors.decisionNotes)}
                {...assistForm.register('decisionNotes')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setSelectedAssistance(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateAssistMut.isPending}>
                Save Decision
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SubAdminShell>
  );
}

export function AgricultureOfficerPortal(props: AgricultureOfficerPortalProps) {
  return (
    <EnsureQueryProvider>
      <AgricultureOfficerPortalInner {...props} />
    </EnsureQueryProvider>
  );
}
