import type { Metadata } from 'next';
import '@/app/marketplace.css';
import { MarketplacePage } from '@/components/marketplace/marketplace-page';

export const metadata: Metadata = {
  title: 'Marketplace',
  description: 'Browse AgriTech public marketplace information.',
};

export default function PublicMarketplacePage() {
  return <MarketplacePage />;
}
