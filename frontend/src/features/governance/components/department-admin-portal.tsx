'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  LayoutDashboard,
  ShieldAlert,
  UserCheck,
  Users,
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
  Input,
  PageHeader,
  RefreshButton,
  type DataTableColumnDef,
  type DropdownOption,
} from '@/components/ui';
import {
  ADMIN_ROLE_LABELS,
  ASSIGNABLE_ADMIN_ROLES,
  ASSIGNABLE_PERMISSIONS,
} from '@/features/super-admin/constants';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode, UserProfile } from '@/types/auth';
import type {
  DepartmentAccessRequest,
  DepartmentStaffMember,
  DepartmentUnitSummary,
} from '@/types/sub-admin';
import {
  useDepartmentAccessRequests,
  useDepartmentAdminOverview,
  useDepartmentAdminStaff,
  useDepartmentAdminUnits,
  useReviewDepartmentAccessRequest,
  useUpdateDepartmentStaffStatus,
} from '../sub-admin/api/hooks';
import { activeAssignmentsForRole, formatSubAdminDateTime } from '../sub-admin/constants';
import {
  SubAdminFilterBar,
  SubAdminKpiGrid,
  SubAdminShell,
  type SubAdminKpiItem,
  type SubAdminNavItem,
} from './sub-admin-shell';

type DepartmentTabId = 'overview' | 'staff' | 'requests';

const ROLE_FILTER_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All operational roles' },
  ...ASSIGNABLE_ADMIN_ROLES.map((role) => ({ value: role.code, label: role.label })),
];

const STAFF_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All assignment statuses' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
];

const REQUEST_STATUS_OPTIONS: DropdownOption[] = [
  { value: '', label: 'All request statuses' },
  { value: 'pending', label: 'Pending review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

function statusBadgeVariant(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status.toLowerCase()) {
    case 'active':
    case 'approved':
      return 'success';
    case 'pending':
      return 'warning';
    case 'suspended':
    case 'rejected':
    case 'revoked':
      return 'danger';
    default:
      return 'neutral';
  }
}

export type DepartmentAdminPortalProps = {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: 'department_admin';
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
};

export function DepartmentAdminPortal(props: DepartmentAdminPortalProps) {
  return (
    <EnsureQueryProvider>
      <DepartmentAdminPortalContent {...props} />
    </EnsureQueryProvider>
  );
}

function DepartmentAdminPortalContent({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onLogout,
}: DepartmentAdminPortalProps) {
  const [activeTab, setActiveTab] = useState<DepartmentTabId>('overview');
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Staff filters
  const [staffPage, setStaffPage] = useState(1);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffUnitId, setStaffUnitId] = useState('');
  const [staffRole, setStaffRole] = useState('');
  const [staffStatus, setStaffStatus] = useState('');

  // Requests filters
  const [requestsPage, setRequestsPage] = useState(1);
  const [requestsSearch, setRequestsSearch] = useState('');
  const [requestsStatus, setRequestsStatus] = useState('');

  // Modals
  const [staffActionModal, setStaffActionModal] = useState<{
    member: DepartmentStaffMember;
    action: 'suspend' | 'restore';
  } | null>(null);
  const [staffActionNote, setStaffActionNote] = useState('');

  const [reviewTarget, setReviewTarget] = useState<DepartmentAccessRequest | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'approve' | 'reject'>('approve');
  const [reviewUnitId, setReviewUnitId] = useState('');
  const [reviewPermissions, setReviewPermissions] = useState<string[]>(['records.read']);
  const [rejectionReason, setRejectionReason] = useState('');

  const overviewQuery = useDepartmentAdminOverview();
  const unitsQuery = useDepartmentAdminUnits();
  const staffQuery = useDepartmentAdminStaff({
    page: staffPage,
    limit: 20,
    q: staffSearch || undefined,
    unitId: staffUnitId || undefined,
    role: staffRole || undefined,
    status: staffStatus || undefined,
  });
  const requestsQuery = useDepartmentAccessRequests({
    page: requestsPage,
    limit: 20,
    q: requestsSearch || undefined,
    status: requestsStatus || undefined,
  });

  const staffStatusMutation = useUpdateDepartmentStaffStatus();
  const reviewRequestMutation = useReviewDepartmentAccessRequest();

  const canManageStaff = user.permissions.includes('users.unit.manage');
  const canReviewRequests = user.permissions.includes('requests.review');
  const assignments = useMemo(
    () => activeAssignmentsForRole('department_admin', user.assignments),
    [user.assignments],
  );

  useEffect(() => {
    const syncHash = () => {
      const hash = window.location.hash.replace(/^#department_admin-/, '');
      if (hash === 'overview' || hash === 'staff' || hash === 'requests') {
        setActiveTab(hash);
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  function handleTabChange(next: DepartmentTabId) {
    setActiveTab(next);
    setNotice(null);
    setActionError(null);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#department_admin-${next}`);
    }
  }

  const stats = overviewQuery.data?.data;
  const units = useMemo(() => unitsQuery.data?.data ?? [], [unitsQuery.data]);
  const staffRows = staffQuery.data?.data ?? [];
  const requestRows = requestsQuery.data?.data ?? [];

  const unitDropdownOptions: DropdownOption[] = useMemo(
    () => [
      { value: '', label: 'All scoped units' },
      ...units.map((unit) => ({
        value: unit.id,
        label: `${unit.name} (${unit.unitType})`,
      })),
    ],
    [units],
  );

  const navItems: SubAdminNavItem<DepartmentTabId>[] = [
    {
      id: 'overview',
      label: 'Sector & Unit Overview',
      icon: LayoutDashboard,
    },
    {
      id: 'staff',
      label: 'Unit Staff Oversight',
      icon: Users,
    },
    {
      id: 'requests',
      label: 'Institutional Requests',
      icon: ClipboardList,
      badgeCount: stats?.pendingRequests ?? 0,
    },
  ];

  const kpiItems: SubAdminKpiItem[] = [
    {
      id: 'active-units',
      label: 'Scoped Active Units',
      value: stats?.activeUnits ?? 0,
      meta: 'Units under your leadership scope',
      icon: Building2,
    },
    {
      id: 'total-staff',
      label: 'Scoped Unit Staff',
      value: stats?.totalStaff ?? 0,
      meta: `${stats?.activeStaff ?? 0} active · ${stats?.suspendedStaff ?? 0} suspended`,
      icon: Users,
      tone: 'success',
    },
    {
      id: 'pending-requests',
      label: 'Pending Institutional Requests',
      value: stats?.pendingRequests ?? 0,
      meta: 'Awaiting unit/sector decision',
      icon: ClipboardList,
      tone: (stats?.pendingRequests ?? 0) > 0 ? 'warning' : 'default',
    },
    {
      id: 'reviewed-30d',
      label: 'Reviewed (Last 30 Days)',
      value: stats?.reviewedRequests30d ?? 0,
      meta: 'Completed institutional approvals/rejections',
      icon: UserCheck,
    },
  ];

  const unitColumns: DataTableColumnDef<DepartmentUnitSummary>[] = [
    {
      accessorKey: 'name',
      header: 'Institutional Unit',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#093B18]">{row.original.name}</p>
          <p className="text-xs text-[#556358]">
            <code>{row.original.code}</code> · {row.original.unitType}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'sectorName',
      header: 'Sector',
    },
    {
      accessorKey: 'staffCount',
      header: 'Active Staff',
      cell: ({ row }) => <span className="font-semibold">{row.original.staffCount}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={statusBadgeVariant(row.original.status)}>{row.original.status}</Badge>
      ),
    },
  ];

  const staffColumns: DataTableColumnDef<DepartmentStaffMember>[] = [
    {
      accessorKey: 'name',
      header: 'Staff Member',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#093B18]">{row.original.name}</p>
          <p className="text-xs text-[#556358]">{row.original.email || row.original.mobile}</p>
        </div>
      ),
    },
    {
      accessorKey: 'roleCode',
      header: 'Assigned Role',
      cell: ({ row }) => (
        <Badge>{ADMIN_ROLE_LABELS[row.original.roleCode] ?? row.original.roleCode}</Badge>
      ),
    },
    {
      id: 'scope',
      header: 'Sector / Unit',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-[#1d2b21]">
            {row.original.unitName || row.original.sectorName}
          </p>
          <p className="text-xs text-[#556358]">
            {row.original.scopeLevel === 'unit'
              ? `${row.original.sectorName} · Unit`
              : 'Sector-wide'}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'assignmentStatus',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={statusBadgeVariant(row.original.assignmentStatus)}>
          {row.original.assignmentStatus}
        </Badge>
      ),
    },
    {
      accessorKey: 'assignedAt',
      header: 'Assigned On',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-[#556358]">
          {formatSubAdminDateTime(row.original.assignedAt)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Oversight',
      enableSorting: false,
      cell: ({ row }) => {
        const isSelf = row.original.userId === user.id;
        if (!canManageStaff || isSelf) {
          return (
            <span className="text-xs text-[#6b776e]">
              {isSelf ? 'Your assignment' : 'View only'}
            </span>
          );
        }
        const isSuspended = row.original.assignmentStatus === 'suspended';
        return (
          <Button
            variant={isSuspended ? 'outline' : 'danger'}
            size="sm"
            onClick={() => {
              setActionError(null);
              setStaffActionNote('');
              setStaffActionModal({
                member: row.original,
                action: isSuspended ? 'restore' : 'suspend',
              });
            }}
          >
            {isSuspended ? 'Restore' : 'Suspend'}
          </Button>
        );
      },
    },
  ];

  const requestColumns: DataTableColumnDef<DepartmentAccessRequest>[] = [
    {
      accessorKey: 'requesterName',
      header: 'Requester',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-[#093B18]">{row.original.requesterName}</p>
          <p className="text-xs text-[#556358]">{row.original.requesterEmail}</p>
        </div>
      ),
    },
    {
      accessorKey: 'requestedRoleCode',
      header: 'Requested Role',
      cell: ({ row }) => (
        <Badge>
          {ADMIN_ROLE_LABELS[row.original.requestedRoleCode] ?? row.original.requestedRoleCode}
        </Badge>
      ),
    },
    {
      id: 'unit',
      header: 'Requested Unit / Sector',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-[#1d2b21]">
            {row.original.requestedUnitName || row.original.requestedSectorName}
          </p>
          <p className="text-xs text-[#556358]">{row.original.requestedSectorName}</p>
        </div>
      ),
    },
    {
      accessorKey: 'justification',
      header: 'Justification',
      cell: ({ row }) => (
        <p className="max-w-xs truncate text-xs text-[#364538]" title={row.original.justification}>
          {row.original.justification || '—'}
        </p>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={statusBadgeVariant(row.original.status)}>{row.original.status}</Badge>
      ),
    },
    {
      accessorKey: 'createdAt',
      header: 'Submitted',
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-xs text-[#556358]">
          {formatSubAdminDateTime(row.original.createdAt)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Decision',
      enableSorting: false,
      cell: ({ row }) => {
        if (
          row.original.status !== 'pending' ||
          !canReviewRequests ||
          row.original.userId === user.id
        ) {
          return (
            <span className="text-xs text-[#6b776e]">
              {row.original.reviewedByName ? `By ${row.original.reviewedByName}` : '—'}
            </span>
          );
        }
        return (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setActionError(null);
              setReviewTarget(row.original);
              setReviewDecision('approve');
              setReviewUnitId(row.original.requestedUnitId ?? units[0]?.id ?? '');
              setReviewPermissions(['records.read', 'reports.read']);
              setRejectionReason('');
            }}
          >
            Review
          </Button>
        );
      },
    },
  ];

  async function handleConfirmStaffStatus() {
    if (!staffActionModal) return;
    setActionError(null);
    setNotice(null);
    try {
      await staffStatusMutation.mutateAsync({
        assignmentId: staffActionModal.member.assignmentId,
        payload: {
          action: staffActionModal.action,
          note: staffActionNote.trim() || undefined,
        },
      });
      setNotice(
        staffActionModal.action === 'suspend'
          ? `Suspended operational assignment for ${staffActionModal.member.name}.`
          : `Restored operational assignment for ${staffActionModal.member.name}.`,
      );
      setStaffActionModal(null);
    } catch (problem) {
      setActionError(getErrorMessage(problem, 'Unable to update staff assignment status.'));
    }
  }

  async function handleConfirmRequestReview() {
    if (!reviewTarget) return;
    if (reviewDecision === 'reject' && rejectionReason.trim().length < 3) {
      setActionError('Provide a rejection reason of at least 3 characters.');
      return;
    }
    setActionError(null);
    setNotice(null);
    try {
      await reviewRequestMutation.mutateAsync({
        requestId: reviewTarget.id,
        payload: {
          decision: reviewDecision,
          assignedUnitId: reviewDecision === 'approve' ? reviewUnitId || undefined : undefined,
          permissions: reviewDecision === 'approve' ? reviewPermissions : undefined,
          rejectionReason: reviewDecision === 'reject' ? rejectionReason.trim() : undefined,
        },
      });
      setNotice(
        reviewDecision === 'approve'
          ? `Approved institutional access request for ${reviewTarget.requesterName}.`
          : `Rejected institutional access request for ${reviewTarget.requesterName}.`,
      );
      setReviewTarget(null);
    } catch (problem) {
      setActionError(getErrorMessage(problem, 'Unable to submit request review decision.'));
    }
  }

  function togglePermission(code: string) {
    setReviewPermissions((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  }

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
            eyebrow="Department & Regional Unit Leadership"
            title="Department Admin Overview"
            description="Operational oversight of your assigned sector or regional units, active staff roster, and pending institutional access requests."
            actions={
              <RefreshButton
                isRefreshing={overviewQuery.isFetching || unitsQuery.isFetching}
                onClick={() => {
                  void overviewQuery.refetch();
                  void unitsQuery.refetch();
                }}
              />
            }
          />

          {overviewQuery.error ? (
            <div className="mb-5">
              <Alert variant="error">
                {getErrorMessage(
                  overviewQuery.error,
                  'Could not load Department Admin overview metrics.',
                )}
              </Alert>
            </div>
          ) : null}

          <SubAdminKpiGrid items={kpiItems} isLoading={overviewQuery.isPending} />

          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Scoped Institutional Units</CardTitle>
                  <CardDescription>
                    Units currently under your active sector or regional unit assignment.
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => handleTabChange('staff')}>
                  Manage Unit Staff
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <DataTable
                  columns={unitColumns}
                  data={units}
                  isLoading={unitsQuery.isPending}
                  error={
                    unitsQuery.error
                      ? getErrorMessage(unitsQuery.error, 'Could not load scoped units.')
                      : null
                  }
                  emptyTitle="No institutional units assigned yet"
                  emptyDescription="Units created within your sector by a Super Admin will appear here."
                  className="rounded-none border-0"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Active Leadership Authority</CardTitle>
                <CardDescription>
                  Least-privilege scope verified from your active administrative assignments.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {assignments.length === 0 ? (
                  <p className="text-xs text-[#556358]">
                    No active sector or unit assignment metadata is attached to this profile yet.
                  </p>
                ) : (
                  assignments.map((asg) => (
                    <div
                      key={asg.id}
                      className="border-[#093B18]/12 rounded-lg border bg-[#fbfaf4] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-[#093B18]">
                          {asg.unitName || asg.sectorName || 'Assigned Sector'}
                        </strong>
                        <Badge>{asg.scopeLevel}</Badge>
                      </div>
                      {asg.sectorName && asg.unitName ? (
                        <p className="mt-1 text-[#556358]">{asg.sectorName}</p>
                      ) : null}
                      <div className="mt-2 flex flex-wrap gap-1">
                        {user.permissions.slice(0, 6).map((perm) => (
                          <Badge key={perm} variant="neutral">
                            {perm}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === 'staff' ? (
        <div>
          <PageHeader
            eyebrow="Unit Staff Directory"
            title="Unit Staff Oversight"
            description="Inspect operational officers assigned to your sector or unit, filter by role or unit, and suspend or restore operational assignments when authorized."
            actions={
              <RefreshButton
                isRefreshing={staffQuery.isFetching}
                onClick={() => void staffQuery.refetch()}
              />
            }
          />

          <DataTable
            columns={staffColumns}
            data={staffRows}
            isLoading={staffQuery.isPending}
            error={
              staffQuery.error
                ? getErrorMessage(staffQuery.error, 'Could not load unit staff directory.')
                : null
            }
            pageMeta={staffQuery.data?.meta}
            onPageChange={setStaffPage}
            emptyTitle="No unit staff found"
            emptyDescription="No staff assignments match your current unit, role, or status filters."
            toolbar={
              <SubAdminFilterBar
                searchValue={staffSearch}
                onSearchChange={(val) => {
                  setStaffSearch(val);
                  setStaffPage(1);
                }}
                searchPlaceholder="Search staff by name, email, or unit…"
                searchAriaLabel="Search unit staff"
                hasActiveFilters={Boolean(staffSearch || staffUnitId || staffRole || staffStatus)}
                onReset={() => {
                  setStaffSearch('');
                  setStaffUnitId('');
                  setStaffRole('');
                  setStaffStatus('');
                  setStaffPage(1);
                }}
                filters={
                  <>
                    <Dropdown
                      aria-label="Filter by institutional unit"
                      value={staffUnitId}
                      options={unitDropdownOptions}
                      onChange={(val) => {
                        setStaffUnitId(val);
                        setStaffPage(1);
                      }}
                    />
                    <Dropdown
                      aria-label="Filter by operational role"
                      value={staffRole}
                      options={ROLE_FILTER_OPTIONS}
                      onChange={(val) => {
                        setStaffRole(val);
                        setStaffPage(1);
                      }}
                    />
                    <Dropdown
                      aria-label="Filter by assignment status"
                      value={staffStatus}
                      options={STAFF_STATUS_OPTIONS}
                      onChange={(val) => {
                        setStaffStatus(val);
                        setStaffPage(1);
                      }}
                    />
                  </>
                }
                summary={
                  <span>
                    {staffQuery.data?.meta?.totalItems ?? staffRows.length} staff member(s)
                  </span>
                }
              />
            }
          />
        </div>
      ) : null}

      {activeTab === 'requests' ? (
        <div>
          <PageHeader
            eyebrow="Institutional Governance"
            title="Pending Institutional Requests"
            description="Review and approve or reject staff onboarding and institutional access requests scoped to your sector or unit."
            actions={
              <RefreshButton
                isRefreshing={requestsQuery.isFetching}
                onClick={() => void requestsQuery.refetch()}
              />
            }
          />

          <DataTable
            columns={requestColumns}
            data={requestRows}
            isLoading={requestsQuery.isPending}
            error={
              requestsQuery.error
                ? getErrorMessage(
                    requestsQuery.error,
                    'Could not load institutional access requests.',
                  )
                : null
            }
            pageMeta={requestsQuery.data?.meta}
            onPageChange={setRequestsPage}
            emptyTitle="No institutional requests found"
            emptyDescription="Incoming access requests for your sector or unit will appear here."
            toolbar={
              <SubAdminFilterBar
                searchValue={requestsSearch}
                onSearchChange={(val) => {
                  setRequestsSearch(val);
                  setRequestsPage(1);
                }}
                searchPlaceholder="Search requester name, email, or role…"
                searchAriaLabel="Search institutional requests"
                hasActiveFilters={Boolean(requestsSearch || requestsStatus)}
                onReset={() => {
                  setRequestsSearch('');
                  setRequestsStatus('');
                  setRequestsPage(1);
                }}
                filters={
                  <Dropdown
                    aria-label="Filter by request status"
                    value={requestsStatus}
                    options={REQUEST_STATUS_OPTIONS}
                    onChange={(val) => {
                      setRequestsStatus(val);
                      setRequestsPage(1);
                    }}
                  />
                }
                summary={
                  <span>
                    {requestsQuery.data?.meta?.totalItems ?? requestRows.length} request(s)
                  </span>
                }
              />
            }
          />
        </div>
      ) : null}

      {/* Suspend / Restore Staff Assignment Modal */}
      <Dialog
        open={Boolean(staffActionModal)}
        onOpenChange={(open) => {
          if (!open) setStaffActionModal(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-[#093B18]" aria-hidden="true" />
              {staffActionModal?.action === 'suspend'
                ? 'Suspend Staff Operational Assignment'
                : 'Restore Staff Operational Assignment'}
            </DialogTitle>
            <DialogDescription>
              {staffActionModal
                ? `${staffActionModal.member.name} (${ADMIN_ROLE_LABELS[staffActionModal.member.roleCode] ?? staffActionModal.member.roleCode})`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <label htmlFor="dept-staff-note" className="block text-xs font-semibold text-[#093B18]">
              Operational Audit Note (optional)
            </label>
            <Input
              id="dept-staff-note"
              value={staffActionNote}
              onChange={(event) => setStaffActionNote(event.target.value)}
              placeholder="Record reason for governance audit trail…"
              maxLength={500}
            />
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setStaffActionModal(null)}
              disabled={staffStatusMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant={staffActionModal?.action === 'suspend' ? 'danger' : 'primary'}
              onClick={() => void handleConfirmStaffStatus()}
              disabled={staffStatusMutation.isPending}
            >
              {staffStatusMutation.isPending
                ? 'Saving…'
                : staffActionModal?.action === 'suspend'
                  ? 'Confirm Suspension'
                  : 'Confirm Restore'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Review Institutional Access Request Modal */}
      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => {
          if (!open) setReviewTarget(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Review Institutional Access Request</DialogTitle>
            <DialogDescription>
              {reviewTarget
                ? `${reviewTarget.requesterName} (${reviewTarget.requesterEmail}) requesting ${ADMIN_ROLE_LABELS[reviewTarget.requestedRoleCode] ?? reviewTarget.requestedRoleCode}`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {reviewTarget ? (
            <div className="space-y-4">
              {reviewTarget.justification ? (
                <div className="border-[#093B18]/12 rounded-lg border bg-[#f4f7f1] p-3 text-xs text-[#1d2b21]">
                  <p className="font-semibold text-[#093B18]">Requester Justification</p>
                  <p className="mt-1">{reviewTarget.justification}</p>
                </div>
              ) : null}

              <div className="flex gap-2">
                <Button
                  variant={reviewDecision === 'approve' ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => setReviewDecision('approve')}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Approve Request
                </Button>
                <Button
                  variant={reviewDecision === 'reject' ? 'danger' : 'outline'}
                  size="sm"
                  onClick={() => setReviewDecision('reject')}
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Reject Request
                </Button>
              </div>

              {reviewDecision === 'approve' ? (
                <div className="space-y-3">
                  <div>
                    <span className="mb-1 block text-xs font-semibold text-[#093B18]">
                      Assign Institutional Unit
                    </span>
                    <Dropdown
                      aria-label="Assign institutional unit"
                      value={reviewUnitId}
                      options={[
                        { value: '', label: 'Sector-wide (if permitted by your scope)' },
                        ...units.map((u) => ({ value: u.id, label: `${u.name} (${u.unitType})` })),
                      ]}
                      className="w-full"
                      onChange={setReviewUnitId}
                    />
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-[#093B18]">
                      Granted Operational Permissions
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {ASSIGNABLE_PERMISSIONS.map((perm) => {
                        const checked = reviewPermissions.includes(perm.code);
                        return (
                          <Button
                            key={perm.code}
                            variant={checked ? 'secondary' : 'outline'}
                            size="sm"
                            onClick={() => togglePermission(perm.code)}
                          >
                            {perm.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label
                    htmlFor="dept-reject-reason"
                    className="block text-xs font-semibold text-[#093B18]"
                  >
                    Rejection Reason (required)
                  </label>
                  <Input
                    id="dept-reject-reason"
                    value={rejectionReason}
                    onChange={(event) => setRejectionReason(event.target.value)}
                    placeholder="Explain why this institutional request was declined…"
                    maxLength={500}
                  />
                </div>
              )}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setReviewTarget(null)}
              disabled={reviewRequestMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant={reviewDecision === 'reject' ? 'danger' : 'primary'}
              onClick={() => void handleConfirmRequestReview()}
              disabled={reviewRequestMutation.isPending}
            >
              {reviewRequestMutation.isPending
                ? 'Submitting…'
                : reviewDecision === 'approve'
                  ? 'Confirm Approval'
                  : 'Confirm Rejection'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SubAdminShell>
  );
}
