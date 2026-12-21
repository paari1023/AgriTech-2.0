import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdministratorsHubView } from '@/features/super-admin/components/administrators-hub-view';

export const metadata: Metadata = { title: 'Administrators' };

export default function SuperAdminAdministratorsPage() {
  return (
    <Suspense fallback={<div className="sa-empty">Loading administrators…</div>}>
      <AdministratorsHubView />
    </Suspense>
  );
}
