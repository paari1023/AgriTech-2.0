import { api } from '@/lib/api';
import type { AuthSuccess } from '@/types/auth';
import type {
  AccessRequest,
  ActiveSectorOption,
  AdminDirectoryEntry,
  AdminInvitation,
  AdminSector,
  AdminUnit,
  AuditLogEntry,
  InvitationDispatchResult,
  InvitationEmailVerification,
  InvitationPreview,
  RolesAndPermissionsCatalog,
  SuperAdminOverviewResponse,
} from '@/types/super-admin';

export const superAdminLogin = (payload: { identifier: string; password: string }) =>
  api.post<AuthSuccess>('/api/super-admin/auth/login', payload);

export const getSuperAdminOverview = (signal?: AbortSignal) =>
  api.get<SuperAdminOverviewResponse>('/api/super-admin/overview', { signal });

export const listSectors = (signal?: AbortSignal) =>
  api.get<{ sectors: AdminSector[] }>('/api/super-admin/sectors', { signal });

export const createSector = (payload: {
  code: string;
  name: string;
  description: string;
  roleCodes: string[];
}) => api.post<{ id: string }>('/api/super-admin/sectors', payload);

export const updateSector = (
  id: string,
  payload: {
    name: string;
    description: string;
    status: 'active' | 'inactive';
    roleCodes: string[];
  },
) => api.patch<{ ok: boolean }>(`/api/super-admin/sectors/${encodeURIComponent(id)}`, payload);

export const listUnits = (sectorId?: string, signal?: AbortSignal) => {
  const qs = sectorId ? `?sectorId=${encodeURIComponent(sectorId)}` : '';
  return api.get<{ units: AdminUnit[] }>(`/api/super-admin/units${qs}`, { signal });
};

export const createUnit = (payload: {
  sectorId: string;
  unitType: string;
  code: string;
  name: string;
  description: string;
}) => api.post<{ id: string }>('/api/super-admin/units', payload);

export const updateUnit = (
  id: string,
  payload: { unitType: string; name: string; description: string; status: 'active' | 'inactive' },
) => api.patch<{ ok: boolean }>(`/api/super-admin/units/${encodeURIComponent(id)}`, payload);

export const listRolesAndPermissions = (signal?: AbortSignal) =>
  api.get<RolesAndPermissionsCatalog>('/api/super-admin/roles', { signal });

export const setRolePermissions = (roleCode: string, permissions: string[]) =>
  api.put<{ ok: boolean }>(`/api/super-admin/roles/${encodeURIComponent(roleCode)}/permissions`, {
    permissions,
  });

export const listInvitations = (status?: string, signal?: AbortSignal) => {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return api.get<{ invitations: AdminInvitation[] }>(`/api/super-admin/invitations${qs}`, {
    signal,
  });
};

export const createInvitation = (payload: {
  email: string;
  roleCode: string;
  sectorId: string;
  unitId?: string;
  scopeLevel: 'sector' | 'unit';
  permissions: string[];
}) => api.post<InvitationDispatchResult>('/api/super-admin/invitations', payload);

export const resendInvitation = (id: string) =>
  api.post<InvitationDispatchResult>(
    `/api/super-admin/invitations/${encodeURIComponent(id)}/resend`,
    {},
  );

export const revokeInvitation = (id: string) =>
  api.post<{ ok: boolean }>(`/api/super-admin/invitations/${encodeURIComponent(id)}/revoke`, {});

export const previewInvitation = (token: string, signal?: AbortSignal) =>
  api.get<{ invitation: InvitationPreview }>(
    `/api/auth/invitations/preview?token=${encodeURIComponent(token)}`,
    { signal },
  );

export const verifyInvitationEmail = (payload: { token: string; firebaseIdToken: string }) =>
  api.post<InvitationEmailVerification>('/api/auth/invitations/verify-email', payload);

export const beginInvitationOnboarding = (payload: { token: string; email: string }) =>
  api.post<{ email: string; expiresAt: string; invitation: InvitationPreview }>(
    '/api/auth/invitations/begin-onboarding',
    payload,
  );

export const getVerifiedInvitationContext = (signal?: AbortSignal) =>
  api.get<{ invitation: InvitationPreview }>('/api/auth/invitations/context', { signal });

export const acceptInvitationNewUser = (payload: {
  token?: string;
  email?: string;
  emailProof?: string;
  challenge: string;
  name: string;
  password: string;
  confirmPassword: string;
}) =>
  api.post<{ registered?: boolean; user: AuthSuccess['user']; redirect: string }>(
    '/api/auth/invitations/accept-new',
    payload,
  );

export const acceptInvitationExistingUser = (
  payload: {
    token?: string;
    email?: string;
    emailProof?: string;
  } = {},
) => api.post<AuthSuccess>('/api/auth/invitations/accept-existing', payload);

export const listAdministrators = (
  params: {
    search?: string;
    sectorId?: string;
    unitId?: string;
    role?: string;
    status?: string;
  },
  signal?: AbortSignal,
) => {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.sectorId) qs.set('sectorId', params.sectorId);
  if (params.unitId) qs.set('unitId', params.unitId);
  if (params.role) qs.set('role', params.role);
  if (params.status) qs.set('status', params.status);
  const query = qs.toString();
  return api.get<{ administrators: AdminDirectoryEntry[] }>(
    `/api/super-admin/administrators${query ? `?${query}` : ''}`,
    { signal },
  );
};

export const updateAssignment = (
  assignmentId: string,
  payload: {
    roleCode: string;
    sectorId: string;
    unitId?: string;
    scopeLevel: 'sector' | 'unit';
    permissions: string[];
  },
) =>
  api.patch<{ ok: boolean }>(
    `/api/super-admin/assignments/${encodeURIComponent(assignmentId)}`,
    payload,
  );

export const setAdministratorAccessStatus = (
  userId: string,
  payload: { action: 'suspend' | 'restore' | 'revoke'; assignmentId?: string },
) =>
  api.post<{ ok: boolean }>(
    `/api/super-admin/administrators/${encodeURIComponent(userId)}/status`,
    payload,
  );

export const getAccessRequestOptions = (signal?: AbortSignal) =>
  api.get<{ sectors: ActiveSectorOption[] }>('/api/auth/access-requests/options', { signal });

export const submitAccessRequest = (payload: {
  workEmail: string;
  sectorId: string;
  unitId?: string;
  roleCode: string;
  justification: string;
}) => api.post<{ id: string }>('/api/auth/access-requests', payload);

export const listAccessRequests = (status?: string, signal?: AbortSignal) => {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return api.get<{ requests: AccessRequest[] }>(`/api/super-admin/access-requests${qs}`, {
    signal,
  });
};

export const reviewAccessRequest = (
  requestId: string,
  payload: {
    decision: 'approve' | 'reject';
    assignedUnitId?: string;
    scopeLevel?: 'sector' | 'unit';
    permissions?: string[];
    rejectionReason?: string;
  },
) =>
  api.post<{ ok: boolean }>(
    `/api/super-admin/access-requests/${encodeURIComponent(requestId)}/review`,
    payload,
  );

export const listAuditLogs = (
  params: { actionType?: string; limit?: number } = {},
  signal?: AbortSignal,
) => {
  const qs = new URLSearchParams();
  if (params.actionType) qs.set('actionType', params.actionType);
  if (params.limit) qs.set('limit', String(params.limit));
  const query = qs.toString();
  return api.get<{ logs: AuditLogEntry[] }>(
    `/api/super-admin/audit-logs${query ? `?${query}` : ''}`,
    { signal },
  );
};
