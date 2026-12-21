import type { Metadata } from 'next';
import { AuditLogsView } from '@/features/super-admin/components/audit-logs-view';

export const metadata: Metadata = { title: 'Audit Logs' };

export default function SuperAdminAuditLogsPage() {
  return <AuditLogsView />;
}
