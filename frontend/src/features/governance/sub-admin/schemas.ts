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

export const updateFarmerVerificationSchema = z
  .object({
    verificationStatus: z.enum(['pending', 'verified', 'rejected', 'info_requested']),
    district: z.string().trim().max(80),
    division: z.string().trim().max(80),
    assignedArea: z.string().trim().max(120),
    officerNotes: z.string().trim().max(1000),
  })
  .superRefine((data, ctx) => {
    if (
      (data.verificationStatus === 'rejected' || data.verificationStatus === 'info_requested') &&
      data.officerNotes.length < 5
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide officer notes (at least 5 characters) when rejecting or requesting info.',
        path: ['officerNotes'],
      });
    }
  });

export type UpdateFarmerVerificationFormValues = z.infer<typeof updateFarmerVerificationSchema>;

export const createFieldInspectionSchema = z.object({
  plotLabel: z.string().trim().min(2, 'Enter a plot or parcel label.').max(120),
  district: z.string().trim().min(2, 'Enter a district name.').max(80),
  inspectionType: z.enum([
    'land_verification',
    'cultivation_check',
    'disease_followup',
    'phi_compliance',
  ]),
  scheduledDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter date in YYYY-MM-DD format.'),
  findings: z.string().trim().max(1000),
  evidenceRefsText: z.string().trim().max(1000),
});

export type CreateFieldInspectionFormValues = z.infer<typeof createFieldInspectionSchema>;

export const updateFieldInspectionSchema = z
  .object({
    inspectionStatus: z.enum(['scheduled', 'completed', 'cancelled']),
    scheduledDate: z
      .string()
      .trim()
      .regex(/^$|^\d{4}-\d{2}-\d{2}$/, 'Enter date in YYYY-MM-DD format.'),
    findings: z.string().trim().max(1000),
    evidenceRefsText: z.string().trim().max(1000),
  })
  .superRefine((data, ctx) => {
    if (data.inspectionStatus === 'completed' && data.findings.length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter inspection findings (at least 5 characters) before completing.',
        path: ['findings'],
      });
    }
  });

export type UpdateFieldInspectionFormValues = z.infer<typeof updateFieldInspectionSchema>;

export const updateAssistanceRequestSchema = z
  .object({
    requestStatus: z.enum(['pending', 'approved', 'disbursed', 'rejected']),
    decisionNotes: z.string().trim().max(1000),
  })
  .superRefine((data, ctx) => {
    if (data.requestStatus === 'rejected' && data.decisionNotes.length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide a rejection reason (at least 5 characters).',
        path: ['decisionNotes'],
      });
    }
  });

export type UpdateAssistanceRequestFormValues = z.infer<typeof updateAssistanceRequestSchema>;

export const recordLandVerificationSchema = z
  .object({
    plotId: z.string().trim().uuid('Enter a valid plot UUID.'),
    plotLabel: z.string().trim().min(2, 'Enter a plot label.').max(120),
    ownerName: z.string().trim().min(2, 'Enter the landowner name.').max(120),
    district: z.string().trim().min(2, 'Enter the district.').max(80),
    deedNumber: z.string().trim().min(2, 'Enter the deed reference number.').max(80),
    extentAcres: z
      .number({ message: 'Enter land extent in acres.' })
      .min(0, 'Extent cannot be negative.')
      .max(100_000, 'Extent is too large.'),
    boundaryVerified: z.boolean(),
    decisionStatus: z.enum(['verified', 'rejected', 'info_requested']),
    officerNotes: z.string().trim().max(1000),
  })
  .superRefine((data, ctx) => {
    if (data.decisionStatus === 'verified' && !data.boundaryVerified) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Confirm boundary verification before marking the deed verified.',
        path: ['boundaryVerified'],
      });
    }
    if (
      (data.decisionStatus === 'rejected' || data.decisionStatus === 'info_requested') &&
      data.officerNotes.length < 5
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide officer notes (at least 5 characters) when rejecting or requesting info.',
        path: ['officerNotes'],
      });
    }
  });

export type RecordLandVerificationFormValues = z.infer<typeof recordLandVerificationSchema>;

export const updateLandTransferSchema = z
  .object({
    transferStatus: z.enum(['pending', 'approved', 'rejected', 'info_requested']),
    disputeFlag: z.boolean(),
    disputeSummary: z.string().trim().max(600),
    officerNotes: z.string().trim().max(1000),
  })
  .superRefine((data, ctx) => {
    if (data.disputeFlag && data.disputeSummary.length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide a dispute summary (at least 5 characters) when flagging a dispute.',
        path: ['disputeSummary'],
      });
    }
    if (data.transferStatus === 'approved' && data.disputeFlag) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Resolve or clear the dispute flag before approving this transfer.',
        path: ['transferStatus'],
      });
    }
    if (
      (data.transferStatus === 'rejected' || data.transferStatus === 'info_requested') &&
      data.officerNotes.length < 5
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide officer notes (at least 5 characters) when rejecting or requesting info.',
        path: ['officerNotes'],
      });
    }
  });

export type UpdateLandTransferFormValues = z.infer<typeof updateLandTransferSchema>;

export const updateEnvPermitSchema = z
  .object({
    permitStatus: z.enum(['pending', 'approved', 'rejected', 'info_requested']),
    conditionsSummary: z.string().trim().max(600),
    officerNotes: z.string().trim().max(1000),
    validUntil: z
      .string()
      .trim()
      .regex(/^$|^\d{4}-\d{2}-\d{2}$/, 'Enter date in YYYY-MM-DD format.'),
  })
  .superRefine((data, ctx) => {
    if (
      (data.permitStatus === 'rejected' || data.permitStatus === 'info_requested') &&
      data.officerNotes.length < 5
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide officer notes (at least 5 characters) when rejecting or requesting info.',
        path: ['officerNotes'],
      });
    }
  });

export type UpdateEnvPermitFormValues = z.infer<typeof updateEnvPermitSchema>;

export const createEnvInspectionSchema = z.object({
  plotLabel: z.string().trim().min(2, 'Enter a plot label.').max(120),
  district: z.string().trim().min(2, 'Enter a district.').max(80),
  inspectionScope: z.enum([
    'chemical_compliance',
    'water_quality',
    'soil_health',
    'protected_buffer',
    'waste_audit',
  ]),
  scheduledDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter date in YYYY-MM-DD format.'),
  findings: z.string().trim().max(1000),
});

export type CreateEnvInspectionFormValues = z.infer<typeof createEnvInspectionSchema>;

export const createEnvMonitoringSchema = z.object({
  plotLabel: z.string().trim().min(2, 'Enter a plot label.').max(120),
  district: z.string().trim().min(2, 'Enter a district.').max(80),
  metricCategory: z.enum(['water', 'soil', 'chemical']),
  parameterName: z.string().trim().min(2, 'Enter parameter name.').max(100),
  measuredValue: z.number({ message: 'Enter measured numeric value.' }),
  unit: z.string().trim().min(1, 'Enter unit (e.g. mg/L, pH).').max(24),
  thresholdLimit: z.number({ message: 'Enter threshold limit.' }),
  complianceStatus: z.enum(['compliant', 'warning', 'exceeded']),
  notes: z.string().trim().max(600),
});

export type CreateEnvMonitoringFormValues = z.infer<typeof createEnvMonitoringSchema>;

export const updateEnvViolationSchema = z
  .object({
    severity: z.enum(['low', 'medium', 'high', 'critical']),
    investigationStatus: z.enum([
      'open',
      'investigating',
      'remediation_ordered',
      'resolved',
      'dismissed',
    ]),
    resolutionNotes: z.string().trim().max(1000),
  })
  .superRefine((data, ctx) => {
    if (
      (data.investigationStatus === 'resolved' ||
        data.investigationStatus === 'dismissed' ||
        data.investigationStatus === 'remediation_ordered') &&
      data.resolutionNotes.length < 5
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide resolution notes (at least 5 characters).',
        path: ['resolutionNotes'],
      });
    }
  });

export type UpdateEnvViolationFormValues = z.infer<typeof updateEnvViolationSchema>;

export const createFinancialProductSchema = z.object({
  planName: z.string().trim().min(3, 'Enter a product name (at least 3 characters).').max(120),
  planType: z.string().trim().min(2, 'Enter a product category.').max(60),
  interestRate: z
    .number({ message: 'Enter annual interest rate (%).' })
    .min(0, 'Interest rate cannot be negative.')
    .max(100, 'Interest rate cannot exceed 100%.'),
  maxAmount: z
    .number({ message: 'Enter maximum financing amount in LKR.' })
    .positive('Maximum amount must be greater than 0.'),
  tenureMonths: z
    .number({ message: 'Enter tenure in months.' })
    .int()
    .min(1, 'Minimum 1 month.')
    .max(360, 'Maximum 360 months.'),
  description: z.string().trim().max(600),
  eligibilityCriteria: z.string().trim().max(600),
  isActive: z.boolean(),
});

export type CreateFinancialProductFormValues = z.infer<typeof createFinancialProductSchema>;

export const updateLoanApplicationSchema = z
  .object({
    status: z.enum([
      'pending',
      'docs_requested',
      'under_review',
      'approved',
      'rejected',
      'disbursed',
      'repaid',
    ]),
    documentsVerified: z.boolean(),
    disbursedAmount: z.number({ message: 'Enter disbursed amount in LKR.' }).min(0),
    repaymentStatus: z.enum(['not_started', 'current', 'overdue', 'repaid', 'defaulted']),
    repaidAmount: z.number({ message: 'Enter repaid amount in LKR.' }).min(0),
    officerNotes: z.string().trim().max(1000),
  })
  .superRefine((data, ctx) => {
    if ((data.status === 'approved' || data.status === 'disbursed') && !data.documentsVerified) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Confirm document verification before approving or disbursing.',
        path: ['documentsVerified'],
      });
    }
    if (
      (data.status === 'rejected' || data.status === 'docs_requested') &&
      data.officerNotes.length < 5
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide officer notes (at least 5 characters) when rejecting or requesting docs.',
        path: ['officerNotes'],
      });
    }
  });

export type UpdateLoanApplicationFormValues = z.infer<typeof updateLoanApplicationSchema>;
