import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgricultureOfficerPortal } from '@/features/governance/components/agriculture-officer-portal';
import { LandRegistryPortal } from '@/features/governance/components/land-registry-portal';
import type { UserProfile } from '@/types/auth';

const fieldLandApiMocks = vi.hoisted(() => ({
  getAgricultureOfficerOverview: vi.fn(),
  listFarmerVerifications: vi.fn(),
  updateFarmerVerification: vi.fn(),
  listFieldInspections: vi.fn(),
  createFieldInspection: vi.fn(),
  updateFieldInspection: vi.fn(),
  listAssistanceRequests: vi.fn(),
  updateAssistanceRequest: vi.fn(),
  listDistrictReports: vi.fn(),

  getLandRegistryOverview: vi.fn(),
  listRegisteredLandPlots: vi.fn(),
  listLandVerificationHistory: vi.fn(),
  recordLandVerification: vi.fn(),
  listLandTransfers: vi.fn(),
  updateLandTransfer: vi.fn(),
}));

vi.mock('@/features/governance/sub-admin/services/sub-admin-api', () => fieldLandApiMocks);

const defaultMeta = {
  page: 1,
  limit: 20,
  totalItems: 1,
  totalPages: 1,
  hasNext: false,
  hasPrev: false,
};

function makeOfficerUser(role: 'agriculture_officer' | 'land_registry_officer'): UserProfile {
  return {
    id: 'user-officer-1',
    name: role === 'agriculture_officer' ? 'Dr. Saman Silva' : 'Rohan Fernando',
    email: `${role}@gov.lk`,
    mobile: '+94771234567',
    status: 'active',
    roles: [role],
    permissions: ['records.read', 'records.update', 'requests.review', 'reports.read'],
    assignments: [
      {
        id: 'asg-1',
        roleCode: role,
        sectorName: role === 'agriculture_officer' ? 'Department of Agriculture' : 'Land Registry',
        unitName: 'Anuradhapura Regional Office',
        scopeLevel: 'unit',
        permissions: ['records.read', 'records.update', 'requests.review', 'reports.read'],
        status: 'active',
      },
    ],
  };
}

beforeEach(() => {
  vi.resetAllMocks();

  fieldLandApiMocks.getAgricultureOfficerOverview.mockResolvedValue({
    data: {
      assignedFarmers: 24,
      awaitingVerification: 5,
      activeCultivations: 12,
      upcomingInspections: 3,
      reportedCropDiseases: 2,
      pendingRequests: 4,
      pendingPlanReviews: 3,
    },
  });
  fieldLandApiMocks.listFarmerVerifications.mockResolvedValue({
    data: [
      {
        id: 'fv-1',
        farmerUserId: 'farmer-1',
        farmerName: 'Kamal Bandara',
        nicOrRegNo: '198812345678',
        district: 'Anuradhapura',
        division: 'Mihintale',
        assignedArea: 'Block B',
        documentType: 'national_id',
        documentRef: 'NIC-88123',
        verificationStatus: 'pending',
        officerNotes: '',
        createdAt: '2026-12-20T09:00:00Z',
        updatedAt: '2026-12-20T09:00:00Z',
      },
    ],
    meta: defaultMeta,
  });
  fieldLandApiMocks.listFieldInspections.mockResolvedValue({
    data: [
      {
        id: 'fi-1',
        plotLabel: 'North Paddy Plot',
        district: 'Anuradhapura',
        inspectionType: 'disease_followup',
        scheduledDate: '2026-12-28',
        inspectionStatus: 'scheduled',
        findings: 'Leaf blight check',
        evidenceRefs: ['photo-01.jpg'],
        inspectorId: 'user-officer-1',
        createdAt: '2026-12-20T09:00:00Z',
        updatedAt: '2026-12-20T09:00:00Z',
      },
    ],
    meta: defaultMeta,
  });
  fieldLandApiMocks.listAssistanceRequests.mockResolvedValue({
    data: [
      {
        id: 'ar-1',
        farmerUserId: 'farmer-1',
        farmerName: 'Kamal Bandara',
        district: 'Anuradhapura',
        assistanceType: 'fertilizer',
        cropType: 'Paddy',
        requestedQty: 100,
        unit: 'kg',
        estimatedValueLkr: 45000,
        requestStatus: 'pending',
        justification: 'Maha season top dressing',
        decisionNotes: '',
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-20T10:00:00Z',
      },
    ],
    meta: defaultMeta,
  });
  fieldLandApiMocks.listDistrictReports.mockResolvedValue({
    data: [
      {
        district: 'Anuradhapura',
        verifiedFarmers: 19,
        pendingFarmers: 5,
        registeredPlots: 30,
        verifiedPlots: 24,
        activeCultivations: 12,
        reportedDiseases: 2,
        completedInspections: 8,
        approvedAssistanceLkr: 250000,
      },
    ],
  });

  fieldLandApiMocks.getLandRegistryOverview.mockResolvedValue({
    data: {
      pendingVerifications: 6,
      verifiedLands: 18,
      rejectedLands: 2,
      infoRequestedVerifications: 3,
      pendingTransfers: 4,
      activeDisputes: 1,
    },
  });
  fieldLandApiMocks.listRegisteredLandPlots.mockResolvedValue([
    {
      id: '55555555-5555-4555-8555-555555555555',
      ownerId: 'owner-1',
      title: 'South Irrigation Block',
      parcelReference: 'PAR-PL-01',
      deedReference: 'DEED-PL-2041',
      regionName: 'Polonnaruwa',
      locationAddress: 'Hingurakgoda',
      extent: 4.5,
      extentUnit: 'acres',
      ownershipStatus: 'pending',
    },
  ]);
  fieldLandApiMocks.listLandVerificationHistory.mockResolvedValue({
    data: [
      {
        id: 'lv-1',
        plotId: '55555555-5555-4555-8555-555555555555',
        plotLabel: 'South Irrigation Block',
        ownerName: 'Sunil Wijesinghe',
        district: 'Polonnaruwa',
        deedNumber: 'DEED-PL-2041',
        extentAcres: 4.5,
        boundaryVerified: true,
        decisionStatus: 'verified',
        registryReference: 'LRO-SIM-9A2B3C4D',
        officerNotes: 'Verified against survey plan.',
        verifiedAt: '2026-12-22T11:30:00Z',
      },
    ],
    meta: defaultMeta,
  });
  fieldLandApiMocks.listLandTransfers.mockResolvedValue({
    data: [
      {
        id: 'lt-1',
        plotId: '55555555-5555-4555-8555-555555555555',
        plotLabel: 'South Irrigation Block',
        deedNumber: 'DEED-PL-2041',
        district: 'Polonnaruwa',
        fromOwnerName: 'Sunil Wijesinghe',
        toOwnerName: 'Nadeesha Wijesinghe',
        transferType: 'inheritance',
        transferStatus: 'pending',
        disputeFlag: false,
        disputeSummary: '',
        officerNotes: '',
        createdAt: '2026-12-21T08:00:00Z',
        updatedAt: '2026-12-21T08:00:00Z',
      },
    ],
    meta: defaultMeta,
  });
});

describe('AgricultureOfficerPortal (AGR-19)', () => {
  it('renders Agriculture Officer KPIs and switches across operational tabs', async () => {
    const user = userEvent.setup();
    render(
      <AgricultureOfficerPortal
        user={makeOfficerUser('agriculture_officer')}
        roles={['agriculture_officer']}
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole('heading', { name: /Department of Agriculture Overview/i }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('24')).toBeInTheDocument();
    });

    const nav = within(screen.getByRole('navigation', { name: /Agriculture Officer sections/i }));
    await user.click(nav.getByRole('button', { name: /Farmer Verification/i }));
    expect(await screen.findByText('Kamal Bandara')).toBeInTheDocument();

    await user.click(nav.getByRole('button', { name: /Field Inspections/i }));
    expect(await screen.findByText('North Paddy Plot')).toBeInTheDocument();

    await user.click(nav.getByRole('button', { name: /Gov\. Assistance/i }));
    expect(await screen.findByText(/100 kg/i)).toBeInTheDocument();

    await user.click(nav.getByRole('button', { name: /District Reports/i }));
    expect(await screen.findByText('Anuradhapura')).toBeInTheDocument();
  });
});

describe('LandRegistryPortal (AGR-19)', () => {
  it('renders Land Registry KPIs, deed verifications, and ownership transfers', async () => {
    const user = userEvent.setup();
    render(
      <LandRegistryPortal
        user={makeOfficerUser('land_registry_officer')}
        roles={['land_registry_officer']}
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole('heading', { name: /Land Registry & Tenure Overview/i }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('18')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Deed Verifications/i }));
    expect(await screen.findByText('DEED-PL-2041')).toBeInTheDocument();
    expect(screen.getByText('LRO-SIM-9A2B3C4D')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Transfers & Disputes/i }));
    expect(await screen.findByText(/Sunil Wijesinghe → Nadeesha Wijesinghe/i)).toBeInTheDocument();
  });
});
