import { describe, expect, it } from 'vitest';
import {
  accountSchema,
  loginSchema,
  mobileFieldSchema,
  normalizeMobileInput,
  recoveryPasswordSchema,
  rolesSchema,
} from '@/features/identity/schemas';
import {
  publicRegistrationRoleCodes,
  sanitizePublicRegistrationRoles,
} from '@/features/identity/constants';

describe('normalizeMobileInput', () => {
  it.each([
    ['77 123 4567', '+94771234567'],
    ['0771234567', '+94771234567'],
    ['077 123 4567', '+94771234567'],
    ['+94 77 123 4567', '+94771234567'],
    ['94771234567', '+94771234567'],
    ['(077) 123-4567', '+94771234567'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeMobileInput(input)).toBe(expected);
  });

  it.each(['', '123', '77123', '77123456789', '0112345678', '+1 202 555 0143', 'not a number'])(
    'rejects invalid input %s',
    (input) => {
      expect(normalizeMobileInput(input)).toBe('');
    },
  );
});

describe('mobileFieldSchema', () => {
  it('accepts a valid Sri Lankan mobile number', () => {
    expect(mobileFieldSchema.safeParse('77 123 4567').success).toBe(true);
  });

  it('explains how to fix an invalid number', () => {
    const result = mobileFieldSchema.safeParse('123');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('valid Sri Lankan mobile number');
    }
  });
});

describe('loginSchema', () => {
  it('requires a mobile number and password', () => {
    const result = loginSchema.safeParse({ mobile: '', password: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path[0]);
      expect(paths).toContain('mobile');
      expect(paths).toContain('password');
    }
  });

  it('accepts a valid login payload', () => {
    expect(loginSchema.safeParse({ mobile: '0771234567', password: 'secret' }).success).toBe(true);
  });
});

describe('accountSchema', () => {
  it('requires a password of at least 12 characters', () => {
    const result = accountSchema.safeParse({
      name: 'Kumari Silva',
      password: 'short',
      confirmPassword: 'short',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('Use at least 12 characters.');
    }
  });

  it('rejects mismatched passwords on the confirm field', () => {
    const result = accountSchema.safeParse({
      name: 'Kumari Silva',
      password: 'a-very-long-password',
      confirmPassword: 'a-different-password',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]).toMatchObject({
        path: ['confirmPassword'],
        message: 'Passwords do not match.',
      });
    }
  });

  it('accepts a valid account payload', () => {
    expect(
      accountSchema.safeParse({
        name: 'Kumari Silva',
        password: 'a-very-long-password',
        confirmPassword: 'a-very-long-password',
      }).success,
    ).toBe(true);
  });
});

describe('recoveryPasswordSchema', () => {
  it('validates the new password pair', () => {
    expect(
      recoveryPasswordSchema.safeParse({
        password: 'new-long-password',
        confirmPassword: 'new-long-password',
      }).success,
    ).toBe(true);
  });
});

describe('rolesSchema', () => {
  it('requires at least one role', () => {
    const result = rolesSchema.safeParse({ roles: [] });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('Select at least one stakeholder role.');
    }
  });

  it('accepts multiple roles', () => {
    expect(rolesSchema.safeParse({ roles: ['farmer', 'buyer'] }).success).toBe(true);
  });

  it('accepts every public registration role and rejects other role codes', () => {
    expect(rolesSchema.safeParse({ roles: [...publicRegistrationRoleCodes] }).success).toBe(true);
    expect(rolesSchema.safeParse({ roles: ['farmer', 'super_admin'] }).success).toBe(false);
    expect(rolesSchema.safeParse({ roles: ['farmer', 'farmer'] }).success).toBe(false);
  });
});

describe('sanitizePublicRegistrationRoles', () => {
  it('deduplicates selections and ignores non-public URL roles', () => {
    expect(sanitizePublicRegistrationRoles(['farmer,buyer,super_admin', 'farmer'])).toEqual([
      'farmer',
      'buyer',
    ]);
  });
});
