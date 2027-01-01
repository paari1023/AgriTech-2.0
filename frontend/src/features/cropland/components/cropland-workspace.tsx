'use client';

import { useCallback, useMemo, useState } from 'react';
import { EnsureQueryProvider } from '@/lib/query-client';
import { getErrorMessage } from '@/lib/format';
import { useCurrentUser } from '@/features/identity/api/hooks';
import { useDashboardSession } from '@/lib/dashboard-session';
import { ROLE_CODES, type RoleCode, type UserProfile } from '@/types/auth';
import type { CroplandWorkspaceSnapshot } from '@/types/cropland';
import {
  CROPLAND_TABS,
  defaultTabForRole,
  visibleTabsForRole,
  type CroplandTab,
} from '../constants';
import { useCroplandWorkspace } from '../api/hooks';
import {
  CropMonitoringAndHarvestPanel,
  CultivationPlanningPanel,
} from './planning-and-monitoring-panels';
import { LandAndVerificationPanel, LeasingAndAgreementsPanel } from './plots-and-leasing-panels';

const EMPTY_SNAPSHOT: CroplandWorkspaceSnapshot = {
  regions: [],
  cropProfiles: [],
  plots: [],
  marketPlots: [],
  agreements: [],
  plans: [],
  crops: [],
  alerts: [],
};

function isRoleCode(value: string): value is RoleCode {
  return ROLE_CODES.some((code) => code === value);
}

export function CroplandWorkspace() {
  return (
    <EnsureQueryProvider>
      <CroplandWorkspaceContent />
    </EnsureQueryProvider>
  );
}

function CroplandWorkspaceContent() {
  const dashboardSession = useDashboardSession();
  const authQuery = useCurrentUser({ enabled: !dashboardSession });
  const workspaceQuery = useCroplandWorkspace();
  const snapshot = workspaceQuery.data ?? EMPTY_SNAPSHOT;
  const loading = workspaceQuery.isPending || (!dashboardSession && authQuery.isPending);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const user: UserProfile | undefined = dashboardSession?.user ?? authQuery.data?.user;
  const activeRole: RoleCode = useMemo(() => {
    if (dashboardSession?.activeRole) return dashboardSession.activeRole;
    const firstValid = user?.roles.find(isRoleCode);
    return firstValid ?? 'farmer';
  }, [dashboardSession?.activeRole, user?.roles]);

  const allowedTabs = useMemo(() => visibleTabsForRole(activeRole), [activeRole]);
  const [tabByRole, setTabByRole] = useState<Partial<Record<RoleCode, CroplandTab>>>({});
  const selectedTab = tabByRole[activeRole] ?? defaultTabForRole(activeRole);

  const currentTab: CroplandTab = allowedTabs.includes(selectedTab)
    ? selectedTab
    : (allowedTabs[0] ?? 'plots');

  const showError = useCallback((problem: unknown) => {
    setNotice('');
    setError(
      problem instanceof Error
        ? problem.message
        : 'Unable to complete the Crop & Land action. Please try again.',
    );
  }, []);

  const showNotice = useCallback((message: string) => {
    setError('');
    setNotice(message);
  }, []);

  const refetchWorkspace = workspaceQuery.refetch;
  const refreshWorkspace = useCallback(async () => {
    await refetchWorkspace({ throwOnError: true });
  }, [refetchWorkspace]);
  const queryError = workspaceQuery.error ?? authQuery.error;
  const displayedError =
    error ||
    (queryError
      ? getErrorMessage(queryError, 'Unable to load Crop & Land workspace records.')
      : '');

  const summaryPlots = useMemo(
    () =>
      activeRole === 'landowner' && user?.id
        ? snapshot.plots.filter((plot) => plot.ownerId.toLowerCase() === user.id.toLowerCase())
        : snapshot.plots,
    [activeRole, snapshot.plots, user],
  );
  const verifiedPlotsCount = useMemo(
    () => summaryPlots.filter((plot) => plot.verificationStatus === 'verified').length,
    [summaryPlots],
  );
  const activeAgreementsCount = useMemo(
    () => snapshot.agreements.filter((item) => item.status === 'active').length,
    [snapshot.agreements],
  );
  const approvedPlansCount = useMemo(
    () => snapshot.plans.filter((item) => item.approvalStatus === 'approved').length,
    [snapshot.plans],
  );

  if (loading) {
    return (
      <section className="rounded-3xl border border-[#1f4d2b]/10 bg-white p-6" role="status">
        <p className="text-sm text-[#6b4423]">Loading Crop &amp; Land Management records…</p>
      </section>
    );
  }

  return (
    <div className="grid gap-6">
      {displayedError ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#c8623a] bg-white px-4 py-3 text-sm text-[#8d3e24]"
          role="alert"
        >
          <span>{displayedError}</span>
          <button
            type="button"
            onClick={() => {
              refreshWorkspace()
                .then(() => setError(''))
                .catch(showError);
            }}
            className="cursor-pointer rounded-full border border-[#c8623a] px-3 py-1 text-xs font-semibold text-[#8d3e24]"
          >
            Retry
          </button>
        </div>
      ) : null}

      {notice ? (
        <p
          className="rounded-2xl border border-[#4c8c3a]/40 bg-[#e6f3e3] px-4 py-3 text-sm font-medium text-[#1f4d2b]"
          role="status"
        >
          {notice}
        </p>
      ) : null}

      <section aria-label="Cropland summary" className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#1f4d2b]/10 bg-white p-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#6b4423]">
            Land Plots
          </span>
          <p className="mt-1 text-2xl font-extrabold text-[#1f4d2b]">{summaryPlots.length}</p>
          <span className="text-xs text-[#6b4423]">{verifiedPlotsCount} fully verified</span>
        </div>
        <div className="rounded-2xl border border-[#1f4d2b]/10 bg-white p-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#6b4423]">
            Lease Agreements
          </span>
          <p className="mt-1 text-2xl font-extrabold text-[#1f4d2b]">
            {snapshot.agreements.length}
          </p>
          <span className="text-xs text-[#6b4423]">{activeAgreementsCount} active tenure(s)</span>
        </div>
        <div className="rounded-2xl border border-[#1f4d2b]/10 bg-white p-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#6b4423]">
            Cultivation Plans
          </span>
          <p className="mt-1 text-2xl font-extrabold text-[#1f4d2b]">{snapshot.plans.length}</p>
          <span className="text-xs text-[#6b4423]">{approvedPlansCount} officer approved</span>
        </div>
        <div className="rounded-2xl border border-[#1f4d2b]/10 bg-white p-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#6b4423]">
            Crops &amp; Alerts
          </span>
          <p className="mt-1 text-2xl font-extrabold text-[#1f4d2b]">{snapshot.crops.length}</p>
          <span className="text-xs text-[#6b4423]">{snapshot.alerts.length} active alert(s)</span>
        </div>
      </section>

      <nav
        aria-label="Cropland workflows"
        className="flex flex-wrap gap-2 rounded-2xl border border-[#1f4d2b]/10 bg-white p-2"
      >
        {CROPLAND_TABS.filter((tab) => allowedTabs.includes(tab.key)).map((tab) => {
          const active = tab.key === currentTab;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() =>
                setTabByRole((previous) => ({
                  ...previous,
                  [activeRole]: tab.key,
                }))
              }
              aria-pressed={active}
              className={`cursor-pointer rounded-full px-4 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-[#1f4d2b] text-[#fbf6e9]'
                  : 'bg-transparent text-[#1f4d2b] hover:bg-[#fbf6e9]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {currentTab === 'plots' ? (
        <LandAndVerificationPanel
          currentUserId={user?.id ?? ''}
          activeRole={activeRole}
          regions={snapshot.regions}
          plots={snapshot.plots}
          onRefresh={refreshWorkspace}
          onNotice={showNotice}
          onError={showError}
        />
      ) : null}

      {currentTab === 'leasing' ? (
        <LeasingAndAgreementsPanel
          currentUserId={user?.id ?? ''}
          activeRole={activeRole}
          marketPlots={snapshot.marketPlots}
          agreements={snapshot.agreements}
          onRefresh={refreshWorkspace}
          onNotice={showNotice}
          onError={showError}
        />
      ) : null}

      {currentTab === 'planning' ? (
        <CultivationPlanningPanel
          currentUserId={user?.id ?? ''}
          activeRole={activeRole}
          plots={snapshot.plots}
          agreements={snapshot.agreements}
          plans={snapshot.plans}
          onRefresh={refreshWorkspace}
          onNotice={showNotice}
          onError={showError}
        />
      ) : null}

      {currentTab === 'monitoring' ? (
        <CropMonitoringAndHarvestPanel
          currentUserId={user?.id ?? ''}
          activeRole={activeRole}
          plans={snapshot.plans}
          crops={snapshot.crops}
          alerts={snapshot.alerts}
          onRefresh={refreshWorkspace}
          onNotice={showNotice}
          onError={showError}
        />
      ) : null}
    </div>
  );
}
