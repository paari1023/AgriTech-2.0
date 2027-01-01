export type StatusTone = 'positive' | 'pending' | 'info' | 'danger' | 'neutral';

export function roundQuantityKg(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export function isValidQuantityIncrement(value: number): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  return Math.abs(value * 10 - Math.round(value * 10)) < 1e-6;
}

export function formatQuantityValue(value?: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const rounded = roundQuantityKg(value);
  return new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(rounded);
}

export function formatQuantityKg(value?: number | null): string {
  const formatted = formatQuantityValue(value);
  return formatted === '—' ? formatted : `${formatted} kg`;
}

export function formatQuantityInput(value: number): string {
  return roundQuantityKg(value).toFixed(1);
}

export function calculateLineTotal(quantityKg: number, pricePerKg: number): number {
  if (!Number.isFinite(quantityKg) || !Number.isFinite(pricePerKg)) return 0;
  const qtyTenths = Math.round(roundQuantityKg(quantityKg) * 10);
  const priceCents = Math.round(pricePerKg * 100);
  return Math.round((qtyTenths * priceCents) / 10) / 100;
}

export function formatMoney(amount: number, currency = 'LKR'): string {
  return `${currency} ${new Intl.NumberFormat('en-LK', {
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-LK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-LK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function formatStatusLabel(value?: string | null): string {
  const lower = (value ?? '').trim().toLowerCase();
  if (!lower) return '—';
  const labels: Record<string, string> = {
    published: 'Published',
    draft: 'Draft',
    inactive: 'Inactive',
    unavailable: 'Unavailable',
    pending: 'Pending',
    accepted: 'Accepted',
    declined: 'Declined',
    withdrawn: 'Withdrawn',
    awaiting_payment: 'Awaiting payment',
    placed: 'Order Placed',
    confirmed: 'Order Confirmed',
    processing: 'Processing',
    ready_for_pickup: 'Ready for Pickup',
    ready_for_dispatch: 'Ready for Pickup',
    dispatched: 'Dispatched',
    in_transit: 'In Transit',
    delivered: 'Delivered',
    reviewed: 'Reviewed',
    cancelled: 'Cancelled',
    rejected: 'Rejected',
    refunded: 'Refunded',
    expired: 'Expired',
    requested: 'Requested',
    assigned: 'Assigned',
    held: 'Held',
    released: 'Released',
    completed: 'Completed',
    paid: 'Paid',
    in: 'Stock in',
    out: 'Stock out',
    open: 'Open',
    resolved: 'Resolved',
  };
  if (labels[lower]) return labels[lower];
  return lower.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function statusTone(value: string): StatusTone {
  const lower = value.trim().toLowerCase();
  if (
    [
      'published',
      'active',
      'accepted',
      'delivered',
      'reviewed',
      'completed',
      'paid',
      'released',
      'approved',
      'resolved',
      'in',
    ].includes(lower)
  ) {
    return 'positive';
  }
  if (
    [
      'pending',
      'requested',
      'awaiting_payment',
      'placed',
      'processing',
      'ready_for_pickup',
      'ready_for_dispatch',
      'in_transit',
      'assigned',
      'open',
    ].includes(lower)
  ) {
    return 'pending';
  }
  if (['held', 'confirmed', 'dispatched'].includes(lower)) {
    return 'info';
  }
  if (['declined', 'cancelled', 'rejected', 'expired', 'unavailable', 'refunded'].includes(lower)) {
    return 'danger';
  }
  return 'neutral';
}
