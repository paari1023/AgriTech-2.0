import type { Metadata } from 'next';
import { SharedCheckoutPage } from '@/features/payment/components/shared-checkout-page';
import {
  calculateLineTotal,
  formatQuantityKg,
  roundQuantityKg,
} from '@/features/market/shared/format';
import type { CheckoutItemSummary, CheckoutMode } from '@/features/payment/types/checkout';

export const metadata: Metadata = {
  title: 'Checkout | AgriTech',
  robots: { index: false, follow: false },
};

type CheckoutPageProps = {
  searchParams: Promise<{
    mode?: string;
    ref?: string;
    source?: string;
    product?: string;
    qty?: string;
    price?: string;
    pickup?: string;
  }>;
};

export default async function CheckoutPage({ searchParams }: CheckoutPageProps) {
  const params = await searchParams;
  const mode: CheckoutMode = params.mode === 'storage' ? 'storage' : 'order';
  const parsedQty = roundQuantityKg(Number(params.qty));
  const parsedPrice = Number(params.price);
  const items: CheckoutItemSummary[] =
    params.product && Number.isFinite(parsedQty) && parsedQty > 0
      ? [
          {
            id: params.ref || 'direct-buy',
            label: params.product,
            quantity: formatQuantityKg(parsedQty),
            subtotalLkr:
              Number.isFinite(parsedPrice) && parsedPrice > 0
                ? calculateLineTotal(parsedQty, parsedPrice)
                : undefined,
          },
        ]
      : [];

  return (
    <SharedCheckoutPage
      mode={mode}
      referenceCode={params.ref}
      source={params.source}
      items={items}
      pickupLocation={params.pickup ?? ''}
    />
  );
}
