import type { CheckoutItemSummary } from '../types/checkout';

export const CHECKOUT_CART_STORAGE_KEY = 'agritech.checkout.cart';

export type CheckoutCartDraftItem = CheckoutItemSummary & {
  listingId: string;
  quantityKg: number;
  pricePerKg: number;
  pickupLocation?: string;
};

export type CheckoutCartDraft = {
  items: CheckoutCartDraftItem[];
  pickupLocation?: string;
  updatedAt: string;
};

export function saveCheckoutCartDraft(draft: CheckoutCartDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(CHECKOUT_CART_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private browsing failures
  }
}

export function loadCheckoutCartDraft(): CheckoutCartDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(CHECKOUT_CART_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CheckoutCartDraft>;
    if (!Array.isArray(parsed.items)) return null;
    return {
      items: parsed.items.filter(
        (item): item is CheckoutCartDraftItem =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.label === 'string' &&
          typeof item.listingId === 'string' &&
          typeof item.quantityKg === 'number' &&
          item.quantityKg > 0 &&
          typeof item.pricePerKg === 'number' &&
          item.pricePerKg >= 0,
      ),
      pickupLocation: typeof parsed.pickupLocation === 'string' ? parsed.pickupLocation : undefined,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
}

export function clearCheckoutCartDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(CHECKOUT_CART_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
}
