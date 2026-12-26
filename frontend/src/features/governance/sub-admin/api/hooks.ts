'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssistanceRequestsQuery,
  AuditorAnomaliesQuery,
  AuditorAuditLogsQuery,
  AuditorReportsQuery,
  AuditorTransactionsQuery,
  CreateDemandThresholdPayload,
  CreateFieldInspectionPayload,
  CreatePriceRecordPayload,
  DemandThresholdsQuery,
  DepartmentRequestsQuery,
  DepartmentReviewRequestPayload,
  DepartmentStaffQuery,
  DepartmentStaffStatusPayload,
  DisputesQuery,
  FarmerVerificationsQuery,
  FieldInspectionsQuery,
  LandTransfersQuery,
  LandVerificationsQuery,
  PriceRecordsQuery,
  RecordLandVerificationPayload,
  ResolveDisputePayload,
  UpdateAssistanceRequestPayload,
  UpdateFarmerVerificationPayload,
  UpdateFieldInspectionPayload,
  UpdateLandTransferPayload,
  UpdatePriceRecordPayload,
} from '@/types/sub-admin';
import {
  createDemandThreshold,
  createFieldInspection,
  createRegulatedPriceRecord,
  getAgricultureOfficerOverview,
  getAuditorOverview,
  getConsumerAffairsOverview,
  getDepartmentAdminOverview,
  getLandRegistryOverview,
  listAssistanceRequests,
  listAuditorAnomalies,
  listAuditorAuditLogs,
  listAuditorComplianceReports,
  listAuditorTransactions,
  listDemandThresholds,
  listDepartmentAccessRequests,
  listDepartmentAdminStaff,
  listDepartmentAdminUnits,
  listDistrictReports,
  listFarmerVerifications,
  listFieldInspections,
  listGovernanceDisputes,
  listLandTransfers,
  listLandVerificationHistory,
  listRegisteredLandPlots,
  listRegulatedPriceRecords,
  recordLandVerification,
  resolveGovernanceDispute,
  reviewDepartmentAccessRequest,
  updateAssistanceRequest,
  updateDepartmentStaffStatus,
  updateFarmerVerification,
  updateFieldInspection,
  updateLandTransfer,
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

// ============================================================================
// 4. Agriculture Officer Hooks (AGR-19)
// ============================================================================

export function useAgricultureOfficerOverview() {
  return useQuery({
    queryKey: subAdminKeys.agricultureOfficer.overview(),
    queryFn: getAgricultureOfficerOverview,
  });
}

export function useFarmerVerifications(query: FarmerVerificationsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.agricultureOfficer.farmerVerifications(query),
    queryFn: () => listFarmerVerifications(query),
  });
}

export function useUpdateFarmerVerification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      verificationId,
      payload,
    }: {
      verificationId: string;
      payload: UpdateFarmerVerificationPayload;
    }) => updateFarmerVerification(verificationId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.agricultureOfficer.all() });
    },
  });
}

export function useFieldInspections(query: FieldInspectionsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.agricultureOfficer.fieldInspections(query),
    queryFn: () => listFieldInspections(query),
  });
}

export function useCreateFieldInspection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateFieldInspectionPayload) => createFieldInspection(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.agricultureOfficer.all() });
    },
  });
}

export function useUpdateFieldInspection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      inspectionId,
      payload,
    }: {
      inspectionId: string;
      payload: UpdateFieldInspectionPayload;
    }) => updateFieldInspection(inspectionId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.agricultureOfficer.all() });
    },
  });
}

export function useAssistanceRequests(query: AssistanceRequestsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.agricultureOfficer.assistanceRequests(query),
    queryFn: () => listAssistanceRequests(query),
  });
}

export function useUpdateAssistanceRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string;
      payload: UpdateAssistanceRequestPayload;
    }) => updateAssistanceRequest(requestId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.agricultureOfficer.all() });
    },
  });
}

export function useDistrictReports() {
  return useQuery({
    queryKey: subAdminKeys.agricultureOfficer.districtReports(),
    queryFn: listDistrictReports,
  });
}

// ============================================================================
// 5. Land Registry Officer Hooks (AGR-19)
// ============================================================================

export function useLandRegistryOverview() {
  return useQuery({
    queryKey: subAdminKeys.landRegistry.overview(),
    queryFn: getLandRegistryOverview,
  });
}

export function useRegisteredLandPlots() {
  return useQuery({
    queryKey: subAdminKeys.landRegistry.registeredPlots(),
    queryFn: listRegisteredLandPlots,
  });
}

export function useLandVerificationHistory(query: LandVerificationsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.landRegistry.verificationHistory(query),
    queryFn: () => listLandVerificationHistory(query),
  });
}

export function useRecordLandVerification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ plotId, payload }: { plotId: string; payload: RecordLandVerificationPayload }) =>
      recordLandVerification(plotId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.landRegistry.all() });
    },
  });
}

export function useLandTransfers(query: LandTransfersQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.landRegistry.transfers(query),
    queryFn: () => listLandTransfers(query),
  });
}

export function useUpdateLandTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      transferId,
      payload,
    }: {
      transferId: string;
      payload: UpdateLandTransferPayload;
    }) => updateLandTransfer(transferId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.landRegistry.all() });
    },
  });
}
