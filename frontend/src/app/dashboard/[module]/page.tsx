import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';
import { CroplandWorkspacePlaceholder } from '@/features/cropland/components/workspace-placeholder';
import { GovernanceWorkspacePlaceholder } from '@/features/governance/components/workspace-placeholder';
import { IdentityWorkspacePlaceholder } from '@/features/identity/components/workspace-placeholder';
import { InventoryWorkspacePlaceholder } from '@/features/inventory/components/workspace-placeholder';
import { LogisticsWorkspacePlaceholder } from '@/features/logistics/components/workspace-placeholder';
import { MarketWorkspacePlaceholder } from '@/features/market/components/workspace-placeholder';
import { PaymentWorkspacePlaceholder } from '@/features/payment/components/workspace-placeholder';
import { DashboardApp } from '@/features/dashboard/components/dashboard-app';
import { DASHBOARD_MODULES, type DashboardModule } from '@/features/dashboard/types';
import { resolveProfileHref } from '@/features/notifications/types';

type DashboardModulePageProps = {
  params: Promise<{ module: string }>;
  searchParams?: Promise<{ view?: string; workspace?: string }>;
};

const modulePages: Record<DashboardModule, ReactNode> = {
  identity: <IdentityWorkspacePlaceholder />,
  cropland: <CroplandWorkspacePlaceholder />,
  market: <MarketWorkspacePlaceholder />,
  logistics: <LogisticsWorkspacePlaceholder />,
  inventory: <InventoryWorkspacePlaceholder />,
  governance: <GovernanceWorkspacePlaceholder />,
  payment: <PaymentWorkspacePlaceholder />,
};

function isDashboardModule(value: string): value is DashboardModule {
  return DASHBOARD_MODULES.some((moduleKey) => moduleKey === value);
}

export default async function DashboardModulePage({
  params,
  searchParams,
}: DashboardModulePageProps) {
  const { module: moduleKey } = await params;
  if (!isDashboardModule(moduleKey)) notFound();
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  if (moduleKey === 'identity') {
    redirect(resolveProfileHref(resolvedSearchParams?.workspace));
  }

  if (
    moduleKey === 'logistics' &&
    resolvedSearchParams?.workspace === 'buyer' &&
    resolvedSearchParams?.view !== 'profile'
  ) {
    redirect('/dashboard/market?workspace=buyer#buyer-transport');
  }

  return (
    <DashboardApp moduleKey={moduleKey} view={resolvedSearchParams?.view ?? null}>
      {modulePages[moduleKey]}
    </DashboardApp>
  );
}
