import type { Metadata } from 'next';
import '../dashboard.css';
import '@/features/logistics/driver.css';
import '@/features/cropland/cropland-shell.css';

export const metadata: Metadata = {
  title: 'Workspace',
  robots: { index: false, follow: false },
};

export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
