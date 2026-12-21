'use client';

import { WorkspacePlaceholder } from '@/components/dashboard/workspace-placeholder';
import type { RoleCode, UserProfile } from '@/types/auth';

export function DriverWorkspace(_props: {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: RoleCode;
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void>;
}) {
  return <WorkspacePlaceholder moduleName="Driver Logistics" moduleKey="logistics" />;
}
