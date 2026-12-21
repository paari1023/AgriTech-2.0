import { describe, expect, it } from 'vitest';
import { safeNextPath } from '@/lib/safe-next';

describe('safeNextPath', () => {
  it('keeps ordinary same-origin paths', () => {
    expect(safeNextPath('/dashboard')).toBe('/dashboard');
    expect(safeNextPath('/dashboard?tab=records#today')).toBe('/dashboard?tab=records#today');
  });

  it('drops empty and non-path values', () => {
    expect(safeNextPath(undefined)).toBeUndefined();
    expect(safeNextPath('')).toBeUndefined();
    expect(safeNextPath('dashboard')).toBeUndefined();
    expect(safeNextPath('https://example.com')).toBeUndefined();
  });

  it('rejects protocol-relative, backslash, and control-character tricks', () => {
    expect(safeNextPath('//example.com')).toBeUndefined();
    expect(safeNextPath('/\\example.com')).toBeUndefined();
    expect(safeNextPath('/dashboard\nSet-Cookie: x')).toBeUndefined();
  });

  it('never redirects back into the login flow', () => {
    expect(safeNextPath('/login')).toBeUndefined();
    expect(safeNextPath('/login?next=%2Fdashboard')).toBeUndefined();
    expect(safeNextPath('/login/help')).toBeUndefined();
  });
});
