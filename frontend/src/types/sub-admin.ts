import type { ApiResponse } from './api';
import type { AccessRequest } from './super-admin';

// ============================================================================
// 1. Department Admin Portal Types
// ============================================================================

export type DepartmentAdminOverview = {
  activeUnits: number;
  totalStaff: number;
  activeStaff: number;
  suspendedStaff: number;
  pendingRequests: number;
  reviewedRequests30d: number;
};

export type DepartmentUnitSummary = {
  id: string;
  sectorId: string;
  sectorCode: string;
  sectorName: string;
  unitType: string;
  code: string;
  name: string;
  status: 'active' | 'inactive' | string;
  staffCount: number;
};

export type DepartmentStaffMember = {
  assignmentId: string;
  userId: string;
  name: string;
  email: string;
  mobile: string;
  roleCode: string;
  sectorId?: string;
  sectorName: string;
  unitId?: string;
  unitName?: string;
  unitType?: string;
  scopeLevel: 'sector' | 'unit' | string;
  permissions: string[];
  accountStatus: string;
  assignmentStatus: 'active' | 'suspended' | string;
  assignedAt: string;
};

export type DepartmentStaffQuery = {
  page?: number;
  limit?: number;
  q?: string;
  unitId?: string;
  role?: string;
  status?: string;
};

export type DepartmentRequestsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
};

export type DepartmentReviewRequestPayload = {
  decision: 'approve' | 'reject';
  assignedUnitId?: string;
  permissions?: string[];
  rejectionReason?: string;
};

export type DepartmentStaffStatusPayload = {
  action: 'suspend' | 'restore';
  note?: string;
};

export type DepartmentAccessRequest = AccessRequest;

// ============================================================================
// 2. Consumer Affairs Officer Portal Types
// ============================================================================

export type ConsumerAffairsOverview = {
  openDisputes: number;
  underReviewDisputes: number;
  resolvedDisputes: number;
  activeDemandThresholds: number;
  monitoredPriceRecords: number;
  activePriceOverrides: number;
};

export type RegulatedPriceRecord = {
  id: string;
  cropType: string;
  region: string;
  fairPrice: number;
  effectiveFrom: string;
  isOverridden: boolean;
  overridePrice?: number;
  overrideReason?: string;
  overriddenBy?: string;
  overriddenByName?: string;
};

export type PriceRecordsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  region?: string;
  overridden?: string;
  sort?: string;
};

export type CreatePriceRecordPayload = {
  cropType: string;
  region?: string;
  fairPrice: number;
  isOverridden: boolean;
  overridePrice?: number;
  overrideReason?: string;
};

export type UpdatePriceRecordPayload = {
  fairPrice: number;
  isOverridden: boolean;
  overridePrice?: number;
  overrideReason?: string;
};

export type DemandThresholdRecord = {
  id: string;
  cropType: string;
  region: string;
  thresholdQty: number;
  effectiveFrom: string;
  setBy: string;
  setByName?: string;
};

export type DemandThresholdsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  region?: string;
  sort?: string;
};

export type CreateDemandThresholdPayload = {
  cropType: string;
  region?: string;
  thresholdQty: number;
};

export type DisputeResolutionStatus =
  'open' | 'under_review' | 'resolved' | 'dismissed' | 'escalated';

export type GovernanceDisputeRecord = {
  id: string;
  raisedBy: string;
  raisedByName?: string;
  assignedTo?: string;
  assignedToName?: string;
  subjectRef: string;
  raisedDate: string;
  resolutionStatus: DisputeResolutionStatus | string;
  disputeType: string;
  description: string;
  evidenceCount: number;
};

export type DisputesQuery = {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  disputeType?: string;
  sort?: string;
};

export type ResolveDisputePayload = {
  resolutionStatus: DisputeResolutionStatus;
  resolutionNote: string;
};

// ============================================================================
// 3. Auditor Portal Types (Strictly Read-Only)
// ============================================================================

export type AuditorOverview = {
  totalAuditEvents: number;
  auditEvents24h: number;
  openAnomalies: number;
  publishedReports: number;
  openDisputes: number;
  totalTransactions: number;
  settledVolumeLkr: number;
  heldEscrowCount: number;
  pendingRefundCount: number;
};

export type GovernanceAuditEvent = {
  id: string;
  actorId?: string;
  actorName: string;
  actorEmail?: string;
  actionType: string;
  entityReference: string;
  actionTime: string;
  oldValue?: Record<string, unknown>;
  newValue?: Record<string, unknown>;
};

export type AuditorAuditLogsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  actionType?: string;
  sort?: string;
};

export type AuditorLedgerTransaction = {
  id: string;
  payerId: string;
  payerName?: string;
  payeeId: string;
  payeeName?: string;
  amount: number;
  currency: string;
  status: string;
  paymentMethod: string;
  referenceType: string;
  referenceId: string;
  escrowStatus?: string;
  settlementStatus?: string;
  refundStatus?: string;
  receiptNumber?: string;
  timestamp: string;
};

export type AuditorTransactionsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  paymentMethod?: string;
  sort?: string;
};

export type ComplianceAssuranceReport = {
  id: string;
  requestedBy?: string;
  requesterName?: string;
  reportType: string;
  subjectRef: string;
  period?: string;
  generatedDate: string;
  findings?: Record<string, unknown>;
  reportStatus: string;
};

export type AuditorReportsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  reportType?: string;
  status?: string;
  sort?: string;
};

export type GovernanceAnomaly = {
  id: string;
  reviewerId?: string;
  reviewerName?: string;
  anomalyType: string;
  subjectRef: string;
  severity: string;
  detectedDate: string;
  resolutionStatus: string;
};

export type AuditorAnomaliesQuery = {
  page?: number;
  limit?: number;
  q?: string;
  severity?: string;
  status?: string;
  sort?: string;
};

export type PaginatedApiResponse<T> = ApiResponse<T[]>;

// ============================================================================
// 4. Agriculture Officer Portal (AGR-19)
// ============================================================================

export type VerificationDecisionStatus = 'pending' | 'verified' | 'rejected' | 'info_requested';
export type FieldInspectionStatus = 'scheduled' | 'completed' | 'cancelled';
export type FieldInspectionType =
  'land_verification' | 'cultivation_check' | 'disease_followup' | 'phi_compliance';
export type AssistanceRequestStatus = 'pending' | 'approved' | 'disbursed' | 'rejected';
export type AssistanceType = 'fertilizer' | 'seeds' | 'subsidy' | 'extension_support';

export type AgricultureOfficerOverview = {
  assignedFarmers: number;
  awaitingVerification: number;
  activeCultivations: number;
  upcomingInspections: number;
  reportedCropDiseases: number;
  pendingRequests: number;
  pendingPlanReviews: number;
};

export type FarmerVerificationRecord = {
  id: string;
  farmerUserId: string;
  farmerName: string;
  nicOrRegNo: string;
  district: string;
  division: string;
  assignedArea: string;
  documentType: string;
  documentRef: string;
  verificationStatus: VerificationDecisionStatus;
  officerNotes: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type FarmerVerificationsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  district?: string;
  sort?: string;
};

export type UpdateFarmerVerificationPayload = {
  verificationStatus: VerificationDecisionStatus;
  district?: string;
  division?: string;
  assignedArea?: string;
  officerNotes: string;
};

export type FieldInspectionRecord = {
  id: string;
  plotId?: string;
  cultivationPlanId?: string;
  farmerUserId?: string;
  plotLabel: string;
  district: string;
  inspectionType: FieldInspectionType;
  scheduledDate: string;
  completedAt?: string;
  inspectionStatus: FieldInspectionStatus;
  findings: string;
  evidenceRefs: string[];
  inspectorId: string;
  inspectorName?: string;
  createdAt: string;
  updatedAt: string;
};

export type FieldInspectionsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  inspectionType?: string;
  district?: string;
  sort?: string;
};

export type CreateFieldInspectionPayload = {
  plotId?: string;
  cultivationPlanId?: string;
  farmerUserId?: string;
  plotLabel: string;
  district: string;
  inspectionType: FieldInspectionType;
  scheduledDate: string;
  findings?: string;
  evidenceRefs?: string[];
};

export type UpdateFieldInspectionPayload = {
  inspectionStatus: FieldInspectionStatus;
  scheduledDate?: string;
  findings: string;
  evidenceRefs?: string[];
};

export type AssistanceRequestRecord = {
  id: string;
  farmerUserId: string;
  farmerName: string;
  district: string;
  assistanceType: AssistanceType;
  cropType: string;
  requestedQty: number;
  unit: string;
  estimatedValueLkr: number;
  requestStatus: AssistanceRequestStatus;
  justification: string;
  decisionNotes: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type AssistanceRequestsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  assistanceType?: string;
  district?: string;
  sort?: string;
};

export type UpdateAssistanceRequestPayload = {
  requestStatus: AssistanceRequestStatus;
  decisionNotes: string;
};

export type DistrictReportRow = {
  district: string;
  verifiedFarmers: number;
  pendingFarmers: number;
  registeredPlots: number;
  verifiedPlots: number;
  activeCultivations: number;
  reportedDiseases: number;
  completedInspections: number;
  approvedAssistanceLkr: number;
};

// ============================================================================
// 5. Land Registry Officer Portal (AGR-19)
// ============================================================================

export type LandTransferStatus = 'pending' | 'approved' | 'rejected' | 'info_requested';

export type LandRegistryOverview = {
  pendingVerifications: number;
  verifiedLands: number;
  rejectedLands: number;
  infoRequestedVerifications: number;
  pendingTransfers: number;
  activeDisputes: number;
};

export type LandVerificationRecord = {
  id: string;
  plotId: string;
  plotLabel: string;
  ownerUserId?: string;
  ownerName: string;
  district: string;
  deedNumber: string;
  extentAcres: number;
  boundaryVerified: boolean;
  decisionStatus: VerificationDecisionStatus;
  registryReference: string;
  officerNotes: string;
  verifiedBy?: string;
  verifiedByName?: string;
  verifiedAt: string;
};

export type LandVerificationsQuery = {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  district?: string;
  plotId?: string;
  sort?: string;
};

export type RecordLandVerificationPayload = {
  plotLabel: string;
  ownerUserId?: string;
  ownerName: string;
  district: string;
  deedNumber: string;
  extentAcres: number;
  boundaryVerified: boolean;
  decisionStatus: 'verified' | 'rejected' | 'info_requested';
  officerNotes: string;
};

export type LandOwnershipTransferRecord = {
  id: string;
  plotId: string;
  plotLabel: string;
  deedNumber: string;
  district: string;
  fromOwnerName: string;
  toOwnerName: string;
  transferType: 'sale' | 'inheritance' | 'lease_assignment' | 'partition';
  transferStatus: LandTransferStatus;
  disputeFlag: boolean;
  disputeSummary: string;
  officerNotes: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type LandTransfersQuery = {
  page?: number;
  limit?: number;
  q?: string;
  status?: string;
  district?: string;
  disputeOnly?: boolean;
  sort?: string;
};

export type UpdateLandTransferPayload = {
  transferStatus: LandTransferStatus;
  disputeFlag: boolean;
  disputeSummary: string;
  officerNotes: string;
};

export type RegisteredLandPlotSummary = {
  id: string;
  ownerId: string;
  title: string;
  parcelReference: string;
  deedReference: string;
  regionName?: string;
  locationAddress: string;
  extent: number;
  extentUnit: string;
  ownershipStatus: string;
};
