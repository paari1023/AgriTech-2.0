import type { Metadata } from 'next';
import { SharedCheckoutPage } from '@/features/payment/components/shared-checkout-page';
import type { CheckoutMode } from '@/features/payment/types/checkout';

export const metadata: Metadata = {
  title: 'Checkout | AgriTech',
  robots: { index: false, follow: false },
};

type CheckoutPageProps = {
  searchParams: Promise<{ mode?: string; ref?: string }>;
};

export default async function CheckoutPage({ searchParams }: CheckoutPageProps) {
  const params = await searchParams;
  const mode: CheckoutMode = params.mode === 'storage' ? 'storage' : 'order';

  return <SharedCheckoutPage mode={mode} referenceCode={params.ref} />;
}
