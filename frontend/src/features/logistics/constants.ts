import type { DriverSection } from '@/types/driver';

export const DRIVER_SECTIONS: readonly DriverSection[] = [
  'overview',
  'routes',
  'jobs',
  'tracking',
  'earnings',
  'profile',
  'settings',
] as const;

export function isDriverSection(value: string | null | undefined): value is DriverSection {
  return Boolean(value && DRIVER_SECTIONS.includes(value as DriverSection));
}

export function formatCurrency(amount: number, currency = 'LKR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${new Intl.NumberFormat('en-LK', {
    maximumFractionDigits: 0,
  }).format(Math.round(safe))}`;
}

export function formatQuantityKg(qty: number): string {
  const safe = Number.isFinite(qty) ? qty : 0;
  return `${new Intl.NumberFormat('en-LK', {
    maximumFractionDigits: 1,
  }).format(safe)} kg`;
}

export function formatDistanceKm(km: number): string {
  const safe = Number.isFinite(km) ? km : 0;
  if (safe <= 0) return 'Distance pending';
  return `${new Intl.NumberFormat('en-LK', { maximumFractionDigits: 1 }).format(safe)} km`;
}

export function formatDurationMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return 'Est. pending';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatMonthYear(iso?: string | null): string {
  if (!iso) return 'Not set';
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Schedule pending';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'No GPS ping yet';
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return iso;
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `Updated ${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  return `Updated ${diffHrs}h ago`;
}

export function formatExpiryCountdown(iso?: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - Date.now();
  if (Number.isNaN(ms) || ms <= 0) return 'Expired';
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return `Offer Expires in ${mins} mins`;
  const hrs = Math.ceil(mins / 60);
  return `Offer Expires in ${hrs} hrs`;
}

export function formatCompassHeading(deg?: number | null): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return '';
  const dirs = [
    'North',
    'North-East',
    'East',
    'South-East',
    'South',
    'South-West',
    'West',
    'North-West',
  ];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx] ?? '';
}

export function deliveryStatusLabel(status: string): string {
  switch (status) {
    case 'requested':
      return 'Open Offer';
    case 'assigned':
      return 'Awaiting Pickup';
    case 'in_transit':
      return 'In Transit';
    case 'arrived':
      return 'Arrived';
    case 'completed':
      return 'Completed';
    case 'paid_out':
      return 'Paid Out';
    case 'pending':
      return 'Pending';
    case 'scheduled':
      return 'Scheduled';
    default:
      return status.replace(/_/g, ' ');
  }
}

export function verificationStatusLabel(status: string): string {
  switch (status) {
    case 'verified':
      return 'Verified';
    case 'rejected':
      return 'Needs Attention';
    case 'expired':
      return 'Expired';
    default:
      return 'Pending Review';
  }
}

export function nextStatusesForDelivery(
  current: string,
): Array<{ value: 'in_transit' | 'arrived' | 'completed'; label: string }> {
  switch (current) {
    case 'assigned':
      return [{ value: 'in_transit', label: 'Start Transit (Picked Up)' }];
    case 'in_transit':
      return [
        { value: 'arrived', label: 'Mark Arrived at Stop' },
        { value: 'completed', label: 'Complete Handover & Delivery' },
      ];
    case 'arrived':
      return [{ value: 'completed', label: 'Complete Handover & Delivery' }];
    default:
      return [];
  }
}
