import type { AdminAssignmentSummary, RoleCode } from '@/types/auth';

export const SUB_ADMIN_ROLE_CODES = [
  'department_admin',
  'agriculture_officer',
  'land_registry_officer',
  'environmental_officer',
  'consumer_affairs_officer',
  'bank_officer',
  'auditor',
] as const satisfies readonly RoleCode[];

export type SubAdminRoleCode = (typeof SUB_ADMIN_ROLE_CODES)[number];

export type SubAdminRoleMeta = {
  code: SubAdminRoleCode;
  label: string;
  departmentScope: string;
  portalSubtitle: string;
  readOnly?: boolean;
};

export const SUB_ADMIN_ROLE_META: Record<SubAdminRoleCode, SubAdminRoleMeta> = {
  department_admin: {
    code: 'department_admin',
    label: 'Department Admin',
    departmentScope: 'Department or regional unit leadership and operational oversight',
    portalSubtitle: 'Sector & Unit Leadership Portal',
  },
  agriculture_officer: {
    code: 'agriculture_officer',
    label: 'Agriculture Officer',
    departmentScope:
      'Department of Agriculture — cultivation plans, crop monitoring, PHI compliance',
    portalSubtitle: 'Department of Agriculture Portal',
  },
  land_registry_officer: {
    code: 'land_registry_officer',
    label: 'Land Registry Officer',
    departmentScope: 'Land Registry — deed verification, ownership records, lease agreements',
    portalSubtitle: 'Land Registry & Tenure Portal',
  },
  environmental_officer: {
    code: 'environmental_officer',
    label: 'Environmental Officer',
    departmentScope: 'Environmental authority — sustainability and chemical compliance oversight',
    portalSubtitle: 'Environmental Compliance Portal',
  },
  consumer_affairs_officer: {
    code: 'consumer_affairs_officer',
    label: 'Consumer Affairs Officer',
    departmentScope: 'Consumer Affairs — market pricing, demand thresholds, dispute resolution',
    portalSubtitle: 'Consumer Affairs & Market Regulation',
  },
  bank_officer: {
    code: 'bank_officer',
    label: 'Bank Officer',
    departmentScope: 'Partner bank — agricultural credit, escrow, and payment oversight',
    portalSubtitle: 'Partner Bank & Financial Oversight',
  },
  auditor: {
    code: 'auditor',
    label: 'Auditor',
    departmentScope:
      'Read-only internal or government auditor — governance logs and transaction assurance',
    portalSubtitle: 'Read-Only Governance & Assurance',
    readOnly: true,
  },
};

export function isSubAdminRole(role: string): role is SubAdminRoleCode {
  return SUB_ADMIN_ROLE_CODES.some((code) => code === role);
}

export function activeAssignmentsForRole(
  role: SubAdminRoleCode,
  assignments: AdminAssignmentSummary[] = [],
): AdminAssignmentSummary[] {
  return assignments.filter((item) => item.roleCode === role && item.status === 'active');
}

export function formatAssignmentScopeBadge(
  role: SubAdminRoleCode,
  assignments: AdminAssignmentSummary[] = [],
): string {
  const active = activeAssignmentsForRole(role, assignments);
  if (active.length === 0) {
    return SUB_ADMIN_ROLE_META[role].portalSubtitle;
  }
  const primary = active[0]!;
  if (primary.scopeLevel === 'unit' && primary.unitName) {
    const extra = active.length > 1 ? ` (+${active.length - 1})` : '';
    return `${primary.unitName} · Unit Scope${extra}`;
  }
  if (primary.sectorName) {
    const extra = active.length > 1 ? ` (+${active.length - 1})` : '';
    return `${primary.sectorName} · Sector Scope${extra}`;
  }
  return SUB_ADMIN_ROLE_META[role].portalSubtitle;
}

export function formatSubAdminDateTime(value?: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-LK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

export function formatSubAdminDate(value?: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-LK', {
    dateStyle: 'medium',
  }).format(parsed);
}

/**
 * Neutralizes CSV formula injection per backend/AGENTS.md Rule #3
 * (`=`, `+`, `-`, `@`, `\t`, `\r`).
 */
export function sanitizeCsvCell(raw: unknown): string {
  const value = raw === null || raw === undefined ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
