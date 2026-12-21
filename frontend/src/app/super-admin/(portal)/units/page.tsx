import type { Metadata } from 'next';
import { Suspense } from 'react';
import { UnitsView } from '@/features/super-admin/components/units-view';

export const metadata: Metadata = { title: 'Units' };

export default function SuperAdminUnitsPage() {
  return (
    <Suspense fallback={<div className="sa-empty">Loading units…</div>}>
      <UnitsView />
    </Suspense>
  );
}
