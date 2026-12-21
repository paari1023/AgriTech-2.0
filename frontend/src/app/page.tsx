import type { Metadata } from 'next';
import { LandingPage } from '@/components/landing/landing-page';

export const metadata: Metadata = {
  title: 'AgriTech — From the land to the market',
  description:
    "From the land to the market. One platform for Sri Lanka's farmers, buyers, drivers and warehouses.",
};

export default function HomePage() {
  return <LandingPage />;
}
