import { test, expect } from './fixtures';

const farmerUser = {
  id: '10000000-0000-4000-8000-000000000501',
  name: 'Nimal Perera',
  mobile: '+94771234567',
  status: 'active',
  roles: ['farmer', 'landowner'],
  permissions: [],
};

const REGION_ID = '11111111-1111-4111-8111-111111111101';
const MARKET_PLOT_ID = '20000000-0000-4000-8000-000000000501';
const OWN_PLOT_ID = '20000000-0000-4000-8000-000000000502';
const PLAN_ID = '40000000-0000-4000-8000-000000000501';
const CROP_ID = '50000000-0000-4000-8000-000000000501';

test.describe('Cropland workspace vertical workflows', () => {
  test('supports land registration, lease requests, agronomic plan recommendations, and crop harvest recording', async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        name: 'agri_session',
        value: 'playwright-cropland-session',
        url: 'http://127.0.0.1:3000',
      },
    ]);

    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: farmerUser }),
      }),
    );

    const workspaceState = {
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
          id: OWN_PLOT_ID,
          ownerId: farmerUser.id,
          regionId: REGION_ID,
          regionName: 'Anuradhapura',
          title: 'Own Verified Paddy Field',
          parcelReference: 'ANP-OWN-01',
          deedReference: 'LR-OWN-100',
          locationAddress: 'Mihintale, Anuradhapura',
          extent: 3,
          extentUnit: 'acres',
          soilType: 'clay',
          irrigationSource: 'canal',
          description: '',
          ownershipStatus: 'verified',
          ownershipNotes: 'Verified',
          suitabilityStatus: 'approved',
          suitabilityNotes: 'Approved',
          verificationStatus: 'verified',
          availability: false,
          leaseRateLkr: 50000,
          minLeaseMonths: 4,
          maxLeaseMonths: 12,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
      marketPlots: [
        {
          id: MARKET_PLOT_ID,
          ownerId: '10000000-0000-4000-8000-000000000999',
          regionId: REGION_ID,
          regionName: 'Anuradhapura',
          title: 'Kalawewa Lease Parcel',
          parcelReference: 'ANP-KW-88',
          deedReference: 'LR-KW-889',
          locationAddress: 'Kalawewa, Anuradhapura',
          extent: 5,
          extentUnit: 'acres',
          soilType: 'clay',
          irrigationSource: 'canal',
          description: '',
          ownershipStatus: 'verified',
          ownershipNotes: '',
          suitabilityStatus: 'approved',
          suitabilityNotes: '',
          verificationStatus: 'verified',
          availability: true,
          leaseRateLkr: 85000,
          minLeaseMonths: 4,
          maxLeaseMonths: 12,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
      agreements: [] as Array<Record<string, unknown>>,
      plans: [
        {
          id: PLAN_ID,
          landId: OWN_PLOT_ID,
          plotTitle: 'Own Verified Paddy Field',
          extentUnit: 'acres',
          farmerId: farmerUser.id,
          title: 'Approved Maha Paddy Plan',
          season: 'Maha',
          selectedCropName: 'Paddy',
          selectedVariety: 'Bg 352',
          aiSuggestedCrop: 'Paddy',
          aiRecommendationScore: 95,
          plantingStartDate: '2026-12-05',
          plantingEndDate: '2026-12-12',
          cultivableExtent: 3,
          expectedYieldKg: 6600,
          irrigationPlan: 'Canal',
          fertilizerPlan: 'DOA NPK',
          farmerNotes: '',
          approvalStatus: 'approved',
          officerNotes: 'Approved.',
          revisionNumber: 1,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
      crops: [
        {
          id: CROP_ID,
          planId: PLAN_ID,
          planTitle: 'Approved Maha Paddy Plan',
          landId: OWN_PLOT_ID,
          plotTitle: 'Own Verified Paddy Field',
          farmerId: farmerUser.id,
          cropName: 'Paddy',
          variety: 'Bg 352',
          plantedExtent: 3,
          plantedDate: '2026-12-06',
          daysToHarvest: 105,
          expectedHarvestDate: '2027-03-21',
          predictedYieldKg: 6600,
          growthStage: 'maturation',
          healthStatus: 'healthy',
          alertLevel: 'upcoming_harvest',
          alertMessage: 'Upcoming harvest in 5 day(s).',
          createdAt: '2026-12-06T00:00:00Z',
          updatedAt: '2026-12-06T00:00:00Z',
        },
      ],
      alerts: [
        {
          cropId: CROP_ID,
          cropName: 'Paddy',
          variety: 'Bg 352',
          plotTitle: 'Own Verified Paddy Field',
          growthStage: 'maturation',
          healthStatus: 'healthy',
          alertLevel: 'upcoming_harvest',
          alertMessage: 'Upcoming harvest in 5 day(s).',
          expectedHarvestDate: '2027-03-21',
          predictedYieldKg: 6600,
          daysRemaining: 5,
        },
      ],
    };

    await page.route('**/api/cropland/workspace', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(workspaceState),
      }),
    );

    await page.route('**/api/cropland/plots/*/recommendations*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          recommendations: [
            {
              cropProfileId: '22222222-2222-4222-8222-222222222201',
              cropName: 'Paddy',
              recommendedVarieties: ['Bg 352'],
              score: 96,
              standardDaysToHarvest: 105,
              expectedYieldKg: 6600,
              waterRequirement: 'high',
              rationale: 'Clay soil and canal water match irrigated paddy.',
            },
          ],
        }),
      }),
    );

    await page.route('**/api/cropland/agreements', (route) =>
      route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          agreement: {
            id: '30000000-0000-4000-8000-000000000501',
            landId: MARKET_PLOT_ID,
            farmerId: farmerUser.id,
            agreementType: 'fixed_lease',
            requestedExtent: 2,
            leaseMonths: 6,
            startDate: '2026-12-10',
            endDate: '2027-06-10',
            proposedCrop: 'Paddy',
            description: '',
            status: 'pending',
            profitSharePercentage: 0,
            fixedAmountLkr: 65000,
            ownerNotes: '',
            createdAt: '2026-12-07T00:00:00Z',
            updatedAt: '2026-12-07T00:00:00Z',
          },
        }),
      }),
    );

    let savedObservations: unknown[] = [];
    await page.route('**/api/cropland/crops/*/observations', (route) => {
      if (route.request().method() === 'POST') {
        const createdObs = {
          id: 'obs-e2e-1',
          cropId: CROP_ID,
          recordedBy: farmerUser.id,
          observedDate: '2027-03-18T00:00:00Z',
          stageObserved: 'maturation',
          imagePath: '',
          leafDiscoloration: 'none',
          lesionCoveragePct: 0,
          canopyVigorPct: 92,
          issueType: 'healthy',
          severity: 'none',
          aiDetectionScore: 0.96,
          recommendedAction: 'Canopy healthy — ready for harvest preparation.',
          notes: '',
        };
        savedObservations = [createdObs];
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            observation: createdObs,
            crop: workspaceState.crops[0],
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ observations: savedObservations }),
      });
    });

    await page.route('**/api/cropland/agreements', (route) => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() as {
          landId?: string;
          agreementType?: string;
          requestedExtent?: number;
          leaseMonths?: number;
          startDate?: string;
          proposedCrop?: string;
          fixedAmountLkr?: number;
          profitSharePercentage?: number;
        };
        const createdAgreement = {
          id: '30000000-0000-4000-8000-000000000599',
          landId: body.landId ?? MARKET_PLOT_ID,
          plotTitle: 'Kalawewa Lease Parcel',
          parcelReference: 'ANP-KW-88',
          plotOwnerId: '10000000-0000-4000-8000-000000000999',
          extentUnit: 'acres',
          farmerId: farmerUser.id,
          agreementType: body.agreementType ?? 'fixed_lease',
          requestedExtent: body.requestedExtent ?? 2,
          leaseMonths: body.leaseMonths ?? 6,
          startDate: body.startDate ?? '2027-02-01',
          endDate: '2027-08-01',
          proposedCrop: body.proposedCrop ?? 'Paddy',
          description: '',
          status: 'pending',
          profitSharePercentage: body.profitSharePercentage ?? 0,
          fixedAmountLkr: body.fixedAmountLkr ?? 50000,
          ownerNotes: '',
          createdAt: '2027-01-01T10:00:00Z',
          updatedAt: '2027-01-01T10:00:00Z',
        };
        workspaceState.agreements = [createdAgreement];
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ agreement: createdAgreement }),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.route('**/api/cropland/crops', (route) => {
      if (route.request().method() === 'POST') {
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            crop: {
              ...workspaceState.crops[0],
              id: '50000000-0000-4000-8000-000000000509',
              growthStage: 'germination',
            },
          }),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.route('**/api/cropland/crops/*/tasks', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          tasks: [
            {
              id: '70000000-0000-4000-8000-000000000501',
              cropId: CROP_ID,
              createdBy: farmerUser.id,
              taskType: 'harvest_window',
              title: 'Pre-Harvest PHI Audit & Harvest Readiness Prep',
              description: 'Verify crates and PHI clearance.',
              dueDate: '2027-03-16',
              status: 'pending',
              autoGenerated: true,
              createdAt: '2026-12-06T00:00:00Z',
              updatedAt: '2026-12-06T00:00:00Z',
            },
          ],
        }),
      }),
    );

    await page.route('**/api/cropland/plots/*/soil-readings', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ readings: [] }),
      }),
    );

    await page.route('**/api/cropland/crops/*/inputs', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          inputs: [],
          phiStatus: { clear: true, remainingDays: 0 },
        }),
      }),
    );

    await page.route('**/api/cropland/crops/*/timeline', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          timeline: {
            crop: workspaceState.crops[0],
            phiStatus: { clear: true, remainingDays: 0 },
            milestones: [
              { stage: 'seedling', label: 'Seedling', status: 'completed', summary: 'Planted' },
              { stage: 'vegetative', label: 'Vegetative', status: 'completed', summary: 'Healthy' },
              { stage: 'flowering', label: 'Flowering', status: 'completed', summary: 'Healthy' },
              { stage: 'maturity', label: 'Maturity', status: 'current', summary: 'Harvest due' },
            ],
            trends: [],
            observations: [],
          },
        }),
      }),
    );

    let savedHarvests: unknown[] = [];
    await page.route('**/api/cropland/crops/*/harvests', (route) => {
      if (route.request().method() === 'POST') {
        const createdHarvest = {
          id: '60000000-0000-4000-8000-000000000501',
          cropId: CROP_ID,
          recordedBy: farmerUser.id,
          batchReference: 'HRV-M26-10',
          predictedQtyKg: 6600,
          actualQtyKg: 6750,
          lossQtyKg: 50,
          harvestDate: '2027-03-21',
          qualityGrade: 'A',
          surplusQtyKg: 100,
          harvestStatus: 'completed',
          unit: 'kg',
          notes: 'Clean morning harvest with low moisture.',
          createdAt: '2027-03-21T00:00:00Z',
        };
        savedHarvests = [createdHarvest];
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            harvest: createdHarvest,
            crop: { ...workspaceState.crops[0], growthStage: 'harvested' },
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ harvests: savedHarvests }),
      });
    });

    await page.route('**/api/cropland/harvests/*/passport', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          passport: {
            passportVersion: '1.0',
            generatedAt: '2027-03-21T09:00:00Z',
            harvest: savedHarvests[0] ?? {
              id: '60000000-0000-4000-8000-000000000501',
              cropId: CROP_ID,
              recordedBy: farmerUser.id,
              batchReference: 'HRV-M26-10',
              predictedQtyKg: 6600,
              actualQtyKg: 6750,
              lossQtyKg: 50,
              harvestDate: '2027-03-21',
              qualityGrade: 'A',
              surplusQtyKg: 100,
              harvestStatus: 'completed',
              unit: 'kg',
              notes: '',
              createdAt: '2027-03-21T00:00:00Z',
            },
            crop: {
              cropId: CROP_ID,
              cropName: 'Paddy',
              variety: 'Bg 352',
              plantedDate: '2026-12-06',
              expectedHarvestDate: '2027-03-21',
              growthStage: 'harvested',
              healthStatus: 'healthy',
            },
            cultivationPlan: {
              planId: PLAN_ID,
              title: 'Approved Maha Paddy Plan',
              season: 'Maha',
              approvalStatus: 'approved',
              aiSuggestedCrop: 'Paddy',
              aiRecommendationScore: 95,
              revisionNumber: 1,
            },
            plot: {
              plotId: OWN_PLOT_ID,
              title: 'Own Verified Paddy Field',
              parcelReference: 'ANP-OWN-01',
              deedReference: 'LR-OWN-100',
              extentUnit: 'acres',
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
              maxSeverity: 'none',
              latestCanopyVigorPct: 92,
              readyForDownstream: true,
            },
          },
        }),
      }),
    );

    const openNavItem = async (name: string) => {
      const mobile = (page.viewportSize()?.width ?? 1280) <= 820;
      if (mobile) {
        const menuButton = page.getByRole('button', { name: 'Open navigation' });
        if ((await menuButton.getAttribute('aria-expanded')) !== 'true') {
          await menuButton.click();
        }
      }
      await page.getByRole('button', { name, exact: true }).click();
    };

    await page.goto('/dashboard/cropland');

    await expect(page.getByRole('heading', { name: 'Welcome back, Nimal!' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Listed Plots' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'My Active Crops' })).toBeVisible();
    await expect(page.getByText('1 crop', { exact: true })).toBeVisible();
    await expect(page.locator('.cl-region-pill')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Coming soon' })).toHaveCount(0);
    await expect(page.getByText(/Own Verified Paddy Field/).first()).toBeVisible();

    // Leasing & Land: Farmer browses Available Verified Land, submits a lease request, and sees My Lease Requests
    await openNavItem('Leasing & Land');
    await expect(page.getByRole('heading', { name: 'Available Verified Land' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Request a Verified Land Lease' }),
    ).toBeVisible();
    await expect(page.getByText(/Kalawewa Lease Parcel/)).toBeVisible();
    await page.getByRole('button', { name: 'Submit Lease Request' }).click();
    await expect(page.getByText('Lease request submitted to the plot owner.')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'My Lease Requests & Active Tenures' }),
    ).toBeVisible();

    // Cultivation planning recommendation workflow (no Close button inside card, bottom Browse CTA intact)
    await openNavItem('Cultivation Plans');
    await page.getByRole('button', { name: 'New Cultivation Plan' }).click();
    await expect(
      page
        .getByRole('region', { name: 'Cultivation plan editor' })
        .getByRole('button', { name: 'Close' }),
    ).toHaveCount(0);
    await expect(page.getByText('Agronomic Recommendations')).toBeVisible();
    await page.getByRole('button', { name: /Use Paddy/ }).click();
    await expect(page.getByText('Find a Verified Land Plot to Lease')).toBeVisible();

    // Crop monitoring, seasonal tasks, PHI clearance badge, AI scan, harvest & Batch Passport workflow
    await openNavItem('Crop Growth & Harvests');
    await expect(page.getByText(/Upcoming harvest in 5 day\(s\)\./)).toBeVisible();
    await expect(page.getByTestId('phi-status-badge')).toHaveText('PHI Clear for Harvest');
    await expect(page.getByText('Pre-Harvest PHI Audit & Harvest Readiness Prep')).toBeVisible();

    // Register Planted Crop form syncs extent & unit from approved plan
    await page.getByRole('button', { name: 'Plant Crop' }).click();
    await expect(page.getByLabel('Planted Extent (Acres)')).toHaveValue('3');
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    // AI Leaf Diagnostic inspection scan
    await page.getByRole('button', { name: 'Run Diagnostic Scan' }).click();
    await expect(page.getByText(/Diagnostic scan complete: Healthy/i)).toBeVisible();

    // Record Final Harvest with confirmation dialog
    await page.getByRole('button', { name: 'Log Harvest Output' }).click();
    await page.getByPlaceholder('HRV-2027-001').fill('HRV-M26-10');
    await page.getByLabel('Actual Harvest (kg)').fill('6750');
    await page.getByLabel('Harvest Notes').fill('Clean morning harvest with low moisture.');
    await page.getByRole('button', { name: 'Record Harvest Batch' }).click();
    await expect(page.getByText('Confirm Final Harvest?')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm Final Harvest' }).click();
    await expect(page.getByText('Harvest batch HRV-M26-10 recorded.')).toBeVisible();

    // Inspect generated Harvest Batch Passport
    await page.getByRole('tab', { name: /Batch Passport/i }).click();
    await page.getByRole('button', { name: /Inspect Passport · HRV-M26-10/i }).click();
    await expect(page.getByRole('article', { name: 'Harvest Batch Passport' })).toBeVisible();
    await expect(page.getByText(/PHI Elapsed & Compliant/i)).toBeVisible();
  });

  test('supports landowner plot registration, lease term editing, unlist confirmation, and lease approval/rejection', async ({
    context,
    page,
  }) => {
    const landownerUser = {
      id: '10000000-0000-4000-8000-000000000501',
      name: 'Nimal Perera',
      mobile: '+94771234567',
      status: 'active',
      roles: ['landowner'],
      permissions: [],
    };
    const PENDING_LEASE_ID = '30000000-0000-4000-8000-000000000601';

    await context.addCookies([
      {
        name: 'agri_session',
        value: 'playwright-cropland-landowner-session',
        url: 'http://127.0.0.1:3000',
      },
    ]);

    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: landownerUser }),
      }),
    );

    const landownerSnapshot = {
      regions: [
        {
          id: REGION_ID,
          regionName: 'Anuradhapura',
          season: 'Maha',
          phLevel: 6.4,
          nutrientProfile: {},
          avgYieldKgPerAcre: 2100,
          localDemandQtyKg: 48000,
          agroEcologicalZone: 'Low Country Dry Zone',
          climateSummary: 'Tank-irrigated dry zone.',
        },
      ],
      cropProfiles: [],
      plots: [
        {
          id: OWN_PLOT_ID,
          ownerId: landownerUser.id,
          regionId: REGION_ID,
          regionName: 'Anuradhapura',
          title: 'Own Verified Paddy Field',
          parcelReference: 'ANP-OWN-01',
          deedReference: 'LR-OWN-100',
          locationAddress: 'Mihintale, Anuradhapura',
          extent: 3,
          extentUnit: 'hectares',
          soilType: 'clay',
          irrigationSource: 'canal',
          description: '',
          ownershipStatus: 'verified',
          ownershipNotes: 'Verified',
          suitabilityStatus: 'approved',
          suitabilityNotes: 'Approved',
          verificationStatus: 'verified',
          availability: true,
          leaseRateLkr: 50000,
          minLeaseMonths: 4,
          maxLeaseMonths: 12,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
      marketPlots: [],
      agreements: [
        {
          id: PENDING_LEASE_ID,
          landId: OWN_PLOT_ID,
          plotTitle: 'Own Verified Paddy Field',
          parcelReference: 'ANP-OWN-01',
          plotOwnerId: landownerUser.id,
          extentUnit: 'hectares',
          farmerId: '10000000-0000-4000-8000-000000000599',
          farmerName: 'Kamal Bandara',
          farmerPhone: '+94 71 444 5566',
          agreementType: 'fixed_lease',
          requestedExtent: 1.5,
          leaseMonths: 6,
          startDate: '2027-01-01',
          endDate: '2027-07-01',
          proposedCrop: 'Paddy',
          description: 'Maha season cultivation proposal.',
          status: 'pending',
          profitSharePercentage: 0,
          fixedAmountLkr: 50000,
          ownerNotes: '',
          createdAt: '2026-12-10T00:00:00Z',
          updatedAt: '2026-12-10T00:00:00Z',
        },
      ],
      plans: [],
      crops: [],
      alerts: [],
    };

    await page.route('**/api/cropland/workspace', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(landownerSnapshot),
      }),
    );

    const PENDING_NEW_PLOT_ID = '20000000-0000-4000-8000-000000000509';

    await page.route('**/api/cropland/plots', (route) => {
      if (route.request().method() === 'POST') {
        const createdPlot = {
          ...landownerSnapshot.plots[0]!,
          id: PENDING_NEW_PLOT_ID,
          title: 'Kalawewa North Parcel',
          parcelReference: 'ANP-2026-777',
          deedReference: 'LR-NC-77700',
          ownershipStatus: 'pending',
          suitabilityStatus: 'pending',
          verificationStatus: 'pending',
          availability: false,
        };
        landownerSnapshot.plots = [...landownerSnapshot.plots, createdPlot];
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ plot: createdPlot }),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.route('**/api/cropland/plots/*/documents', (route) => {
      const payload = route.request().postDataJSON() as { fileName?: string };
      landownerSnapshot.plots = landownerSnapshot.plots.map((plot) =>
        plot.id === PENDING_NEW_PLOT_ID
          ? {
              ...plot,
              ownershipStatus: 'verified',
              suitabilityStatus: 'approved',
              verificationStatus: 'verified',
              ownershipNotes: `Verified via uploaded Title Deed (${payload.fileName ?? 'deed.pdf'})`,
              suitabilityNotes: `Verified via uploaded Title Deed (${payload.fileName ?? 'deed.pdf'})`,
            }
          : plot,
      );
      const updatedPlot = landownerSnapshot.plots.find((plot) => plot.id === PENDING_NEW_PLOT_ID);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ plot: updatedPlot }),
      });
    });

    await page.route('**/api/cropland/plots/*/availability', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ plot: landownerSnapshot.plots[0] }),
      }),
    );

    await page.route('**/api/cropland/agreements/*/decision', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          agreement: { ...landownerSnapshot.agreements[0], status: 'active' },
        }),
      }),
    );

    const openNavItem = async (name: string) => {
      const mobile = (page.viewportSize()?.width ?? 1280) <= 820;
      if (mobile) {
        const menuButton = page.getByRole('button', { name: 'Open navigation' });
        if ((await menuButton.getAttribute('aria-expanded')) !== 'true') {
          await menuButton.click();
        }
      }
      await page.getByRole('button', { name, exact: true }).click();
    };

    await page.goto('/dashboard/cropland');
    await expect(page.getByText('LANDOWNER WORKSPACE')).toBeVisible();

    // My Land Plots: register plot with coordinates + description, edit lease terms, confirm unlist
    await openNavItem('My Land Plots');
    await expect(page.getByText(/3 Hectares/)).toBeVisible();

    await page.getByRole('button', { name: 'Register Land Plot' }).click();
    const registerSection = page.getByRole('region', { name: 'Register Land Plot' });
    await registerSection.getByLabel('Plot Title').fill('Kalawewa North Parcel');
    await registerSection.getByLabel(/Street Address Line 1/i).fill('No. 12, Tank Bund Road');
    await registerSection.getByLabel(/Address Line 2/i).fill('Kalawewa North');
    await registerSection.getByLabel(/City \/ Town/i).fill('Anuradhapura');
    await registerSection.getByLabel(/Plot Description/i).fill('Canal irrigated paddy land.');
    await registerSection.getByRole('button', { name: 'Register Land Plot' }).click();
    await expect(page.getByText(/Land plot registered/i)).toBeVisible();

    // Upload land verification document on the newly pending plot to auto-verify it
    await expect(page.getByText('Upload Documents')).toBeVisible();
    await page.getByRole('button', { name: 'Upload Land Documents' }).click();
    await page.getByLabel('Land verification document file').setInputFiles({
      name: 'kalawewa-title-deed.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 Kalawewa Title Deed'),
    });
    await page.getByRole('button', { name: 'Upload & Verify Plot' }).click();
    await expect(
      page.getByText(/Land Registry and Environmental verification are now approved/i),
    ).toBeVisible();
    await expect(page.getByText('Upload Documents')).toHaveCount(0);

    await page.getByRole('button', { name: 'Edit Lease Terms' }).first().click();
    await page.getByLabel('Lease Rate (LKR / season)').fill('62000');
    await page.getByLabel('Minimum Lease Months').fill('6');
    await page.getByLabel('Maximum Lease Months').fill('18');
    await page.getByRole('button', { name: 'Save Lease Terms' }).click();
    await expect(page.getByText(/Lease terms updated/i)).toBeVisible();

    await page.getByRole('switch', { name: /List Own Verified Paddy Field for lease/i }).click();
    await expect(page.getByText('Unlist Plot from Lease Marketplace?')).toBeVisible();
    await page.getByRole('button', { name: 'Unlist Plot' }).click();
    await expect(page.getByText(/unlisted from the lease marketplace/i)).toBeVisible();

    // Leases & Agreements: verify real farmer contact and approve lease
    await openNavItem('Leases & Agreements');
    await expect(page.getByText('Kamal Bandara · +94 71 444 5566')).toBeVisible();
    await page.getByRole('button', { name: 'Approve Lease' }).click();
    await expect(page.getByText(/approved and activated\./i)).toBeVisible();
  });
});
