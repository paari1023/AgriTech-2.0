'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssistanceRequestsQuery,
  AuditorAnomaliesQuery,
  AuditorAuditLogsQuery,
  AuditorReportsQuery,
  AuditorTransactionsQuery,
  CreateDemandThresholdPayload,
  CreateEnvInspectionPayload,
  CreateEnvMonitoringPayload,
  CreateFieldInspectionPayload,
  CreateFinancialProductPayload,
  CreatePriceRecordPayload,
  DemandThresholdsQuery,
  DepartmentRequestsQuery,
  DepartmentReviewRequestPayload,
  DepartmentStaffQuery,
  DepartmentStaffStatusPayload,
  DisputesQuery,
  EnvInspectionsQuery,
  EnvMonitoringQuery,
  EnvPermitsQuery,
  EnvViolationsQuery,
  FarmerVerificationsQuery,
  FieldInspectionsQuery,
  LandTransfersQuery,
  LandVerificationsQuery,
  LoanApplicationsQuery,
  PriceRecordsQuery,
  RecordLandVerificationPayload,
  ResolveDisputePayload,
  UpdateAssistanceRequestPayload,
  UpdateEnvInspectionPayload,
  UpdateEnvPermitPayload,
  UpdateEnvViolationPayload,
  UpdateFarmerVerificationPayload,
  UpdateFieldInspectionPayload,
  UpdateLandTransferPayload,
  UpdateLoanApplicationPayload,
  UpdatePriceRecordPayload,
} from '@/types/sub-admin';
import {
  createDemandThreshold,
  createEnvironmentalInspection,
  createEnvironmentalMonitoring,
  createFieldInspection,
  createFinancialProduct,
  createRegulatedPriceRecord,
  getAgricultureOfficerOverview,
  getAuditorOverview,
  getBankOverview,
  getConsentGatedDossier,
  getConsumerAffairsOverview,
  getDepartmentAdminOverview,
  getEnvironmentalOverview,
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
  listDistrictFinancingReports,
  listDistrictReports,
  listEnvironmentalInspections,
  listEnvironmentalMonitoring,
  listEnvironmentalPermits,
  listEnvironmentalReports,
  listEnvironmentalViolations,
  listFarmerVerifications,
  listFieldInspections,
  listFinancialProducts,
  listGovernanceDisputes,
  listLandTransfers,
  listLandVerificationHistory,
  listLoanApplications,
  listRegisteredLandPlots,
  listRegulatedPriceRecords,
  recordLandVerification,
  resolveGovernanceDispute,
  reviewDepartmentAccessRequest,
  runCreditAssessment,
  updateAssistanceRequest,
  updateDepartmentStaffStatus,
  updateEnvironmentalInspection,
  updateEnvironmentalPermit,
  updateEnvironmentalViolation,
  updateFarmerVerification,
  updateFieldInspection,
  updateLandTransfer,
  updateLoanApplication,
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

// ============================================================================
// 6. Environmental Officer Hooks (AGR-20)
// ============================================================================

export function useEnvironmentalOverview() {
  return useQuery({
    queryKey: subAdminKeys.environmental.overview(),
    queryFn: getEnvironmentalOverview,
  });
}

export function useEnvironmentalPermits(query: EnvPermitsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.environmental.permits(query),
    queryFn: () => listEnvironmentalPermits(query),
  });
}

export function useUpdateEnvironmentalPermit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ permitId, payload }: { permitId: string; payload: UpdateEnvPermitPayload }) =>
      updateEnvironmentalPermit(permitId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.environmental.all() });
    },
  });
}

export function useEnvironmentalInspections(query: EnvInspectionsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.environmental.inspections(query),
    queryFn: () => listEnvironmentalInspections(query),
  });
}

export function useCreateEnvironmentalInspection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateEnvInspectionPayload) => createEnvironmentalInspection(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.environmental.all() });
    },
  });
}

export function useUpdateEnvironmentalInspection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      inspectionId,
      payload,
    }: {
      inspectionId: string;
      payload: UpdateEnvInspectionPayload;
    }) => updateEnvironmentalInspection(inspectionId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.environmental.all() });
    },
  });
}

export function useEnvironmentalMonitoring(query: EnvMonitoringQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.environmental.monitoring(query),
    queryFn: () => listEnvironmentalMonitoring(query),
  });
}

export function useCreateEnvironmentalMonitoring() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateEnvMonitoringPayload) => createEnvironmentalMonitoring(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.environmental.all() });
    },
  });
}

export function useEnvironmentalViolations(query: EnvViolationsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.environmental.violations(query),
    queryFn: () => listEnvironmentalViolations(query),
  });
}

export function useUpdateEnvironmentalViolation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      violationId,
      payload,
    }: {
      violationId: string;
      payload: UpdateEnvViolationPayload;
    }) => updateEnvironmentalViolation(violationId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.environmental.all() });
    },
  });
}

export function useEnvironmentalReports() {
  return useQuery({
    queryKey: subAdminKeys.environmental.reports(),
    queryFn: listEnvironmentalReports,
  });
}

// ============================================================================
// 7. Bank Officer Hooks (AGR-20)
// ============================================================================

export function useBankOverview() {
  return useQuery({
    queryKey: subAdminKeys.bank.overview(),
    queryFn: getBankOverview,
  });
}

export function useFinancialProducts() {
  return useQuery({
    queryKey: subAdminKeys.bank.products(),
    queryFn: listFinancialProducts,
  });
}

export function useCreateFinancialProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateFinancialProductPayload) => createFinancialProduct(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.bank.all() });
    },
  });
}

export function useLoanApplications(query: LoanApplicationsQuery = {}) {
  return useQuery({
    queryKey: subAdminKeys.bank.applications(query),
    queryFn: () => listLoanApplications(query),
  });
}

export function useUpdateLoanApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      applicationId,
      payload,
    }: {
      applicationId: string;
      payload: UpdateLoanApplicationPayload;
    }) => updateLoanApplication(applicationId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.bank.all() });
    },
  });
}

export function useConsentGatedDossier(applicationId: string | null) {
  return useQuery({
    queryKey: subAdminKeys.bank.consentDossier(applicationId ?? ''),
    queryFn: () => getConsentGatedDossier(applicationId!),
    enabled: Boolean(applicationId),
  });
}

export function useRunCreditAssessment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (applicationId: string) => runCreditAssessment(applicationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: subAdminKeys.bank.all() });
    },
  });
}

export function useDistrictFinancingReports() {
  return useQuery({
    queryKey: subAdminKeys.bank.districtReports(),
    queryFn: listDistrictFinancingReports,
  });
}
