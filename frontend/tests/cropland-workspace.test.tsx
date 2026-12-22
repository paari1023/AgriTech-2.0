import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CroplandWorkspace } from '@/features/cropland/components/cropland-workspace';
import { DashboardSessionProvider } from '@/lib/dashboard-session';
import type { RoleCode, UserProfile } from '@/types/auth';
import type { CroplandWorkspaceSnapshot } from '@/types/cropland';

const REGION_ID = '11111111-1111-4111-8111-111111111101';
const PLOT_ID = '20000000-0000-4000-8000-000000000001';
const PLAN_ID = '40000000-0000-4000-8000-000000000001';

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
    cropProfiles: [
      {
        id: '22222222-2222-4222-8222-222222222201',
        regionId: REGION_ID,
        cropName: 'Paddy',
        recommendedVarieties: ['Bg 352'],
        standardDaysToHarvest: 105,
        expectedYieldPerAcreKg: 2200,
        optimalSoilTypes: ['clay'],
        waterRequirement: 'high',
      },
    ],
    plots: [
      {
        id: PLOT_ID,
        ownerId: '10000000-0000-4000-8000-000000000099',
        regionId: REGION_ID,
        regionName: 'Anuradhapura',
        title: 'Nachchaduwa Canal Plot',
        parcelReference: 'ANP-NC-09',
        deedReference: 'LR-55120',
        locationAddress: 'Nachchaduwa, Anuradhapura',
        extent: 4,
        extentUnit: 'acres',
        soilType: 'clay',
        irrigationSource: 'canal',
        description: 'Irrigated paddy land',
        ownershipStatus: 'pending',
        ownershipNotes: '',
        suitabilityStatus: 'approved',
        suitabilityNotes: '',
        verificationStatus: 'partially_verified',
        availability: false,
        leaseRateLkr: 70000,
        minLeaseMonths: 4,
        maxLeaseMonths: 12,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
    marketPlots: [],
    agreements: [],
    plans: [
      {
        id: PLAN_ID,
        landId: PLOT_ID,
        plotTitle: 'Nachchaduwa Canal Plot',
        extentUnit: 'acres',
        farmerId: '10000000-0000-4000-8000-000000000088',
        title: 'Maha Paddy Submission',
        season: 'Maha',
        selectedCropName: 'Paddy',
        selectedVariety: 'Bg 352',
        aiSuggestedCrop: 'Paddy',
        aiRecommendationScore: 95,
        plantingStartDate: '2026-12-12',
        plantingEndDate: '2026-12-18',
        cultivableExtent: 3,
        expectedYieldKg: 6600,
        irrigationPlan: 'Canal rotation',
        fertilizerPlan: 'Balanced NPK',
        farmerNotes: '',
        approvalStatus: 'submitted',
        officerNotes: '',
        revisionNumber: 1,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
    crops: [],
    alerts: [],
  };
}

function renderWithRole(role: RoleCode, userId = '10000000-0000-4000-8000-000000000001') {
  const user: UserProfile = {
    id: userId,
    name: 'Test Stakeholder',
    mobile: '+94771234567',
    status: 'active',
    roles: [role],
    permissions: [],
  };
  return render(
    <DashboardSessionProvider value={{ user, activeRole: role, roles: [role] }}>
      <CroplandWorkspace />
    </DashboardSessionProvider>,
  );
}

describe('CroplandWorkspace', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lets a landowner register a new land plot via POST /api/cropland/plots', async () => {
    const snapshot = buildSnapshot();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/cropland/workspace') {
        return new Response(JSON.stringify(snapshot), { status: 200 });
      }
      if (url === '/api/cropland/plots' && init?.method === 'POST') {
        return new Response(JSON.stringify({ plot: snapshot.plots[0] }), { status: 201 });
      }
      return new Response(JSON.stringify({ error: 'Unexpected call' }), { status: 500 });
    });

    const user = userEvent.setup();
    renderWithRole('landowner');

    expect(await screen.findByRole('heading', { name: 'Register Land Plot' })).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/Kalawewa Left Bank/), 'Mihintale Terrace Plot');
    await user.type(screen.getByPlaceholderText('ANP-2026-14'), 'ANP-MH-22');
    await user.type(screen.getByPlaceholderText('LR-NC-88412'), 'LR-MH-9912');
    await user.type(
      screen.getByPlaceholderText('Village, DS Division, District'),
      'Mihintale, Anuradhapura',
    );
    await user.click(screen.getByRole('button', { name: 'Register Land Plot' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/cropland/plots',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    expect(await screen.findByText(/queued for Land Registry/i)).toBeInTheDocument();
  });

  it('allows a Land Registry Officer to verify deed ownership on non-owned plots', async () => {
    const snapshot = buildSnapshot();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/cropland/workspace') {
        return new Response(JSON.stringify(snapshot), { status: 200 });
      }
      if (url === `/api/cropland/plots/${PLOT_ID}/verify-ownership` && init?.method === 'POST') {
        return new Response(JSON.stringify({ plot: snapshot.plots[0] }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'Unexpected call' }), { status: 500 });
    });

    const user = userEvent.setup();
    renderWithRole('land_registry_officer');

    expect(
      await screen.findByRole('heading', { name: 'Land Registry Ownership Verification Queue' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Review Title Ownership' }));
    await user.type(
      screen.getByPlaceholderText(/Folio reference/),
      'Verified against Anuradhapura registry extract.',
    );
    await user.click(screen.getByRole('button', { name: 'Record Official Decision' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/cropland/plots/${PLOT_ID}/verify-ownership`,
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('routes Agriculture Officers to Cultivation Plans and records plan approval', async () => {
    const snapshot = buildSnapshot();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/cropland/workspace') {
        return new Response(JSON.stringify(snapshot), { status: 200 });
      }
      if (url === `/api/cropland/plans/${PLAN_ID}/review` && init?.method === 'POST') {
        return new Response(JSON.stringify({ plan: snapshot.plans[0] }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'Unexpected call' }), { status: 500 });
    });

    const user = userEvent.setup();
    renderWithRole('agriculture_officer');

    expect(
      await screen.findByRole('heading', { name: 'Agriculture Officer Plan Approval Queue' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Review Cultivation Plan' }));
    await user.type(
      screen.getByPlaceholderText(/Agronomic approval remarks/),
      'Approved for Maha irrigated paddy.',
    );
    await user.click(screen.getByRole('button', { name: 'Confirm Review Decision' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/cropland/plans/${PLAN_ID}/review`,
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('displays PHI countdown badge, completes seasonal tasks, renders growth timeline, and previews Harvest Batch Passport', async () => {
    const farmerId = '10000000-0000-4000-8000-000000000001';
    const cropId = '50000000-0000-4000-8000-000000000001';
    const taskId = '60000000-0000-4000-8000-000000000001';
    const harvestId = '70000000-0000-4000-8000-000000000001';
    const snapshot = buildSnapshot();
    snapshot.crops = [
      {
        id: cropId,
        planId: PLAN_ID,
        planTitle: 'Maha Paddy Submission',
        landId: PLOT_ID,
        plotTitle: 'Nachchaduwa Canal Plot',
        farmerId,
        cropName: 'Paddy',
        variety: 'Bg 352',
        plantedExtent: 3,
        plantedDate: '2026-12-01',
        daysToHarvest: 105,
        expectedHarvestDate: '2027-03-16',
        predictedYieldKg: 6600,
        growthStage: 'flowering',
        healthStatus: 'healthy',
        alertLevel: 'none',
        alertMessage: 'On track.',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/cropland/workspace') {
        return new Response(JSON.stringify(snapshot), { status: 200 });
      }
      if (url === `/api/cropland/crops/${cropId}/observations`) {
        return new Response(JSON.stringify({ observations: [] }), { status: 200 });
      }
      if (url === `/api/cropland/crops/${cropId}/harvests`) {
        return new Response(
          JSON.stringify({
            harvests: [
              {
                id: harvestId,
                cropId,
                recordedBy: farmerId,
                batchReference: 'ANP-BATCH-77',
                predictedQtyKg: 6600,
                actualQtyKg: 6720,
                lossQtyKg: 40,
                harvestDate: '2027-03-20',
                qualityGrade: 'A',
                surplusQtyKg: 80,
                harvestStatus: 'partial',
                unit: 'kg',
                notes: '',
                createdAt: '2027-03-20T00:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === `/api/cropland/crops/${cropId}/tasks`) {
        return new Response(
          JSON.stringify({
            tasks: [
              {
                id: taskId,
                cropId,
                createdBy: farmerId,
                taskType: 'fertilizer',
                title: 'Split Top-Dressing Nutrient Application',
                description: 'Apply scheduled top-dressing',
                dueDate: '2026-12-20',
                status: 'pending',
                autoGenerated: true,
                createdAt: '2026-12-01T00:00:00Z',
                updatedAt: '2026-12-01T00:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === `/api/cropland/tasks/${taskId}/status` && init?.method === 'PATCH') {
        return new Response(
          JSON.stringify({
            task: {
              id: taskId,
              cropId,
              createdBy: farmerId,
              taskType: 'fertilizer',
              title: 'Split Top-Dressing Nutrient Application',
              description: '',
              dueDate: '2026-12-20',
              status: 'completed',
              autoGenerated: true,
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-08T00:00:00Z',
            },
          }),
          { status: 200 },
        );
      }
      if (url === `/api/cropland/plots/${PLOT_ID}/soil-readings`) {
        return new Response(
          JSON.stringify({
            readings: [
              {
                id: 'soil-1',
                landId: PLOT_ID,
                recordedBy: farmerId,
                phLevel: 6.3,
                moisturePct: 47,
                npkNotes: 'Optimal pH',
                recordedAt: '2026-12-07T00:00:00Z',
                createdAt: '2026-12-07T00:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === `/api/cropland/crops/${cropId}/inputs`) {
        return new Response(
          JSON.stringify({
            inputs: [
              {
                id: 'in-1',
                cropId,
                recordedBy: farmerId,
                inputType: 'pesticide',
                productName: 'Mancozeb 80WP',
                quantity: 1.5,
                unit: 'kg',
                appliedDate: '2026-12-05',
                preHarvestIntervalDays: 14,
                safeHarvestDate: '2026-12-19',
                notes: '',
                phiActive: true,
                phiRemainingDays: 11,
                createdAt: '2026-12-05T00:00:00Z',
              },
            ],
            phiStatus: {
              clear: false,
              latestSafeHarvestDate: '2026-12-19',
              remainingDays: 11,
              blockingProduct: 'Mancozeb 80WP',
              blockingApplicationId: 'in-1',
            },
          }),
          { status: 200 },
        );
      }
      if (url === `/api/cropland/crops/${cropId}/timeline`) {
        return new Response(
          JSON.stringify({
            timeline: {
              crop: snapshot.crops[0],
              phiStatus: { clear: false, remainingDays: 11 },
              milestones: [
                { stage: 'seedling', label: 'Seedling', status: 'completed', summary: 'Planted' },
                {
                  stage: 'vegetative',
                  label: 'Vegetative',
                  status: 'completed',
                  summary: 'Healthy',
                },
                { stage: 'flowering', label: 'Flowering', status: 'current', summary: 'Active' },
                { stage: 'maturity', label: 'Maturity', status: 'upcoming', summary: 'Target' },
              ],
              trends: [],
              observations: [],
            },
          }),
          { status: 200 },
        );
      }
      if (url === `/api/cropland/harvests/${harvestId}/passport`) {
        return new Response(
          JSON.stringify({
            passport: {
              passportVersion: '1.0',
              generatedAt: '2027-03-20T00:00:00Z',
              harvest: {
                id: harvestId,
                cropId,
                recordedBy: farmerId,
                batchReference: 'ANP-BATCH-77',
                predictedQtyKg: 6600,
                actualQtyKg: 6720,
                lossQtyKg: 40,
                harvestDate: '2027-03-20',
                qualityGrade: 'A',
                surplusQtyKg: 80,
                harvestStatus: 'partial',
                unit: 'kg',
                notes: '',
                createdAt: '2027-03-20T00:00:00Z',
              },
              crop: {
                cropId,
                cropName: 'Paddy',
                variety: 'Bg 352',
                plantedDate: '2026-12-01',
                plantedExtent: 3,
                extentUnit: 'acres',
                growthStage: 'flowering',
                healthStatus: 'healthy',
              },
              plot: {
                landId: PLOT_ID,
                title: 'Nachchaduwa Canal Plot',
                parcelReference: 'ANP-NC-09',
                deedReference: 'LR-55120',
                regionName: 'Anuradhapura',
                locationAddress: 'Nachchaduwa',
                soilType: 'clay',
                irrigationSource: 'canal',
                ownershipStatus: 'verified',
                suitabilityStatus: 'approved',
                verificationStatus: 'verified',
              },
              cultivationPlan: {
                planId: PLAN_ID,
                title: 'Maha Paddy Submission',
                season: 'Maha',
                approvalStatus: 'approved',
                aiSuggestedCrop: 'Paddy',
                aiRecommendationScore: 95,
                revisionNumber: 1,
              },
              inputCompliance: {
                totalApplications: 1,
                pesticideApplications: 1,
                latestSafeHarvestDate: '2026-12-19',
                phiCompliantAtHarvest: true,
                applications: [],
              },
              healthHistory: {
                observationCount: 2,
                detectedIssues: [],
                maxSeverity: 'none',
                latestCanopyVigorPct: 91,
                readyForDownstream: true,
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ error: 'Unexpected call' }), { status: 500 });
    });

    const user = userEvent.setup();
    renderWithRole('farmer', farmerId);

    await user.click(await screen.findByRole('button', { name: 'Crop Growth & Harvests' }));

    expect(await screen.findByTestId('phi-status-badge')).toHaveTextContent(
      /PHI Active · 11d left/,
    );
    expect(await screen.findByText('Split Top-Dressing Nutrient Application')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Complete' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/cropland/tasks/${taskId}/status`,
        expect.objectContaining({ method: 'PATCH' }),
      );
    });

    await user.click(screen.getByRole('tab', { name: /Growth Timeline/ }));
    expect(await screen.findByText('Seedling')).toBeInTheDocument();
    expect(screen.getByText('Maturity')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Batch Passports/ }));
    await user.click(screen.getByRole('button', { name: /Inspect Passport · ANP-BATCH-77/ }));
    expect(await screen.findByText(/Cleared for Market & Logistics/)).toBeInTheDocument();
    expect(screen.getByText(/PHI Elapsed & Compliant/)).toBeInTheDocument();
  });
});
