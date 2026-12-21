import type { RoleCode } from '@/types/auth';

export const DASHBOARD_MODULES = [
  'identity',
  'cropland',
  'market',
  'logistics',
  'inventory',
  'governance',
  'payment',
] as const;

export type DashboardModule = (typeof DASHBOARD_MODULES)[number];
export type WorkspaceRole = RoleCode;

export const moduleLabels: Record<DashboardModule, string> = {
  identity: 'Identity',
  cropland: 'Cropland',
  market: 'Market',
  logistics: 'Logistics',
  inventory: 'Inventory',
  governance: 'Governance',
  payment: 'Payment',
};

export const moduleDescriptions: Record<DashboardModule, string> = {
  identity: 'Your account, roles and access across AgriTech, in one place.',
  cropland: 'Crops, land and cultivation — the work that begins in the field.',
  market: 'Buyers and sellers brought together around the harvest.',
  logistics: 'Transport and movement, from where produce is grown to where it is needed.',
  inventory: 'Storage and stock held safely along the journey.',
  governance: 'Oversight and assurance for the platform and the people who rely on it.',
  payment: 'Payments connected to your work across AgriTech.',
};
