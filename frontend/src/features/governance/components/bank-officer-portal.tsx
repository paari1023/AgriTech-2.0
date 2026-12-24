'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  BarChart3,
  BriefcaseBusiness,
  CheckCircle2,
  Clock,
  Download,
  FileSearch,
  Landmark,
  LayoutDashboard,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  Wallet,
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
import { formatCurrency, getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode, UserProfile } from '@/types/auth';
import type {
  CreditAssessmentResultRecord,
  DistrictFinancingReportRow,
  FinancialProductRecord,
  LoanApplicationRecord,
} from '@/types/sub-admin';
import {
  useBankOverview,
  useConsentGatedDossier,
  useCreateFinancialProduct,
  useDistrictFinancingReports,
  useFinancialProducts,
  useLoanApplications,
  useRunCreditAssessment,
  useUpdateLoanApplication,
} from '../sub-admin/api/hooks';
import { formatSubAdminDateTime, sanitizeCsvCell } from '../sub-admin/constants';
import {
  createFinancialProductSchema,
  updateLoanApplicationSchema,
  type CreateFinancialProductFormValues,
  type UpdateLoanApplicationFormValues,
} from '../sub-admin/schemas';
import {
  SubAdminFilterBar,
  SubAdminKpiGrid,
  SubAdminShell,
  type SubAdminKpiItem,
  type SubAdminNavItem,
} from './sub-admin-shell';

type BankTabId = 'overview' | 'applications' | 'products' | 'reports';

const LOAN_STATUS_FILTER_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All loan statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'docs_requested', label: 'Awaiting Docs' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'disbursed', label: 'Disbursed' },
  { value: 'repaid', label: 'Repaid' },
  { value: 'rejected', label: 'Rejected' },
];

const LOAN_LIFECYCLE_OPTIONS: DropdownOption[] = LOAN_STATUS_FILTER_OPTIONS.filter(
  (o) => o.value !== '',
);

const REPAYMENT_STATUS_OPTIONS: DropdownOption[] = [
  { value: 'not_started', label: 'Not Started' },
  { value: 'current', label: 'Current / On Track' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'repaid', label: 'Fully Repaid' },
  { value: 'defaulted', label: 'Defaulted' },
];

function loanBadgeVariant(
  status: string,
): 'default' | 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status.toLowerCase()) {
    case 'approved':
    case 'disbursed':
    case 'repaid':
    case 'current':
    case 'low_risk':
      return 'success';
    case 'pending':
    case 'docs_requested':
    case 'under_review':
    case 'medium_risk':
      return 'warning';
    case 'rejected':
    case 'overdue':
    case 'defaulted':
    case 'high_risk':
      return 'danger';
    default:
      return 'neutral';
  }
}

function downloadBankReportCsv(rows: DistrictFinancingReportRow[]) {
  const headers = [
    'District',
    'Total Applications',
    'Approved / Disbursed',
    'Total Requested (LKR)',
    'Total Disbursed (LKR)',
    'Total Repaid (LKR)',
    'Overdue Loans',
  ];
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.district,
        r.totalApplications,
        r.approvedOrDisbursed,
        r.totalRequestedLkr,
        r.totalDisbursedLkr,
        r.totalRepaidLkr,
        r.overdueLoans,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agritech-district-financing-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

type BankOfficerPortalProps = {
  user: UserProfile;
  roles: RoleCode[];
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
};

function BankOfficerPortalInner({ user, roles, onSwitchRole, onLogout }: BankOfficerPortalProps) {
  const [activeTab, setActiveTab] = useState<BankTabId>('overview');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  );

  const [appSearch, setAppSearch] = useState('');
  const [appStatus, setAppStatus] = useState('');

  const [selectedApp, setSelectedApp] = useState<LoanApplicationRecord | null>(null);
  const [dossierAppId, setDossierAppId] = useState<string | null>(null);
  const [latestAssessment, setLatestAssessment] = useState<CreditAssessmentResultRecord | null>(
    null,
  );
  const [createProductOpen, setCreateProductOpen] = useState(false);

  const overviewQuery = useBankOverview();
  const applicationsQuery = useLoanApplications({
    q: appSearch || undefined,
    status: appStatus || undefined,
    limit: 50,
  });
  const productsQuery = useFinancialProducts();
  const reportsQuery = useDistrictFinancingReports();
  const dossierQuery = useConsentGatedDossier(dossierAppId);

  const updateAppMut = useUpdateLoanApplication();
  const runAssessmentMut = useRunCreditAssessment();
  const createProductMut = useCreateFinancialProduct();

  const loanForm = useForm<UpdateLoanApplicationFormValues>({
    resolver: zodResolver(updateLoanApplicationSchema),
    defaultValues: {
      status: 'under_review',
      documentsVerified: false,
      disbursedAmount: 0,
      repaymentStatus: 'not_started',
      repaidAmount: 0,
      officerNotes: '',
    },
  });

  const productForm = useForm<CreateFinancialProductFormValues>({
    resolver: zodResolver(createFinancialProductSchema),
    defaultValues: {
      planName: '',
      planType: 'seasonal_crop_loan',
      interestRate: 8.5,
      maxAmount: 1500000,
      tenureMonths: 12,
      description: '',
      eligibilityCriteria: '',
      isActive: true,
    },
  });

  useEffect(() => {
    if (selectedApp) {
      loanForm.reset({
        status: selectedApp.status,
        documentsVerified: selectedApp.documentsVerified,
        disbursedAmount: selectedApp.disbursedAmount,
        repaymentStatus: selectedApp.repaymentStatus,
        repaidAmount: selectedApp.repaidAmount,
        officerNotes: selectedApp.officerNotes,
      });
    }
  }, [selectedApp, loanForm]);

  const overview = overviewQuery.data?.data;
  const applicationRows = applicationsQuery.data?.data ?? [];
  const productRows = productsQuery.data?.data ?? [];
  const reportRows = reportsQuery.data?.data ?? [];

  const navItems: SubAdminNavItem<BankTabId>[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'applications',
      label: 'Loan Applications',
      icon: BriefcaseBusiness,
      badgeCount: overview?.pendingLoans ?? 0,
    },
    { id: 'products', label: 'Financial Products', icon: Landmark },
    { id: 'reports', label: 'District Financing', icon: BarChart3 },
  ];

  const kpis: SubAdminKpiItem[] = [
    {
      id: 'total-loans',
      label: 'Total Loan Applications',
      value: overview?.totalLoans ?? 0,
      meta: `${overview?.pendingLoans ?? 0} pending · ${overview?.awaitingDocs ?? 0} awaiting docs`,
      icon: BriefcaseBusiness,
    },
    {
      id: 'approved-loans',
      label: 'Approved / Disbursed',
      value: overview?.approvedLoans ?? 0,
      meta: `${overview?.rejectedLoans ?? 0} rejected`,
      icon: CheckCircle2,
      tone: 'success',
    },
    {
      id: 'financing-value',
      label: 'Total Financing Value',
      value: formatCurrency(overview?.totalFinancingValue ?? 0),
      meta: 'Approved agricultural credit portfolio',
      icon: Wallet,
      tone: 'success',
    },
    {
      id: 'repayment-health',
      label: 'Repayment Status',
      value: `${overview?.repayingCount ?? 0} active`,
      meta: `${overview?.repaidCount ?? 0} repaid · ${overview?.overdueCount ?? 0} overdue`,
      icon: (overview?.overdueCount ?? 0) > 0 ? XCircle : Clock,
      tone: (overview?.overdueCount ?? 0) > 0 ? 'danger' : 'default',
    },
  ];

  const isRefreshing =
    overviewQuery.isFetching ||
    applicationsQuery.isFetching ||
    productsQuery.isFetching ||
    reportsQuery.isFetching;

  const refreshAll = () => {
    void overviewQuery.refetch();
    void applicationsQuery.refetch();
    void productsQuery.refetch();
    void reportsQuery.refetch();
  };

  const handleRunAssessment = async (app: LoanApplicationRecord) => {
    setFeedback(null);
    setLatestAssessment(null);
    try {
      const res = await runAssessmentMut.mutateAsync(app.id);
      setLatestAssessment(res.data);
      setFeedback({
        kind: 'success',
        message: `AI Credit Assessment computed (${res.data.scoreValue} · ${res.data.scoreBand.replace(/_/g, ' ')}).`,
      });
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  };

  const applicationColumns: DataTableColumnDef<LoanApplicationRecord>[] = [
    {
      accessorKey: 'applicantName',
      header: 'Applicant / Product',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">
            {row.original.applicantName || 'Applicant'}
          </p>
          <p className="text-xs text-[#5b6656]">
            {row.original.planName} · {row.original.district}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'amount',
      header: 'Requested / Disbursed',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-semibold text-[#1a241d]">{formatCurrency(row.original.amount)}</p>
          <p className="text-[#5b6656]">
            Disbursed: {formatCurrency(row.original.disbursedAmount)}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'hasActiveConsent',
      header: 'Consent',
      cell: ({ row }) =>
        row.original.hasActiveConsent ? (
          <Badge variant="success">Granted</Badge>
        ) : (
          <Badge variant="neutral">Locked</Badge>
        ),
    },
    {
      accessorKey: 'creditScore',
      header: 'AI Credit Score',
      cell: ({ row }) =>
        row.original.creditScore ? (
          <Badge variant={loanBadgeVariant(row.original.creditBand ?? '')}>
            {Math.round(row.original.creditScore)} ·{' '}
            {(row.original.creditBand ?? '').replace(/_/g, ' ')}
          </Badge>
        ) : (
          <span className="text-xs text-[#6b776e]">Not scored</span>
        ),
    },
    {
      accessorKey: 'status',
      header: 'Loan Status',
      cell: ({ row }) => (
        <Badge variant={loanBadgeVariant(row.original.status)}>
          {row.original.status.replace(/_/g, ' ')}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setLatestAssessment(null);
              setDossierAppId(row.original.id);
            }}
          >
            <FileSearch className="mr-1 h-3.5 w-3.5" />
            Dossier
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!row.original.hasActiveConsent || runAssessmentMut.isPending}
            onClick={() => void handleRunAssessment(row.original)}
          >
            <Sparkles className="mr-1 h-3.5 w-3.5" />
            AI Score
          </Button>
          <Button size="sm" onClick={() => setSelectedApp(row.original)}>
            Process
          </Button>
        </div>
      ),
    },
  ];

  const productColumns: DataTableColumnDef<FinancialProductRecord>[] = [
    {
      accessorKey: 'planName',
      header: 'Product Name',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#1a241d]">{row.original.planName}</p>
          <p className="text-xs text-[#5b6656]">{row.original.planType.replace(/_/g, ' ')}</p>
        </div>
      ),
    },
    {
      accessorKey: 'interestRate',
      header: 'Interest Rate',
      cell: ({ row }) => `${row.original.interestRate.toFixed(2)}% p.a.`,
    },
    {
      accessorKey: 'maxAmount',
      header: 'Max Financing',
      cell: ({ row }) => formatCurrency(row.original.maxAmount),
    },
    {
      accessorKey: 'tenureMonths',
      header: 'Tenure',
      cell: ({ row }) => `${row.original.tenureMonths} months`,
    },
    {
      accessorKey: 'isActive',
      header: 'Status',
      cell: ({ row }) =>
        row.original.isActive ? (
          <Badge variant="success">Active</Badge>
        ) : (
          <Badge variant="neutral">Inactive</Badge>
        ),
    },
  ];

  const reportColumns: DataTableColumnDef<DistrictFinancingReportRow>[] = [
    { accessorKey: 'district', header: 'District' },
    { accessorKey: 'totalApplications', header: 'Applications' },
    { accessorKey: 'approvedOrDisbursed', header: 'Approved / Disbursed' },
    {
      accessorKey: 'totalRequestedLkr',
      header: 'Requested',
      cell: ({ row }) => formatCurrency(row.original.totalRequestedLkr),
    },
    {
      accessorKey: 'totalDisbursedLkr',
      header: 'Disbursed',
      cell: ({ row }) => formatCurrency(row.original.totalDisbursedLkr),
    },
    {
      accessorKey: 'totalRepaidLkr',
      header: 'Repaid',
      cell: ({ row }) => formatCurrency(row.original.totalRepaidLkr),
    },
    { accessorKey: 'overdueLoans', header: 'Overdue' },
  ];

  const submitLoanUpdate = loanForm.handleSubmit(async (values) => {
    if (!selectedApp) return;
    setFeedback(null);
    try {
      await updateAppMut.mutateAsync({ applicationId: selectedApp.id, payload: values });
      setFeedback({ kind: 'success', message: 'Loan application lifecycle updated.' });
      setSelectedApp(null);
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  const submitCreateProduct = productForm.handleSubmit(async (values) => {
    setFeedback(null);
    try {
      await createProductMut.mutateAsync(values);
      setFeedback({ kind: 'success', message: 'Financial product added to catalog.' });
      setCreateProductOpen(false);
      productForm.reset();
    } catch (err) {
      setFeedback({ kind: 'error', message: getErrorMessage(err) });
    }
  });

  const dossier = dossierQuery.data?.data;

  return (
    <SubAdminShell
      user={user}
      roles={roles}
      activeRole="bank_officer"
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
            title="Partner Bank & Agricultural Credit Overview"
            description="Process agricultural loan applications with consent-gated farmer & Land Registry verification dossiers, track disbursements and repayments, and use stubbed AI Credit Assessment for decision support."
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
                  Consent-Gated Underwriting & AI Credit Support
                </CardTitle>
                <CardDescription>
                  Farmer land verification dossiers and AI Credit Assessment scores unlock only with
                  active farmer consent. The Bank Officer always makes the final decision.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setActiveTab('applications')}>
                  Loan Applications Queue
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('products')}>
                  Financial Products
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <BarChart3 className="h-4 w-4 text-[#093B18]" />
                  District Financing Assurance
                </CardTitle>
                <CardDescription>
                  Review district-level agricultural credit disbursement, repayment progress, and
                  overdue alerts.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('reports')}>
                  Open District Reports
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === 'applications' ? (
        <div className="space-y-5">
          <PageHeader
            title="Loan Application Processing & Credit Underwriting"
            description="Inspect consent-gated Land Registry dossiers, run stubbed AI Credit Assessment decision support, and manage approval, disbursement, and repayment status."
          />
          {latestAssessment ? (
            <Card className="border-[#093B18]/20 bg-[#f4f8ee]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-[#093B18]">
                  <Sparkles className="h-4 w-4" />
                  AI Credit Assessment (Decision Support · {latestAssessment.modelVersion})
                </CardTitle>
                <CardDescription>{latestAssessment.humanDecisionNote}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-serif text-2xl font-bold text-[#093B18]">
                    Score: {Math.round(latestAssessment.scoreValue)}
                  </span>
                  <Badge variant={loanBadgeVariant(latestAssessment.scoreBand)}>
                    {latestAssessment.scoreBand.replace(/_/g, ' ')}
                  </Badge>
                  <Badge variant="neutral">
                    {latestAssessment.recommendedAction.replace(/_/g, ' ')}
                  </Badge>
                </div>
                <p className="text-xs text-[#4b5646]">{latestAssessment.basisSummary}</p>
              </CardContent>
            </Card>
          ) : null}
          <SubAdminFilterBar
            searchValue={appSearch}
            onSearchChange={setAppSearch}
            searchPlaceholder="Search applicant, district, or loan purpose..."
            filters={
              <Dropdown
                value={appStatus}
                onChange={setAppStatus}
                options={LOAN_STATUS_FILTER_OPTIONS}
                placeholder="Status"
              />
            }
          />
          <DataTable
            columns={applicationColumns}
            data={applicationRows}
            isLoading={applicationsQuery.isLoading}
            emptyTitle="No loan applications match the current filters."
          />
        </div>
      ) : null}

      {activeTab === 'products' ? (
        <div className="space-y-5">
          <PageHeader
            title="Agricultural Financial Products Catalog"
            description="Configure seasonal crop credit, equipment leasing, and working capital plans."
            actions={
              <Button size="sm" onClick={() => setCreateProductOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Add Product
              </Button>
            }
          />
          <DataTable
            columns={productColumns}
            data={productRows}
            isLoading={productsQuery.isLoading}
            emptyTitle="No financial products configured yet."
          />
        </div>
      ) : null}

      {activeTab === 'reports' ? (
        <div className="space-y-5">
          <PageHeader
            title="District Agricultural Financing Reports"
            description="District-level rollup of loan requests, disbursements, repayments, and overdue counts."
            actions={
              <Button
                size="sm"
                variant="secondary"
                disabled={reportRows.length === 0}
                onClick={() => downloadBankReportCsv(reportRows)}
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
            emptyTitle="No district financing data available yet."
          />
        </div>
      ) : null}

      {/* Consent-Gated Underwriting Dossier Dialog */}
      <Dialog open={Boolean(dossierAppId)} onOpenChange={(open) => !open && setDossierAppId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {dossier?.consentGranted ? (
                <ShieldCheck className="h-4 w-4 text-[#093B18]" />
              ) : (
                <Lock className="h-4 w-4 text-amber-700" />
              )}
              Consent-Gated Farmer & Land Dossier
            </DialogTitle>
            <DialogDescription>
              {dossier?.applicantName || 'Loading applicant consent status...'}
            </DialogDescription>
          </DialogHeader>
          {dossierQuery.isLoading ? (
            <p className="text-sm text-[#5b6656]">Checking farmer consent ledger...</p>
          ) : dossier ? (
            <div className="space-y-4">
              <Alert variant={dossier.consentGranted ? 'success' : 'warning'}>
                {dossier.notice}
              </Alert>
              {dossier.consentGranted ? (
                <div className="space-y-2 text-xs">
                  <p className="text-[#4b5646]">
                    <strong>Scope:</strong> {dossier.consentScope} · <strong>Granted:</strong>{' '}
                    {formatSubAdminDateTime(dossier.grantedAt)}
                  </p>
                  <p className="font-semibold text-[#093B18]">
                    Verified Land Registry Records ({dossier.verifiedLandCount})
                  </p>
                  {dossier.landVerifications.length === 0 ? (
                    <p className="text-[#5b6656]">
                      No verified deeds linked to this applicant yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {dossier.landVerifications.map((lv) => (
                        <li
                          key={lv.id}
                          className="rounded-lg border border-[#093B18]/15 bg-[#faf8f1] p-2.5"
                        >
                          <p className="font-semibold text-[#1a241d]">
                            {lv.plotLabel} · {lv.deedNumber}
                          </p>
                          <p className="text-[#5b6656]">
                            {lv.district} · {lv.extentAcres} ac · Ref: {lv.registryReference}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setDossierAppId(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Process Loan Lifecycle Dialog */}
      <Dialog open={Boolean(selectedApp)} onOpenChange={(open) => !open && setSelectedApp(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Process Loan Application</DialogTitle>
            <DialogDescription>
              {selectedApp?.applicantName} · {selectedApp?.planName} (
              {formatCurrency(selectedApp?.amount ?? 0)})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitLoanUpdate} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Loan Status">
                <Controller
                  control={loanForm.control}
                  name="status"
                  render={({ field }) => (
                    <Dropdown
                      value={field.value}
                      onChange={field.onChange}
                      options={LOAN_LIFECYCLE_OPTIONS}
                    />
                  )}
                />
              </FormField>
              <FormField label="Repayment Status">
                <Controller
                  control={loanForm.control}
                  name="repaymentStatus"
                  render={({ field }) => (
                    <Dropdown
                      value={field.value}
                      onChange={field.onChange}
                      options={REPAYMENT_STATUS_OPTIONS}
                    />
                  )}
                />
              </FormField>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-[#1a241d]">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-[#093B18]/30"
                {...loanForm.register('documentsVerified')}
              />
              Farmer KYC, deed verification & loan documents confirmed
            </label>
            {loanForm.formState.errors.documentsVerified ? (
              <p className="text-xs text-red-700">
                {loanForm.formState.errors.documentsVerified.message}
              </p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Disbursed Amount (LKR)">
                <Input
                  type="number"
                  step="1000"
                  placeholder="e.g. 450000"
                  {...loanForm.register('disbursedAmount', { valueAsNumber: true })}
                />
              </FormField>
              <FormField label="Repaid Amount (LKR)">
                <Input
                  type="number"
                  step="1000"
                  placeholder="e.g. 150000"
                  {...loanForm.register('repaidAmount', { valueAsNumber: true })}
                />
              </FormField>
            </div>
            <FormField
              label="Bank Officer Decision Notes"
              error={loanForm.formState.errors.officerNotes?.message}
            >
              <Textarea
                rows={3}
                placeholder="e.g. Approved after reviewing verified deed and active consent dossier."
                hasError={Boolean(loanForm.formState.errors.officerNotes)}
                {...loanForm.register('officerNotes')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setSelectedApp(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateAppMut.isPending}>
                Save Decision
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Financial Product Dialog */}
      <Dialog open={createProductOpen} onOpenChange={setCreateProductOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Agricultural Financial Product</DialogTitle>
            <DialogDescription>
              Publish a new credit or equipment lease plan to the partner bank catalog.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCreateProduct} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                label="Product Name"
                error={productForm.formState.errors.planName?.message}
              >
                <Input
                  placeholder="e.g. Maha Season Paddy Credit"
                  {...productForm.register('planName')}
                />
              </FormField>
              <FormField label="Category" error={productForm.formState.errors.planType?.message}>
                <Input
                  placeholder="e.g. seasonal_crop_loan"
                  {...productForm.register('planType')}
                />
              </FormField>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Interest Rate (%)">
                <Input
                  type="number"
                  step="0.05"
                  {...productForm.register('interestRate', { valueAsNumber: true })}
                />
              </FormField>
              <FormField label="Max Amount (LKR)">
                <Input
                  type="number"
                  step="10000"
                  {...productForm.register('maxAmount', { valueAsNumber: true })}
                />
              </FormField>
              <FormField label="Tenure (Months)">
                <Input
                  type="number"
                  {...productForm.register('tenureMonths', { valueAsNumber: true })}
                />
              </FormField>
            </div>
            <FormField label="Description">
              <Textarea
                rows={2}
                placeholder="e.g. Working capital financing for certified seed, fertilizer, and harvest."
                {...productForm.register('description')}
              />
            </FormField>
            <FormField label="Eligibility Criteria">
              <Textarea
                rows={2}
                placeholder="e.g. Verified farmer identity and Land Registry verified plot."
                {...productForm.register('eligibilityCriteria')}
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setCreateProductOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createProductMut.isPending}>
                Create Product
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SubAdminShell>
  );
}

export function BankOfficerPortal(props: BankOfficerPortalProps) {
  return (
    <EnsureQueryProvider>
      <BankOfficerPortalInner {...props} />
    </EnsureQueryProvider>
  );
}
