export type StatusTone = 'positive' | 'pending' | 'info' | 'danger' | 'neutral';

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
    ready_for_dispatch: 'Ready for dispatch',
    in_transit: 'In transit',
    delivered: 'Delivered',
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
      'ready_for_dispatch',
      'in_transit',
      'assigned',
      'open',
    ].includes(lower)
  ) {
    return 'pending';
  }
  if (['held', 'confirmed'].includes(lower)) {
    return 'info';
  }
  if (['declined', 'cancelled', 'rejected', 'expired', 'unavailable', 'refunded'].includes(lower)) {
    return 'danger';
  }
  return 'neutral';
}
