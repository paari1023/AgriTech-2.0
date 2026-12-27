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

const SL_PLATE_PROVINCIAL = /^(WP|CP|SP|NW|NC|SG|UV|EP|NP)\s+([A-Z]{2,3})\s*(\d{4})$/;
const SL_PLATE_MODERN = /^([A-Z]{2,3})\s*(\d{4})$/;
const SL_PLATE_NUMERIC = /^(\d{2,3})\s*(\d{4})$/;
const SL_PLATE_SRI = /^(\d{1,2})\s*SRI\s*(\d{4})$/;

export function normalizeSriLankanPlate(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return null;
  const spaced = cleaned.replace(/-/g, ' ').replace(/\s+/g, ' ');
  const mProv = SL_PLATE_PROVINCIAL.exec(spaced);
  if (mProv) return `${mProv[1]} ${mProv[2]}-${mProv[3]}`;
  const mMod = SL_PLATE_MODERN.exec(spaced);
  if (mMod) return `${mMod[1]}-${mMod[2]}`;
  const mNum = SL_PLATE_NUMERIC.exec(spaced);
  if (mNum) return `${mNum[1]}-${mNum[2]}`;
  const mSri = SL_PLATE_SRI.exec(spaced);
  if (mSri) return `${mSri[1]} SRI ${mSri[2]}`;
  return null;
}

export const vehicleUpsertSchema = z
  .object({
    vehicleName: z
      .string()
      .trim()
      .min(2, 'Vehicle name must be at least 2 characters.')
      .max(120, 'Vehicle name is too long.'),
    vehicleNo: z
      .string()
      .trim()
      .refine(
        (value) => normalizeSriLankanPlate(value) !== null,
        'Enter a valid Sri Lankan plate (e.g. WP LF-4821, CAB-1234, or 19-1234).',
      )
      .transform((value) => normalizeSriLankanPlate(value) ?? value.toUpperCase()),
    vehicleType: z
      .string()
      .trim()
      .min(2, 'Select or enter the vehicle body type.')
      .max(64, 'Vehicle type is too long.'),
    capacityKg: z.coerce
      .number()
      .positive('Capacity must be greater than 0 kg.')
      .max(100000, 'Capacity exceeds maximum allowed.'),
    operatingRegion: z
      .string()
      .trim()
      .min(2, 'Operating region is required.')
      .max(120, 'Operating region is too long.'),
    dailyRate: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? 0 : v),
      z.coerce
        .number()
        .min(0, 'Daily rate cannot be negative.')
        .max(10000000, 'Daily rate is too high.'),
    ),
    availability: z.boolean().default(false),
  })
  .refine((data) => !data.availability || data.dailyRate > 0, {
    path: ['dailyRate'],
    message: 'Set a daily rate above LKR 0 before listing this vehicle.',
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
