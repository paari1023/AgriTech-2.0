import { ROLE_CODES, type RoleCode } from '@/types/auth';

export function isRoleCode(value: string): value is RoleCode {
  return ROLE_CODES.some((role) => role === value);
}
