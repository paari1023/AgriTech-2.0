import type {
  AssistanceRequestsQuery,
  AuditorAnomaliesQuery,
  AuditorAuditLogsQuery,
  AuditorReportsQuery,
  AuditorTransactionsQuery,
  DemandThresholdsQuery,
  DepartmentRequestsQuery,
  DepartmentStaffQuery,
  DisputesQuery,
  FarmerVerificationsQuery,
  FieldInspectionsQuery,
  LandTransfersQuery,
  LandVerificationsQuery,
  PriceRecordsQuery,
} from '@/types/sub-admin';

export const subAdminKeys = {
  all: ['sub-admin'] as const,

  departmentAdmin: {
    all: () => [...subAdminKeys.all, 'department-admin'] as const,
    overview: () => [...subAdminKeys.departmentAdmin.all(), 'overview'] as const,
    units: () => [...subAdminKeys.departmentAdmin.all(), 'units'] as const,
    staff: (query: DepartmentStaffQuery = {}) =>
      [...subAdminKeys.departmentAdmin.all(), 'staff', query] as const,
    requests: (query: DepartmentRequestsQuery = {}) =>
      [...subAdminKeys.departmentAdmin.all(), 'requests', query] as const,
  },

  consumerAffairs: {
    all: () => [...subAdminKeys.all, 'consumer-affairs'] as const,
    overview: () => [...subAdminKeys.consumerAffairs.all(), 'overview'] as const,
    priceRecords: (query: PriceRecordsQuery = {}) =>
      [...subAdminKeys.consumerAffairs.all(), 'price-records', query] as const,
    thresholds: (query: DemandThresholdsQuery = {}) =>
      [...subAdminKeys.consumerAffairs.all(), 'demand-thresholds', query] as const,
    disputes: (query: DisputesQuery = {}) =>
      [...subAdminKeys.consumerAffairs.all(), 'disputes', query] as const,
  },

  auditor: {
    all: () => [...subAdminKeys.all, 'auditor'] as const,
    overview: () => [...subAdminKeys.auditor.all(), 'overview'] as const,
    auditLogs: (query: AuditorAuditLogsQuery = {}) =>
      [...subAdminKeys.auditor.all(), 'audit-logs', query] as const,
    transactions: (query: AuditorTransactionsQuery = {}) =>
      [...subAdminKeys.auditor.all(), 'transactions', query] as const,
    reports: (query: AuditorReportsQuery = {}) =>
      [...subAdminKeys.auditor.all(), 'reports', query] as const,
    anomalies: (query: AuditorAnomaliesQuery = {}) =>
      [...subAdminKeys.auditor.all(), 'anomalies', query] as const,
  },

  agricultureOfficer: {
    all: () => [...subAdminKeys.all, 'agriculture-officer'] as const,
    overview: () => [...subAdminKeys.agricultureOfficer.all(), 'overview'] as const,
    farmerVerifications: (query: FarmerVerificationsQuery = {}) =>
      [...subAdminKeys.agricultureOfficer.all(), 'farmer-verifications', query] as const,
    fieldInspections: (query: FieldInspectionsQuery = {}) =>
      [...subAdminKeys.agricultureOfficer.all(), 'field-inspections', query] as const,
    assistanceRequests: (query: AssistanceRequestsQuery = {}) =>
      [...subAdminKeys.agricultureOfficer.all(), 'assistance-requests', query] as const,
    districtReports: () => [...subAdminKeys.agricultureOfficer.all(), 'district-reports'] as const,
  },

  landRegistry: {
    all: () => [...subAdminKeys.all, 'land-registry'] as const,
    overview: () => [...subAdminKeys.landRegistry.all(), 'overview'] as const,
    registeredPlots: () => [...subAdminKeys.landRegistry.all(), 'registered-plots'] as const,
    verificationHistory: (query: LandVerificationsQuery = {}) =>
      [...subAdminKeys.landRegistry.all(), 'verification-history', query] as const,
    transfers: (query: LandTransfersQuery = {}) =>
      [...subAdminKeys.landRegistry.all(), 'transfers', query] as const,
  },
};
