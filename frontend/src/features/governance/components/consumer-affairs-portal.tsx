'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Gavel,
  LayoutDashboard,
  Plus,
  Scale,
  SlidersHorizontal,
  TrendingUp,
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
  Input,
  PageHeader,
  RefreshButton,
  type DataTableColumnDef,
  type DropdownOption,
} from '@/components/ui';
import { formatCurrency, formatWeightKg, getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode, UserProfile } from '@/types/auth';
import type {
  DemandThresholdRecord,
  DisputeResolutionStatus,
  GovernanceDisputeRecord,
  RegulatedPriceRecord,
} from '@/types/sub-admin';
import {
  useConsumerAffairsOverview,
  useCreateDemandThreshold,
  useCreateRegulatedPriceRecord,
  useDemandThresholds,
  useGovernanceDisputes,
  useRegulatedPriceRecords,
  useResolveGovernanceDispute,
  useUpdateRegulatedPriceRecord,
} from '../sub-admin/api/hooks';
import { formatSubAdminDateTime } from '../sub-admin/constants';
import {
  createDemandThresholdSchema,
  createPriceRecordSchema,
  resolveDisputeSchema,
  updatePriceRecordSchema,
  type CreateDemandThresholdFormValues,
  type CreatePriceRecordFormValues,
  type ResolveDisputeFormValues,
  type UpdatePriceRecordFormValues,
} from '../sub-admin/schemas';
import {
  SubAdminFilterBar,
  SubAdminKpiGrid,
  SubAdminShell,
  type SubAdminKpiItem,
  type SubAdminNavItem,
} from './sub-admin-shell';

type ConsumerAffairsTabId = 'overview' | 'pricing' | 'disputes';

const OVERRIDE_FILTER_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All price records' },
  { value: 'true', label: 'Regulated overrides only' },
  { value: 'false', label: 'Standard fair prices' },
];

const DISPUTE_STATUS_FILTER_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All dispute statuses' },
  { value: 'open', label: 'Open' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'escalated', label: 'Escalated' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

const DISPUTE_RESOLUTION_OPTIONS: DropdownOption[] = [
  { value: 'under_review', label: 'Mark Under Review' },
  { value: 'resolved', label: 'Resolve Dispute' },
  { value: 'dismissed', label: 'Dismiss Dispute' },
  { value: 'escalated', label: 'Escalate Dispute' },
  { value: 'open', label: 'Reopen Dispute' },
];

const OVERRIDE_MODE_OPTIONS: DropdownOption[] = [
  { value: 'standard', label: 'Standard Fair Market Benchmark' },
  { value: 'override', label: 'Enforce Regulated Price Override' },
];

function disputeBadgeVariant(
  status: string,
): 'default' | 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status.toLowerCase()) {
    case 'resolved':
      return 'success';
    case 'open':
      return 'warning';
    case 'escalated':
      return 'danger';
    case 'under_review':
      return 'default';
    default:
      return 'neutral';
  }
}

export type ConsumerAffairsPortalProps = {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: 'consumer_affairs_officer';
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
};

export function ConsumerAffairsPortal(props: ConsumerAffairsPortalProps) {
  return (
    <EnsureQueryProvider>
      <ConsumerAffairsPortalContent {...props} />
    </EnsureQueryProvider>
  );
}

function ConsumerAffairsPortalContent({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onLogout,
}: ConsumerAffairsPortalProps) {
  const [activeTab, setActiveTab] = useState<ConsumerAffairsTabId>('overview');
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Price & threshold filters
  const [pricePage, setPricePage] = useState(1);
  const [priceSearch, setPriceSearch] = useState('');
  const [priceOverriddenFilter, setPriceOverriddenFilter] = useState('');

  const [thresholdPage, setThresholdPage] = useState(1);
  const [thresholdSearch, setThresholdSearch] = useState('');

  // Dispute filters
  const [disputePage, setDisputePage] = useState(1);
  const [disputeSearch, setDisputeSearch] = useState('');
  const [disputeStatus, setDisputeStatus] = useState('');

  // Dialog states
  const [createPriceOpen, setCreatePriceOpen] = useState(false);
  const [editPriceTarget, setEditPriceTarget] = useState<RegulatedPriceRecord | null>(null);
  const [createThresholdOpen, setCreateThresholdOpen] = useState(false);
  const [disputeTarget, setDisputeTarget] = useState<GovernanceDisputeRecord | null>(null);

  const canUpdateRecords = user.permissions.includes('records.update');
  const canReviewDisputes = user.permissions.includes('requests.review');

  const overviewQuery = useConsumerAffairsOverview();
  const pricesQuery = useRegulatedPriceRecords({
    page: pricePage,
    limit: 20,
    q: priceSearch || undefined,
    overridden: priceOverriddenFilter || undefined,
  });
  const thresholdsQuery = useDemandThresholds({
    page: thresholdPage,
    limit: 20,
    q: thresholdSearch || undefined,
  });
  const disputesQuery = useGovernanceDisputes({
    page: disputePage,
    limit: 20,
    q: disputeSearch || undefined,
    status: disputeStatus || undefined,
  });

  const createPriceMutation = useCreateRegulatedPriceRecord();
  const updatePriceMutation = useUpdateRegulatedPriceRecord();
  const createThresholdMutation = useCreateDemandThreshold();
  const resolveDisputeMutation = useResolveGovernanceDispute();

  const createPriceForm = useForm<CreatePriceRecordFormValues>({
    resolver: zodResolver(createPriceRecordSchema),
    defaultValues: {
      cropType: '',
      region: '',
      fairPrice: 0,
      isOverridden: false,
      overridePrice: undefined,
      overrideReason: '',
    },
  });

  const editPriceForm = useForm<UpdatePriceRecordFormValues>({
    resolver: zodResolver(updatePriceRecordSchema),
    defaultValues: {
      fairPrice: 0,
      isOverridden: false,
      overridePrice: undefined,
      overrideReason: '',
    },
  });

  const createThresholdForm = useForm<CreateDemandThresholdFormValues>({
    resolver: zodResolver(createDemandThresholdSchema),
    defaultValues: {
      cropType: '',
      region: '',
      thresholdQty: 0,
    },
  });

  const resolveDisputeForm = useForm<ResolveDisputeFormValues>({
    resolver: zodResolver(resolveDisputeSchema),
    defaultValues: {
      resolutionStatus: 'under_review',
      resolutionNote: '',
    },
  });

  useEffect(() => {
    const syncHash = () => {
      const hash = window.location.hash.replace(/^#consumer_affairs_officer-/, '');
      if (hash === 'overview' || hash === 'pricing' || hash === 'disputes') {
        setActiveTab(hash);
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  function handleTabChange(next: ConsumerAffairsTabId) {
    setActiveTab(next);
    setNotice(null);
    setActionError(null);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#consumer_affairs_officer-${next}`);
    }
  }

  const stats = overviewQuery.data?.data;
  const priceRows = pricesQuery.data?.data ?? [];
  const thresholdRows = thresholdsQuery.data?.data ?? [];
  const disputeRows = disputesQuery.data?.data ?? [];

  const navItems: SubAdminNavItem<ConsumerAffairsTabId>[] = [
    {
      id: 'overview',
      label: 'Market Regulation Overview',
      icon: LayoutDashboard,
    },
    {
      id: 'pricing',
      label: 'Prices & Thresholds',
      icon: TrendingUp,
    },
    {
      id: 'disputes',
      label: 'Order Dispute Queue',
      icon: Gavel,
      badgeCount: stats?.openDisputes ?? 0,
    },
  ];

  const kpiItems: SubAdminKpiItem[] = [
    {
      id: 'open-disputes',
      label: 'Open Order Disputes',
      value: stats?.openDisputes ?? 0,
      meta: `${stats?.underReviewDisputes ?? 0} currently under review / escalated`,
      icon: AlertTriangle,
      tone: (stats?.openDisputes ?? 0) > 0 ? 'warning' : 'default',
    },
    {
      id: 'resolved-disputes',
      label: 'Resolved / Closed Disputes',
      value: stats?.resolvedDisputes ?? 0,
      meta: 'Buyer & seller adjudications completed',
      icon: CheckCircle2,
      tone: 'success',
    },
    {
      id: 'price-records',
      label: 'Monitored Price Benchmarks',
      value: stats?.monitoredPriceRecords ?? 0,
      meta: `${stats?.activePriceOverrides ?? 0} active regulated price overrides`,
      icon: Scale,
    },
    {
      id: 'demand-thresholds',
      label: 'Active Demand Thresholds',
      value: stats?.activeDemandThresholds ?? 0,
      meta: 'Regional crop supply/demand triggers',
      icon: BarChart3,
    },
  ];

  const priceColumns: DataTableColumnDef<RegulatedPriceRecord>[] = [
    {
      accessorKey: 'cropType',
      header: 'Crop / Commodity',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#093B18]">{row.original.cropType}</p>
          <p className="text-xs text-[#556358]">{row.original.region || 'All regions'}</p>
        </div>
      ),
    },
    {
      accessorKey: 'fairPrice',
      header: 'Fair Price / kg',
      cell: ({ row }) => (
        <span className="font-medium">{formatCurrency(row.original.fairPrice)}</span>
      ),
    },
    {
      id: 'regulatedStatus',
      header: 'Regulation Status',
      cell: ({ row }) =>
        row.original.isOverridden ? (
          <div>
            <Badge variant="warning">
              Override: {formatCurrency(row.original.overridePrice ?? row.original.fairPrice)}
            </Badge>
            {row.original.overrideReason ? (
              <p className="mt-0.5 max-w-[220px] truncate text-xs text-[#556358]">
                {row.original.overrideReason}
              </p>
            ) : null}
          </div>
        ) : (
          <Badge variant="success">Standard Benchmark</Badge>
        ),
    },
    {
      accessorKey: 'effectiveFrom',
      header: 'Effective From',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-[#556358]">
          {formatSubAdminDateTime(row.original.effectiveFrom)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Action',
      enableSorting: false,
      cell: ({ row }) =>
        canUpdateRecords ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setActionError(null);
              setEditPriceTarget(row.original);
              editPriceForm.reset({
                fairPrice: row.original.fairPrice,
                isOverridden: row.original.isOverridden,
                overridePrice: row.original.overridePrice,
                overrideReason: row.original.overrideReason ?? '',
              });
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Regulate
          </Button>
        ) : (
          <span className="text-xs text-[#6b776e]">Read-only</span>
        ),
    },
  ];

  const thresholdColumns: DataTableColumnDef<DemandThresholdRecord>[] = [
    {
      accessorKey: 'cropType',
      header: 'Crop Type',
      cell: ({ row }) => <strong className="text-[#093B18]">{row.original.cropType}</strong>,
    },
    {
      accessorKey: 'region',
      header: 'Region',
      cell: ({ row }) => row.original.region || 'National',
    },
    {
      accessorKey: 'thresholdQty',
      header: 'Demand Threshold',
      cell: ({ row }) => (
        <span className="font-semibold">{formatWeightKg(row.original.thresholdQty)}</span>
      ),
    },
    {
      accessorKey: 'effectiveFrom',
      header: 'Effective From',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-[#556358]">
          {formatSubAdminDateTime(row.original.effectiveFrom)}
        </span>
      ),
    },
    {
      id: 'setBy',
      header: 'Configured By',
      cell: ({ row }) => (
        <span className="text-xs text-[#556358]">{row.original.setByName || 'Officer'}</span>
      ),
    },
  ];

  const disputeColumns: DataTableColumnDef<GovernanceDisputeRecord>[] = [
    {
      accessorKey: 'subjectRef',
      header: 'Order / Subject',
      cell: ({ row }) => (
        <div>
          <code className="text-xs font-semibold text-[#093B18]">
            {row.original.subjectRef || `dispute:${row.original.id.slice(0, 8)}`}
          </code>
          <p className="text-xs text-[#556358]">
            Raised by {row.original.raisedByName || 'Marketplace Participant'}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'disputeType',
      header: 'Category',
      cell: ({ row }) => <Badge variant="neutral">{row.original.disputeType}</Badge>,
    },
    {
      accessorKey: 'description',
      header: 'Summary',
      cell: ({ row }) => (
        <p className="max-w-xs truncate text-xs text-[#364538]" title={row.original.description}>
          {row.original.description || '—'}
        </p>
      ),
    },
    {
      accessorKey: 'evidenceCount',
      header: 'Evidence',
      cell: ({ row }) => <span className="text-xs">{row.original.evidenceCount} file(s)</span>,
    },
    {
      accessorKey: 'resolutionStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={disputeBadgeVariant(row.original.resolutionStatus)}>
          {row.original.resolutionStatus}
        </Badge>
      ),
    },
    {
      accessorKey: 'raisedDate',
      header: 'Raised On',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-[#556358]">
          {formatSubAdminDateTime(row.original.raisedDate)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Adjudication',
      enableSorting: false,
      cell: ({ row }) =>
        canReviewDisputes ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setActionError(null);
              setDisputeTarget(row.original);
              const currentStatus = row.original.resolutionStatus as DisputeResolutionStatus;
              resolveDisputeForm.reset({
                resolutionStatus:
                  currentStatus === 'open' ? 'under_review' : currentStatus || 'resolved',
                resolutionNote: '',
              });
            }}
          >
            Adjudicate
          </Button>
        ) : (
          <span className="text-xs text-[#6b776e]">Read-only</span>
        ),
    },
  ];

  const onSubmitCreatePrice = createPriceForm.handleSubmit(async (values) => {
    setActionError(null);
    setNotice(null);
    try {
      await createPriceMutation.mutateAsync({
        cropType: values.cropType,
        region: values.region || undefined,
        fairPrice: values.fairPrice,
        isOverridden: values.isOverridden,
        overridePrice:
          values.isOverridden && values.overridePrice && !Number.isNaN(values.overridePrice)
            ? values.overridePrice
            : undefined,
        overrideReason: values.isOverridden ? values.overrideReason : undefined,
      });
      setNotice(`Published regulated price benchmark for ${values.cropType}.`);
      setCreatePriceOpen(false);
      createPriceForm.reset();
    } catch (problem) {
      setActionError(getErrorMessage(problem, 'Unable to publish price benchmark.'));
    }
  });

  const onSubmitUpdatePrice = editPriceForm.handleSubmit(async (values) => {
    if (!editPriceTarget) return;
    setActionError(null);
    setNotice(null);
    try {
      await updatePriceMutation.mutateAsync({
        id: editPriceTarget.id,
        payload: {
          fairPrice: values.fairPrice,
          isOverridden: values.isOverridden,
          overridePrice:
            values.isOverridden && values.overridePrice && !Number.isNaN(values.overridePrice)
              ? values.overridePrice
              : undefined,
          overrideReason: values.isOverridden ? values.overrideReason : undefined,
        },
      });
      setNotice(`Updated price regulation for ${editPriceTarget.cropType}.`);
      setEditPriceTarget(null);
    } catch (problem) {
      setActionError(getErrorMessage(problem, 'Unable to update price record.'));
    }
  });

  const onSubmitCreateThreshold = createThresholdForm.handleSubmit(async (values) => {
    setActionError(null);
    setNotice(null);
    try {
      await createThresholdMutation.mutateAsync({
        cropType: values.cropType,
        region: values.region || undefined,
        thresholdQty: values.thresholdQty,
      });
      setNotice(`Configured demand threshold for ${values.cropType}.`);
      setCreateThresholdOpen(false);
      createThresholdForm.reset();
    } catch (problem) {
      setActionError(getErrorMessage(problem, 'Unable to create demand threshold.'));
    }
  });

  const onSubmitResolveDispute = resolveDisputeForm.handleSubmit(async (values) => {
    if (!disputeTarget) return;
    setActionError(null);
    setNotice(null);
    try {
      await resolveDisputeMutation.mutateAsync({
        id: disputeTarget.id,
        payload: {
          resolutionStatus: values.resolutionStatus,
          resolutionNote: values.resolutionNote,
        },
      });
      setNotice(
        `Updated dispute ${disputeTarget.subjectRef || disputeTarget.id.slice(0, 8)} to ${values.resolutionStatus}.`,
      );
      setDisputeTarget(null);
    } catch (problem) {
      setActionError(getErrorMessage(problem, 'Unable to update dispute status.'));
    }
  });

  const createIsOverridden = useWatch({
    control: createPriceForm.control,
    name: 'isOverridden',
  });
  const editIsOverridden = useWatch({
    control: editPriceForm.control,
    name: 'isOverridden',
  });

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
      banner={
        notice ? (
          <Alert variant="success">{notice}</Alert>
        ) : actionError ? (
          <Alert variant="error">{actionError}</Alert>
        ) : null
      }
    >
      {activeTab === 'overview' ? (
        <div>
          <PageHeader
            eyebrow="Consumer Affairs Authority"
            title="Market Regulation & Dispute Oversight"
            description="Monitor fair produce pricing, enforce emergency price overrides, maintain regional demand thresholds, and adjudicate buyer/seller order disputes."
            actions={
              <>
                <RefreshButton
                  isRefreshing={overviewQuery.isFetching || disputesQuery.isFetching}
                  onClick={() => {
                    void overviewQuery.refetch();
                    void disputesQuery.refetch();
                  }}
                />
                <Button variant="primary" size="sm" onClick={() => handleTabChange('disputes')}>
                  <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Dispute Queue
                </Button>
              </>
            }
          />

          {overviewQuery.error ? (
            <div className="mb-5">
              <Alert variant="error">
                {getErrorMessage(
                  overviewQuery.error,
                  'Could not load Consumer Affairs overview metrics.',
                )}
              </Alert>
            </div>
          ) : null}

          <SubAdminKpiGrid items={kpiItems} isLoading={overviewQuery.isPending} />

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Priority Buyer &amp; Seller Order Disputes</CardTitle>
                <CardDescription>
                  Latest marketplace order disputes awaiting Consumer Affairs review.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => handleTabChange('pricing')}>
                Manage Price Benchmarks
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={disputeColumns}
                data={disputeRows.slice(0, 6)}
                isLoading={disputesQuery.isPending}
                error={
                  disputesQuery.error
                    ? getErrorMessage(disputesQuery.error, 'Could not load dispute queue.')
                    : null
                }
                emptyTitle="No active marketplace disputes"
                emptyDescription="All buyer and seller marketplace transactions are currently clear."
                className="rounded-none border-0"
              />
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === 'pricing' ? (
        <div className="space-y-8">
          <PageHeader
            eyebrow="Fair Pricing & Supply Governance"
            title="Market Price & Demand Threshold Monitoring"
            description="Publish fair produce price benchmarks, issue transparent regulated price overrides, and configure crop demand alert thresholds."
            actions={
              <>
                <RefreshButton
                  isRefreshing={pricesQuery.isFetching || thresholdsQuery.isFetching}
                  onClick={() => {
                    void pricesQuery.refetch();
                    void thresholdsQuery.refetch();
                  }}
                />
                {canUpdateRecords ? (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setActionError(null);
                        createThresholdForm.reset({ cropType: '', region: '', thresholdQty: 0 });
                        setCreateThresholdOpen(true);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Set Demand Threshold
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setActionError(null);
                        createPriceForm.reset({
                          cropType: '',
                          region: '',
                          fairPrice: 0,
                          isOverridden: false,
                          overridePrice: undefined,
                          overrideReason: '',
                        });
                        setCreatePriceOpen(true);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Publish Price Record
                    </Button>
                  </>
                ) : null}
              </>
            }
          />

          <section aria-labelledby="ca-price-records-heading" className="space-y-3">
            <h2
              id="ca-price-records-heading"
              className="font-serif text-lg font-semibold text-[#093B18]"
            >
              Regulated Market Price Benchmarks
            </h2>
            <DataTable
              columns={priceColumns}
              data={priceRows}
              isLoading={pricesQuery.isPending}
              error={
                pricesQuery.error
                  ? getErrorMessage(pricesQuery.error, 'Could not load regulated price records.')
                  : null
              }
              pageMeta={pricesQuery.data?.meta}
              onPageChange={setPricePage}
              emptyTitle="No market price records found"
              emptyDescription="Publish a crop price benchmark to begin fair-price monitoring."
              toolbar={
                <SubAdminFilterBar
                  searchValue={priceSearch}
                  onSearchChange={(val) => {
                    setPriceSearch(val);
                    setPricePage(1);
                  }}
                  searchPlaceholder="Search crop or region…"
                  searchAriaLabel="Search price records"
                  hasActiveFilters={Boolean(priceSearch || priceOverriddenFilter)}
                  onReset={() => {
                    setPriceSearch('');
                    setPriceOverriddenFilter('');
                    setPricePage(1);
                  }}
                  filters={
                    <Dropdown
                      aria-label="Filter by price override status"
                      value={priceOverriddenFilter}
                      options={OVERRIDE_FILTER_OPTIONS}
                      onChange={(val) => {
                        setPriceOverriddenFilter(val);
                        setPricePage(1);
                      }}
                    />
                  }
                  summary={
                    <span>{pricesQuery.data?.meta?.totalItems ?? priceRows.length} record(s)</span>
                  }
                />
              }
            />
          </section>

          <section aria-labelledby="ca-demand-thresholds-heading" className="space-y-3">
            <h2
              id="ca-demand-thresholds-heading"
              className="font-serif text-lg font-semibold text-[#093B18]"
            >
              Regional Crop Demand Thresholds
            </h2>
            <DataTable
              columns={thresholdColumns}
              data={thresholdRows}
              isLoading={thresholdsQuery.isPending}
              error={
                thresholdsQuery.error
                  ? getErrorMessage(thresholdsQuery.error, 'Could not load demand thresholds.')
                  : null
              }
              pageMeta={thresholdsQuery.data?.meta}
              onPageChange={setThresholdPage}
              emptyTitle="No demand thresholds configured"
              emptyDescription="Set regional crop demand thresholds to surface marketplace supply alerts."
              toolbar={
                <SubAdminFilterBar
                  searchValue={thresholdSearch}
                  onSearchChange={(val) => {
                    setThresholdSearch(val);
                    setThresholdPage(1);
                  }}
                  searchPlaceholder="Search thresholds by crop or region…"
                  searchAriaLabel="Search demand thresholds"
                  hasActiveFilters={Boolean(thresholdSearch)}
                  onReset={() => {
                    setThresholdSearch('');
                    setThresholdPage(1);
                  }}
                  summary={
                    <span>
                      {thresholdsQuery.data?.meta?.totalItems ?? thresholdRows.length} threshold(s)
                    </span>
                  }
                />
              }
            />
          </section>
        </div>
      ) : null}

      {activeTab === 'disputes' ? (
        <div>
          <PageHeader
            eyebrow="Consumer Protection"
            title="Buyer & Seller Order Dispute Queue"
            description="Investigate marketplace order disputes, review submitted evidence counts, and record auditable adjudication outcomes."
            actions={
              <RefreshButton
                isRefreshing={disputesQuery.isFetching}
                onClick={() => void disputesQuery.refetch()}
              />
            }
          />

          <DataTable
            columns={disputeColumns}
            data={disputeRows}
            isLoading={disputesQuery.isPending}
            error={
              disputesQuery.error
                ? getErrorMessage(disputesQuery.error, 'Could not load order dispute queue.')
                : null
            }
            pageMeta={disputesQuery.data?.meta}
            onPageChange={setDisputePage}
            emptyTitle="No order disputes match your filters"
            emptyDescription="Adjust status or search filters to view historical dispute adjudications."
            toolbar={
              <SubAdminFilterBar
                searchValue={disputeSearch}
                onSearchChange={(val) => {
                  setDisputeSearch(val);
                  setDisputePage(1);
                }}
                searchPlaceholder="Search order reference, category, or description…"
                searchAriaLabel="Search order disputes"
                hasActiveFilters={Boolean(disputeSearch || disputeStatus)}
                onReset={() => {
                  setDisputeSearch('');
                  setDisputeStatus('');
                  setDisputePage(1);
                }}
                filters={
                  <Dropdown
                    aria-label="Filter disputes by resolution status"
                    value={disputeStatus}
                    options={DISPUTE_STATUS_FILTER_OPTIONS}
                    onChange={(val) => {
                      setDisputeStatus(val);
                      setDisputePage(1);
                    }}
                  />
                }
                summary={
                  <span>
                    {disputesQuery.data?.meta?.totalItems ?? disputeRows.length} dispute(s)
                  </span>
                }
              />
            }
          />
        </div>
      ) : null}

      {/* Create Price Record Modal */}
      <Dialog open={createPriceOpen} onOpenChange={setCreatePriceOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Market Price Benchmark</DialogTitle>
            <DialogDescription>
              Add a fair produce benchmark in LKR/kg or enforce a regulated price override.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void onSubmitCreatePrice(e)} className="space-y-3.5">
            <div>
              <label
                htmlFor="ca-crop-type"
                className="mb-1 block text-xs font-semibold text-[#093B18]"
              >
                Crop / Commodity Name
              </label>
              <Input
                id="ca-crop-type"
                placeholder="e.g., Red Onion, Nadu Rice, Tomato"
                hasError={Boolean(createPriceForm.formState.errors.cropType)}
                {...createPriceForm.register('cropType')}
              />
              {createPriceForm.formState.errors.cropType ? (
                <p className="mt-1 text-xs text-[#b42318]">
                  {createPriceForm.formState.errors.cropType.message}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="ca-region"
                className="mb-1 block text-xs font-semibold text-[#093B18]"
              >
                Region (optional — leave blank for national)
              </label>
              <Input
                id="ca-region"
                placeholder="e.g., Dambulla, Nuwara Eliya, Colombo"
                {...createPriceForm.register('region')}
              />
            </div>

            <div>
              <label
                htmlFor="ca-fair-price"
                className="mb-1 block text-xs font-semibold text-[#093B18]"
              >
                Fair Market Price (LKR per kg)
              </label>
              <Input
                id="ca-fair-price"
                type="number"
                step="0.01"
                hasError={Boolean(createPriceForm.formState.errors.fairPrice)}
                {...createPriceForm.register('fairPrice', { valueAsNumber: true })}
              />
              {createPriceForm.formState.errors.fairPrice ? (
                <p className="mt-1 text-xs text-[#b42318]">
                  {createPriceForm.formState.errors.fairPrice.message}
                </p>
              ) : null}
            </div>

            <div>
              <span className="mb-1 block text-xs font-semibold text-[#093B18]">
                Regulation Mode
              </span>
              <Controller
                control={createPriceForm.control}
                name="isOverridden"
                render={({ field }) => (
                  <Dropdown
                    aria-label="Select price regulation mode"
                    value={field.value ? 'override' : 'standard'}
                    options={OVERRIDE_MODE_OPTIONS}
                    className="w-full"
                    onChange={(val) => field.onChange(val === 'override')}
                  />
                )}
              />
            </div>

            {createIsOverridden ? (
              <>
                <div>
                  <label
                    htmlFor="ca-override-price"
                    className="mb-1 block text-xs font-semibold text-[#093B18]"
                  >
                    Regulated Override Price (LKR per kg)
                  </label>
                  <Input
                    id="ca-override-price"
                    type="number"
                    step="0.01"
                    hasError={Boolean(createPriceForm.formState.errors.overridePrice)}
                    {...createPriceForm.register('overridePrice', { valueAsNumber: true })}
                  />
                  {createPriceForm.formState.errors.overridePrice ? (
                    <p className="mt-1 text-xs text-[#b42318]">
                      {createPriceForm.formState.errors.overridePrice.message}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="ca-override-reason"
                    className="mb-1 block text-xs font-semibold text-[#093B18]"
                  >
                    Regulatory Override Justification
                  </label>
                  <Input
                    id="ca-override-reason"
                    placeholder="Gazette reference or seasonal supply stabilization notice…"
                    hasError={Boolean(createPriceForm.formState.errors.overrideReason)}
                    {...createPriceForm.register('overrideReason')}
                  />
                  {createPriceForm.formState.errors.overrideReason ? (
                    <p className="mt-1 text-xs text-[#b42318]">
                      {createPriceForm.formState.errors.overrideReason.message}
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setCreatePriceOpen(false)}
                disabled={createPriceMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={createPriceMutation.isPending}>
                {createPriceMutation.isPending ? 'Publishing…' : 'Publish Price Record'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Update / Override Price Record Modal */}
      <Dialog
        open={Boolean(editPriceTarget)}
        onOpenChange={(open) => {
          if (!open) setEditPriceTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Regulate Market Price</DialogTitle>
            <DialogDescription>
              {editPriceTarget
                ? `${editPriceTarget.cropType} (${editPriceTarget.region || 'National'})`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void onSubmitUpdatePrice(e)} className="space-y-3.5">
            <div>
              <label
                htmlFor="ca-edit-fair-price"
                className="mb-1 block text-xs font-semibold text-[#093B18]"
              >
                Fair Market Price (LKR per kg)
              </label>
              <Input
                id="ca-edit-fair-price"
                type="number"
                step="0.01"
                hasError={Boolean(editPriceForm.formState.errors.fairPrice)}
                {...editPriceForm.register('fairPrice', { valueAsNumber: true })}
              />
              {editPriceForm.formState.errors.fairPrice ? (
                <p className="mt-1 text-xs text-[#b42318]">
                  {editPriceForm.formState.errors.fairPrice.message}
                </p>
              ) : null}
            </div>

            <div>
              <span className="mb-1 block text-xs font-semibold text-[#093B18]">
                Regulation Mode
              </span>
              <Controller
                control={editPriceForm.control}
                name="isOverridden"
                render={({ field }) => (
                  <Dropdown
                    aria-label="Update price regulation mode"
                    value={field.value ? 'override' : 'standard'}
                    options={OVERRIDE_MODE_OPTIONS}
                    className="w-full"
                    onChange={(val) => field.onChange(val === 'override')}
                  />
                )}
              />
            </div>

            {editIsOverridden ? (
              <>
                <div>
                  <label
                    htmlFor="ca-edit-override-price"
                    className="mb-1 block text-xs font-semibold text-[#093B18]"
                  >
                    Regulated Override Price (LKR per kg)
                  </label>
                  <Input
                    id="ca-edit-override-price"
                    type="number"
                    step="0.01"
                    hasError={Boolean(editPriceForm.formState.errors.overridePrice)}
                    {...editPriceForm.register('overridePrice', { valueAsNumber: true })}
                  />
                  {editPriceForm.formState.errors.overridePrice ? (
                    <p className="mt-1 text-xs text-[#b42318]">
                      {editPriceForm.formState.errors.overridePrice.message}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="ca-edit-override-reason"
                    className="mb-1 block text-xs font-semibold text-[#093B18]"
                  >
                    Regulatory Override Justification
                  </label>
                  <Input
                    id="ca-edit-override-reason"
                    placeholder="Reason recorded to governance audit trail…"
                    hasError={Boolean(editPriceForm.formState.errors.overrideReason)}
                    {...editPriceForm.register('overrideReason')}
                  />
                  {editPriceForm.formState.errors.overrideReason ? (
                    <p className="mt-1 text-xs text-[#b42318]">
                      {editPriceForm.formState.errors.overrideReason.message}
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setEditPriceTarget(null)}
                disabled={updatePriceMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={updatePriceMutation.isPending}>
                {updatePriceMutation.isPending ? 'Saving…' : 'Save Price Regulation'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Demand Threshold Modal */}
      <Dialog open={createThresholdOpen} onOpenChange={setCreateThresholdOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Configure Crop Demand Threshold</DialogTitle>
            <DialogDescription>
              Set an effective quantity threshold (kg) to trigger supply and demand alerts.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void onSubmitCreateThreshold(e)} className="space-y-3.5">
            <div>
              <label
                htmlFor="ca-th-crop"
                className="mb-1 block text-xs font-semibold text-[#093B18]"
              >
                Crop Type
              </label>
              <Input
                id="ca-th-crop"
                placeholder="e.g., Big Onion, Potato, Samba Rice"
                hasError={Boolean(createThresholdForm.formState.errors.cropType)}
                {...createThresholdForm.register('cropType')}
              />
              {createThresholdForm.formState.errors.cropType ? (
                <p className="mt-1 text-xs text-[#b42318]">
                  {createThresholdForm.formState.errors.cropType.message}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="ca-th-region"
                className="mb-1 block text-xs font-semibold text-[#093B18]"
              >
                Region (optional — leave blank for national)
              </label>
              <Input
                id="ca-th-region"
                placeholder="e.g., Kandy, Kurunegala"
                {...createThresholdForm.register('region')}
              />
            </div>

            <div>
              <label
                htmlFor="ca-th-qty"
                className="mb-1 block text-xs font-semibold text-[#093B18]"
              >
                Demand Threshold Quantity (kg)
              </label>
              <Input
                id="ca-th-qty"
                type="number"
                step="1"
                hasError={Boolean(createThresholdForm.formState.errors.thresholdQty)}
                {...createThresholdForm.register('thresholdQty', { valueAsNumber: true })}
              />
              {createThresholdForm.formState.errors.thresholdQty ? (
                <p className="mt-1 text-xs text-[#b42318]">
                  {createThresholdForm.formState.errors.thresholdQty.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setCreateThresholdOpen(false)}
                disabled={createThresholdMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={createThresholdMutation.isPending}>
                {createThresholdMutation.isPending ? 'Saving…' : 'Save Threshold'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Adjudicate Order Dispute Modal */}
      <Dialog
        open={Boolean(disputeTarget)}
        onOpenChange={(open) => {
          if (!open) setDisputeTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adjudicate Buyer / Seller Order Dispute</DialogTitle>
            <DialogDescription>
              {disputeTarget
                ? `${disputeTarget.subjectRef || disputeTarget.id} · ${disputeTarget.disputeType}`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {disputeTarget ? (
            <form onSubmit={(e) => void onSubmitResolveDispute(e)} className="space-y-3.5">
              <div className="border-[#093B18]/12 rounded-lg border bg-[#f4f7f1] p-3 text-xs text-[#1d2b21]">
                <p className="font-semibold text-[#093B18]">Reported Issue</p>
                <p className="mt-1">{disputeTarget.description || 'No description provided.'}</p>
                <p className="mt-1.5 text-[#556358]">
                  Evidence attached: <strong>{disputeTarget.evidenceCount}</strong> item(s)
                </p>
              </div>

              <div>
                <span className="mb-1 block text-xs font-semibold text-[#093B18]">
                  Resolution Outcome
                </span>
                <Controller
                  control={resolveDisputeForm.control}
                  name="resolutionStatus"
                  render={({ field }) => (
                    <Dropdown
                      aria-label="Select dispute resolution status"
                      value={field.value}
                      options={DISPUTE_RESOLUTION_OPTIONS}
                      className="w-full"
                      onChange={(val) => field.onChange(val as DisputeResolutionStatus)}
                    />
                  )}
                />
              </div>

              <div>
                <label
                  htmlFor="ca-dispute-note"
                  className="mb-1 block text-xs font-semibold text-[#093B18]"
                >
                  Adjudication Note (recorded in immutable audit log)
                </label>
                <Input
                  id="ca-dispute-note"
                  placeholder="Document findings, refund instruction, or settlement basis…"
                  hasError={Boolean(resolveDisputeForm.formState.errors.resolutionNote)}
                  {...resolveDisputeForm.register('resolutionNote')}
                />
                {resolveDisputeForm.formState.errors.resolutionNote ? (
                  <p className="mt-1 text-xs text-[#b42318]">
                    {resolveDisputeForm.formState.errors.resolutionNote.message}
                  </p>
                ) : null}
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setDisputeTarget(null)}
                  disabled={resolveDisputeMutation.isPending}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={resolveDisputeMutation.isPending}>
                  {resolveDisputeMutation.isPending ? 'Recording…' : 'Record Decision'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </SubAdminShell>
  );
}
