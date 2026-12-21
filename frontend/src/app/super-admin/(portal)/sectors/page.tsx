import type { Metadata } from 'next';
import { SectorsView } from '@/features/super-admin/components/sectors-view';

export const metadata: Metadata = { title: 'Sectors' };

export default function SuperAdminSectorsPage() {
  return <SectorsView />;
}
