import { z } from 'zod';

export const createPriceRecordSchema = z
  .object({
    cropType: z.string().trim().min(2, 'Enter a crop or commodity name (2–80 characters).').max(80),
    region: z.string().trim().max(80, 'Region must be 80 characters or fewer.'),
    fairPrice: z
      .number({ message: 'Enter a valid fair market price in LKR.' })
      .positive('Enter a fair market price greater than 0 LKR.')
      .max(1_000_000, 'Fair price cannot exceed 1,000,000 LKR.'),
    isOverridden: z.boolean(),
    overridePrice: z.number().optional(),
    overrideReason: z.string().trim().max(400, 'Override reason must be 400 characters or fewer.'),
  })
  .superRefine((data, ctx) => {
    if (data.isOverridden) {
      if (
        data.overridePrice === undefined ||
        Number.isNaN(data.overridePrice) ||
        data.overridePrice <= 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Enter a regulated override price greater than 0 LKR.',
          path: ['overridePrice'],
        });
      }
      if (data.overrideReason.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Provide a regulatory reason (at least 3 characters) for overriding price.',
          path: ['overrideReason'],
        });
      }
    }
  });

export type CreatePriceRecordFormValues = z.infer<typeof createPriceRecordSchema>;

export const updatePriceRecordSchema = z
  .object({
    fairPrice: z
      .number({ message: 'Enter a valid fair market price in LKR.' })
      .positive('Enter a fair market price greater than 0 LKR.')
      .max(1_000_000, 'Fair price cannot exceed 1,000,000 LKR.'),
    isOverridden: z.boolean(),
    overridePrice: z.number().optional(),
    overrideReason: z.string().trim().max(400, 'Override reason must be 400 characters or fewer.'),
  })
  .superRefine((data, ctx) => {
    if (data.isOverridden) {
      if (
        data.overridePrice === undefined ||
        Number.isNaN(data.overridePrice) ||
        data.overridePrice <= 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Enter a regulated override price greater than 0 LKR.',
          path: ['overridePrice'],
        });
      }
      if (data.overrideReason.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Provide a regulatory reason (at least 3 characters) for overriding price.',
          path: ['overrideReason'],
        });
      }
    }
  });

export type UpdatePriceRecordFormValues = z.infer<typeof updatePriceRecordSchema>;

export const createDemandThresholdSchema = z.object({
  cropType: z.string().trim().min(2, 'Enter a crop type (2–80 characters).').max(80),
  region: z.string().trim().max(80, 'Region must be 80 characters or fewer.'),
  thresholdQty: z
    .number({ message: 'Enter a valid threshold quantity in kg.' })
    .positive('Threshold quantity must be greater than 0 kg.')
    .max(100_000_000, 'Threshold quantity is too large.'),
});

export type CreateDemandThresholdFormValues = z.infer<typeof createDemandThresholdSchema>;

export const resolveDisputeSchema = z
  .object({
    resolutionStatus: z.enum(['open', 'under_review', 'resolved', 'dismissed', 'escalated']),
    resolutionNote: z.string().trim().max(600, 'Resolution note must be 600 characters or fewer.'),
  })
  .superRefine((data, ctx) => {
    if (
      (data.resolutionStatus === 'resolved' || data.resolutionStatus === 'dismissed') &&
      data.resolutionNote.length < 4
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter a formal resolution summary (at least 4 characters).',
        path: ['resolutionNote'],
      });
    }
  });

export type ResolveDisputeFormValues = z.infer<typeof resolveDisputeSchema>;
