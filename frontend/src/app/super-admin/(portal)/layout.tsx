import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../super-admin.css';
import { SuperAdminShell } from '@/features/super-admin/components/super-admin-shell';

export const metadata: Metadata = {
  title: {
    default: 'Super Admin Control Centre',
    template: '%s — AgriTech Super Admin',
  },
  robots: { index: false, follow: false },
};

export default function SuperAdminPortalLayout({ children }: { children: ReactNode }) {
  return <SuperAdminShell>{children}</SuperAdminShell>;
}
