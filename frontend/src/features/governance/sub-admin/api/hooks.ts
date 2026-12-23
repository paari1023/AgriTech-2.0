'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AuditorAnomaliesQuery,
  AuditorAuditLogsQuery,
  AuditorReportsQuery,
  AuditorTransactionsQuery,
  CreateDemandThresholdPayload,
  CreatePriceRecordPayload,
  DemandThresholdsQuery,
  DepartmentRequestsQuery,
  DepartmentReviewRequestPayload,
  DepartmentStaffQuery,
  DepartmentStaffStatusPayload,
  DisputesQuery,
  PriceRecordsQuery,
  ResolveDisputePayload,
  UpdatePriceRecordPayload,
} from '@/types/sub-admin';
import {
  createDemandThreshold,
  createRegulatedPriceRecord,
  getAuditorOverview,
  getConsumerAffairsOverview,
  getDepartmentAdminOverview,
  listAuditorAnomalies,
  listAuditorAuditLogs,
  listAuditorComplianceReports,
  listAuditorTransactions,
  listDemandThresholds,
  listDepartmentAccessRequests,
  listDepartmentAdminStaff,
  listDepartmentAdminUnits,
  listGovernanceDisputes,
  listRegulatedPriceRecords,
  resolveGovernanceDispute,
  reviewDepartmentAccessRequest,
  updateDepartmentStaffStatus,
  updateRegulatedPriceRecord,
} from '../services/sub-admin-api';
import { subAdminKeys } from './queries';

// ============================================================================
// 1. Department Admin Hooks
// ============================================================================

export function useDepartmentAdminOverview() {
  return useQuery({
    queryKey: subAdminKeys.departmentAdmin.overview(),
    queryFn: getDepartmentAdminOverview,
  });
}

export function useDepartmentAdminUnits() {
  return useQuery({
    queryKey: subAdminKeys.departmentAdmin.units(),
    queryFn: listDepartmentAdminUnits,
  });
}

export function useDepartmentAdminStaff(query: DepartmentStaffQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.departmentAdmin.staff(query),
    queryFn: () => listDepartmentAdminStaff(query),
  });
}

export function useUpdateDepartmentStaffStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      assignmentId,
      payload,
    }: {
      assignmentId: string;
      payload: DepartmentStaffStatusPayload;
    }) => updateDepartmentStaffStatus(assignmentId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.departmentAdmin.all() });
    },
  });
}

export function useDepartmentAccessRequests(query: DepartmentRequestsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.departmentAdmin.requests(query),
    queryFn: () => listDepartmentAccessRequests(query),
  });
}

export function useReviewDepartmentAccessRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string;
      payload: DepartmentReviewRequestPayload;
    }) => reviewDepartmentAccessRequest(requestId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.departmentAdmin.all() });
    },
  });
}

// ============================================================================
// 2. Consumer Affairs Officer Hooks
// ============================================================================

export function useConsumerAffairsOverview() {
  return useQuery({
    queryKey: subAdminKeys.consumerAffairs.overview(),
    queryFn: getConsumerAffairsOverview,
  });
}

export function useRegulatedPriceRecords(query: PriceRecordsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.consumerAffairs.priceRecords(query),
    queryFn: () => listRegulatedPriceRecords(query),
  });
}

export function useCreateRegulatedPriceRecord() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreatePriceRecordPayload) => createRegulatedPriceRecord(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.consumerAffairs.all() });
    },
  });
}

export function useUpdateRegulatedPriceRecord() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdatePriceRecordPayload }) =>
      updateRegulatedPriceRecord(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.consumerAffairs.all() });
    },
  });
}

export function useDemandThresholds(query: DemandThresholdsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.consumerAffairs.thresholds(query),
    queryFn: () => listDemandThresholds(query),
  });
}

export function useCreateDemandThreshold() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateDemandThresholdPayload) => createDemandThreshold(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.consumerAffairs.all() });
    },
  });
}

export function useGovernanceDisputes(query: DisputesQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.consumerAffairs.disputes(query),
    queryFn: () => listGovernanceDisputes(query),
  });
}

export function useResolveGovernanceDispute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ResolveDisputePayload }) =>
      resolveGovernanceDispute(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.consumerAffairs.all() });
    },
  });
}

// ============================================================================
// 3. Auditor Hooks — Strictly Read-Only (Queries Only, Zero Mutations)
// ============================================================================

export function useAuditorOverview() {
  return useQuery({
    queryKey: subAdminKeys.auditor.overview(),
    queryFn: getAuditorOverview,
  });
}

export function useAuditorAuditLogs(query: AuditorAuditLogsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.auditor.auditLogs(query),
    queryFn: () => listAuditorAuditLogs(query),
  });
}

export function useAuditorTransactions(query: AuditorTransactionsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.auditor.transactions(query),
    queryFn: () => listAuditorTransactions(query),
  });
}

export function useAuditorComplianceReports(query: AuditorReportsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.auditor.reports(query),
    queryFn: () => listAuditorComplianceReports(query),
  });
}

export function useAuditorAnomalies(query: AuditorAnomaliesQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.auditor.anomalies(query),
    queryFn: () => listAuditorAnomalies(query),
  });
}
