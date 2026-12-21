import { ApiError } from './api';

export function initialsOf(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) return 'AG';
  const first = parts[0]?.[0] ?? 'A';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : (parts[0]?.[1] ?? '');
  return (first + last).toUpperCase();
}

export function formatCurrency(amount: number, currency = 'LKR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${safe.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatWeightKg(kg: number): string {
  const safe = Number.isFinite(kg) ? kg : 0;
  return `${safe.toLocaleString('en-LK', { maximumFractionDigits: 1 })} kg`;
}

export function formatShortDate(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-LK', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function getErrorMessage(
  problem: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (problem instanceof ApiError) return problem.message;
  if (problem instanceof Error && problem.message) return problem.message;
  return fallback;
}
