'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { RoleCode, UserProfile } from '@/types/auth';

export type DashboardSessionValue = {
  user: UserProfile;
  activeRole: RoleCode;
  roles: RoleCode[];
  onSwitchRole?: (role: RoleCode) => void;
};

const DashboardSessionContext = createContext<DashboardSessionValue | null>(null);

export function DashboardSessionProvider({
  value,
  children,
}: {
  value: DashboardSessionValue;
  children: ReactNode;
}) {
  return (
    <DashboardSessionContext.Provider value={value}>{children}</DashboardSessionContext.Provider>
  );
}

export function useDashboardSession(): DashboardSessionValue | null {
  return useContext(DashboardSessionContext);
}
