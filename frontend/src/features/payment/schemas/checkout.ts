import { z } from 'zod';

export const checkoutSchema = z
  .object({
    buyerName: z.string().trim().min(2, 'Please enter your full name.').max(120),
    buyerPhone: z
      .string()
      .trim()
      .min(7, 'Please enter a valid contact phone number.')
      .max(25, 'Phone number is too long.'),
    buyerEmail: z
      .string()
      .trim()
      .email('Please enter a valid email address.')
      .optional()
      .or(z.literal('')),
    deliveryMethod: z.enum(['self_pickup', 'delivery', 'vehicle_rental']),
    dropAddress: z.string().trim().optional().or(z.literal('')),
    landmarkNote: z.string().trim().max(300).optional().or(z.literal('')),
    vehiclePreference: z.string().trim().max(120).optional().or(z.literal('')),
    rentalStartDate: z.string().trim().optional().or(z.literal('')),
    rentalDurationDays: z.coerce.number().int().min(1).max(365).optional(),
    wantsStorage: z.boolean(),
    storageType: z.enum(['ambient', 'cold', 'dry', 'controlled_atmosphere']).optional(),
    storageDurationDays: z.coerce.number().int().min(1).max(365).optional(),
    storageNotes: z.string().trim().max(500).optional().or(z.literal('')),
    notes: z.string().trim().max(500).optional().or(z.literal('')),
  })
  .superRefine((data, ctx) => {
    if (data.deliveryMethod === 'delivery' && !data.dropAddress?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dropAddress'],
        message: 'Please enter or select a drop-off location for delivery.',
      });
    }
    if (data.deliveryMethod === 'vehicle_rental') {
      if (!data.vehiclePreference?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['vehiclePreference'],
          message: 'Please select a vehicle type.',
        });
      }
      if (!data.rentalStartDate?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['rentalStartDate'],
          message: 'Please choose a rental start date.',
        });
      }
    }
  });

export type CheckoutFormSchemaValues = z.infer<typeof checkoutSchema>;
