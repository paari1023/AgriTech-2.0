import { z } from 'zod';

export const warehouseSettingsSchema = z
  .object({
    warehouseName: z
      .string()
      .trim()
      .min(2, 'Warehouse name must be at least 2 characters.')
      .max(120, 'Warehouse name is too long.'),
    operatorOrganization: z.string().trim().max(160, 'Organization name is too long.').default(''),
    address: z.string().trim().max(240, 'Address is too long.'),
    registrationNumber: z.string().trim().max(80, 'Registration number is too long.').default(''),
    coldCapacityTonnes: z.coerce
      .number()
      .min(0, 'Cold capacity cannot be negative.')
      .max(100000, 'Cold capacity is too large.'),
    dryCapacityTonnes: z.coerce
      .number()
      .min(0, 'Dry capacity cannot be negative.')
      .max(100000, 'Dry capacity is too large.'),
    coldTempRange: z.string().trim().max(40, 'Temperature range is too long.'),
  })
  .refine((data) => data.coldCapacityTonnes + data.dryCapacityTonnes > 0, {
    message: 'Total cold and dry capacity must be greater than 0 tonnes.',
    path: ['coldCapacityTonnes'],
  });

export const goodsReceivedSchema = z.object({
  quantityKg: z.coerce
    .number()
    .positive('Received quantity must be greater than 0 kg.')
    .max(10000000, 'Quantity is too large.'),
  lotRef: z.string().trim().max(64, 'Lot reference is too long.'),
  commodity: z.string().trim().max(80, 'Commodity description is too long.'),
  bayLabel: z.string().trim().min(1, 'Specify the target storage bay.').max(60),
  storageKind: z.enum(['cold', 'dry']),
  conditionNote: z.string().trim().max(240, 'Condition note is too long.'),
  receivedByLabel: z.string().trim().max(120, 'Received-by label is too long.'),
});

export const stockMovementSchema = z.object({
  movementType: z.enum(['in', 'out']),
  postingStatus: z.enum(['draft', 'posted']).default('posted'),
  quantityKg: z.coerce
    .number()
    .positive('Quantity must be greater than 0 kg.')
    .max(10000000, 'Quantity is too large.'),
  lotRef: z.string().trim().min(1, 'Enter a lot reference.').max(64),
  commodity: z.string().trim().max(80),
  ownerOrderRef: z.string().trim().max(120),
  conditionNote: z.string().trim().max(240, 'Description is too long.').default(''),
  bayLabel: z.string().trim().min(1, 'Select or enter a storage bay.').max(60),
  storageKind: z.enum(['cold', 'dry']),
});

export const operatorProfileSchema = z.object({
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
