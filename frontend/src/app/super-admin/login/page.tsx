import type { Metadata } from 'next';
import '../super-admin.css';
import { SuperAdminLogin } from '@/features/super-admin/components/super-admin-login';
import { safeNextPath } from '@/lib/safe-next';

export const metadata: Metadata = {
  title: 'Super Admin Sign In',
  description: 'Restricted authentication portal for AgriTech Super Administrators.',
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<{ expired?: string; denied?: string; next?: string }>;
};

export default async function SuperAdminLoginPage({ searchParams }: PageProps) {
  const params = await searchParams;
  return (
    <SuperAdminLogin
      expired={params.expired === '1'}
      denied={params.denied === '1'}
      nextPath={safeNextPath(params.next)}
    />
  );
}
