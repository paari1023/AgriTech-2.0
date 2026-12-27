import { api } from '@/lib/api';
import { buildQueryString, type ApiResponse } from '@/types/api';
import type {
  AgricultureOfficerOverview,
  AssistanceRequestRecord,
  AssistanceRequestsQuery,
  AuditorAnomaliesQuery,
  AuditorAuditLogsQuery,
  AuditorLedgerTransaction,
  AuditorOverview,
  AuditorReportsQuery,
  AuditorTransactionsQuery,
  BankOfficerOverview,
  ComplianceAssuranceReport,
  ConsentGatedDossierRecord,
  ConsumerAffairsOverview,
  CreateDemandThresholdPayload,
  CreateEnvInspectionPayload,
  CreateEnvMonitoringPayload,
  CreateFieldInspectionPayload,
  CreateFinancialProductPayload,
  CreatePriceRecordPayload,
  CreditAssessmentResultRecord,
  DemandThresholdRecord,
  DemandThresholdsQuery,
  DepartmentAccessRequest,
  DepartmentAdminOverview,
  DepartmentRequestsQuery,
  DepartmentReviewRequestPayload,
  DepartmentStaffMember,
  DepartmentStaffQuery,
  DepartmentStaffStatusPayload,
  DepartmentUnitSummary,
  DisputesQuery,
  DistrictFinancingReportRow,
  DistrictReportRow,
  EnvInspectionsQuery,
  EnvironmentalInspectionRecord,
  EnvironmentalMonitoringRecord,
  EnvironmentalOverview,
  EnvironmentalPermitRecord,
  EnvironmentalReportRow,
  EnvironmentalViolationRecord,
  EnvMonitoringQuery,
  EnvPermitsQuery,
  EnvViolationsQuery,
  FarmerVerificationRecord,
  FarmerVerificationsQuery,
  FieldInspectionRecord,
  FieldInspectionsQuery,
  FinancialProductRecord,
  GovernanceAnomaly,
  GovernanceAuditEvent,
  GovernanceDisputeRecord,
  LandOwnershipTransferRecord,
  LandRegistryOverview,
  LandTransfersQuery,
  LandVerificationRecord,
  LandVerificationsQuery,
  LoanApplicationRecord,
  LoanApplicationsQuery,
  PaginatedApiResponse,
  PriceRecordsQuery,
  RecordLandVerificationPayload,
  RegisteredLandPlotSummary,
  RegulatedPriceRecord,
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

// ============================================================================
// 1. Department Admin Endpoints (/api/v1/identity/department-admin/*)
// ============================================================================

export function getDepartmentAdminOverview(): Promise<ApiResponse<DepartmentAdminOverview>> {
  return api.get<ApiResponse<DepartmentAdminOverview>>(
    '/api/v1/identity/department-admin/overview',
  );
}

export function listDepartmentAdminUnits(): Promise<ApiResponse<DepartmentUnitSummary[]>> {
  return api.get<ApiResponse<DepartmentUnitSummary[]>>('/api/v1/identity/department-admin/units');
}

export function listDepartmentAdminStaff(
  query: DepartmentStaffQuery = {},
): Promise<PaginatedApiResponse<DepartmentStaffMember>> {
  return api.get<PaginatedApiResponse<DepartmentStaffMember>>(
    `/api/v1/identity/department-admin/staff${buildQueryString(query)}`,
  );
}

export function updateDepartmentStaffStatus(
  assignmentId: string,
  payload: DepartmentStaffStatusPayload,
): Promise<ApiResponse<{ ok: boolean }>> {
  return api.patch<ApiResponse<{ ok: boolean }>>(
    `/api/v1/identity/department-admin/staff/${encodeURIComponent(assignmentId)}`,
    payload,
  );
}

export function listDepartmentAccessRequests(
  query: DepartmentRequestsQuery = {},
): Promise<PaginatedApiResponse<DepartmentAccessRequest>> {
  return api.get<PaginatedApiResponse<DepartmentAccessRequest>>(
    `/api/v1/identity/department-admin/requests${buildQueryString(query)}`,
  );
}

export function reviewDepartmentAccessRequest(
  requestId: string,
  payload: DepartmentReviewRequestPayload,
): Promise<ApiResponse<{ ok: boolean }>> {
  return api.patch<ApiResponse<{ ok: boolean }>>(
    `/api/v1/identity/department-admin/requests/${encodeURIComponent(requestId)}`,
    payload,
  );
}

// ============================================================================
// 2. Consumer Affairs Officer Endpoints (/api/v1/market/* & /api/v1/governance/*)
// ============================================================================

export function getConsumerAffairsOverview(): Promise<ApiResponse<ConsumerAffairsOverview>> {
  return api.get<ApiResponse<ConsumerAffairsOverview>>(
    '/api/v1/governance/consumer-affairs/overview',
  );
}

export function listRegulatedPriceRecords(
  query: PriceRecordsQuery = {},
): Promise<PaginatedApiResponse<RegulatedPriceRecord>> {
  return api.get<PaginatedApiResponse<RegulatedPriceRecord>>(
    `/api/v1/market/price-records${buildQueryString(query)}`,
  );
}

export function createRegulatedPriceRecord(
  payload: CreatePriceRecordPayload,
): Promise<ApiResponse<RegulatedPriceRecord>> {
  return api.post<ApiResponse<RegulatedPriceRecord>>('/api/v1/market/price-records', payload);
}

export function updateRegulatedPriceRecord(
  id: string,
  payload: UpdatePriceRecordPayload,
): Promise<ApiResponse<RegulatedPriceRecord>> {
  return api.patch<ApiResponse<RegulatedPriceRecord>>(
    `/api/v1/market/price-records/${encodeURIComponent(id)}`,
    payload,
  );
}

export function listDemandThresholds(
  query: DemandThresholdsQuery = {},
): Promise<PaginatedApiResponse<DemandThresholdRecord>> {
  return api.get<PaginatedApiResponse<DemandThresholdRecord>>(
    `/api/v1/governance/demand-thresholds${buildQueryString(query)}`,
  );
}

export function createDemandThreshold(
  payload: CreateDemandThresholdPayload,
): Promise<ApiResponse<DemandThresholdRecord>> {
  return api.post<ApiResponse<DemandThresholdRecord>>(
    '/api/v1/governance/demand-thresholds',
    payload,
  );
}

export function listGovernanceDisputes(
  query: DisputesQuery = {},
): Promise<PaginatedApiResponse<GovernanceDisputeRecord>> {
  return api.get<PaginatedApiResponse<GovernanceDisputeRecord>>(
    `/api/v1/governance/disputes${buildQueryString(query)}`,
  );
}

export function resolveGovernanceDispute(
  id: string,
  payload: ResolveDisputePayload,
): Promise<ApiResponse<GovernanceDisputeRecord>> {
  return api.patch<ApiResponse<GovernanceDisputeRecord>>(
    `/api/v1/governance/disputes/${encodeURIComponent(id)}`,
    payload,
  );
}

// ============================================================================
// 3. Auditor Endpoints — Strictly Read-Only (GET Only)
// ============================================================================

export function getAuditorOverview(): Promise<ApiResponse<AuditorOverview>> {
  return api.get<ApiResponse<AuditorOverview>>('/api/v1/governance/auditor/overview');
}

export function listAuditorAuditLogs(
  query: AuditorAuditLogsQuery = {},
): Promise<PaginatedApiResponse<GovernanceAuditEvent>> {
  return api.get<PaginatedApiResponse<GovernanceAuditEvent>>(
    `/api/v1/governance/audit-logs${buildQueryString(query)}`,
  );
}

export function listAuditorTransactions(
  query: AuditorTransactionsQuery = {},
): Promise<PaginatedApiResponse<AuditorLedgerTransaction>> {
  return api.get<PaginatedApiResponse<AuditorLedgerTransaction>>(
    `/api/v1/payment/transactions${buildQueryString(query)}`,
  );
}

export function listAuditorComplianceReports(
  query: AuditorReportsQuery = {},
): Promise<PaginatedApiResponse<ComplianceAssuranceReport>> {
  return api.get<PaginatedApiResponse<ComplianceAssuranceReport>>(
    `/api/v1/governance/reports${buildQueryString(query)}`,
  );
}

export function listAuditorAnomalies(
  query: AuditorAnomaliesQuery = {},
): Promise<PaginatedApiResponse<GovernanceAnomaly>> {
  return api.get<PaginatedApiResponse<GovernanceAnomaly>>(
    `/api/v1/governance/anomalies${buildQueryString(query)}`,
  );
}

// ============================================================================
// 4. Agriculture Officer Endpoints (AGR-19)
// ============================================================================

export function getAgricultureOfficerOverview(): Promise<ApiResponse<AgricultureOfficerOverview>> {
  return api.get<ApiResponse<AgricultureOfficerOverview>>(
    '/api/v1/governance/agriculture-officer/overview',
  );
}

export function listFarmerVerifications(
  query: FarmerVerificationsQuery = {},
): Promise<PaginatedApiResponse<FarmerVerificationRecord>> {
  return api.get<PaginatedApiResponse<FarmerVerificationRecord>>(
    `/api/v1/governance/farmer-verifications${buildQueryString(query)}`,
  );
}

export function updateFarmerVerification(
  verificationId: string,
  payload: UpdateFarmerVerificationPayload,
): Promise<ApiResponse<FarmerVerificationRecord>> {
  return api.patch<ApiResponse<FarmerVerificationRecord>>(
    `/api/v1/governance/farmer-verifications/${encodeURIComponent(verificationId)}`,
    payload,
  );
}

export function listFieldInspections(
  query: FieldInspectionsQuery = {},
): Promise<PaginatedApiResponse<FieldInspectionRecord>> {
  return api.get<PaginatedApiResponse<FieldInspectionRecord>>(
    `/api/v1/governance/field-inspections${buildQueryString(query)}`,
  );
}

export function createFieldInspection(
  payload: CreateFieldInspectionPayload,
): Promise<ApiResponse<FieldInspectionRecord>> {
  return api.post<ApiResponse<FieldInspectionRecord>>(
    '/api/v1/governance/field-inspections',
    payload,
  );
}

export function updateFieldInspection(
  inspectionId: string,
  payload: UpdateFieldInspectionPayload,
): Promise<ApiResponse<FieldInspectionRecord>> {
  return api.patch<ApiResponse<FieldInspectionRecord>>(
    `/api/v1/governance/field-inspections/${encodeURIComponent(inspectionId)}`,
    payload,
  );
}

export function listAssistanceRequests(
  query: AssistanceRequestsQuery = {},
): Promise<PaginatedApiResponse<AssistanceRequestRecord>> {
  return api.get<PaginatedApiResponse<AssistanceRequestRecord>>(
    `/api/v1/governance/assistance-requests${buildQueryString(query)}`,
  );
}

export function updateAssistanceRequest(
  requestId: string,
  payload: UpdateAssistanceRequestPayload,
): Promise<ApiResponse<AssistanceRequestRecord>> {
  return api.patch<ApiResponse<AssistanceRequestRecord>>(
    `/api/v1/governance/assistance-requests/${encodeURIComponent(requestId)}`,
    payload,
  );
}

export function listDistrictReports(): Promise<ApiResponse<DistrictReportRow[]>> {
  return api.get<ApiResponse<DistrictReportRow[]>>('/api/v1/governance/district-reports');
}

// ============================================================================
// 5. Land Registry Officer Endpoints (AGR-19)
// ============================================================================

export function getLandRegistryOverview(): Promise<ApiResponse<LandRegistryOverview>> {
  return api.get<ApiResponse<LandRegistryOverview>>('/api/v1/governance/land-registry/overview');
}

export function listLandVerificationHistory(
  query: LandVerificationsQuery = {},
): Promise<PaginatedApiResponse<LandVerificationRecord>> {
  return api.get<PaginatedApiResponse<LandVerificationRecord>>(
    `/api/v1/governance/land-verifications/history${buildQueryString(query)}`,
  );
}

export function recordLandVerification(
  plotId: string,
  payload: RecordLandVerificationPayload,
): Promise<ApiResponse<LandVerificationRecord>> {
  return api.post<ApiResponse<LandVerificationRecord>>(
    `/api/v1/governance/land-verifications/${encodeURIComponent(plotId)}/review`,
    payload,
  );
}

export function listLandTransfers(
  query: LandTransfersQuery = {},
): Promise<PaginatedApiResponse<LandOwnershipTransferRecord>> {
  return api.get<PaginatedApiResponse<LandOwnershipTransferRecord>>(
    `/api/v1/governance/land-transfers${buildQueryString(query)}`,
  );
}

export function updateLandTransfer(
  transferId: string,
  payload: UpdateLandTransferPayload,
): Promise<ApiResponse<LandOwnershipTransferRecord>> {
  return api.patch<ApiResponse<LandOwnershipTransferRecord>>(
    `/api/v1/governance/land-transfers/${encodeURIComponent(transferId)}`,
    payload,
  );
}

export async function listRegisteredLandPlots(): Promise<RegisteredLandPlotSummary[]> {
  const res = await api.get<{ plots?: RegisteredLandPlotSummary[] }>('/api/cropland/plots');
  return res.plots ?? [];
}

// ============================================================================
// 6. Environmental Officer Endpoints (AGR-20)
// ============================================================================

export function getEnvironmentalOverview(): Promise<ApiResponse<EnvironmentalOverview>> {
  return api.get<ApiResponse<EnvironmentalOverview>>('/api/v1/governance/environmental/overview');
}

export function listEnvironmentalPermits(
  query: EnvPermitsQuery = {},
): Promise<PaginatedApiResponse<EnvironmentalPermitRecord>> {
  return api.get<PaginatedApiResponse<EnvironmentalPermitRecord>>(
    `/api/v1/governance/environmental/permits${buildQueryString(query)}`,
  );
}

export function updateEnvironmentalPermit(
  permitId: string,
  payload: UpdateEnvPermitPayload,
): Promise<ApiResponse<EnvironmentalPermitRecord>> {
  return api.patch<ApiResponse<EnvironmentalPermitRecord>>(
    `/api/v1/governance/environmental/permits/${encodeURIComponent(permitId)}`,
    payload,
  );
}

export function listEnvironmentalInspections(
  query: EnvInspectionsQuery = {},
): Promise<PaginatedApiResponse<EnvironmentalInspectionRecord>> {
  return api.get<PaginatedApiResponse<EnvironmentalInspectionRecord>>(
    `/api/v1/governance/environmental/inspections${buildQueryString(query)}`,
  );
}

export function createEnvironmentalInspection(
  payload: CreateEnvInspectionPayload,
): Promise<ApiResponse<EnvironmentalInspectionRecord>> {
  return api.post<ApiResponse<EnvironmentalInspectionRecord>>(
    '/api/v1/governance/environmental/inspections',
    payload,
  );
}

export function updateEnvironmentalInspection(
  inspectionId: string,
  payload: UpdateEnvInspectionPayload,
): Promise<ApiResponse<EnvironmentalInspectionRecord>> {
  return api.patch<ApiResponse<EnvironmentalInspectionRecord>>(
    `/api/v1/governance/environmental/inspections/${encodeURIComponent(inspectionId)}`,
    payload,
  );
}

export function listEnvironmentalMonitoring(
  query: EnvMonitoringQuery = {},
): Promise<PaginatedApiResponse<EnvironmentalMonitoringRecord>> {
  return api.get<PaginatedApiResponse<EnvironmentalMonitoringRecord>>(
    `/api/v1/governance/environmental/monitoring${buildQueryString(query)}`,
  );
}

export function createEnvironmentalMonitoring(
  payload: CreateEnvMonitoringPayload,
): Promise<ApiResponse<EnvironmentalMonitoringRecord>> {
  return api.post<ApiResponse<EnvironmentalMonitoringRecord>>(
    '/api/v1/governance/environmental/monitoring',
    payload,
  );
}

export function listEnvironmentalViolations(
  query: EnvViolationsQuery = {},
): Promise<PaginatedApiResponse<EnvironmentalViolationRecord>> {
  return api.get<PaginatedApiResponse<EnvironmentalViolationRecord>>(
    `/api/v1/governance/environmental/violations${buildQueryString(query)}`,
  );
}

export function updateEnvironmentalViolation(
  violationId: string,
  payload: UpdateEnvViolationPayload,
): Promise<ApiResponse<EnvironmentalViolationRecord>> {
  return api.patch<ApiResponse<EnvironmentalViolationRecord>>(
    `/api/v1/governance/environmental/violations/${encodeURIComponent(violationId)}`,
    payload,
  );
}

export function listEnvironmentalReports(): Promise<ApiResponse<EnvironmentalReportRow[]>> {
  return api.get<ApiResponse<EnvironmentalReportRow[]>>('/api/v1/governance/environmental/reports');
}

// ============================================================================
// 7. Bank Officer Endpoints (AGR-20)
// ============================================================================

export function getBankOverview(): Promise<ApiResponse<BankOfficerOverview>> {
  return api.get<ApiResponse<BankOfficerOverview>>('/api/v1/governance/bank/overview');
}

export function listFinancialProducts(): Promise<ApiResponse<FinancialProductRecord[]>> {
  return api.get<ApiResponse<FinancialProductRecord[]>>('/api/v1/governance/bank/products');
}

export function createFinancialProduct(
  payload: CreateFinancialProductPayload,
): Promise<ApiResponse<FinancialProductRecord>> {
  return api.post<ApiResponse<FinancialProductRecord>>('/api/v1/governance/bank/products', payload);
}

export function listLoanApplications(
  query: LoanApplicationsQuery = {},
): Promise<PaginatedApiResponse<LoanApplicationRecord>> {
  return api.get<PaginatedApiResponse<LoanApplicationRecord>>(
    `/api/v1/governance/bank/applications${buildQueryString(query)}`,
  );
}

export function updateLoanApplication(
  applicationId: string,
  payload: UpdateLoanApplicationPayload,
): Promise<ApiResponse<LoanApplicationRecord>> {
  return api.patch<ApiResponse<LoanApplicationRecord>>(
    `/api/v1/governance/bank/applications/${encodeURIComponent(applicationId)}`,
    payload,
  );
}

export function getConsentGatedDossier(
  applicationId: string,
): Promise<ApiResponse<ConsentGatedDossierRecord>> {
  return api.get<ApiResponse<ConsentGatedDossierRecord>>(
    `/api/v1/governance/bank/applications/${encodeURIComponent(applicationId)}/consent-dossier`,
  );
}

export function runCreditAssessment(
  applicationId: string,
): Promise<ApiResponse<CreditAssessmentResultRecord>> {
  return api.post<ApiResponse<CreditAssessmentResultRecord>>(
    `/api/v1/governance/bank/applications/${encodeURIComponent(applicationId)}/credit-assessment`,
    {},
  );
}

export function listDistrictFinancingReports(): Promise<ApiResponse<DistrictFinancingReportRow[]>> {
  return api.get<ApiResponse<DistrictFinancingReportRow[]>>(
    '/api/v1/governance/bank/district-reports',
  );
}
