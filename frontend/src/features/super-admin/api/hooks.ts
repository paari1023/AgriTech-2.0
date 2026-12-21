'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInvitation,
  createSector,
  createUnit,
  getAccessRequestOptions,
  getSuperAdminOverview,
  listAccessRequests,
  listAdministrators,
  listAuditLogs,
  listInvitations,
  listRolesAndPermissions,
  listSectors,
  listUnits,
  resendInvitation,
  reviewAccessRequest,
  revokeInvitation,
  setAdministratorAccessStatus,
  setRolePermissions,
  updateAssignment,
  updateSector,
  updateUnit,
} from '../services/super-admin-api';
import {
  superAdminKeys,
  type AdministratorListFilters,
  type AuditLogListParams,
} from './queries';

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export function useSuperAdminOverview() {
  return useQuery({
    queryKey: superAdminKeys.overview(),
    queryFn: ({ signal }) => getSuperAdminOverview(signal),
  });
}

export function useSectors() {
  return useQuery({
    queryKey: superAdminKeys.sectors(),
    queryFn: ({ signal }) => listSectors(signal),
  });
}

export function useUnits(sectorId?: string) {
  return useQuery({
    queryKey: superAdminKeys.units(sectorId),
    queryFn: ({ signal }) => listUnits(sectorId, signal),
  });
}

export function useRolesAndPermissions() {
  return useQuery({
    queryKey: superAdminKeys.rolesAndPermissions(),
    queryFn: ({ signal }) => listRolesAndPermissions(signal),
  });
}

export function useInvitations(status?: string) {
  return useQuery({
    queryKey: superAdminKeys.invitations(status),
    queryFn: ({ signal }) => listInvitations(status, signal),
  });
}

export function useAdministrators(filters: AdministratorListFilters = {}) {
  return useQuery({
    queryKey: superAdminKeys.administrators(filters),
    queryFn: ({ signal }) => listAdministrators(filters, signal),
  });
}

export function useAccessRequestOptions() {
  return useQuery({
    queryKey: superAdminKeys.accessRequestOptions(),
    queryFn: ({ signal }) => getAccessRequestOptions(signal),
  });
}

export function useAccessRequests(status?: string) {
  return useQuery({
    queryKey: superAdminKeys.accessRequests(status),
    queryFn: ({ signal }) => listAccessRequests(status, signal),
  });
}

export function useAuditLogs(params: AuditLogListParams = {}) {
  return useQuery({
    queryKey: superAdminKeys.auditLogs(params),
    queryFn: ({ signal }) => listAuditLogs(params, signal),
  });
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

/** Sectors and units are both cached; unit changes can shift sector unit counts. */
function useInvalidateUnitsAndSectors() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: superAdminKeys.units() });
    void queryClient.invalidateQueries({ queryKey: superAdminKeys.sectors() });
  };
}

export function useCreateSector() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createSector,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.sectors() });
    },
  });
}

export function useUpdateSector() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateSector>[1] }) =>
      updateSector(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.sectors() });
    },
  });
}

export function useCreateUnit() {
  const invalidate = useInvalidateUnitsAndSectors();
  return useMutation({
    mutationFn: createUnit,
    onSuccess: invalidate,
  });
}

export function useUpdateUnit() {
  const invalidate = useInvalidateUnitsAndSectors();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateUnit>[1] }) =>
      updateUnit(id, payload),
    onSuccess: invalidate,
  });
}

export function useSetRolePermissions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ roleCode, permissions }: { roleCode: string; permissions: string[] }) =>
      setRolePermissions(roleCode, permissions),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.rolesAndPermissions() });
    },
  });
}

export function useCreateInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createInvitation,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.invitations() });
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.overview() });
    },
    // The backend may have persisted the invitation even when delivery failed
    // (timeout/409), so refresh the ledger on error as well.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.invitations() });
    },
  });
}

export function useResendInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: resendInvitation,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.invitations() });
    },
  });
}

export function useRevokeInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeInvitation,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.invitations() });
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.overview() });
    },
  });
}

export function useReviewAccessRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string;
      payload: Parameters<typeof reviewAccessRequest>[1];
    }) => reviewAccessRequest(requestId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.accessRequests() });
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.overview() });
    },
  });
}

export function useUpdateAssignment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      assignmentId,
      payload,
    }: {
      assignmentId: string;
      payload: Parameters<typeof updateAssignment>[1];
    }) => updateAssignment(assignmentId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.administrators() });
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.overview() });
    },
  });
}

export function useSetAdministratorAccessStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: Parameters<typeof setAdministratorAccessStatus>[1];
    }) => setAdministratorAccessStatus(userId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.administrators() });
      void queryClient.invalidateQueries({ queryKey: superAdminKeys.overview() });
    },
  });
}
