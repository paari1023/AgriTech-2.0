import {
  CircleUserRound,
  Handshake,
  ShieldCheck,
  Sprout,
  Truck,
  Wallet,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardModule } from '../types';

/**
 * Module icons aligned with the public homepage (Lucide, thin stroke).
 * Keyed by dashboard module so navigation and empty states share one set.
 */
const moduleIcons: Record<DashboardModule, LucideIcon> = {
  identity: CircleUserRound,
  cropland: Sprout,
  market: Handshake,
  logistics: Truck,
  inventory: Warehouse,
  governance: ShieldCheck,
  payment: Wallet,
};

export type IconName = DashboardModule;

export function Icon({ name }: { name: IconName }) {
  const Glyph = moduleIcons[name];
  return <Glyph aria-hidden="true" strokeWidth={1.7} />;
}
