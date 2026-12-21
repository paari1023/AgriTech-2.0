'use client';

import { WorkspacePlaceholder } from '@/components/dashboard/workspace-placeholder';
import type { RoleCode, UserProfile } from '@/types/auth';

export function VehicleOwnerWorkspace(_props: {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: RoleCode;
  onSwitchRole: (role: RoleCode) => void;
  onRefreshUser?: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  return <WorkspacePlaceholder moduleName="Vehicle Owner Logistics" moduleKey="logistics" />;
}
