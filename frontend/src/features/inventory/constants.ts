import type { WarehouseSection } from '@/types/warehouse';

export const WAREHOUSE_SECTIONS: readonly WarehouseSection[] = [
  'settings',
  'receiving',
  'capacity',
  'reports',
  'transactions',
  'profile',
] as const;

export function isWarehouseSection(value: string | null | undefined): value is WarehouseSection {
  return Boolean(value && WAREHOUSE_SECTIONS.includes(value as WarehouseSection));
}

export function formatTonnes(tonnes: number): string {
  const safe = Number.isFinite(tonnes) ? tonnes : 0;
  return `${safe.toFixed(1)} t`;
}

export function formatKg(kg: number): string {
  const safe = Number.isFinite(kg) ? kg : 0;
  return `${new Intl.NumberFormat('en-LK', { maximumFractionDigits: 1 }).format(safe)} kg`;
}

export function formatLkr(amount: number, currency = 'LKR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(Math.round(safe))}`;
}

export function formatDayMonth(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' }).format(date);
}

export function formatFullDate(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatSnapshotTimestamp(iso?: string | null): string {
  if (!iso) return 'Live snapshot';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function verificationLabel(status: string): string {
  switch (status) {
    case 'verified':
      return 'Verified';
    case 'rejected':
      return 'Needs Attention';
    default:
      return 'Pending Review';
  }
}

export function paymentStateLabel(state: string): string {
  switch (state) {
    case 'awaiting_booking':
      return '— Awaiting booking';
    case 'terms_not_confirmed':
      return '— Terms not yet confirmed';
    default:
      return state.replace(/_/g, ' ');
  }
}
