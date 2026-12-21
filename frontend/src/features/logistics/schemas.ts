import { z } from 'zod';

export const driverProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(120, 'Full name is too long.'),
  email: z
    .string()
    .trim()
    .max(180, 'Email address is too long.')
    .refine(
      (value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      'Enter a valid email address.',
    ),
  licenceNo: z.string().trim().max(64, 'License number is too long.'),
  issuingAuthority: z.string().trim().max(160, 'Issuing authority is too long.'),
  vehicleClass: z.string().trim().max(120, 'License class is too long.'),
  licenceExpiry: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value),
      'Use YYYY-MM-DD format for the expiry date.',
    ),
});

export type DriverProfileFormValues = z.infer<typeof driverProfileSchema>;

export const deliveryStatusUpdateSchema = z.object({
  status: z.enum(['in_transit', 'arrived', 'completed']),
  receivedQty: z.string().trim().optional(),
  note: z.string().trim().max(240, 'Status note must be 240 characters or fewer.').optional(),
});

export const gpsIssueSchema = z.object({
  issueType: z
    .string()
    .trim()
    .min(2, 'Select an issue category.')
    .max(80, 'Issue category is too long.'),
  description: z
    .string()
    .trim()
    .min(5, 'Describe the GPS issue in at least 5 characters.')
    .max(500, 'Description must be 500 characters or fewer.'),
});

export const vehicleUpsertSchema = z.object({
  vehicleName: z
    .string()
    .trim()
    .min(2, 'Vehicle name must be at least 2 characters.')
    .max(120, 'Vehicle name is too long.'),
  vehicleNo: z
    .string()
    .trim()
    .min(3, 'Enter a valid registration plate number.')
    .max(32, 'Registration plate is too long.'),
  vehicleType: z
    .string()
    .trim()
    .min(2, 'Select or enter the vehicle body type.')
    .max(64, 'Vehicle type is too long.'),
  capacityKg: z.coerce
    .number()
    .positive('Capacity must be greater than 0 kg.')
    .max(100000, 'Capacity exceeds maximum allowed.'),
  operatingRegion: z.string().trim().max(120, 'Operating region is too long.'),
  dailyRate: z.coerce
    .number()
    .min(0, 'Daily rate cannot be negative.')
    .max(10000000, 'Daily rate is too high.'),
  availability: z.boolean().default(false),
});

export const completeReturnSchema = z.object({
  odometerKm: z.string().trim().optional(),
  conditionNote: z
    .string()
    .trim()
    .max(300, 'Condition note must be 300 characters or fewer.')
    .optional(),
});

export const ownerProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(120, 'Full name is too long.'),
  email: z
    .string()
    .trim()
    .max(180, 'Email address is too long.')
    .refine(
      (value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      'Enter a valid email address.',
    ),
});
