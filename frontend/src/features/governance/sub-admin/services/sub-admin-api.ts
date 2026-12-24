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
  ComplianceAssuranceReport,
  ConsumerAffairsOverview,
  CreateDemandThresholdPayload,
  CreateFieldInspectionPayload,
  CreatePriceRecordPayload,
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
  DistrictReportRow,
  FarmerVerificationRecord,
  FarmerVerificationsQuery,
  FieldInspectionRecord,
  FieldInspectionsQuery,
  GovernanceAnomaly,
  GovernanceAuditEvent,
  GovernanceDisputeRecord,
  LandOwnershipTransferRecord,
  LandRegistryOverview,
  LandTransfersQuery,
  LandVerificationRecord,
  LandVerificationsQuery,
  PaginatedApiResponse,
  PriceRecordsQuery,
  RecordLandVerificationPayload,
  RegisteredLandPlotSummary,
  RegulatedPriceRecord,
  ResolveDisputePayload,
  UpdateAssistanceRequestPayload,
  UpdateFarmerVerificationPayload,
  UpdateFieldInspectionPayload,
  UpdateLandTransferPayload,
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
