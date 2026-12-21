import { z } from 'zod';
import { publicRegistrationRoleCodes } from '@/features/identity/constants';

export function normalizeMobileInput(value: string): string {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('94')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return /^7\d{8}$/.test(digits) ? `+94${digits}` : '';
}

export const mobileFieldSchema = z
  .string()
  .trim()
  .min(1, 'Enter your mobile number.')
  .refine(
    (value) => normalizeMobileInput(value) !== '',
    'Enter a valid Sri Lankan mobile number, such as 77 123 4567.',
  );

export const loginSchema = z.object({
  mobile: mobileFieldSchema,
  password: z.string().min(1, 'Enter your password.'),
});

export const mobileFormSchema = z.object({
  mobile: mobileFieldSchema,
});

export type MobileValues = z.infer<typeof mobileFormSchema>;

export const accountSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Enter your full name (at least 2 characters).')
      .max(100, 'Your name must be 100 characters or fewer.'),
    password: z
      .string()
      .min(12, 'Use at least 12 characters.')
      .max(128, 'Use 128 characters or fewer.'),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const recoveryPasswordSchema = z
  .object({
    password: z
      .string()
      .min(12, 'Use at least 12 characters.')
      .max(128, 'Use 128 characters or fewer.'),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const rolesSchema = z.object({
  roles: z
    .array(z.enum(publicRegistrationRoleCodes))
    .min(1, 'Select at least one stakeholder role.')
    .max(publicRegistrationRoleCodes.length)
    .refine((roles) => new Set(roles).size === roles.length, 'Remove duplicate roles.'),
});

export type LoginValues = z.infer<typeof loginSchema>;
export type AccountValues = z.infer<typeof accountSchema>;
export type RecoveryPasswordValues = z.infer<typeof recoveryPasswordSchema>;
