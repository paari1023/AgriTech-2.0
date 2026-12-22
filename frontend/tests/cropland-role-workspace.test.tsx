import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CroplandRoleWorkspace } from '@/features/cropland/components/cropland-role-workspace';
import type { UserProfile } from '@/types/auth';
import type { CroplandWorkspaceSnapshot } from '@/types/cropland';

const USER_ID = '10000000-0000-4000-8000-000000000701';
const FARMER_TENANT_ID = '10000000-0000-4000-8000-000000000702';
const REGION_ID = '11111111-1111-4111-8111-111111111101';
const PLOT_VERIFIED_ID = '20000000-0000-4000-8000-000000000701';
const PLOT_PENDING_ID = '20000000-0000-4000-8000-000000000702';
const LEASE_PENDING_ID = '30000000-0000-4000-8000-000000000701';
const LEASE_ACTIVE_ID = '30000000-0000-4000-8000-000000000702';
const PLAN_ID = '40000000-0000-4000-8000-000000000701';
const CROP_ID = '50000000-0000-4000-8000-000000000701';

const dualRoleUser: UserProfile = {
  id: USER_ID,
  name: 'Kishalan Perera',
  mobile: '+94 74 305 1797',
  status: 'active',
  roles: ['farmer', 'landowner'],
  permissions: [],
};

function buildSnapshot(): CroplandWorkspaceSnapshot {
  return {
    regions: [
      {
        id: REGION_ID,
        regionName: 'Anuradhapura',
        season: 'Maha',
        phLevel: 6.4,
        nutrientProfile: { nitrogen: 'moderate' },
        avgYieldKgPerAcre: 2100,
        localDemandQtyKg: 48000,
        agroEcologicalZone: 'Low Country Dry Zone',
        climateSummary: 'Tank-irrigated dry zone.',
      },
    ],
    cropProfiles: [],
    plots: [
      {
        id: PLOT_VERIFIED_ID,
        ownerId: USER_ID,
        regionId: REGION_ID,
        regionName: 'Anuradhapura',
        title: 'Kalawewa Left Bank Block B',
        parcelReference: 'PLT-204',
        deedReference: 'LR-NC-88412',
        locationAddress: 'Galnewa, Anuradhapura',
        extent: 2.5,
        extentUnit: 'acres',
        soilType: 'loamy',
        irrigationSource: 'canal',
        description: '',
        ownershipStatus: 'verified',
        ownershipNotes: '',
        suitabilityStatus: 'approved',
        suitabilityNotes: '',
        verificationStatus: 'verified',
        availability: true,
        leaseRateLkr: 65000,
        minLeaseMonths: 4,
        maxLeaseMonths: 18,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
      {
        id: PLOT_PENDING_ID,
        ownerId: USER_ID,
        regionId: REGION_ID,
        regionName: 'Anuradhapura',
        title: 'Thambuttegama Extension',
        parcelReference: 'PLT-206',
        deedReference: 'LR-NC-88999',
        locationAddress: 'Thambuttegama, Anuradhapura',
        extent: 1.0,
        extentUnit: 'acres',
        soilType: 'loamy',
        irrigationSource: 'well',
        description: '',
        ownershipStatus: 'pending',
        ownershipNotes: '',
        suitabilityStatus: 'pending',
        suitabilityNotes: '',
        verificationStatus: 'pending',
        availability: false,
        leaseRateLkr: 28000,
        minLeaseMonths: 4,
        maxLeaseMonths: 12,
        createdAt: '2026-12-14T00:00:00Z',
        updatedAt: '2026-12-14T00:00:00Z',
      },
    ],
    marketPlots: [],
    agreements: [
      {
        id: LEASE_PENDING_ID,
        landId: PLOT_VERIFIED_ID,
        plotTitle: 'Rajanganaya Block C',
        parcelReference: 'PLT-205',
        plotOwnerId: USER_ID,
        extentUnit: 'acres',
        farmerId: FARMER_TENANT_ID,
        agreementType: 'fixed_lease',
        requestedExtent: 1.5,
        leaseMonths: 12,
        startDate: '2027-01-01',
        endDate: '2027-12-31',
        proposedCrop: 'Big Onions',
        description: '',
        status: 'pending',
        profitSharePercentage: 0,
        fixedAmountLkr: 42000,
        ownerNotes: '',
        createdAt: '2026-12-15T00:00:00Z',
        updatedAt: '2026-12-15T00:00:00Z',
      },
      {
        id: LEASE_ACTIVE_ID,
        landId: PLOT_VERIFIED_ID,
        plotTitle: 'Kalawewa Left Bank Block B',
        parcelReference: 'PLT-204',
        plotOwnerId: USER_ID,
        extentUnit: 'acres',
        farmerId: FARMER_TENANT_ID,
        agreementType: 'fixed_lease',
        requestedExtent: 2.5,
        leaseMonths: 6,
        startDate: '2026-09-15',
        endDate: '2027-03-15',
        proposedCrop: 'Paddy',
        description: '',
        agreedDate: '2026-09-15',
        status: 'active',
        profitSharePercentage: 0,
        fixedAmountLkr: 65000,
        ownerNotes: '',
        createdAt: '2026-09-10T00:00:00Z',
        updatedAt: '2026-09-15T00:00:00Z',
      },
    ],
    plans: [
      {
        id: PLAN_ID,
        landId: PLOT_VERIFIED_ID,
        plotTitle: 'Kalawewa Left Bank Block B',
        parcelReference: 'PLT-204',
        extentUnit: 'acres',
        farmerId: USER_ID,
        title: 'PLAN-104',
        season: 'Maha',
        selectedCropName: 'Paddy',
        selectedVariety: 'BG-352',
        aiSuggestedCrop: 'Paddy',
        aiRecommendationScore: 95,
        plantingStartDate: '2026-11-05',
        plantingEndDate: '2026-11-12',
        cultivableExtent: 2.5,
        expectedYieldKg: 4200,
        irrigationPlan: 'Canal',
        fertilizerPlan: 'DOA NPK',
        farmerNotes: '',
        approvalStatus: 'approved',
        officerNotes: 'Approved by Officer R. Jayasuriya',
        revisionNumber: 1,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-03T00:00:00Z',
      },
    ],
    crops: [
      {
        id: CROP_ID,
        planId: PLAN_ID,
        planTitle: 'PLAN-104',
        landId: PLOT_VERIFIED_ID,
        plotTitle: 'Kalawewa Left Bank Block B',
        farmerId: USER_ID,
        cropName: 'Paddy',
        variety: 'BG-352',
        plantedExtent: 2.5,
        plantedDate: '2026-11-05',
        daysToHarvest: 110,
        expectedHarvestDate: '2027-02-23',
        predictedYieldKg: 4200,
        growthStage: 'vegetative',
        healthStatus: 'watch',
        alertLevel: 'disease_alert',
        alertMessage: 'Check lower leaves for early blight',
        createdAt: '2026-11-05T00:00:00Z',
        updatedAt: '2026-12-10T00:00:00Z',
      },
    ],
    alerts: [
      {
        cropId: CROP_ID,
        cropName: 'Paddy',
        variety: 'BG-352',
        plotTitle: 'Kalawewa Left Bank Block B',
        growthStage: 'vegetative',
        healthStatus: 'watch',
        alertLevel: 'disease_alert',
        alertMessage: 'Check lower leaves for early blight',
        expectedHarvestDate: '2027-02-23',
        predictedYieldKg: 4200,
        daysRemaining: 68,
      },
    ],
  };
}

function mockCroplandFetch(snapshot: CroplandWorkspaceSnapshot) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url === '/api/cropland/workspace') {
      return new Response(JSON.stringify(snapshot), { status: 200 });
    }
    if (url.includes('/recommendations')) {
      return new Response(
        JSON.stringify({
          recommendations: [
            {
              cropProfileId: '22222222-2222-4222-8222-222222222201',
              cropName: 'Paddy',
              recommendedVarieties: ['BG-352'],
              score: 96,
              standardDaysToHarvest: 110,
              expectedYieldKg: 4200,
              waterRequirement: 'high',
              rationale: 'Ideal for Maha canal irrigation.',
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/observations') && init?.method === 'POST') {
      return new Response(
        JSON.stringify({
          observation: {
            id: 'obs-1',
            cropId: CROP_ID,
            recordedBy: USER_ID,
            observedDate: '2026-12-19T00:00:00Z',
            stageObserved: 'vegetative',
            imagePath: '',
            leafDiscoloration: 'none',
            lesionCoveragePct: 0,
            canopyVigorPct: 88,
            issueType: 'healthy',
            severity: 'none',
            aiDetectionScore: 0.94,
            recommendedAction: 'No leaf blast or blight detected.',
            notes: '',
          },
          crop: snapshot.crops[0],
        }),
        { status: 201 },
      );
    }
    if (url.endsWith('/observations')) {
      return new Response(JSON.stringify({ observations: [] }), { status: 200 });
    }
    if (url.endsWith('/harvests')) {
      return new Response(JSON.stringify({ harvests: [] }), { status: 200 });
    }
    if (url.endsWith('/tasks')) {
      return new Response(JSON.stringify({ tasks: [] }), { status: 200 });
    }
    if (url.endsWith('/soil-readings')) {
      return new Response(JSON.stringify({ readings: [] }), { status: 200 });
    }
    if (url.endsWith('/inputs')) {
      return new Response(
        JSON.stringify({ inputs: [], phiStatus: { clear: true, remainingDays: 0 } }),
        { status: 200 },
      );
    }
    if (url.endsWith('/timeline')) {
      return new Response(
        JSON.stringify({
          timeline: {
            crop: snapshot.crops[0],
            phiStatus: { clear: true, remainingDays: 0 },
            milestones: [
              { stage: 'seedling', label: 'Seedling', status: 'completed', summary: 'Done' },
              { stage: 'vegetative', label: 'Vegetative', status: 'current', summary: 'Active' },
              { stage: 'flowering', label: 'Flowering', status: 'upcoming', summary: 'Next' },
              { stage: 'maturity', label: 'Maturity', status: 'upcoming', summary: 'Harvest' },
            ],
            trends: [],
            observations: [],
          },
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/availability') && init?.method === 'POST') {
      return new Response(JSON.stringify({ plot: snapshot.plots[0] }), { status: 200 });
    }
    if (url.endsWith('/decision') && init?.method === 'POST') {
      return new Response(JSON.stringify({ agreement: snapshot.agreements[0] }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });
}

describe('CroplandRoleWorkspace (Farmer & Landowner)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/dashboard/cropland');
  });

  it('renders Farmer Overview, Cultivation Plans, Crop Growth & AI Diagnostic scan, and toggles to Landowner', async () => {
    const snapshot = buildSnapshot();
    const fetchMock = mockCroplandFetch(snapshot);
    const onSwitchRole = vi.fn();
    const user = userEvent.setup();

    render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['farmer', 'landowner']}
        activeRole="farmer"
        onSwitchRole={onSwitchRole}
        onLogout={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole('heading', { name: 'Welcome back, Kishalan!' }),
    ).toBeInTheDocument();
    expect(screen.getByText('FARMER WORKSPACE')).toBeInTheDocument();
    expect(screen.getByText('4,200 kg')).toBeInTheDocument();

    // Switch to Cultivation Plans
    await user.click(screen.getByRole('button', { name: 'Cultivation Plans' }));
    expect(await screen.findByRole('heading', { name: 'Cultivation Plans' })).toBeInTheDocument();
    expect(screen.getByText(/Find a Verified Land Plot to Lease/)).toBeInTheDocument();

    // Switch to Crop Growth & Harvests and run AI Diagnostic Scan
    await user.click(screen.getByRole('button', { name: 'Crop Growth & Harvests' }));
    expect(
      await screen.findByRole('heading', { name: 'Crop Growth & Harvests' }),
    ).toBeInTheDocument();
    expect(screen.getByText('AI Photo Disease Diagnostic')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Run Diagnostic Scan' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/cropland/crops/${CROP_ID}/observations`,
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Dual role toggle switches to Landowner
    await user.click(screen.getByRole('switch', { name: 'Also act as Landowner' }));
    expect(onSwitchRole).toHaveBeenCalledWith('landowner');
  });

  it('renders Landowner Overview, My Land Plots, Leases & Agreements approval, and Transactions ledger', async () => {
    const snapshot = buildSnapshot();
    const fetchMock = mockCroplandFetch(snapshot);
    const user = userEvent.setup();

    render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['farmer', 'landowner']}
        activeRole="landowner"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole('heading', { name: 'Welcome back, Kishalan!' }),
    ).toBeInTheDocument();
    expect(screen.getByText('LANDOWNER WORKSPACE')).toBeInTheDocument();
    expect(screen.getByText('Recent Land Plots & Lease Activity')).toBeInTheDocument();

    // My Land Plots
    await user.click(screen.getByRole('button', { name: 'My Land Plots' }));
    expect(await screen.findByRole('heading', { name: 'My Land Plots' })).toBeInTheDocument();
    expect(screen.getByText(/Kalawewa Left Bank Block B · PLT-204/)).toBeInTheDocument();
    expect(screen.getByText('Pending Deed Review')).toBeInTheDocument();

    // Leases & Agreements -> Approve incoming lease
    await user.click(screen.getByRole('button', { name: 'Leases & Agreements' }));
    expect(await screen.findByRole('heading', { name: 'Leases & Agreements' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve Lease' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/cropland/agreements/${LEASE_PENDING_ID}/decision`,
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Transactions Ledger
    await user.click(screen.getByRole('button', { name: 'Transactions' }));
    expect(await screen.findByRole('heading', { name: 'Transactions' })).toBeInTheDocument();
    expect(screen.getByText('Lease Earnings & Payout Ledger')).toBeInTheDocument();
    expect(screen.getByText('Pending Lease Offers (Not Yet Earned)')).toBeInTheDocument();
  });
});
