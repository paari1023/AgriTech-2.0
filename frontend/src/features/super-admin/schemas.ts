import { z } from 'zod';

export const superAdminLoginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Enter your Super Admin work email or registered mobile number.'),
  password: z.string().min(1, 'Enter your password.').max(128, 'Password is too long.'),
});

export type SuperAdminLoginValues = z.infer<typeof superAdminLoginSchema>;

export const inviteAdminSchema = z
  .object({
    email: z.string().trim().email('Enter a valid work email address.'),
    sectorId: z.string().trim().min(1, 'Select a sector.'),
    scopeLevel: z.enum(['sector', 'unit']),
    unitId: z.string().trim().optional(),
    roleCode: z.string().trim().min(1, 'Select an administrative role.'),
    permissions: z.array(z.string()),
  })
  .refine((data) => data.scopeLevel !== 'unit' || Boolean(data.unitId && data.unitId.length > 0), {
    message: 'Select a unit for unit-level access.',
    path: ['unitId'],
  });

export type InviteAdminValues = z.infer<typeof inviteAdminSchema>;

export const sectorFormSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z][a-z0-9_]{1,48}$/,
      'Use lowercase letters, digits, and underscores (2–49 chars).',
    ),
  name: z.string().trim().min(2, 'Enter a sector name (2–100 characters).').max(100),
  description: z.string().trim().max(500),
  roleCodes: z.array(z.string()).min(1, 'Select at least one administrative role for this sector.'),
});

export const unitFormSchema = z.object({
  sectorId: z.string().trim().min(1, 'Select a sector.'),
  unitType: z.string().trim().min(2, 'Enter a unit type (e.g., Bank, Regional Office).').max(80),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_-]{1,48}$/, 'Use lowercase letters, digits, hyphens, or underscores.'),
  name: z.string().trim().min(2, 'Enter a unit name (2–120 characters).').max(120),
  description: z.string().trim().max(500),
});
