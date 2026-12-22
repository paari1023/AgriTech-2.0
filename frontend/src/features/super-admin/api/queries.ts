/**
 * Typed query-key factory for the Super Admin (Stakeholder & Governance) module.
 *
 * Conventions:
 * - `all` is the module root: invalidate it to drop every cached super-admin query.
 * - List keys embed their filter arguments so each filter combination caches separately.
 * - Detail keys embed the resource id/token.
 */

export type AdministratorListFilters = {
  search?: string;
  sectorId?: string;
  unitId?: string;
  role?: string;
  status?: string;
};

export type AuditLogListParams = {
  actionType?: string;
  limit?: number;
};

export const superAdminKeys = {
  all: ['super-admin'] as const,

  overview: () => [...superAdminKeys.all, 'overview'] as const,

  sectors: () => [...superAdminKeys.all, 'sectors'] as const,

  units: (sectorId?: string) => [...superAdminKeys.all, 'units', sectorId ?? 'all'] as const,

  rolesAndPermissions: () => [...superAdminKeys.all, 'roles-permissions'] as const,

  invitations: (status?: string) =>
    [...superAdminKeys.all, 'invitations', status ?? 'all'] as const,

  invitationPreview: (token: string) =>
    [...superAdminKeys.all, 'invitation-preview', token] as const,

  invitationContext: () => [...superAdminKeys.all, 'invitation-context'] as const,

  administrators: (filters: AdministratorListFilters = {}) =>
    [...superAdminKeys.all, 'administrators', filters] as const,

  accessRequestOptions: () => [...superAdminKeys.all, 'access-request-options'] as const,

  accessRequests: (status?: string) =>
    [...superAdminKeys.all, 'access-requests', status ?? 'all'] as const,

  auditLogs: (params: AuditLogListParams = {}) =>
    [...superAdminKeys.all, 'audit-logs', params] as const,
};
