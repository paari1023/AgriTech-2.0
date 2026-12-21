export type SuperAdminNavItem = {
  href: string;
  label: string;
  description: string;
  icon: 'overview' | 'administrators' | 'sectors' | 'units' | 'roles' | 'audit-logs';
};

export const SUPER_ADMIN_NAV_ITEMS: SuperAdminNavItem[] = [
  {
    href: '/super-admin/dashboard',
    label: 'Overview',
    description:
      'Platform-wide administrative status, pending actions, and recent governance activity.',
    icon: 'overview',
  },
  {
    href: '/super-admin/administrators',
    label: 'Administrators',
    description:
      'Central directory of administrators, onboarding invitations, and staff access requests.',
    icon: 'administrators',
  },
  {
    href: '/super-admin/sectors',
    label: 'Sectors',
    description: 'Manage AgriTech administrative sectors and configure available roles per sector.',
    icon: 'sectors',
  },
  {
    href: '/super-admin/units',
    label: 'Units',
    description: 'Maintain the sector → unit type → unit hierarchy and review unit-level staffing.',
    icon: 'units',
  },
  {
    href: '/super-admin/roles',
    label: 'Roles & Permissions',
    description:
      'Inspect least-privilege role capabilities and manage sector-level permission defaults.',
    icon: 'roles',
  },
  {
    href: '/super-admin/audit-logs',
    label: 'Audit Logs',
    description:
      'Immutable record of administrative invitations, role assignments, and security events.',
    icon: 'audit-logs',
  },
];

export const ASSIGNABLE_ADMIN_ROLES = [
  { code: 'department_admin', label: 'Department Admin', scopeHint: 'Sector or Unit leadership' },
  {
    code: 'agriculture_officer',
    label: 'Agriculture Officer',
    scopeHint: 'Agriculture & Crop Management',
  },
  {
    code: 'land_registry_officer',
    label: 'Land Registry Officer',
    scopeHint: 'Land Registry & Tenure',
  },
  {
    code: 'environmental_officer',
    label: 'Environmental Officer',
    scopeHint: 'Environmental Oversight',
  },
  {
    code: 'consumer_affairs_officer',
    label: 'Consumer Affairs Officer',
    scopeHint: 'Consumer Affairs & Market',
  },
  { code: 'bank_officer', label: 'Bank Officer', scopeHint: 'Banking & Financial Services' },
  { code: 'auditor', label: 'Auditor', scopeHint: 'Read-only Audit & Assurance' },
] as const;

export const ADMIN_ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  department_admin: 'Department Admin',
  agriculture_officer: 'Agriculture Officer',
  land_registry_officer: 'Land Registry Officer',
  environmental_officer: 'Environmental Officer',
  consumer_affairs_officer: 'Consumer Affairs Officer',
  bank_officer: 'Bank Officer',
  auditor: 'Auditor',
};

export const ASSIGNABLE_PERMISSIONS = [
  { code: 'records.read', label: 'View records', category: 'Records' },
  { code: 'records.create', label: 'Create records', category: 'Records' },
  { code: 'records.update', label: 'Update records', category: 'Records' },
  { code: 'users.unit.manage', label: 'Manage unit staff', category: 'Administration' },
  { code: 'requests.review', label: 'Approve or reject requests', category: 'Workflows' },
  { code: 'sector.settings.manage', label: 'Manage sector settings', category: 'Configuration' },
  { code: 'reports.read', label: 'View reports', category: 'Oversight' },
  { code: 'audit.logs.read', label: 'Inspect audit logs', category: 'Oversight' },
] as const;

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'super_admin.login': 'Super Admin sign-in',
  'super_admin.provisioned': 'Super Admin provisioned',
  'sector.created': 'Sector created',
  'sector.updated': 'Sector updated',
  'unit.created': 'Unit created',
  'unit.updated': 'Unit updated',
  'role.permissions_updated': 'Role permissions updated',
  'invitation.sent': 'Invitation sent',
  'invitation.resent': 'Invitation resent',
  'invitation.revoked': 'Invitation revoked',
  'invitation.accepted': 'Invitation accepted',
  'admin.assignment_updated': 'Assignment updated',
  'admin.suspended': 'Administrator suspended',
  'admin.restored': 'Administrator restored',
  'admin.revoked': 'Administrator access revoked',
  'access_request.submitted': 'Access request submitted',
  'access_request.approved': 'Access request approved',
  'access_request.rejected': 'Access request rejected',
};

export function formatAdminDate(value?: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-LK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}
