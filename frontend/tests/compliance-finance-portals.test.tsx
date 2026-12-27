import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BankOfficerPortal } from '@/features/governance/components/bank-officer-portal';
import { EnvironmentalOfficerPortal } from '@/features/governance/components/environmental-officer-portal';
import type { UserProfile } from '@/types/auth';

const apiMocks = vi.hoisted(() => ({
  getEnvironmentalOverview: vi.fn(),
  listEnvironmentalPermits: vi.fn(),
  updateEnvironmentalPermit: vi.fn(),
  listEnvironmentalInspections: vi.fn(),
  createEnvironmentalInspection: vi.fn(),
  updateEnvironmentalInspection: vi.fn(),
  listEnvironmentalMonitoring: vi.fn(),
  createEnvironmentalMonitoring: vi.fn(),
  listEnvironmentalViolations: vi.fn(),
  updateEnvironmentalViolation: vi.fn(),
  listEnvironmentalReports: vi.fn(),

  getBankOverview: vi.fn(),
  listFinancialProducts: vi.fn(),
  createFinancialProduct: vi.fn(),
  listLoanApplications: vi.fn(),
  updateLoanApplication: vi.fn(),
  getConsentGatedDossier: vi.fn(),
  runCreditAssessment: vi.fn(),
  listDistrictFinancingReports: vi.fn(),
}));

vi.mock('@/features/governance/sub-admin/services/sub-admin-api', () => apiMocks);

const defaultMeta = {
  page: 1,
  limit: 20,
  totalItems: 1,
  totalPages: 1,
  hasNext: false,
  hasPrev: false,
};

function makeUser(role: 'environmental_officer' | 'bank_officer'): UserProfile {
  return {
    id: 'officer-1',
    name: role === 'environmental_officer' ? 'Dr. Kavinda Perera' : 'Anura Jayasuriya',
    email: `${role}@agritech.lk`,
    mobile: '+94771234567',
    status: 'active',
    roles: [role],
    permissions: ['records.read', 'records.update', 'requests.review', 'reports.read'],
    assignments: [
      {
        id: 'asg-1',
        roleCode: role,
        sectorName: role === 'environmental_officer' ? 'Environmental Authority' : 'Partner Bank',
        unitName: 'Anuradhapura Unit',
        scopeLevel: 'unit',
        permissions: ['records.read', 'records.update', 'requests.review', 'reports.read'],
        status: 'active',
      },
    ],
  };
}

beforeEach(() => {
  vi.resetAllMocks();

  apiMocks.getEnvironmentalOverview.mockResolvedValue({
    data: {
      pendingInspections: 3,
      complianceRatePct: 92,
      reportedViolations: 2,
      pendingPermits: 4,
      activeComplaints: 1,
      exceededMonitorLogs: 1,
    },
  });
  apiMocks.listEnvironmentalPermits.mockResolvedValue({
    data: [
      {
        id: 'ep-1',
        applicantName: 'Kamal Bandara',
        plotLabel: 'North Paddy Block A-12',
        district: 'Anuradhapura',
        permitType: 'water_extraction',
        permitReference: 'ENV-PRM-2026-001',
        permitStatus: 'pending',
        conditionsSummary: '',
        officerNotes: '',
        createdAt: '2026-12-20T09:00:00Z',
        updatedAt: '2026-12-20T09:00:00Z',
      },
    ],
    meta: defaultMeta,
  });
  apiMocks.listEnvironmentalInspections.mockResolvedValue({ data: [], meta: defaultMeta });
  apiMocks.listEnvironmentalMonitoring.mockResolvedValue({
    data: [
      {
        id: 'em-1',
        plotLabel: 'North Paddy Block A-12',
        district: 'Anuradhapura',
        metricCategory: 'water',
        parameterName: 'Nitrate Concentration',
        measuredValue: 38.5,
        unit: 'mg/L',
        thresholdLimit: 50,
        complianceStatus: 'compliant',
        notes: '',
        recordedBy: 'officer-1',
        recordedAt: '2026-12-21T10:00:00Z',
      },
    ],
    meta: defaultMeta,
  });
  apiMocks.listEnvironmentalViolations.mockResolvedValue({
    data: [
      {
        id: 'ev-1',
        plotLabel: 'Nikaweratiya Maize Lot 03',
        district: 'Kurunegala',
        violationCategory: 'land_clearing',
        isComplaint: false,
        severity: 'high',
        investigationStatus: 'investigating',
        summary: 'Unpermitted boundary brush clearing near stream reserve.',
        resolutionNotes: '',
        reportedAt: '2026-12-21T12:00:00Z',
        updatedAt: '2026-12-21T12:00:00Z',
      },
    ],
    meta: defaultMeta,
  });
  apiMocks.listEnvironmentalReports.mockResolvedValue({ data: [] });

  apiMocks.getBankOverview.mockResolvedValue({
    data: {
      totalLoans: 15,
      pendingLoans: 4,
      approvedLoans: 9,
      rejectedLoans: 2,
      awaitingDocs: 3,
      totalFinancingValue: 6250000,
      repayingCount: 7,
      overdueCount: 1,
      repaidCount: 2,
    },
  });
  apiMocks.listFinancialProducts.mockResolvedValue({
    data: [
      {
        id: 'fp-1',
        planName: 'Maha Season Paddy Credit',
        planType: 'seasonal_crop_loan',
        interestRate: 8.5,
        maxAmount: 1500000,
        tenureMonths: 12,
        description: 'Working capital for paddy.',
        eligibilityCriteria: 'Verified farmer and deed.',
        isActive: true,
        createdAt: '2026-12-15T08:00:00Z',
        updatedAt: '2026-12-15T08:00:00Z',
      },
    ],
  });
  apiMocks.listLoanApplications.mockResolvedValue({
    data: [
      {
        id: 'app-1',
        userId: 'farmer-1',
        applicantName: 'Kamal Bandara',
        planId: 'fp-1',
        planName: 'Maha Season Paddy Credit',
        planMaxAmount: 1500000,
        planTenureMonths: 12,
        district: 'Anuradhapura',
        purpose: 'Seed and fertilizer financing',
        amount: 450000,
        status: 'pending',
        documentsVerified: true,
        disbursedAmount: 0,
        repaymentStatus: 'not_started',
        repaidAmount: 0,
        officerNotes: '',
        hasActiveConsent: true,
        createdAt: '2026-12-22T09:00:00Z',
        updatedAt: '2026-12-22T09:00:00Z',
      },
    ],
    meta: defaultMeta,
  });
  apiMocks.getConsentGatedDossier.mockResolvedValue({
    data: {
      applicationId: 'app-1',
      applicantName: 'Kamal Bandara',
      consentGranted: true,
      consentScope: 'farmer_profile,land_verification',
      grantedAt: '2026-12-22T09:00:00Z',
      verifiedLandCount: 1,
      landVerifications: [
        {
          id: 'lv-1',
          plotId: 'plot-1',
          plotLabel: 'North Paddy Block A-12',
          ownerName: 'Kamal Bandara',
          district: 'Anuradhapura',
          deedNumber: 'DEED-ANR-2026-091',
          extentAcres: 4.5,
          boundaryVerified: true,
          decisionStatus: 'verified',
          registryReference: 'LRO-SIM-9A2B3C4D',
          officerNotes: '',
          verifiedAt: '2026-12-20T10:00:00Z',
        },
      ],
      notice: 'Active consent verified.',
    },
  });
  apiMocks.runCreditAssessment.mockResolvedValue({
    data: {
      assessmentId: 'ca-1',
      applicationId: 'app-1',
      scoreValue: 810,
      scoreBand: 'low_risk',
      recommendedAction: 'eligible_for_approval',
      basisSummary: 'Stub Phase-7 model evaluated verified docs and land.',
      modelVersion: 'agritech-credit-stub-v1',
      humanDecisionNote:
        'Decision support only — final loan approval or rejection is exclusively made by the Bank Officer.',
      computedDate: '2026-12-24T10:00:00Z',
    },
  });
  apiMocks.listDistrictFinancingReports.mockResolvedValue({ data: [] });
});

describe('EnvironmentalOfficerPortal (AGR-20)', () => {
  it('renders KPIs and navigates permits, monitoring, and violations', async () => {
    const user = userEvent.setup();
    render(
      <EnvironmentalOfficerPortal
        user={makeUser('environmental_officer')}
        roles={['environmental_officer']}
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole('heading', {
        name: /Environmental Authority & Sustainability Overview/i,
      }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('92%')).toBeInTheDocument();
    });

    const nav = within(screen.getByRole('navigation', { name: /Environmental Officer sections/i }));
    await user.click(nav.getByRole('button', { name: /Permits/i }));
    expect(await screen.findByText(/ENV-PRM-2026-001/i)).toBeInTheDocument();

    await user.click(nav.getByRole('button', { name: /Water \/ Soil \/ Chemical/i }));
    expect(await screen.findByText('Nitrate Concentration')).toBeInTheDocument();

    await user.click(nav.getByRole('button', { name: /Violations & Complaints/i }));
    expect(await screen.findByText(/Unpermitted boundary brush clearing/i)).toBeInTheDocument();
  });
});

describe('BankOfficerPortal (AGR-20)', () => {
  it('renders KPIs, unlocks consent-gated dossier, and runs stubbed AI credit assessment', async () => {
    const user = userEvent.setup();
    render(
      <BankOfficerPortal
        user={makeUser('bank_officer')}
        roles={['bank_officer']}
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole('heading', {
        name: /Partner Bank & Agricultural Credit Overview/i,
      }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('15')).toBeInTheDocument();
    });

    const nav = within(screen.getByRole('navigation', { name: /Bank Officer sections/i }));
    await user.click(nav.getByRole('button', { name: /Loan Applications/i }));
    expect(await screen.findByText('Kamal Bandara')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /AI Score/i }));
    expect(await screen.findByText(/Score: 810/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Dossier/i }));
    expect(await screen.findByText(/DEED-ANR-2026-091/i)).toBeInTheDocument();
  });
});
