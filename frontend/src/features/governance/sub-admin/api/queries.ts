import type {
  AuditorAnomaliesQuery,
  AuditorAuditLogsQuery,
  AuditorReportsQuery,
  AuditorTransactionsQuery,
  DemandThresholdsQuery,
  DepartmentRequestsQuery,
  DepartmentStaffQuery,
  DisputesQuery,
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
};
