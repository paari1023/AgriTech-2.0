import { render, screen, waitFor, within } from '@testing-library/react';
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
    expect(screen.getByRole('heading', { name: 'Listed Plots' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'My Active Crops' })).toBeInTheDocument();
    expect(screen.getAllByText('Owned').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'View my leases →' })).toBeInTheDocument();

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
    const user = userEvent.setup({ delay: null });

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
    expect(screen.getByText('Upload Documents')).toBeInTheDocument();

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

  it('supports Landowner plot registration with coordinates/description, lease term editing, partial-lease toggle, unlist confirmation, and lease rejection without UUID leaks', async () => {
    const snapshot = buildSnapshot();
    const basePlot = snapshot.plots[0]!;
    const pendingAgr = snapshot.agreements[0]!;
    const activeAgr = snapshot.agreements[1]!;
    snapshot.plots[0] = {
      ...basePlot,
      extent: 4.0,
      extentUnit: 'hectares',
    };
    snapshot.agreements[0] = {
      ...pendingAgr,
      farmerName: 'Sunil Bandara',
      farmerPhone: '+94 71 222 3344',
      extentUnit: 'hectares',
      requestedExtent: 1.5,
    };
    snapshot.agreements[1] = {
      ...activeAgr,
      farmerName: 'Kamal Silva',
      farmerPhone: '+94 77 555 6677',
      extentUnit: 'hectares',
      requestedExtent: 1.5,
    };

    const fetchMock = mockCroplandFetch(snapshot);
    const user = userEvent.setup({ delay: null });

    render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['farmer', 'landowner']}
        activeRole="landowner"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'My Land Plots' }));
    expect(await screen.findByRole('heading', { name: 'My Land Plots' })).toBeInTheDocument();

    // Displays Hectares instead of hardcoded Acres and shows partial-lease availability badge
    expect(screen.getByText('4 Hectares')).toBeInTheDocument();
    expect(screen.getByText(/Partially Leased \(1\.5\/4 Hectares\)/)).toBeInTheDocument();

    // Register a new land plot with 3-line address and description (no parcel/deed ref or lat/lng)
    await user.click(screen.getByRole('button', { name: 'Register Land Plot' }));
    const registerSection = screen.getByRole('region', { name: 'Register Land Plot' });
    await user.type(within(registerSection).getByLabelText('Plot Title'), 'Mihintale Block E');
    await user.type(
      within(registerSection).getByLabelText(/Street Address Line 1/i),
      'No. 15, Tank Road',
    );
    await user.type(within(registerSection).getByLabelText(/Address Line 2/i), 'Mihintale East');
    await user.type(within(registerSection).getByLabelText(/City \/ Town/i), 'Anuradhapura');
    await user.type(
      within(registerSection).getByLabelText(/Plot Description/i),
      'Canal-fed fertile terrace near main bund.',
    );
    await user.click(within(registerSection).getByRole('button', { name: 'Register Land Plot' }));

    await waitFor(() => {
      const plotPost = fetchMock.mock.calls.find(
        ([url, init]) => url === '/api/cropland/plots' && init?.method === 'POST',
      );
      expect(plotPost).toBeDefined();
      const body = JSON.parse(String(plotPost?.[1]?.body));
      expect(body.addressLine1).toBe('No. 15, Tank Road');
      expect(body.addressCity).toBe('Anuradhapura');
      expect(body.locationAddress).toBe('No. 15, Tank Road, Mihintale East, Anuradhapura');
      expect(body.description).toBe('Canal-fed fertile terrace near main bund.');
    });

    // Edit lease terms on verified plot
    await user.click(screen.getByRole('button', { name: 'Edit Lease Terms' }));
    const rateInput = screen.getByLabelText(/Lease Rate \(LKR \/ season\)/i);
    const minInput = screen.getByLabelText(/Minimum Lease Months/i);
    const maxInput = screen.getByLabelText(/Maximum Lease Months/i);
    await user.clear(rateInput);
    await user.type(rateInput, '72000');
    await user.clear(minInput);
    await user.type(minInput, '6');
    await user.clear(maxInput);
    await user.type(maxInput, '24');
    await user.click(screen.getByRole('button', { name: 'Save Lease Terms' }));

    await waitFor(() => {
      const availCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === `/api/cropland/plots/${PLOT_VERIFIED_ID}/availability` && init?.method === 'POST',
      );
      expect(availCall).toBeDefined();
      const body = JSON.parse(String(availCall?.[1]?.body));
      expect(body.leaseRateLkr).toBe(72000);
      expect(body.minLeaseMonths).toBe(6);
      expect(body.maxLeaseMonths).toBe(24);
    });

    // Unlisting a plot opens confirmation dialog before calling API
    const beforeUnlistCalls = fetchMock.mock.calls.filter(
      ([url]) => url === `/api/cropland/plots/${PLOT_VERIFIED_ID}/availability`,
    ).length;
    await user.click(
      screen.getByRole('switch', { name: /List Kalawewa Left Bank Block B for lease/i }),
    );
    expect(await screen.findByText('Unlist Plot from Lease Marketplace?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unlist Plot' }));

    await waitFor(() => {
      const availCalls = fetchMock.mock.calls.filter(
        ([url]) => url === `/api/cropland/plots/${PLOT_VERIFIED_ID}/availability`,
      );
      expect(availCalls.length).toBe(beforeUnlistCalls + 1);
      const lastBody = JSON.parse(String(availCalls[availCalls.length - 1]?.[1]?.body));
      expect(lastBody.available).toBe(false);
    });

    // Leases & Agreements: real farmer name/phone displayed (never UUID), reject lease works
    await user.click(screen.getByRole('button', { name: 'Leases & Agreements' }));
    expect(await screen.findByText(/Sunil Bandara · \+94 71 222 3344/)).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(FARMER_TENANT_ID.slice(0, 8)))).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    await user.type(
      screen.getByLabelText(/Reason for declining/i),
      'Plot reserved for Maha seasonal maintenance.',
    );
    await user.click(screen.getByRole('button', { name: 'Confirm Decline' }));

    await waitFor(() => {
      const rejectCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === `/api/cropland/agreements/${LEASE_PENDING_ID}/decision` &&
          init?.method === 'POST',
      );
      expect(rejectCall).toBeDefined();
      const body = JSON.parse(String(rejectCall?.[1]?.body));
      expect(body.decision).toBe('reject');
    });
  }, 15000);

  it('prevents AI diagnostic stage regression on maturation crops, confirms final harvest, supports farmer revision notes, and validates lease duration/withdraw dialog', async () => {
    const snapshot = buildSnapshot();
    const OTHER_OWNER_ID = '10000000-0000-4000-8000-000000000799';
    const MARKET_PLOT_ID = '20000000-0000-4000-8000-000000000799';
    const FARMER_PENDING_LEASE_ID = '30000000-0000-4000-8000-000000000799';
    const SECOND_CROP_ID = '50000000-0000-4000-8000-000000000702';

    const basePlot = snapshot.plots[0]!;
    const baseAgr = snapshot.agreements[0]!;
    const basePlan = snapshot.plans[0]!;
    const baseCrop = snapshot.crops[0]!;

    snapshot.marketPlots = [
      {
        ...basePlot,
        id: MARKET_PLOT_ID,
        ownerId: OTHER_OWNER_ID,
        ownerName: 'Ranjith Wijesinghe',
        ownerPhone: '+94 77 900 1122',
        title: 'Polonnaruwa Canal Plot',
        extentUnit: 'perches',
        extent: 80,
        minLeaseMonths: 6,
        maxLeaseMonths: 12,
      },
    ];
    snapshot.agreements = [
      {
        ...baseAgr,
        id: FARMER_PENDING_LEASE_ID,
        landId: MARKET_PLOT_ID,
        plotTitle: 'Polonnaruwa Canal Plot',
        plotOwnerId: OTHER_OWNER_ID,
        plotOwnerName: 'Ranjith Wijesinghe',
        plotOwnerPhone: '+94 77 900 1122',
        farmerId: USER_ID,
        extentUnit: 'perches',
        requestedExtent: 40,
        status: 'pending',
      },
    ];
    snapshot.plans[0] = {
      ...basePlan,
      approvalStatus: 'revision_requested',
      officerNotes: 'Adjust fertilizer split timing.',
    };
    snapshot.crops = [
      {
        ...baseCrop,
        growthStage: 'maturation',
        extentUnit: 'hectares',
      },
      {
        ...baseCrop,
        id: SECOND_CROP_ID,
        cropName: 'Maize',
        variety: 'Pacific 999',
        growthStage: 'flowering',
        extentUnit: 'acres',
      },
    ];

    let savedObservations: unknown[] = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/cropland/workspace') {
        return new Response(JSON.stringify(snapshot), { status: 200 });
      }
      if (url.includes('/recommendations')) {
        return new Response(JSON.stringify({ recommendations: [] }), { status: 200 });
      }
      if (url.endsWith('/observations') && init?.method === 'POST') {
        const createdObs = {
          id: 'obs-mat-1',
          cropId: CROP_ID,
          recordedBy: USER_ID,
          observedDate: '2026-12-20T00:00:00Z',
          stageObserved: 'maturation',
          imagePath: '',
          leafDiscoloration: 'brown_spots',
          lesionCoveragePct: 25,
          canopyVigorPct: 72,
          issueType: 'fungal_blight',
          severity: 'high',
          aiDetectionScore: 0.91,
          recommendedAction: 'Apply recommended fungicide.',
          notes: '',
        };
        savedObservations = [createdObs];
        return new Response(
          JSON.stringify({
            observation: createdObs,
            crop: snapshot.crops[0],
          }),
          { status: 201 },
        );
      }
      if (url.endsWith('/observations')) {
        return new Response(JSON.stringify({ observations: savedObservations }), { status: 200 });
      }
      if (url.endsWith('/harvests') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            harvest: {
              id: 'harv-101',
              cropId: CROP_ID,
              recordedBy: USER_ID,
              batchReference: 'HRV-2027-099',
              predictedQtyKg: 4200,
              actualQtyKg: 4500,
              lossQtyKg: 50,
              harvestDate: '2027-02-23',
              qualityGrade: 'A',
              surplusQtyKg: 250,
              harvestStatus: 'completed',
              unit: 'kg',
              notes: 'Dry sunny morning harvest.',
              createdAt: '2027-02-23T00:00:00Z',
            },
            crop: { ...snapshot.crops[0], growthStage: 'harvested' },
          }),
          { status: 201 },
        );
      }
      if (url.endsWith('/harvests')) {
        return new Response(
          JSON.stringify({
            harvests: [
              {
                id: 'harv-existing-1',
                cropId: CROP_ID,
                recordedBy: USER_ID,
                batchReference: 'HRV-EXISTING-1',
                predictedQtyKg: 4200,
                actualQtyKg: 4300,
                lossQtyKg: 20,
                harvestDate: '2027-02-20',
                qualityGrade: 'A',
                surplusQtyKg: 80,
                harvestStatus: 'partial',
                unit: 'kg',
                notes: '',
                createdAt: '2027-02-20T00:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/passport')) {
        return new Response(
          JSON.stringify({
            passport: {
              passportVersion: '1.0',
              generatedAt: '2027-02-20T10:00:00Z',
              harvest: {
                id: 'harv-existing-1',
                cropId: CROP_ID,
                recordedBy: USER_ID,
                batchReference: 'HRV-EXISTING-1',
                predictedQtyKg: 4200,
                actualQtyKg: 4300,
                lossQtyKg: 20,
                harvestDate: '2027-02-20',
                qualityGrade: 'A',
                surplusQtyKg: 80,
                harvestStatus: 'partial',
                unit: 'kg',
                notes: '',
                createdAt: '2027-02-20T00:00:00Z',
              },
              crop: {
                cropId: CROP_ID,
                cropName: 'Paddy',
                variety: 'BG-352',
                plantedDate: '2026-11-05',
                expectedHarvestDate: '2027-02-23',
                growthStage: 'maturation',
                healthStatus: 'watch',
              },
              cultivationPlan: {
                planId: PLAN_ID,
                title: 'PLAN-104',
                season: 'Maha',
                approvalStatus: 'approved',
                aiSuggestedCrop: 'Paddy',
                aiRecommendationScore: 95,
                revisionNumber: 1,
              },
              plot: {
                plotId: PLOT_VERIFIED_ID,
                title: 'Kalawewa Left Bank Block B',
                parcelReference: 'PLT-204',
                deedReference: 'LR-NC-88412',
                extentUnit: 'hectares',
                ownershipStatus: 'verified',
                suitabilityStatus: 'approved',
                verificationStatus: 'verified',
              },
              inputCompliance: {
                totalApplications: 0,
                pesticideApplications: 0,
                phiCompliantAtHarvest: true,
                applications: [],
              },
              healthHistory: {
                observationCount: 1,
                maxSeverity: 'low',
                latestCanopyVigorPct: 90,
                readyForDownstream: true,
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/tasks'))
        return new Response(JSON.stringify({ tasks: [] }), { status: 200 });
      if (url.endsWith('/soil-readings'))
        return new Response(JSON.stringify({ readings: [] }), { status: 200 });
      if (url.endsWith('/inputs'))
        return new Response(
          JSON.stringify({ inputs: [], phiStatus: { clear: true, remainingDays: 0 } }),
          { status: 200 },
        );
      if (url.endsWith('/timeline')) {
        return new Response(
          JSON.stringify({
            timeline: {
              crop: snapshot.crops[0],
              phiStatus: { clear: true, remainingDays: 0 },
              milestones: [
                { stage: 'seedling', label: 'Seedling', status: 'completed', summary: 'Done' },
                { stage: 'vegetative', label: 'Vegetative', status: 'completed', summary: 'Done' },
                { stage: 'flowering', label: 'Flowering', status: 'completed', summary: 'Done' },
                { stage: 'maturity', label: 'Maturity', status: 'current', summary: 'Now' },
              ],
              trends: [],
              observations: [],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const user = userEvent.setup({ delay: null });
    render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['farmer', 'landowner']}
        activeRole="farmer"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    // 1. Cultivation Plan revision with farmer notes
    await user.click(await screen.findByRole('button', { name: 'Cultivation Plans' }));
    await user.click(screen.getByRole('button', { name: 'Revise & Resubmit' }));
    await user.type(
      screen.getByLabelText(/Farmer Notes & Revision Response/i),
      'Updated top-dressing schedule per officer guidance.',
    );
    await user.click(screen.getByRole('button', { name: 'Submit for Officer Review' }));

    await waitFor(() => {
      const planPatch = fetchMock.mock.calls.find(
        ([url, init]) => url === `/api/cropland/plans/${PLAN_ID}` && init?.method === 'PATCH',
      );
      expect(planPatch).toBeDefined();
      const body = JSON.parse(String(planPatch?.[1]?.body));
      expect(body.farmerNotes).toBe('Updated top-dressing schedule per officer guidance.');
    });

    // 2. Leasing: Farmer view shows Available Verified Land, Request form, and own tenures + Withdraw dialog
    await user.click(screen.getByRole('button', { name: 'Leasing & Land' }));
    expect(
      await screen.findByRole('heading', { name: 'Available Verified Land' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Request a Verified Land Lease' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'My Lease Requests & Active Tenures' }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/Ranjith Wijesinghe · \+94 77 900 1122/).length,
    ).toBeGreaterThanOrEqual(1);

    // Withdraw confirmation dialog
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(await screen.findByText('Withdraw Lease Request?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Withdraw Lease' }));

    await waitFor(() => {
      const withdrawCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          typeof url === 'string' &&
          url.includes(`/api/cropland/agreements/${FARMER_PENDING_LEASE_ID}`) &&
          (init?.method === 'POST' || init?.method === 'DELETE'),
      );
      expect(withdrawCall).toBeDefined();
    });

    // 3. Crop Growth & Harvests: AI diagnostic scan does not regress maturation stage
    await user.click(screen.getByRole('button', { name: 'Crop Growth & Harvests' }));
    await user.click(await screen.findByRole('button', { name: 'Run Diagnostic Scan' }));

    await waitFor(() => {
      const obsPost = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === `/api/cropland/crops/${CROP_ID}/observations` && init?.method === 'POST',
      );
      expect(obsPost).toBeDefined();
      const body = JSON.parse(String(obsPost?.[1]?.body));
      expect(body.stageObserved).toBe('maturation');
    });
    expect(await screen.findByText('Fungal Blight · High')).toBeInTheDocument();

    // Harvest Batch Passport clears when switching crops
    await user.click(screen.getByRole('tab', { name: /Batch Passport/i }));
    await user.click(
      await screen.findByRole('button', { name: /Inspect Passport · HRV-EXISTING-1/i }),
    );
    expect(
      await screen.findByRole('article', { name: 'Harvest Batch Passport' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Maize \(Pacific 999\)/i }));
    await waitFor(() => {
      expect(
        screen.queryByRole('article', { name: 'Harvest Batch Passport' }),
      ).not.toBeInTheDocument();
    });

    // Switch back to Paddy and record Final Harvest with confirmation dialog
    await user.click(screen.getByRole('tab', { name: /Paddy \(BG-352\)/i }));
    await user.click(screen.getByRole('button', { name: 'Log Harvest Output' }));
    await user.type(screen.getByPlaceholderText('HRV-2027-001'), 'HRV-2027-099');
    await user.clear(screen.getByLabelText(/Actual Harvest/i));
    await user.type(screen.getByLabelText(/Actual Harvest/i), '4500');
    await user.type(screen.getByLabelText(/Marketable Surplus/i), '250');
    await user.type(screen.getByLabelText(/Harvest Notes/i), 'Dry sunny morning harvest.');
    await user.click(screen.getByRole('button', { name: 'Record Harvest Batch' }));

    // Confirmation dialog must appear before POST
    expect(await screen.findByText('Confirm Final Harvest?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm Final Harvest' }));

    await waitFor(() => {
      const harvestPost = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === `/api/cropland/crops/${CROP_ID}/harvests` && init?.method === 'POST',
      );
      expect(harvestPost).toBeDefined();
      const body = JSON.parse(String(harvestPost?.[1]?.body));
      expect(body.notes).toBe('Dry sunny morning harvest.');
      expect(body.surplusQtyKg).toBe(250);
      expect(body.unit).toBe('kg');
    });
  }, 15000);

  it('enforces AGR-29 Farmer empty-state CTA, hides region pill, removes duplicate plan banner/Close button, and keeps bottom Browse Available Land card', async () => {
    const emptySnapshot: CroplandWorkspaceSnapshot = {
      regions: [],
      cropProfiles: [],
      plots: [],
      marketPlots: [],
      agreements: [],
      plans: [],
      crops: [],
      alerts: [],
    };
    mockCroplandFetch(emptySnapshot);
    const user = userEvent.setup({ delay: null });

    render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['farmer', 'landowner']}
        activeRole="farmer"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    // 1. Farmer Overview empty state uses "Add Cultivation Plan" and no region pill
    expect(
      await screen.findByRole('heading', { name: 'Welcome back, Kishalan!' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Sri Lanka · Cropland')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Open Cultivation Plans' }),
    ).not.toBeInTheDocument();
    const addPlanBtn = screen.getByRole('button', { name: 'Add Cultivation Plan' });
    expect(addPlanBtn).toBeInTheDocument();

    // 2. Navigating to Cultivation Plans opens New Seasonal Cultivation Plan without Close or duplicate empty-plot banner
    await user.click(addPlanBtn);
    expect(
      await screen.findByRole('heading', { name: 'New Seasonal Cultivation Plan' }),
    ).toBeInTheDocument();
    const editor = screen.getByRole('region', { name: 'Cultivation plan editor' });
    expect(within(editor).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    expect(
      within(editor).queryByText('No verified plot or active lease yet'),
    ).not.toBeInTheDocument();
    expect(
      within(editor).queryByRole('button', { name: 'Browse Available Land' }),
    ).not.toBeInTheDocument();

    // 3. Bottom "Find a Verified Land Plot to Lease" card and single "Browse Available Land" CTA remain intact
    expect(screen.getByText('Find a Verified Land Plot to Lease')).toBeInTheDocument();
    const browseButtons = screen.getAllByRole('button', { name: 'Browse Available Land' });
    expect(browseButtons).toHaveLength(1);

    // 4. Clicking Browse Available Land opens Available Verified Land & Request form
    await user.click(browseButtons[0]!);
    expect(
      await screen.findByRole('heading', { name: 'Available Verified Land' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Request a Verified Land Lease' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'My Lease Requests & Active Tenures' }),
    ).toBeInTheDocument();
  });

  it('validates Landowner Register Land Plot required fields inline and warns/disables submit when regions are empty', async () => {
    const emptyRegionsSnapshot: CroplandWorkspaceSnapshot = {
      regions: [],
      cropProfiles: [],
      plots: [],
      marketPlots: [],
      agreements: [],
      plans: [],
      crops: [],
      alerts: [],
    };
    mockCroplandFetch(emptyRegionsSnapshot);
    const user = userEvent.setup({ delay: null });

    const { unmount } = render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['farmer', 'landowner']}
        activeRole="landowner"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'My Land Plots' }));
    const emptyFormRegion = await screen.findByRole('region', { name: 'Register Land Plot' });
    expect(
      within(emptyFormRegion).getByText(/No agro-ecological regions are available/i),
    ).toBeInTheDocument();
    const emptyRegionSelect = within(emptyFormRegion).getByLabelText('Agro-Ecological Region');
    expect(emptyRegionSelect).toBeDisabled();
    expect(emptyRegionSelect).toHaveValue('');
    expect(
      within(emptyFormRegion).getByRole('option', { name: 'Select an agro-ecological region' }),
    ).toBeInTheDocument();
    expect(
      within(emptyFormRegion).getByRole('button', { name: 'Register Land Plot' }),
    ).toBeDisabled();

    unmount();

    // Now render with regions available and verify inline field errors when submitting blank/unselected
    const snapshotWithRegions = buildSnapshot();
    snapshotWithRegions.plots = [];
    const fetchMock = mockCroplandFetch(snapshotWithRegions);

    render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['farmer', 'landowner']}
        activeRole="landowner"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'My Land Plots' }));
    const formRegion = await screen.findByRole('region', { name: 'Register Land Plot' });
    const regionSelect = within(formRegion).getByLabelText('Agro-Ecological Region');
    await user.selectOptions(regionSelect, '');
    await user.type(within(formRegion).getByLabelText(/Street Address Line 1/i), 'No. 1, Road');
    await user.type(within(formRegion).getByLabelText(/City \/ Town/i), 'Anuradhapura');
    await user.click(within(formRegion).getByRole('button', { name: 'Register Land Plot' }));

    expect(
      within(formRegion).getAllByText('Select a valid agro-ecological region.').length,
    ).toBeGreaterThan(0);
    expect(
      within(formRegion).getByText('Plot title must be at least 3 characters.'),
    ).toBeInTheDocument();
    expect(within(formRegion).getByLabelText('Plot Title')).toHaveAttribute('aria-invalid', 'true');

    // No POST /api/cropland/plots should have been sent
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => url === '/api/cropland/plots' && init?.method === 'POST',
      ),
    ).toBe(false);

    // Typing clears the inline error for that field
    await user.type(within(formRegion).getByLabelText('Plot Title'), 'Mihintale Block A');
    expect(
      within(formRegion).queryByText('Plot title must be at least 3 characters.'),
    ).not.toBeInTheDocument();
  });

  it('allows a landowner to upload land documents on a pending plot and auto-verifies it', async () => {
    const PENDING_PLOT_ID = '20000000-0000-4000-8000-000000000755';
    const snapshot = buildSnapshot();
    const basePlot = snapshot.plots[0]!;
    snapshot.plots = [
      basePlot,
      {
        ...basePlot,
        id: PENDING_PLOT_ID,
        title: 'Mihintale Pending Deed Parcel',
        parcelReference: 'ANP-PEND-55',
        deedReference: 'LR-PEND-55',
        ownershipStatus: 'pending',
        suitabilityStatus: 'pending',
        verificationStatus: 'pending',
        verifiedDate: undefined,
        availability: false,
      },
    ];

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/cropland/workspace') {
        return new Response(JSON.stringify(snapshot), { status: 200 });
      }
      if (url === `/api/cropland/plots/${PENDING_PLOT_ID}/documents` && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        const verifiedPlot = {
          ...snapshot.plots[1]!,
          ownershipStatus: 'verified' as const,
          suitabilityStatus: 'approved' as const,
          verificationStatus: 'verified' as const,
          verifiedDate: '2027-01-01T10:00:00Z',
          ownershipNotes: `Verified via uploaded Title Deed (${body.fileName})`,
          suitabilityNotes: `Verified via uploaded Title Deed (${body.fileName})`,
        };
        snapshot.plots = [basePlot, verifiedPlot];
        return new Response(JSON.stringify({ plot: verifiedPlot }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const user = userEvent.setup({ applyAccept: false });
    render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['landowner']}
        activeRole="landowner"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    // Overview starts at 1/2 Verified
    expect(await screen.findByText('1/2 Verified')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'My Land Plots' }));
    expect(await screen.findByText('Upload Documents')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Upload Land Documents' }));

    // Invalid file type shows inline error and resets file input
    const fileInput = screen.getByLabelText('Land verification document file') as HTMLInputElement;
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await user.upload(fileInput, badFile);
    expect(
      await screen.findByText(
        /Only PDF, JPEG, PNG, and WebP land verification files are supported/i,
      ),
    ).toBeInTheDocument();
    expect(fileInput.value).toBe('');

    // Valid PDF upload submits and transitions plot to Dual Verified
    const deedPdf = new File(['%PDF-1.4 title deed'], 'mihintale-deed.pdf', {
      type: 'application/pdf',
    });
    await user.upload(fileInput, deedPdf);
    await user.click(screen.getByRole('button', { name: 'Upload & Verify Plot' }));

    await waitFor(() => {
      const uploadCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === `/api/cropland/plots/${PENDING_PLOT_ID}/documents` && init?.method === 'POST',
      );
      expect(uploadCall).toBeDefined();
      const body = JSON.parse(String(uploadCall?.[1]?.body));
      expect(body.documentType).toBe('land_registration');
      expect(body.fileName).toBe('mihintale-deed.pdf');
      expect(body.mimeType).toBe('application/pdf');
      expect(body.fileDataUrl).toMatch(/^data:application\/pdf;base64,/);
    });

    expect(
      await screen.findByText(/Land Registry and Environmental verification are now approved/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Upload Documents')).not.toBeInTheDocument();
    });

    // Overview KPI increments to Dual Verified (all plots verified)
    await user.click(screen.getByRole('button', { name: 'Overview' }));
    expect(await screen.findByText('2 dual-verified · 0 pending')).toBeInTheDocument();
  }, 15000);

  it('allows Farmer to browse other landowners verified plots (hiding self-owned plots), submit a lease request, and lets Landowner approve it', async () => {
    const OTHER_OWNER_ID = '10000000-0000-4000-8000-000000000901';
    const OTHER_PLOT_ID = '20000000-0000-4000-8000-000000000901';
    const NEW_AGREEMENT_ID = '30000000-0000-4000-8000-000000000901';

    const snapshot = buildSnapshot();
    const ownVerifiedPlot = {
      ...snapshot.plots[0]!,
      ownerId: USER_ID,
      title: 'My Own Published Plot',
      verificationStatus: 'verified' as const,
      availability: true,
    };
    const otherOwnerPlot = {
      ...snapshot.plots[0]!,
      id: OTHER_PLOT_ID,
      ownerId: OTHER_OWNER_ID,
      ownerName: 'Saman Wickrama',
      ownerPhone: '+94 77 555 6677',
      title: 'Dambulla Verified Canal Plot',
      parcelReference: 'DMB-901',
      locationAddress: 'Dambulla, Matale',
      extent: 5,
      extentUnit: 'acres' as const,
      verificationStatus: 'verified' as const,
      availability: true,
      leaseRateLkr: 80000,
      minLeaseMonths: 4,
      maxLeaseMonths: 18,
    };
    snapshot.plots = [ownVerifiedPlot, otherOwnerPlot];
    // Include both self-owned and other-owned in marketPlots to verify self-owned plot is filtered out
    snapshot.marketPlots = [ownVerifiedPlot, otherOwnerPlot];
    snapshot.agreements = [];

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/cropland/workspace') {
        return new Response(JSON.stringify(snapshot), { status: 200 });
      }
      if (url === '/api/cropland/agreements' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        const created = {
          id: NEW_AGREEMENT_ID,
          landId: body.landId,
          plotTitle: otherOwnerPlot.title,
          parcelReference: otherOwnerPlot.parcelReference,
          plotOwnerId: OTHER_OWNER_ID,
          plotOwnerName: otherOwnerPlot.ownerName,
          plotOwnerPhone: otherOwnerPlot.ownerPhone,
          extentUnit: otherOwnerPlot.extentUnit,
          farmerId: USER_ID,
          farmerName: dualRoleUser.name,
          farmerPhone: dualRoleUser.mobile,
          agreementType: body.agreementType,
          requestedExtent: body.requestedExtent,
          leaseMonths: body.leaseMonths,
          startDate: body.startDate,
          endDate: '2027-07-01',
          proposedCrop: body.proposedCrop,
          description: body.description ?? '',
          status: 'pending' as const,
          profitSharePercentage: body.profitSharePercentage ?? 0,
          fixedAmountLkr: body.fixedAmountLkr ?? 0,
          ownerNotes: '',
          createdAt: '2027-01-01T10:00:00Z',
          updatedAt: '2027-01-01T10:00:00Z',
        };
        snapshot.agreements = [created];
        return new Response(JSON.stringify({ agreement: created }), { status: 201 });
      }
      if (
        url === `/api/cropland/agreements/${NEW_AGREEMENT_ID}/decision` &&
        init?.method === 'POST'
      ) {
        const approved = { ...snapshot.agreements[0]!, status: 'active' as const };
        snapshot.agreements = [approved];
        return new Response(JSON.stringify({ agreement: approved }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const user = userEvent.setup({ delay: null });

    // 1. Farmer browses Available Verified Land -> self-owned plot hidden, other landowner's plot selectable
    const { unmount } = render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['farmer', 'landowner']}
        activeRole="farmer"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Leasing & Land' }));
    expect(
      await screen.findByRole('heading', { name: 'Available Verified Land' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Dambulla Verified Canal Plot/)).toBeInTheDocument();
    expect(screen.queryByText(/My Own Published Plot/)).not.toBeInTheDocument();

    // Submit lease request
    await user.click(screen.getByRole('button', { name: 'Submit Lease Request' }));
    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        ([url, init]) => url === '/api/cropland/agreements' && init?.method === 'POST',
      );
      expect(postCall).toBeDefined();
      const body = JSON.parse(String(postCall?.[1]?.body));
      expect(body.landId).toBe(OTHER_PLOT_ID);
    });
    expect(
      await screen.findByText(/Lease request submitted to the plot owner/i),
    ).toBeInTheDocument();
    unmount();

    // 2. Landowner (Saman Wickrama) receives and approves the lease request
    render(
      <CroplandRoleWorkspace
        user={{
          id: OTHER_OWNER_ID,
          name: 'Saman Wickrama',
          mobile: '+94 77 555 6677',
          status: 'active',
          roles: ['landowner'],
          permissions: [],
        }}
        roles={['landowner']}
        activeRole="landowner"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Leases & Agreements' }));
    expect(await screen.findByText(/Dambulla Verified Canal Plot/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve Lease' }));
    await waitFor(() => {
      expect(snapshot.agreements[0]?.status).toBe('active');
    });
  }, 15000);

  it('deduplicates Active Plots (1 plot with 4 active crops) while listing all 4 crops under My Active Crops', async () => {
    const snapshot = buildSnapshot();
    const singlePlot = { ...snapshot.plots[0]!, id: PLOT_VERIFIED_ID, title: 'Multi-Crop Block A' };
    const baseCrop = snapshot.crops[0]!;
    snapshot.plots = [singlePlot];
    snapshot.agreements = [];
    snapshot.crops = [
      {
        ...baseCrop,
        id: '50000000-0000-4000-8000-000000000911',
        landId: PLOT_VERIFIED_ID,
        plotTitle: singlePlot.title,
        cropName: 'Paddy',
        variety: 'Bg 352',
        plantedExtent: 1.0,
      },
      {
        ...baseCrop,
        id: '50000000-0000-4000-8000-000000000912',
        landId: PLOT_VERIFIED_ID,
        plotTitle: singlePlot.title,
        cropName: 'Maize',
        variety: 'Pacific 999',
        plantedExtent: 0.5,
      },
      {
        ...baseCrop,
        id: '50000000-0000-4000-8000-000000000913',
        landId: PLOT_VERIFIED_ID,
        plotTitle: singlePlot.title,
        cropName: 'Chilli',
        variety: 'MICH HY1',
        plantedExtent: 0.5,
      },
      {
        ...baseCrop,
        id: '50000000-0000-4000-8000-000000000914',
        landId: PLOT_VERIFIED_ID,
        plotTitle: singlePlot.title,
        cropName: 'Big Onion',
        variety: 'Dambulla Red',
        plantedExtent: 0.5,
      },
    ];
    mockCroplandFetch(snapshot);

    render(
      <CroplandRoleWorkspace
        user={dualRoleUser}
        roles={['farmer']}
        activeRole="farmer"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    expect(await screen.findByRole('heading', { name: 'Listed Plots' })).toBeInTheDocument();
    expect(screen.getByText('4 Crops')).toBeInTheDocument();
    expect(screen.getByText('4 crops')).toBeInTheDocument();
    expect(screen.getByText('(4 active crops)')).toBeInTheDocument();
    expect(screen.getByText('Paddy (Bg 352)')).toBeInTheDocument();
    expect(screen.getByText('Maize (Pacific 999)')).toBeInTheDocument();
    expect(screen.getByText('Chilli (MICH HY1)')).toBeInTheDocument();
    expect(screen.getByText('Big Onion (Dambulla Red)')).toBeInTheDocument();
  });
});
