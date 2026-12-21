'use client';

import { WorkspacePlaceholder } from '@/components/dashboard/workspace-placeholder';
import type { RoleCode, UserProfile } from '@/types/auth';

export function CroplandRoleWorkspace(_props: {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: RoleCode;
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void>;
}) {
  return <WorkspacePlaceholder moduleName="Crop & Land Management" moduleKey="cropland" />;
}
