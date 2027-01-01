import { z } from 'zod';

const uuidPattern = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export function isValidISODate(value: string): boolean {
  if (!isoDatePattern.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const uuidField = (message: string) =>
  z
    .string()
    .trim()
    .refine((val) => uuidPattern.test(val), message);

const isoDateField = (label: string) =>
  z
    .string()
    .trim()
    .refine((val) => isValidISODate(val), `Enter a valid ${label} (YYYY-MM-DD).`);

export const MAX_LAND_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_LAND_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const plotDocumentUploadSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, 'Select a valid verification document file.')
    .max(200, 'File name must be 200 characters or fewer.'),
  mimeType: z.enum(ALLOWED_LAND_DOCUMENT_MIME_TYPES, {
    message: 'Only PDF, JPEG, PNG, and WebP files are supported.',
  }),
  fileDataUrl: z
    .string()
    .trim()
    .min(1, 'Uploaded file cannot be empty.')
    .refine(
      (val) => /^data:(application\/pdf|image\/(jpeg|png|webp));base64,[A-Za-z0-9+/=]+$/i.test(val),
      'Document file must be a valid base64-encoded PDF or image.',
    ),
});

export type PlotDocumentUploadPayload = z.infer<typeof plotDocumentUploadSchema>;

const basePlotDetailsSchema = z.object({
  regionId: uuidField('Select a valid agro-ecological region.'),
  title: z
    .string()
    .trim()
    .min(3, 'Plot title must be at least 3 characters.')
    .max(120, 'Plot title must be 120 characters or fewer.'),
  parcelReference: z.string().trim().max(64).optional(),
  deedReference: z.string().trim().max(80).optional(),
  locationAddress: z
    .string()
    .trim()
    .min(3, 'Enter the land plot address or select a location on the map.')
    .max(250, 'Location address must be 250 characters or fewer.'),
  addressLine1: z.string().trim().max(120).optional(),
  addressLine2: z.string().trim().max(120).optional(),
  addressCity: z.string().trim().max(80).optional(),
  addressPostalCode: z.string().trim().max(20).optional(),
  locationPlaceId: z.string().trim().max(256).optional(),
  extent: z
    .number()
    .positive('Plot extent must be greater than 0.')
    .max(100000, 'Plot extent must be 100,000 or less.'),
  extentUnit: z.enum(['acres', 'hectares', 'perches']),
  soilType: z.enum(['clay', 'loamy', 'sandy_loam', 'alluvial', 'peaty', 'reddish_brown_earth']),
  irrigationSource: z.enum(['rainfed', 'canal', 'well', 'drip', 'reservoir']),
  description: z.string().trim().max(1000, 'Description must be 1,000 characters or fewer.'),
  leaseRateLkr: z.number().min(0, 'Suggested lease rate cannot be negative.').max(1_000_000_000),
  minLeaseMonths: z.number().int().min(1, 'Minimum lease duration is 1 month.').max(120),
  maxLeaseMonths: z.number().int().min(1).max(120, 'Maximum lease duration is 120 months.'),
  landRegistrationDoc: plotDocumentUploadSchema.optional(),
  landOwnershipDoc: plotDocumentUploadSchema.optional(),
});

export const createPlotSchema = basePlotDetailsSchema.superRefine((values, ctx) => {
  if (values.maxLeaseMonths < values.minLeaseMonths) {
    ctx.addIssue({
      code: 'custom',
      path: ['maxLeaseMonths'],
      message: 'Maximum lease months must be greater than or equal to minimum lease months.',
    });
  }
});

export type CreatePlotPayload = z.infer<typeof createPlotSchema>;

export const updatePlotDetailsSchema = basePlotDetailsSchema
  .omit({ parcelReference: true, deedReference: true })
  .superRefine((values, ctx) => {
    if (values.maxLeaseMonths < values.minLeaseMonths) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxLeaseMonths'],
        message: 'Maximum lease months must be greater than or equal to minimum lease months.',
      });
    }
  });

export type UpdatePlotDetailsPayload = z.infer<typeof updatePlotDetailsSchema>;

export const verifyOwnershipSchema = z
  .object({
    decision: z.enum(['verified', 'rejected']),
    notes: z.string().trim().max(1000, 'Review notes must be 1,000 characters or fewer.'),
  })
  .superRefine((values, ctx) => {
    if (values.decision === 'rejected' && values.notes.length < 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['notes'],
        message: 'Provide a rejection reason of at least 5 characters.',
      });
    }
  });

export type VerifyOwnershipPayload = z.infer<typeof verifyOwnershipSchema>;

export const verifySuitabilitySchema = z
  .object({
    decision: z.enum(['approved', 'restricted', 'rejected']),
    notes: z.string().trim().max(1000, 'Environmental notes must be 1,000 characters or fewer.'),
  })
  .superRefine((values, ctx) => {
    if (
      (values.decision === 'restricted' || values.decision === 'rejected') &&
      values.notes.length < 5
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['notes'],
        message: 'Provide environmental restrictions or rejection details (at least 5 characters).',
      });
    }
  });

export type VerifySuitabilityPayload = z.infer<typeof verifySuitabilitySchema>;

export const uploadPlotDocumentSchema = z.object({
  documentType: z.enum(['title_deed', 'survey_plan', 'land_registration', 'land_ownership']),
  fileName: z
    .string()
    .trim()
    .min(1, 'Select a Title Deed or Survey Plan file to upload.')
    .max(200, 'File name must be 200 characters or fewer.'),
  mimeType: z.enum(ALLOWED_LAND_DOCUMENT_MIME_TYPES, {
    message: 'Only PDF, JPEG, PNG, and WebP files are supported.',
  }),
  fileDataUrl: z
    .string()
    .trim()
    .min(1, 'Uploaded file cannot be empty.')
    .refine(
      (val) => /^data:(application\/pdf|image\/(jpeg|png|webp));base64,[A-Za-z0-9+/=]+$/i.test(val),
      'Document file must be a valid base64-encoded PDF or image.',
    ),
});

export type UploadPlotDocumentPayload = z.infer<typeof uploadPlotDocumentSchema>;

export const plotAvailabilitySchema = z
  .object({
    available: z.boolean(),
    leaseRateLkr: z.number().min(0, 'Lease rate cannot be negative.').max(1_000_000_000),
    minLeaseMonths: z.number().int().min(1).max(120),
    maxLeaseMonths: z.number().int().min(1).max(120),
  })
  .refine((values) => values.maxLeaseMonths >= values.minLeaseMonths, {
    path: ['maxLeaseMonths'],
    message: 'Maximum lease months must be at least the minimum lease months.',
  });

export type PlotAvailabilityPayload = z.infer<typeof plotAvailabilitySchema>;

export const createAgreementSchema = z
  .object({
    landId: uuidField('Select a valid verified land plot.'),
    agreementType: z.enum(['fixed_lease', 'profit_share', 'hybrid']),
    requestedExtent: z.number().positive('Requested extent must be greater than 0.'),
    leaseMonths: z.number().int().min(1, 'Lease duration must be at least 1 month.').max(120),
    startDate: isoDateField('lease start date'),
    proposedCrop: z
      .string()
      .trim()
      .min(2, 'Enter the proposed crop (at least 2 characters).')
      .max(80, 'Proposed crop must be 80 characters or fewer.'),
    description: z.string().trim().max(1000, 'Proposal notes must be 1,000 characters or fewer.'),
    profitSharePercentage: z.number().min(0).max(100),
    fixedAmountLkr: z.number().min(0).max(1_000_000_000),
  })
  .superRefine((values, ctx) => {
    if (values.agreementType === 'fixed_lease') {
      if (values.fixedAmountLkr <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['fixedAmountLkr'],
          message: 'Enter a positive fixed lease amount in LKR.',
        });
      }
      if (values.profitSharePercentage !== 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['profitSharePercentage'],
          message: 'Fixed lease agreements must keep profit share at 0%.',
        });
      }
    } else if (values.agreementType === 'profit_share') {
      if (values.profitSharePercentage <= 0 || values.profitSharePercentage > 100) {
        ctx.addIssue({
          code: 'custom',
          path: ['profitSharePercentage'],
          message: 'Enter a profit share percentage between 0.01% and 100%.',
        });
      }
      if (values.fixedAmountLkr !== 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['fixedAmountLkr'],
          message: 'Profit share agreements must keep fixed amount at 0.',
        });
      }
    } else {
      if (values.fixedAmountLkr <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['fixedAmountLkr'],
          message: 'Hybrid agreements require a positive fixed amount.',
        });
      }
      if (values.profitSharePercentage <= 0 || values.profitSharePercentage > 100) {
        ctx.addIssue({
          code: 'custom',
          path: ['profitSharePercentage'],
          message: 'Hybrid agreements require a positive profit share percentage.',
        });
      }
    }
  });

export type CreateAgreementPayload = z.infer<typeof createAgreementSchema>;

export const agreementDecisionSchema = z
  .object({
    decision: z.enum(['accept', 'reject']),
    notes: z.string().trim().max(1000, 'Notes must be 1,000 characters or fewer.'),
  })
  .superRefine((values, ctx) => {
    if (values.decision === 'reject' && values.notes.length < 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['notes'],
        message: 'Provide a reason of at least 5 characters when rejecting a lease request.',
      });
    }
  });

export type AgreementDecisionPayload = z.infer<typeof agreementDecisionSchema>;

export const cultivationPlanSchema = z
  .object({
    landId: uuidField('Select a verified land plot.'),
    agreementId: z
      .string()
      .trim()
      .refine((val) => val === '' || uuidPattern.test(val), 'Agreement ID must be a valid UUID.'),
    title: z
      .string()
      .trim()
      .min(3, 'Plan title must be at least 3 characters.')
      .max(120, 'Plan title must be 120 characters or fewer.'),
    season: z.enum(['Maha', 'Yala', 'Inter-Season', 'All-Year']),
    cropProfileId: z
      .string()
      .trim()
      .refine(
        (val) => val === '' || uuidPattern.test(val),
        'Crop profile ID must be a valid UUID.',
      ),
    selectedCropName: z
      .string()
      .trim()
      .min(2, 'Enter the crop name.')
      .max(80, 'Crop name must be 80 characters or fewer.'),
    selectedVariety: z
      .string()
      .trim()
      .min(2, 'Enter the seed/planting variety.')
      .max(80, 'Variety must be 80 characters or fewer.'),
    plantingStartDate: isoDateField('planting start date'),
    plantingEndDate: isoDateField('planting end date'),
    cultivableExtent: z.number().positive('Cultivable extent must be greater than 0.'),
    irrigationPlan: z.string().trim().max(600, 'Irrigation plan must be 600 characters or fewer.'),
    fertilizerPlan: z.string().trim().max(600, 'Fertilizer plan must be 600 characters or fewer.'),
    farmerNotes: z.string().trim().max(1000, 'Notes must be 1,000 characters or fewer.'),
    submitForReview: z.boolean(),
  })
  .refine((values) => values.plantingEndDate >= values.plantingStartDate, {
    path: ['plantingEndDate'],
    message: 'Planting end date must be on or after the start date.',
  });

export type CultivationPlanPayload = z.infer<typeof cultivationPlanSchema>;

export const reviewPlanSchema = z
  .object({
    decision: z.enum(['approve', 'request_revision', 'reject']),
    notes: z.string().trim().max(1000, 'Officer notes must be 1,000 characters or fewer.'),
  })
  .superRefine((values, ctx) => {
    if (
      (values.decision === 'request_revision' || values.decision === 'reject') &&
      values.notes.length < 5
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['notes'],
        message: 'Provide revision instructions or rejection reason (at least 5 characters).',
      });
    }
  });

export type ReviewPlanPayload = z.infer<typeof reviewPlanSchema>;

export const createCropSchema = z.object({
  planId: uuidField('Select an approved cultivation plan.'),
  cropProfileId: z
    .string()
    .trim()
    .refine((val) => val === '' || uuidPattern.test(val), 'Invalid crop profile UUID.'),
  cropName: z.string().trim().max(80),
  variety: z.string().trim().max(80),
  plantedExtent: z.number().positive('Planted extent must be greater than 0.'),
  plantedDate: isoDateField('planted date'),
  daysToHarvest: z
    .number()
    .int()
    .refine(
      (val) => val === 0 || (val >= 14 && val <= 730),
      'Days to harvest must be between 14 and 730 (or 0 to use regional standard).',
    ),
});

export type CreateCropPayload = z.infer<typeof createCropSchema>;

export const MAX_PHOTO_BYTES = 350 * 1024;
const photoDataUrlPattern = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function validatePhotoDataUrl(dataUrl: string): boolean {
  if (dataUrl === '') return true;
  if (!photoDataUrlPattern.test(dataUrl)) return false;
  const base64Part = dataUrl.split(',')[1] ?? '';
  const padding = base64Part.endsWith('==') ? 2 : base64Part.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor((base64Part.length * 3) / 4) - padding;
  return decodedBytes >= 16 && decodedBytes <= MAX_PHOTO_BYTES;
}

export const recordObservationSchema = z.object({
  stageObserved: z.enum([
    'germination',
    'vegetative',
    'flowering',
    'fruiting',
    'maturation',
    'harvest_ready',
  ]),
  photoDataUrl: z
    .string()
    .trim()
    .refine(
      (val) => validatePhotoDataUrl(val),
      'Photo must be a valid JPEG, PNG, or WebP image (350 KB or smaller).',
    ),
  leafDiscoloration: z.enum([
    'none',
    'yellowing',
    'brown_spots',
    'black_lesions',
    'white_powder',
    'mosaic',
  ]),
  lesionCoveragePct: z
    .number()
    .min(0, 'Lesion coverage must be 0% or higher.')
    .max(100, 'Lesion coverage cannot exceed 100%.'),
  canopyVigorPct: z
    .number()
    .min(0, 'Canopy vigor must be 0% or higher.')
    .max(100, 'Canopy vigor cannot exceed 100%.'),
  notes: z.string().trim().max(1000, 'Notes must be 1,000 characters or fewer.'),
});

export type RecordObservationPayload = z.infer<typeof recordObservationSchema>;

export const recordHarvestSchema = z
  .object({
    batchReference: z
      .string()
      .trim()
      .min(3, 'Batch reference must be at least 3 characters.')
      .max(64, 'Batch reference must be 64 characters or fewer.'),
    harvestDate: isoDateField('harvest date'),
    actualQtyKg: z.number().positive('Actual harvested quantity must be greater than 0.'),
    lossQtyKg: z.number().min(0, 'Loss quantity cannot be negative.'),
    surplusQtyKg: z.number().min(0, 'Surplus quantity cannot be negative.').nullable(),
    qualityGrade: z.enum(['A', 'B', 'C', 'rejected']),
    harvestStatus: z.enum(['partial', 'completed']),
    unit: z.enum(['kg', 'mt']),
    notes: z.string().trim().max(1000, 'Harvest notes must be 1,000 characters or fewer.'),
  })
  .superRefine((values, ctx) => {
    if (values.lossQtyKg > values.actualQtyKg) {
      ctx.addIssue({
        code: 'custom',
        path: ['lossQtyKg'],
        message: 'Loss quantity cannot exceed actual harvested quantity.',
      });
    }
    if (
      values.surplusQtyKg !== null &&
      values.surplusQtyKg > values.actualQtyKg - values.lossQtyKg
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['surplusQtyKg'],
        message: 'Surplus quantity cannot exceed net usable harvest.',
      });
    }
  });

export type RecordHarvestPayload = z.infer<typeof recordHarvestSchema>;

export const createTaskSchema = z.object({
  taskType: z.enum([
    'land_prep',
    'planting',
    'fertilizer',
    'irrigation',
    'scouting',
    'harvest_window',
    'custom',
  ]),
  title: z
    .string()
    .trim()
    .min(3, 'Task title must be at least 3 characters.')
    .max(140, 'Task title must be 140 characters or fewer.'),
  description: z.string().trim().max(1000, 'Task description must be 1,000 characters or fewer.'),
  dueDate: isoDateField('task due date'),
});

export type CreateTaskPayload = z.infer<typeof createTaskSchema>;

export const updateTaskStatusSchema = z.object({
  status: z.enum(['pending', 'completed', 'overdue']),
});

export type UpdateTaskStatusPayload = z.infer<typeof updateTaskStatusSchema>;

export const createSoilReadingSchema = z.object({
  phLevel: z
    .number()
    .min(0, 'Soil pH must be between 0 and 14.')
    .max(14, 'Soil pH must be between 0 and 14.'),
  moisturePct: z
    .number()
    .min(0, 'Moisture percentage must be between 0% and 100%.')
    .max(100, 'Moisture percentage must be between 0% and 100%.'),
  npkNotes: z.string().trim().max(1000, 'Soil notes must be 1,000 characters or fewer.'),
  recordedAt: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || isValidISODate(val) || !Number.isNaN(Date.parse(val)),
      'Enter a valid date (YYYY-MM-DD) or timestamp.',
    ),
});

export type CreateSoilReadingPayload = z.infer<typeof createSoilReadingSchema>;

export const createInputApplicationSchema = z
  .object({
    inputType: z.enum(['seed', 'fertilizer', 'pesticide', 'bio_control']),
    productName: z
      .string()
      .trim()
      .min(2, 'Product name must be at least 2 characters.')
      .max(120, 'Product name must be 120 characters or fewer.'),
    quantity: z
      .number()
      .positive('Input quantity must be greater than 0.')
      .max(1_000_000, 'Input quantity cannot exceed 1,000,000.'),
    unit: z.enum(['kg', 'g', 'l', 'ml', 'packets']),
    appliedDate: isoDateField('applied date'),
    preHarvestIntervalDays: z
      .number()
      .int()
      .min(0, 'Pre-harvest interval cannot be negative.')
      .max(180, 'Pre-harvest interval cannot exceed 180 days.'),
    notes: z.string().trim().max(1000, 'Input notes must be 1,000 characters or fewer.'),
  })
  .superRefine((values, ctx) => {
    if (values.inputType === 'pesticide' && values.preHarvestIntervalDays < 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['preHarvestIntervalDays'],
        message:
          'Pesticide applications must specify a Pre-Harvest Interval (PHI) of at least 1 day.',
      });
    }
  });

export type CreateInputApplicationPayload = z.infer<typeof createInputApplicationSchema>;
