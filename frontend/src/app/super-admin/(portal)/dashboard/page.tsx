import type { Metadata } from 'next';
import { OverviewView } from '@/features/super-admin/components/overview-view';

export const metadata: Metadata = { title: 'Overview' };

export default function SuperAdminDashboardPage() {
  return <OverviewView />;
}
