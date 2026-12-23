import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageHeader, RefreshButton } from '@/components/ui';
import { AuditorPortal } from '@/features/governance/components/auditor-portal';
import { ConsumerAffairsPortal } from '@/features/governance/components/consumer-affairs-portal';
import { DepartmentAdminPortal } from '@/features/governance/components/department-admin-portal';
import {
  SUB_ADMIN_ROLE_CODES,
  SUB_ADMIN_ROLE_META,
  formatAssignmentScopeBadge,
  isSubAdminRole,
  sanitizeCsvCell,
} from '@/features/governance/sub-admin/constants';
import type { UserProfile } from '@/types/auth';

const subAdminApiMocks = vi.hoisted(() => ({
  getDepartmentAdminOverview: vi.fn(),
  listDepartmentAdminUnits: vi.fn(),
  listDepartmentAdminStaff: vi.fn(),
  updateDepartmentStaffStatus: vi.fn(),
  listDepartmentAccessRequests: vi.fn(),
  reviewDepartmentAccessRequest: vi.fn(),

  getConsumerAffairsOverview: vi.fn(),
  listRegulatedPriceRecords: vi.fn(),
  createRegulatedPriceRecord: vi.fn(),
  updateRegulatedPriceRecord: vi.fn(),
  listDemandThresholds: vi.fn(),
  createDemandThreshold: vi.fn(),
  listGovernanceDisputes: vi.fn(),
  resolveGovernanceDispute: vi.fn(),

  getAuditorOverview: vi.fn(),
  listAuditorAuditLogs: vi.fn(),
  listAuditorTransactions: vi.fn(),
  listAuditorComplianceReports: vi.fn(),
  listAuditorAnomalies: vi.fn(),
}));

vi.mock('@/features/governance/sub-admin/services/sub-admin-api', () => subAdminApiMocks);

const defaultPageMeta = {
  page: 1,
  limit: 20,
  totalItems: 1,
  totalPages: 1,
  hasNext: false,
  hasPrev: false,
};

beforeEach(() => {
  vi.resetAllMocks();
  window.location.hash = '';

  subAdminApiMocks.getDepartmentAdminOverview.mockResolvedValue({
    data: {
      activeUnits: 2,
      totalStaff: 8,
      activeStaff: 7,
      suspendedStaff: 1,
      pendingRequests: 1,
      reviewedRequests30d: 5,
    },
  });
  subAdminApiMocks.listDepartmentAdminUnits.mockResolvedValue({
    data: [
      {
        id: 'unit-1',
        sectorId: 'sec-1',
        sectorCode: 'agriculture',
        sectorName: 'Agriculture & Crop Management',
        unitType: 'Regional Office',
        code: 'kandy-ro',
        name: 'Kandy Regional Office',
        status: 'active',
        staffCount: 4,
      },
    ],
  });
  subAdminApiMocks.listDepartmentAdminStaff.mockResolvedValue({
    data: [
      {
        assignmentId: 'asg-101',
        userId: 'staff-101',
        name: 'Nimal Perera',
        email: 'nimal@agri.gov.lk',
        mobile: '+94771234567',
        roleCode: 'agriculture_officer',
        sectorName: 'Agriculture & Crop Management',
        unitId: 'unit-1',
        unitName: 'Kandy Regional Office',
        unitType: 'Regional Office',
        scopeLevel: 'unit',
        permissions: ['records.read'],
        accountStatus: 'active',
        assignmentStatus: 'active',
        assignedAt: '2026-12-20T10:00:00Z',
      },
    ],
    meta: defaultPageMeta,
  });
  subAdminApiMocks.updateDepartmentStaffStatus.mockResolvedValue({ data: { ok: true } });
  subAdminApiMocks.listDepartmentAccessRequests.mockResolvedValue({
    data: [
      {
        id: 'req-201',
        userId: 'applicant-201',
        requesterName: 'Dilani Jayasinghe',
        requesterEmail: 'dilani@agri.gov.lk',
        requesterMobile: '+94779876543',
        requestedSectorId: 'sec-1',
        requestedSectorName: 'Agriculture & Crop Management',
        requestedUnitId: 'unit-1',
        requestedUnitName: 'Kandy Regional Office',
        requestedRoleCode: 'agriculture_officer',
        justification: 'Assigned to Kandy agronomy field inspection unit.',
        status: 'pending',
        assignedPermissions: [],
        createdAt: '2026-12-21T08:30:00Z',
      },
    ],
    meta: defaultPageMeta,
  });
  subAdminApiMocks.reviewDepartmentAccessRequest.mockResolvedValue({ data: { ok: true } });

  subAdminApiMocks.getConsumerAffairsOverview.mockResolvedValue({
    data: {
      openDisputes: 2,
      underReviewDisputes: 1,
      resolvedDisputes: 9,
      activeDemandThresholds: 4,
      monitoredPriceRecords: 6,
      activePriceOverrides: 1,
    },
  });
  subAdminApiMocks.listRegulatedPriceRecords.mockResolvedValue({
    data: [
      {
        id: 'pr-1',
        cropType: 'Red Onion',
        region: 'Dambulla',
        fairPrice: 340,
        effectiveFrom: '2026-12-22T06:00:00Z',
        isOverridden: true,
        overridePrice: 300,
        overrideReason: 'Gazette ceiling',
      },
    ],
    meta: defaultPageMeta,
  });
  subAdminApiMocks.createRegulatedPriceRecord.mockResolvedValue({
    data: {
      id: 'pr-2',
      cropType: 'Tomato',
      region: 'Colombo',
      fairPrice: 240,
      effectiveFrom: '2026-12-23T06:00:00Z',
      isOverridden: false,
    },
  });
  subAdminApiMocks.listDemandThresholds.mockResolvedValue({
    data: [
      {
        id: 'dt-1',
        cropType: 'Nadu Rice',
        region: 'Polonnaruwa',
        thresholdQty: 25000,
        effectiveFrom: '2026-12-18T00:00:00Z',
        setBy: 'ca-1',
        setByName: 'Mala Fernando',
      },
    ],
    meta: defaultPageMeta,
  });
  subAdminApiMocks.listGovernanceDisputes.mockResolvedValue({
    data: [
      {
        id: 'disp-1',
        raisedBy: 'buyer-1',
        raisedByName: 'Colombo Fresh Mart',
        subjectRef: 'order:8821',
        raisedDate: '2026-12-22T12:00:00Z',
        resolutionStatus: 'open',
        disputeType: 'quality',
        description: 'Delivered crate moisture exceeded grade-A threshold.',
        evidenceCount: 2,
      },
    ],
    meta: defaultPageMeta,
  });
  subAdminApiMocks.resolveGovernanceDispute.mockResolvedValue({
    data: {
      id: 'disp-1',
      raisedBy: 'buyer-1',
      subjectRef: 'order:8821',
      raisedDate: '2026-12-22T12:00:00Z',
      resolutionStatus: 'resolved',
      disputeType: 'quality',
      description: 'Delivered crate moisture exceeded grade-A threshold.',
      evidenceCount: 2,
    },
  });

  subAdminApiMocks.getAuditorOverview.mockResolvedValue({
    data: {
      totalAuditEvents: 128,
      auditEvents24h: 14,
      openAnomalies: 1,
      publishedReports: 3,
      openDisputes: 2,
      totalTransactions: 64,
      settledVolumeLkr: 940000,
      heldEscrowCount: 4,
      pendingRefundCount: 1,
    },
  });
  subAdminApiMocks.listAuditorAuditLogs.mockResolvedValue({
    data: [
      {
        id: 'audit-1',
        actorName: 'Mala Fernando',
        actorEmail: 'mala@caa.gov.lk',
        actionType: 'market.price_overridden',
        entityReference: 'price_record:pr-1',
        actionTime: '2026-12-22T09:15:00Z',
        newValue: { cropType: 'Red Onion', overridePrice: 300 },
      },
    ],
    meta: defaultPageMeta,
  });
  subAdminApiMocks.listAuditorTransactions.mockResolvedValue({
    data: [
      {
        id: 'tx-9001',
        payerId: 'buyer-1',
        payerName: 'Colombo Fresh Mart',
        payeeId: 'seller-1',
        payeeName: 'Dambulla Co-op',
        amount: 48000,
        currency: 'LKR',
        status: 'settled',
        paymentMethod: 'bank_transfer',
        referenceType: 'harvest_order',
        referenceId: 'ord-8821',
        escrowStatus: 'released',
        settlementStatus: 'settled',
        receiptNumber: 'RCP-9001',
        timestamp: '2026-12-22T11:00:00Z',
      },
    ],
    meta: defaultPageMeta,
  });
  subAdminApiMocks.listAuditorComplianceReports.mockResolvedValue({
    data: [
      {
        id: 'rep-1',
        reportType: 'Q4 Market Fairness Assurance',
        subjectRef: 'sector:consumer_affairs',
        period: '[2026-10-01,2026-12-31)',
        generatedDate: '2026-12-22T16:00:00Z',
        findings: { compliantListingsPct: 98.4 },
        reportStatus: 'published',
      },
    ],
    meta: defaultPageMeta,
  });
  subAdminApiMocks.listAuditorAnomalies.mockResolvedValue({
    data: [
      {
        id: 'anom-1',
        anomalyType: 'price_variance_spike',
        subjectRef: 'crop:red_onion',
        severity: 'high',
        detectedDate: '2026-12-22T14:00:00Z',
        resolutionStatus: 'open',
      },
    ],
    meta: defaultPageMeta,
  });
});

describe('Sub-Admin canonical roles, shared UI exports, and CSV neutralization', () => {
  it('defines all 7 canonical sub-admin roles and marks only auditor as read-only', () => {
    expect(SUB_ADMIN_ROLE_CODES).toEqual([
      'department_admin',
      'agriculture_officer',
      'land_registry_officer',
      'environmental_officer',
      'consumer_affairs_officer',
      'bank_officer',
      'auditor',
    ]);
    for (const code of SUB_ADMIN_ROLE_CODES) {
      expect(isSubAdminRole(code)).toBe(true);
      expect(SUB_ADMIN_ROLE_META[code].label.length).toBeGreaterThan(3);
    }
    expect(SUB_ADMIN_ROLE_META.auditor.readOnly).toBe(true);
    expect(SUB_ADMIN_ROLE_META.department_admin.readOnly).toBeUndefined();
    expect(isSubAdminRole('farmer')).toBe(false);
  });

  it('neutralizes formula-injection prefixes in CSV exports', () => {
    expect(sanitizeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(sanitizeCsvCell('-10+20')).toBe("'-10+20");
    expect(sanitizeCsvCell('@malicious')).toBe("'@malicious");
    expect(sanitizeCsvCell('Safe, "Quoted"')).toBe('"Safe, ""Quoted"""');
  });

  it('renders PageHeader and RefreshButton from @/components/ui', async () => {
    const onRefresh = vi.fn();
    const user = userEvent.setup();
    render(
      <PageHeader
        eyebrow="Governance"
        title="Portal Heading"
        description="Portal subtitle"
        actions={<RefreshButton onClick={onRefresh} />}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Portal Heading' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Refresh/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('formats unit and sector assignment scope badges accurately', () => {
    expect(
      formatAssignmentScopeBadge('department_admin', [
        {
          id: 'a1',
          roleCode: 'department_admin',
          sectorName: 'Agriculture',
          unitName: 'Kandy Regional Office',
          scopeLevel: 'unit',
          permissions: ['records.read'],
          status: 'active',
        },
      ]),
    ).toBe('Kandy Regional Office · Unit Scope');
  });
});

describe('DepartmentAdminPortal', () => {
  const deptUser: UserProfile = {
    id: 'dept-1',
    name: 'Ruwan Wijesinghe',
    email: 'ruwan@agri.gov.lk',
    mobile: '+94771112233',
    status: 'active',
    roles: ['department_admin', 'auditor'],
    permissions: ['records.read', 'users.unit.manage', 'requests.review'],
    assignments: [
      {
        id: 'asg-dept',
        roleCode: 'department_admin',
        sectorCode: 'agriculture',
        sectorName: 'Agriculture & Crop Management',
        unitId: 'unit-1',
        unitName: 'Kandy Regional Office',
        scopeLevel: 'unit',
        permissions: ['records.read', 'users.unit.manage', 'requests.review'],
        status: 'active',
      },
    ],
  };

  it('renders scoped KPIs, switches to Unit Staff Oversight, and suspends a staff assignment', async () => {
    const user = userEvent.setup();
    render(
      <DepartmentAdminPortal
        user={deptUser}
        roles={['department_admin', 'auditor']}
        activeRole="department_admin"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    expect(await screen.findByText('Kandy Regional Office · Unit Scope')).toBeInTheDocument();
    expect(await screen.findByText('7 active · 1 suspended')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Unit Staff Oversight/i }));
    expect(await screen.findByText('Nimal Perera')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Suspend' }));
    expect(
      await screen.findByRole('heading', { name: /Suspend Staff Operational Assignment/i }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Operational Audit Note/i),
      'Temporary reassignment pending audit',
    );
    await user.click(screen.getByRole('button', { name: 'Confirm Suspension' }));

    await waitFor(() =>
      expect(subAdminApiMocks.updateDepartmentStaffStatus).toHaveBeenCalledWith('asg-101', {
        action: 'suspend',
        note: 'Temporary reassignment pending audit',
      }),
    );
  });

  it('reviews and approves a pending institutional access request', async () => {
    const user = userEvent.setup();
    render(
      <DepartmentAdminPortal
        user={deptUser}
        roles={['department_admin']}
        activeRole="department_admin"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Institutional Requests/i }));
    expect(await screen.findByText('Dilani Jayasinghe')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Review' }));
    expect(
      await screen.findByRole('heading', { name: 'Review Institutional Access Request' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm Approval' }));
    await waitFor(() =>
      expect(subAdminApiMocks.reviewDepartmentAccessRequest).toHaveBeenCalledWith(
        'req-201',
        expect.objectContaining({ decision: 'approve' }),
      ),
    );
  });
});

describe('ConsumerAffairsPortal', () => {
  const caUser: UserProfile = {
    id: 'ca-1',
    name: 'Mala Fernando',
    email: 'mala@caa.gov.lk',
    mobile: '+94772223344',
    status: 'active',
    roles: ['consumer_affairs_officer'],
    permissions: ['records.read', 'records.update', 'requests.review', 'reports.read'],
  };

  it('displays regulated prices, demand thresholds, and adjudicates an order dispute', async () => {
    const user = userEvent.setup();
    render(
      <ConsumerAffairsPortal
        user={caUser}
        roles={['consumer_affairs_officer']}
        activeRole="consumer_affairs_officer"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    expect(await screen.findByText('order:8821')).toBeInTheDocument();

    // Inspect Prices & Thresholds tab
    await user.click(screen.getByRole('button', { name: /Prices & Thresholds/i }));
    expect(await screen.findByText('Red Onion')).toBeInTheDocument();
    expect(await screen.findByText('Nadu Rice')).toBeInTheDocument();

    // Switch to Order Dispute Queue and adjudicate
    await user.click(screen.getByRole('button', { name: /Order Dispute Queue/i }));
    await user.click(await screen.findByRole('button', { name: 'Adjudicate' }));
    expect(
      await screen.findByRole('heading', { name: /Adjudicate Buyer \/ Seller Order Dispute/i }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Adjudication Note/i),
      'Confirmed moisture inspection report and authorized adjustment.',
    );
    await user.click(screen.getByRole('button', { name: 'Record Decision' }));

    await waitFor(() =>
      expect(subAdminApiMocks.resolveGovernanceDispute).toHaveBeenCalledWith('disp-1', {
        resolutionStatus: 'under_review',
        resolutionNote: 'Confirmed moisture inspection report and authorized adjustment.',
      }),
    );
  });
});

describe('AuditorPortal (strictly read-only)', () => {
  const auditorUser: UserProfile = {
    id: 'aud-1',
    name: 'Shanika De Silva',
    email: 'shanika@audit.gov.lk',
    mobile: '+94773334455',
    status: 'active',
    roles: ['auditor'],
    permissions: ['records.read', 'reports.read', 'audit.logs.read'],
  };

  it('enforces read-only assurance banner across audit logs, transaction ledger, and compliance reports', async () => {
    const user = userEvent.setup();
    render(
      <AuditorPortal
        user={auditorUser}
        roles={['auditor']}
        activeRole="auditor"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    expect(await screen.findByText(/Auditor Assurance Mode/i)).toBeInTheDocument();
    expect(screen.getByText('Read-Only Access')).toBeInTheDocument();

    // Audit Logs tab
    await user.click(screen.getByRole('button', { name: /Governance Audit Logs/i }));
    expect(await screen.findByText('price_record:pr-1')).toBeInTheDocument();

    // Transaction Ledger tab
    await user.click(screen.getByRole('button', { name: /^Transaction Ledger$/i }));
    expect(await screen.findByText('RCP-9001')).toBeInTheDocument();

    // Compliance Reports tab
    await user.click(screen.getByRole('button', { name: /Compliance Reports/i }));
    expect(await screen.findByText('Q4 Market Fairness Assurance')).toBeInTheDocument();
    expect(await screen.findByText('price_variance_spike')).toBeInTheDocument();

    // Verify zero mutating buttons exist anywhere in AuditorPortal
    expect(
      screen.queryByRole('button', {
        name: /Approve|Reject|Suspend|Restore|Publish|Adjudicate|Regulate|Create|Delete/i,
      }),
    ).not.toBeInTheDocument();
  });
});
