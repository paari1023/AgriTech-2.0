import { describe, expect, it } from 'vitest';
import {
  createAgreementSchema,
  createInputApplicationSchema,
  createPlotSchema,
  createSoilReadingSchema,
  createTaskSchema,
  cultivationPlanSchema,
  recordHarvestSchema,
  recordObservationSchema,
  reviewPlanSchema,
  updateTaskStatusSchema,
  verifyOwnershipSchema,
  verifySuitabilitySchema,
} from '@/features/cropland/schemas';

const REGION_UUID = '11111111-1111-4111-8111-111111111101';
const PLOT_UUID = '20000000-0000-4000-8000-000000000001';

describe('cropland Zod schemas', () => {
  it('validates plot creation and rejects half-specified GPS coordinates or inverted lease months', () => {
    const valid = createPlotSchema.safeParse({
      regionId: REGION_UUID,
      title: 'Kalawewa Block A',
      parcelReference: 'ANP-2026-01',
      deedReference: 'LR-88412',
      locationAddress: 'Kalawewa, Anuradhapura',
      extent: 4.5,
      extentUnit: 'acres',
      soilType: 'clay',
      irrigationSource: 'canal',
      latitude: 8.3114,
      longitude: 80.4037,
      description: 'Canal irrigated block',
      leaseRateLkr: 75000,
      minLeaseMonths: 4,
      maxLeaseMonths: 18,
    });
    expect(valid.success).toBe(true);

    const halfCoords = createPlotSchema.safeParse({
      regionId: REGION_UUID,
      title: 'Kalawewa Block A',
      parcelReference: 'ANP-2026-01',
      deedReference: 'LR-88412',
      locationAddress: 'Kalawewa, Anuradhapura',
      extent: 4.5,
      extentUnit: 'acres',
      soilType: 'clay',
      irrigationSource: 'canal',
      latitude: 8.3114,
      longitude: null,
      description: '',
      leaseRateLkr: 75000,
      minLeaseMonths: 12,
      maxLeaseMonths: 6,
    });
    expect(halfCoords.success).toBe(false);
    if (!halfCoords.success) {
      const paths = halfCoords.error.issues.map((i) => i.path[0]);
      expect(paths).toContain('latitude');
      expect(paths).toContain('maxLeaseMonths');
    }
  });

  it('requires official explanation notes when rejecting ownership, suitability, or cultivation plans', () => {
    expect(verifyOwnershipSchema.safeParse({ decision: 'rejected', notes: '' }).success).toBe(
      false,
    );
    expect(
      verifyOwnershipSchema.safeParse({ decision: 'rejected', notes: 'Deed folio mismatch' })
        .success,
    ).toBe(true);

    expect(verifySuitabilitySchema.safeParse({ decision: 'restricted', notes: 'no' }).success).toBe(
      false,
    );
    expect(
      verifySuitabilitySchema.safeParse({
        decision: 'restricted',
        notes: 'Maintain 15m stream buffer zone.',
      }).success,
    ).toBe(true);

    expect(reviewPlanSchema.safeParse({ decision: 'request_revision', notes: '' }).success).toBe(
      false,
    );
    expect(
      reviewPlanSchema.safeParse({
        decision: 'request_revision',
        notes: 'Add split urea schedule.',
      }).success,
    ).toBe(true);
  });

  it('enforces compensation rules across fixed_lease, profit_share, and hybrid agreements', () => {
    expect(
      createAgreementSchema.safeParse({
        landId: PLOT_UUID,
        agreementType: 'fixed_lease',
        requestedExtent: 2,
        leaseMonths: 6,
        startDate: '2026-12-10',
        proposedCrop: 'Paddy',
        description: '',
        fixedAmountLkr: 60000,
        profitSharePercentage: 10,
      }).success,
    ).toBe(false);

    expect(
      createAgreementSchema.safeParse({
        landId: PLOT_UUID,
        agreementType: 'profit_share',
        requestedExtent: 2,
        leaseMonths: 6,
        startDate: '2026-02-30',
        proposedCrop: 'Paddy',
        description: '',
        fixedAmountLkr: 0,
        profitSharePercentage: 25,
      }).success,
    ).toBe(false);

    expect(
      createAgreementSchema.safeParse({
        landId: PLOT_UUID,
        agreementType: 'hybrid',
        requestedExtent: 2,
        leaseMonths: 6,
        startDate: '2026-12-10',
        proposedCrop: 'Paddy',
        description: 'Hybrid seasonal lease',
        fixedAmountLkr: 40000,
        profitSharePercentage: 15,
      }).success,
    ).toBe(true);
  });

  it('validates cultivation planting windows, photo data URLs, and harvest loss bounds', () => {
    expect(
      cultivationPlanSchema.safeParse({
        landId: PLOT_UUID,
        agreementId: '',
        title: 'Maha Paddy Plan',
        season: 'Maha',
        cropProfileId: '',
        selectedCropName: 'Paddy',
        selectedVariety: 'Bg 352',
        plantingStartDate: '2026-12-20',
        plantingEndDate: '2026-12-10',
        cultivableExtent: 2,
        irrigationPlan: '',
        fertilizerPlan: '',
        farmerNotes: '',
        submitForReview: true,
      }).success,
    ).toBe(false);

    const validPng =
      'data:image/png;base64,' + Buffer.from('123456789012345678901234').toString('base64');
    expect(
      recordObservationSchema.safeParse({
        stageObserved: 'vegetative',
        photoDataUrl: validPng,
        leafDiscoloration: 'brown_spots',
        lesionCoveragePct: 18,
        canopyVigorPct: 84,
        notes: 'Scouted north bund',
      }).success,
    ).toBe(true);

    expect(
      recordObservationSchema.safeParse({
        stageObserved: 'vegetative',
        photoDataUrl: 'data:text/html;base64,PGh0bWw+',
        leafDiscoloration: 'none',
        lesionCoveragePct: 0,
        canopyVigorPct: 95,
        notes: '',
      }).success,
    ).toBe(false);

    expect(
      recordHarvestSchema.safeParse({
        batchReference: 'HRV-001',
        harvestDate: '2027-03-20',
        actualQtyKg: 500,
        lossQtyKg: 600,
        surplusQtyKg: null,
        qualityGrade: 'A',
        harvestStatus: 'completed',
        unit: 'kg',
        notes: '',
      }).success,
    ).toBe(false);
  });

  it('validates seasonal task schedules, soil pH/moisture bounds, and pesticide PHI rules', () => {
    expect(
      createTaskSchema.safeParse({
        taskType: 'fertilizer',
        title: 'Urea Split Dose',
        description: 'Apply 25 kg/acre',
        dueDate: '2026-12-28',
      }).success,
    ).toBe(true);
    expect(updateTaskStatusSchema.safeParse({ status: 'completed' }).success).toBe(true);

    expect(
      createSoilReadingSchema.safeParse({
        phLevel: 15,
        moisturePct: 45,
        npkNotes: '',
        recordedAt: '',
      }).success,
    ).toBe(false);
    expect(
      createSoilReadingSchema.safeParse({
        phLevel: 6.4,
        moisturePct: 48.5,
        npkNotes: 'Adequate organic matter',
        recordedAt: '2026-12-08',
      }).success,
    ).toBe(true);

    // Pesticide requires PHI >= 1 day
    expect(
      createInputApplicationSchema.safeParse({
        inputType: 'pesticide',
        productName: 'Mancozeb 80WP',
        quantity: 1.5,
        unit: 'kg',
        appliedDate: '2026-12-08',
        preHarvestIntervalDays: 0,
        notes: '',
      }).success,
    ).toBe(false);

    expect(
      createInputApplicationSchema.safeParse({
        inputType: 'pesticide',
        productName: 'Mancozeb 80WP',
        quantity: 1.5,
        unit: 'kg',
        appliedDate: '2026-12-08',
        preHarvestIntervalDays: 14,
        notes: 'Foliar blight spray',
      }).success,
    ).toBe(true);
  });
});
