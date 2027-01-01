'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  ClipboardCheck,
  CreditCard,
  FileText,
  Home,
  LogOut,
  Map as MapIcon,
  MapPin,
  Menu,
  RefreshCw,
  Sprout,
  User,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import { Button } from '@/components/ui';
import { roleLabels } from '@/features/identity/constants';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode, UserProfile } from '@/types/auth';
import type { CroplandWorkspaceSnapshot } from '@/types/cropland';
import { useCroplandWorkspace } from '../api/hooks';
import { formatExtentWithUnit } from '../lib/format';
import { CroplandProfileView } from './cropland-profile-view';
import {
  FarmerLeasingView,
  FarmerMonitoringView,
  FarmerOverviewView,
  FarmerPlansView,
  FarmerTransactionsView,
  type FarmerPageId,
} from './farmer-views';
import {
  LandownerLeasesView,
  LandownerOverviewView,
  LandownerPlotsView,
  LandownerTransactionsView,
  type LandownerPageId,
} from './landowner-views';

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

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

const FARMER_NAV: Array<{ id: FarmerPageId; label: string; icon: typeof Home }> = [
  { id: 'overview', label: 'Overview', icon: Home },
  { id: 'plans', label: 'Cultivation Plans', icon: ClipboardCheck },
  { id: 'monitoring', label: 'Crop Growth & Harvests', icon: Sprout },
  { id: 'leasing', label: 'Leasing & Land', icon: MapPin },
  { id: 'transactions', label: 'Transactions', icon: CreditCard },
];

const LANDOWNER_NAV: Array<{ id: LandownerPageId; label: string; icon: typeof Home }> = [
  { id: 'overview', label: 'Overview', icon: Home },
  { id: 'plots', label: 'My Land Plots', icon: MapIcon },
  { id: 'leases', label: 'Leases & Agreements', icon: FileText },
  { id: 'transactions', label: 'Transactions', icon: CreditCard },
];

export function CroplandRoleWorkspace({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onLogout,
}: {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: 'farmer' | 'landowner';
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
}) {
  return (
    <EnsureQueryProvider>
      <CroplandRoleWorkspaceContent
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={onSwitchRole}
        onLogout={onLogout}
      />
    </EnsureQueryProvider>
  );
}

function CroplandRoleWorkspaceContent({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onLogout,
}: {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: 'farmer' | 'landowner';
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
}) {
  const workspaceQuery = useCroplandWorkspace();
  const snapshot = workspaceQuery.data ?? EMPTY_SNAPSHOT;
  const loading = workspaceQuery.isPending;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [farmerPage, setFarmerPage] = useState<FarmerPageId>('overview');
  const [landownerPage, setLandownerPage] = useState<LandownerPageId>('overview');
  const [selectedCropId, setSelectedCropId] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const switcherRef = useRef<HTMLDivElement>(null);
  const switcherButtonRef = useRef<HTMLButtonElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const hasFarmer = roles.includes('farmer');
  const hasLandowner = roles.includes('landowner');
  const counterpartRole: 'farmer' | 'landowner' = activeRole === 'farmer' ? 'landowner' : 'farmer';
  const canToggleDualRole = activeRole === 'farmer' ? hasLandowner : hasFarmer;

  const refetchWorkspace = workspaceQuery.refetch;
  const refreshWorkspace = useCallback(async () => {
    await refetchWorkspace({ throwOnError: true });
  }, [refetchWorkspace]);
  const loadError = workspaceQuery.error
    ? getErrorMessage(workspaceQuery.error, 'Unable to load Crop & Land workspace records.')
    : '';
  const displayedError = error || loadError;

  // Sync URL hash for deep-linking
  useEffect(() => {
    const syncHash = () => {
      const hash = window.location.hash.replace(/^#/, '');
      if (!hash) return;
      if (
        hash === 'overview' ||
        hash === 'plans' ||
        hash === 'monitoring' ||
        hash === 'leasing' ||
        hash === 'transactions' ||
        hash === 'profile'
      ) {
        setFarmerPage(hash);
      }
      if (
        hash === 'overview' ||
        hash === 'plots' ||
        hash === 'leases' ||
        hash === 'transactions' ||
        hash === 'profile'
      ) {
        setLandownerPage(hash);
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  // Close popovers on outside click or Escape
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (
        roleMenuOpen &&
        switcherRef.current &&
        event.target instanceof Node &&
        !switcherRef.current.contains(event.target)
      ) {
        setRoleMenuOpen(false);
      }
      if (
        notifOpen &&
        notifRef.current &&
        event.target instanceof Node &&
        !notifRef.current.contains(event.target)
      ) {
        setNotifOpen(false);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (roleMenuOpen) setRoleMenuOpen(false);
      else if (notifOpen) setNotifOpen(false);
      else setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notifOpen, roleMenuOpen]);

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

  const navigateFarmer = useCallback((page: FarmerPageId) => {
    setFarmerPage(page);
    setMenuOpen(false);
    setNotifOpen(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${page}`);
    }
  }, []);

  const navigateLandowner = useCallback((page: LandownerPageId) => {
    setLandownerPage(page);
    setMenuOpen(false);
    setNotifOpen(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${page}`);
    }
  }, []);

  const notifications = useMemo(() => {
    if (activeRole === 'farmer') {
      return snapshot.alerts.map((alert) => ({
        id: alert.cropId,
        title: `${alert.cropName} (${alert.variety})`,
        message: alert.alertMessage,
        onClick: () => {
          setSelectedCropId(alert.cropId);
          navigateFarmer('monitoring');
        },
      }));
    }
    const ownPlotIds = new Set(
      snapshot.plots.filter((p) => p.ownerId === user.id).map((p) => p.id),
    );
    return snapshot.agreements
      .filter(
        (a) => a.status === 'pending' && (a.plotOwnerId === user.id || ownPlotIds.has(a.landId)),
      )
      .map((agr) => ({
        id: agr.id,
        title: `Incoming lease request · ${agr.parcelReference || agr.plotTitle || 'Plot'}`,
        message: `${formatExtentWithUnit(agr.requestedExtent, agr.extentUnit)} · ${agr.proposedCrop}`,
        onClick: () => navigateLandowner('leases'),
      }));
  }, [
    activeRole,
    navigateFarmer,
    navigateLandowner,
    snapshot.agreements,
    snapshot.alerts,
    snapshot.plots,
    user.id,
  ]);

  function onSwitcherMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const options = Array.from(
      switcherRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [],
    );
    const currentIndex = options.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      setRoleMenuOpen(false);
      switcherButtonRef.current?.focus();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      options[(currentIndex + 1) % options.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      options[(currentIndex - 1 + options.length) % options.length]?.focus();
    }
  }

  const isFarmer = activeRole === 'farmer';
  const isNicVerified = Boolean(user.nicVerified);
  const currentPage = isFarmer ? farmerPage : landownerPage;

  return (
    <div className="cropland-shell">
      <a href="#cropland-main" className="skip-link">
        Skip to content
      </a>

      <div
        className={`cl-scrim ${menuOpen ? 'open' : ''}`}
        onClick={() => setMenuOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar */}
      <aside className={`cropland-sidebar ${menuOpen ? 'open' : ''}`} id="cropland-sidebar">
        <div className="cropland-sidebar-top">
          <Link href="/" className="cropland-brand" aria-label="AgriTech home">
            <BrandLogo />
          </Link>
          <button
            type="button"
            className="cropland-sidebar-close"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* User & Role Switcher Card */}
        <div className="cropland-user-card">
          <div className="cropland-user-top">
            <span className="cropland-avatar" aria-hidden="true">
              {initialsOf(user.name)}
            </span>
            <span className="cropland-user-meta">
              <strong>{user.name}</strong>
              <small>{user.mobile}</small>
            </span>
          </div>

          <div className="cropland-switcher" ref={switcherRef}>
            <span className="cropland-switcher-label" id="cl-switcher-caption">
              Switch workspace
            </span>
            <button
              ref={switcherButtonRef}
              type="button"
              className="cropland-switcher-btn"
              aria-label="Switch workspace"
              aria-haspopup="listbox"
              aria-expanded={roleMenuOpen}
              aria-controls="cl-workspace-options"
              onClick={() => setRoleMenuOpen((open) => !open)}
            >
              <span className="cropland-switcher-text">
                <small>Current role</small>
                <strong>{roleLabels[activeRole]}</strong>
              </span>
              <ChevronDown className="h-4 w-4 text-[#5d6658]" aria-hidden="true" />
            </button>
            {roleMenuOpen ? (
              <div
                className="cropland-switcher-menu"
                role="listbox"
                id="cl-workspace-options"
                aria-labelledby="cl-switcher-caption"
                onKeyDown={onSwitcherMenuKeyDown}
              >
                {roles.map((role) => {
                  const selected = role === activeRole;
                  return (
                    <button
                      key={role}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`cropland-switcher-option ${selected ? 'selected' : ''}`}
                      onClick={() => {
                        setRoleMenuOpen(false);
                        setMenuOpen(false);
                        onSwitchRole(role);
                      }}
                    >
                      <span>{roleLabels[role]}</span>
                      {selected ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {isFarmer ? (
            <span className="cropland-verified-pill">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Verified {roleLabels[activeRole]}
            </span>
          ) : isNicVerified ? (
            <span className="cropland-verified-pill">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Verified Landowner (NIC)
            </span>
          ) : (
            <span className="cl-badge cl-badge-amber mt-3">NIC Verification Pending</span>
          )}

          {canToggleDualRole ? (
            <div className="cropland-dual-toggle">
              <span>Also act as {roleLabels[counterpartRole]}</span>
              <button
                type="button"
                role="switch"
                aria-checked={false}
                aria-label={`Also act as ${roleLabels[counterpartRole]}`}
                className="cl-switch"
                onClick={() => onSwitchRole(counterpartRole)}
              >
                <span className="cl-switch-thumb" />
              </button>
            </div>
          ) : null}
        </div>

        {/* Workspace Navigation */}
        <p className="cropland-nav-label" aria-hidden="true">
          Workspace
        </p>
        <nav className="cropland-nav" aria-label={`${roleLabels[activeRole]} navigation`}>
          {isFarmer
            ? FARMER_NAV.map((item) => {
                const Icon = item.icon;
                const active = farmerPage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    className={`cropland-nav-btn ${active ? 'active' : ''}`}
                    onClick={() => navigateFarmer(item.id)}
                  >
                    <Icon aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })
            : LANDOWNER_NAV.map((item) => {
                const Icon = item.icon;
                const active = landownerPage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    className={`cropland-nav-btn ${active ? 'active' : ''}`}
                    onClick={() => navigateLandowner(item.id)}
                  >
                    <Icon aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
        </nav>

        {/* Account Navigation */}
        <p className="cropland-nav-label" aria-hidden="true">
          Account
        </p>
        <nav className="cropland-nav" aria-label="Account navigation">
          <button
            type="button"
            aria-current={currentPage === 'profile' ? 'page' : undefined}
            className={`cropland-nav-btn ${currentPage === 'profile' ? 'active' : ''}`}
            onClick={() => (isFarmer ? navigateFarmer('profile') : navigateLandowner('profile'))}
          >
            <User aria-hidden="true" />
            <span>Profile &amp; Verification</span>
          </button>
          {roles.includes('super_admin') ? (
            <Link href="/super-admin/dashboard" prefetch={false} className="cropland-nav-btn">
              <ArrowUpRight aria-hidden="true" />
              <span>Super Admin Portal</span>
            </Link>
          ) : null}
          <button type="button" className="cropland-nav-btn" onClick={() => void onLogout()}>
            <LogOut aria-hidden="true" />
            <span>Log Out</span>
          </button>
        </nav>
      </aside>

      {/* Topbar */}
      <header className="cropland-topbar">
        <div className="cropland-topbar-left">
          <button
            type="button"
            className="cropland-menu-btn"
            aria-label="Open navigation"
            aria-expanded={menuOpen}
            aria-controls="cropland-sidebar"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="cropland-workspace-tag">
            <span className="cropland-live-dot" aria-hidden="true" />
            {isFarmer ? 'FARMER WORKSPACE' : 'LANDOWNER WORKSPACE'}
          </span>
          <span className="cropland-status-chip">Active · On Duty</span>
        </div>

        <div className="cropland-topbar-right">
          <Button
            variant="outline"
            size="sm"
            aria-label="Refresh workspace"
            disabled={workspaceQuery.isFetching}
            onClick={() => {
              refreshWorkspace()
                .then(() => setError(''))
                .catch(showError);
            }}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${workspaceQuery.isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <div className="cropland-bell-wrap" ref={notifRef}>
            <button
              type="button"
              className="cropland-bell-btn"
              aria-label={`Notifications (${notifications.length})`}
              aria-expanded={notifOpen}
              onClick={() => setNotifOpen((open) => !open)}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {notifications.length > 0 ? (
                <span className="cropland-bell-badge">{notifications.length}</span>
              ) : null}
            </button>
            {notifOpen ? (
              <div className="cropland-notif-popover" role="dialog" aria-label="Workspace alerts">
                <p className="text-xs font-semibold text-[#5d6658]">
                  {isFarmer ? 'Crop health & harvest alerts' : 'Incoming lease requests'}
                </p>
                {notifications.length === 0 ? (
                  <p className="mt-2 text-xs text-[#5d6658]">All clear — no pending alerts.</p>
                ) : (
                  <div className="mt-2 grid gap-2">
                    {notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={n.onClick}
                        className="rounded-xl border border-[#0f4021]/10 bg-[#faf8f2] p-3 text-left transition-colors hover:bg-[#edf5e7]"
                      >
                        <p className="text-xs font-semibold text-[#17231a]">{n.title}</p>
                        <p className="mt-0.5 text-xs text-[#5d6658]">{n.message}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <div className="cropland-topbar-user">
            <span className="cropland-avatar cropland-avatar-sm" aria-hidden="true">
              {initialsOf(user.name)}
            </span>
            <span className="cropland-user-meta">
              <strong>{user.name}</strong>
              <small>{user.mobile}</small>
            </span>
          </div>

          <button type="button" className="cropland-logout-btn" onClick={() => void onLogout()}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Log Out</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="cropland-main-wrap">
        <main className="cropland-main" id="cropland-main" tabIndex={-1}>
          {displayedError ? (
            <div
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#c8623a] bg-white px-4 py-3 text-sm text-[#8d3e24]"
              role="alert"
            >
              <span>{displayedError}</span>
              <button
                type="button"
                className="rounded-full border border-[#c8623a] px-3 py-1 text-xs font-semibold text-[#8d3e24]"
                onClick={() => {
                  refreshWorkspace()
                    .then(() => setError(''))
                    .catch(showError);
                }}
              >
                Retry
              </button>
            </div>
          ) : null}

          {notice ? (
            <p
              className="mb-4 rounded-2xl border border-[#4c8c3a]/40 bg-[#e6f3e3] px-4 py-3 text-sm font-medium text-[#1f5c2d]"
              role="status"
            >
              {notice}
            </p>
          ) : null}

          {loading ? (
            <section className="cl-card" role="status">
              <p className="text-sm text-[#5d6658]">
                Loading Crop &amp; Land Management workspace…
              </p>
            </section>
          ) : currentPage === 'profile' ? (
            <CroplandProfileView
              user={user}
              activeRole={activeRole}
              roles={roles}
              onSwitchRole={onSwitchRole}
            />
          ) : isFarmer ? (
            farmerPage === 'overview' ? (
              <FarmerOverviewView
                userName={user.name}
                currentUserId={user.id}
                snapshot={snapshot}
                onNavigate={navigateFarmer}
                onSelectCrop={setSelectedCropId}
              />
            ) : farmerPage === 'plans' ? (
              <FarmerPlansView
                currentUserId={user.id}
                snapshot={snapshot}
                onRefresh={refreshWorkspace}
                onNotice={showNotice}
                onError={showError}
                onNavigate={navigateFarmer}
              />
            ) : farmerPage === 'monitoring' ? (
              <FarmerMonitoringView
                currentUserId={user.id}
                snapshot={snapshot}
                selectedCropId={selectedCropId}
                onSelectCrop={setSelectedCropId}
                onRefresh={refreshWorkspace}
                onNotice={showNotice}
                onError={showError}
              />
            ) : farmerPage === 'leasing' ? (
              <FarmerLeasingView
                currentUserId={user.id}
                snapshot={snapshot}
                onRefresh={refreshWorkspace}
                onNotice={showNotice}
                onError={showError}
              />
            ) : (
              <FarmerTransactionsView currentUserId={user.id} snapshot={snapshot} />
            )
          ) : landownerPage === 'overview' ? (
            <LandownerOverviewView
              userName={user.name}
              currentUserId={user.id}
              snapshot={snapshot}
              onNavigate={navigateLandowner}
            />
          ) : landownerPage === 'plots' ? (
            <LandownerPlotsView
              currentUserId={user.id}
              snapshot={snapshot}
              onRefresh={refreshWorkspace}
              onNotice={showNotice}
              onError={showError}
              onNavigate={navigateLandowner}
            />
          ) : landownerPage === 'leases' ? (
            <LandownerLeasesView
              currentUserId={user.id}
              snapshot={snapshot}
              onRefresh={refreshWorkspace}
              onNotice={showNotice}
              onError={showError}
            />
          ) : (
            <LandownerTransactionsView currentUserId={user.id} snapshot={snapshot} />
          )}
        </main>

        <footer className="cropland-footer">AgriTech · Growing better, together.</footer>
      </div>
    </div>
  );
}
