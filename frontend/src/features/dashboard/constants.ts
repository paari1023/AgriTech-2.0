import type { AdminAssignmentSummary, RoleCode } from '@/types/auth';
import type { DashboardModule } from './types';

export const modulesForRole: Record<RoleCode, DashboardModule[]> = {
  farmer: ['identity', 'cropland', 'market', 'logistics', 'payment'],
  landowner: ['identity', 'cropland', 'payment'],
  buyer: ['market', 'identity', 'logistics', 'inventory', 'payment'],
  seller: ['market', 'identity', 'logistics', 'payment'],
  transport_requester: ['identity', 'logistics', 'payment'],
  vehicle_owner: ['logistics', 'identity'],
  driver: ['logistics', 'identity'],
  warehouse_operator: ['inventory', 'logistics', 'identity'],
  financial_institution: ['identity', 'payment', 'governance'],
  regulatory_authority: ['identity', 'governance'],
  exporter: ['identity', 'market', 'logistics'],
  input_manufacturer: ['identity', 'market', 'inventory'],
  super_admin: ['identity', 'governance'],
  department_admin: ['identity', 'governance'],
  agriculture_officer: ['identity', 'cropland', 'governance'],
  land_registry_officer: ['identity', 'cropland', 'governance'],
  environmental_officer: ['identity', 'cropland', 'governance'],
  consumer_affairs_officer: ['identity', 'market', 'governance'],
  bank_officer: ['identity', 'payment', 'governance'],
  auditor: ['identity', 'governance', 'payment'],
};

const sectorModuleMap: Record<string, DashboardModule[]> = {
  agriculture: ['cropland'],
  land_registry: ['cropland'],
  environment: ['cropland'],
  consumer_affairs: ['market'],
  banking: ['payment'],
  storage: ['inventory'],
  logistics: ['logistics'],
  audit: ['governance'],
};

/**
 * Returns the dashboard modules allowed for a role, further scoped for
 * Department Admins by their active backend-assigned sectors.
 */
export function scopedModulesForRole(
  role: RoleCode,
  assignments: AdminAssignmentSummary[] = [],
): DashboardModule[] {
  const base = [...modulesForRole[role]];
  if (role !== 'department_admin') return base;
  const extras = new Set<DashboardModule>(base);
  for (const asg of assignments) {
    if (asg.status !== 'active' || asg.roleCode !== 'department_admin' || !asg.sectorCode) continue;
    for (const mod of sectorModuleMap[asg.sectorCode] ?? []) {
      extras.add(mod);
    }
  }
  return Array.from(extras);
}
