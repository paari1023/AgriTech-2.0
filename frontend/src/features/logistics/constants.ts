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

export function colomboTodayISO(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function isLicenceExpired(expiry?: string | null, now: Date = new Date()): boolean {
  if (!expiry) return false;
  const trimmed = expiry.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  return trimmed < colomboTodayISO(now);
}

export function formatColomboDateTime(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Colombo',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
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
      return 'Payment: Paid Out';
    case 'pending':
      return 'Payment: Pending';
    case 'scheduled':
      return 'Awaiting Pickup';
    default:
      return status.replace(/_/g, ' ');
  }
}

export type CanonicalVehicleStatus = {
  label:
    | 'Documents needed'
    | 'Pending review'
    | 'Rejected'
    | 'Available'
    | 'Not listed'
    | 'Rented out'
    | 'Inactive';
  variant: 'default' | 'success' | 'warning' | 'danger' | 'neutral';
  nextAction: string;
};

export function resolveVehicleStatus(vehicle: {
  verificationStatus?: string;
  rentalState?: string;
  availability?: boolean;
  isActive?: boolean;
  documentsCount?: number;
  hasRejectedDoc?: boolean;
  hasExpiredDoc?: boolean;
  docIssueReason?: string;
}): CanonicalVehicleStatus {
  if (vehicle.isActive === false) {
    return { label: 'Inactive', variant: 'neutral', nextAction: 'Reactivate vehicle' };
  }
  const ver = (vehicle.verificationStatus ?? 'pending').toLowerCase();
  if (ver === 'rejected') {
    return { label: 'Rejected', variant: 'danger', nextAction: 'Replace rejected documents' };
  }
  if (vehicle.hasRejectedDoc || vehicle.hasExpiredDoc) {
    const reason =
      vehicle.docIssueReason ||
      (vehicle.hasRejectedDoc
        ? 'A document was rejected — replace it to continue'
        : 'A document has expired — upload a renewed copy');
    return { label: 'Documents needed', variant: 'warning', nextAction: reason };
  }
  if (ver !== 'verified') {
    const count = vehicle.documentsCount ?? 0;
    if (count < 3) {
      return {
        label: 'Documents needed',
        variant: 'warning',
        nextAction: `${count} of 3 uploaded — upload registration, insurance & revenue license`,
      };
    }
    return {
      label: 'Pending review',
      variant: 'warning',
      nextAction: 'Awaiting AgriTech verification',
    };
  }
  if (vehicle.rentalState === 'rented' || vehicle.rentalState === 'rented_out') {
    return { label: 'Rented out', variant: 'default', nextAction: 'View active rental' };
  }
  if (vehicle.availability || vehicle.rentalState === 'available') {
    return { label: 'Available', variant: 'success', nextAction: 'Listed for rent' };
  }
  return { label: 'Not listed', variant: 'neutral', nextAction: 'List vehicle for rent' };
}

export type DriverVerificationDisplay = {
  state: 'not_submitted' | 'incomplete' | 'pending' | 'verified' | 'rejected' | 'expired';
  label: string;
  chipClass: 'verified' | 'pending' | 'rejected';
  missing?: string[];
};

export function resolveDriverVerificationDisplay(
  driver?: {
    verificationStatus?: string | null;
    licenceNo?: string | null;
    licenceExpiry?: string | null;
    documents?: Array<{ documentType?: string }> | null;
  } | null,
): DriverVerificationDisplay {
  const status = (driver?.verificationStatus ?? 'pending').toLowerCase();
  const docs = driver?.documents ?? [];
  const hasFront = docs.some((d) => d.documentType === 'licence_front');
  const hasBack = docs.some((d) => d.documentType === 'licence_back');
  const hasLicenceDetails = Boolean(driver?.licenceNo?.trim() && driver?.licenceExpiry?.trim());

  if (status === 'verified') {
    if (driver?.licenceExpiry && isLicenceExpired(driver.licenceExpiry)) {
      return { state: 'expired', label: 'Expired', chipClass: 'rejected' };
    }
    return { state: 'verified', label: 'Verified License', chipClass: 'verified' };
  }
  if (status === 'rejected') {
    return { state: 'rejected', label: 'Rejected', chipClass: 'rejected' };
  }
  const missing: string[] = [];
  if (!hasLicenceDetails) missing.push('license details');
  if (!hasFront) missing.push('front photo');
  if (!hasBack) missing.push('back photo');
  if (missing.length === 3) {
    return { state: 'not_submitted', label: 'Not submitted', chipClass: 'pending', missing };
  }
  if (missing.length > 0) {
    return { state: 'incomplete', label: 'Incomplete', chipClass: 'pending', missing };
  }
  return { state: 'pending', label: 'Pending review', chipClass: 'pending' };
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
      return [{ value: 'arrived', label: 'Mark Arrived at Stop' }];
    case 'arrived':
      return [{ value: 'completed', label: 'Complete Handover & Delivery' }];
    default:
      return [];
  }
}
