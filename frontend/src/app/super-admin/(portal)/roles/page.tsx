import type { Metadata } from 'next';
import { RolesPermissionsView } from '@/features/super-admin/components/roles-permissions-view';

export const metadata: Metadata = { title: 'Roles & Permissions' };

export default function SuperAdminRolesPage() {
  return <RolesPermissionsView />;
}
