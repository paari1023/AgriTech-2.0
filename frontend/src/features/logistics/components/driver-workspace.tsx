'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  ChevronDown,
  CreditCard,
  Home,
  LogOut,
  MapPin,
  Menu,
  Route as RouteIcon,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { BrandLogo } from '@/components/brand-logo';
import { AccountNavSection } from '@/features/dashboard/components/account-nav-section';
import { TopbarProfileShortcut } from '@/features/dashboard/components/topbar-profile-shortcut';
import { EnsureQueryProvider } from '@/lib/query-client';
import { getErrorMessage, initialsOf } from '@/lib/format';
import { DashboardSessionProvider } from '@/lib/dashboard-session';
import { IdentityWorkspacePlaceholder } from '@/features/identity/components/workspace-placeholder';
import { roleLabels } from '@/features/identity/constants';
import { useUnreadNotificationCount } from '@/features/notifications/api/hooks';
import { NotificationBell } from '@/features/notifications/components';
import {
  resolveNotificationsHref,
  resolveProfileHref,
  resolveSettingsHref,
} from '@/features/notifications/types';
import { scopedModulesForRole } from '@/features/dashboard/constants';
import type { RoleCode, UserProfile } from '@/types/auth';
import type { DriverSection } from '@/types/driver';
import { isDriverSection, resolveDriverVerificationDisplay } from '../constants';
import { useDriverOverview, useSetDriverAvailability, useSetLocationSharing } from '../api/hooks';
import { DriverEarnings } from './driver-earnings';
import { DriverJobs } from './driver-jobs';
import { DriverOverview } from './driver-overview';
import { DriverRoutes } from './driver-routes';
import { DriverSettings } from './driver-settings';
import { DriverTracking } from './driver-tracking';
import { StatusUpdateModal } from './status-update-modal';

type DriverWorkspaceProps = {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: RoleCode;
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void>;
};

function readInitialSection(): DriverSection {
  if (typeof window === 'undefined') return 'overview';
  const param = new URLSearchParams(window.location.search).get('view');
  return isDriverSection(param) ? param : 'overview';
}

export function DriverWorkspace({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onLogout,
}: DriverWorkspaceProps) {
  return (
    <EnsureQueryProvider>
      <DriverWorkspaceContent
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={onSwitchRole}
        onLogout={onLogout}
      />
    </EnsureQueryProvider>
  );
}

function DriverWorkspaceContent({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onLogout,
}: DriverWorkspaceProps) {
  const [section, setSection] = useState<DriverSection>(readInitialSection);
  const overviewQuery = useDriverOverview();
  const overview = overviewQuery.data ?? null;
  const loading = overviewQuery.isPending;
  const [bannerError, setBannerError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [menuOpen, setMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const unreadQuery = useUnreadNotificationCount();
  const unreadCount = unreadQuery.data?.unreadCount ?? 0;
  const availabilityMutation = useSetDriverAvailability();
  const sharingMutation = useSetLocationSharing();
  const dutyBusy = availabilityMutation.isPending;
  const sharingBusy = sharingMutation.isPending;
  const [statusTarget, setStatusTarget] = useState<{
    deliveryId: string;
    shipmentCode: string;
    status: string;
    cargoQty?: number;
  } | null>(null);

  const switcherRef = useRef<HTMLDivElement>(null);

  const refetchOverview = overviewQuery.refetch;
  const triggerRefresh = useCallback(() => {
    setRefreshKey((n) => n + 1);
    void refetchOverview();
  }, [refetchOverview]);

  const navigateSection = useCallback(
    (next: DriverSection) => {
      setSection(next);
      setMenuOpen(false);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.pathname = '/dashboard/logistics';
        url.searchParams.set('workspace', activeRole);
        if (next === 'overview') {
          url.searchParams.delete('view');
        } else {
          url.searchParams.set('view', next);
        }
        if (next !== 'jobs') {
          url.searchParams.delete('jobTab');
        }
        window.history.pushState({ driverSection: next }, '', url.pathname + url.search);
      }
    },
    [activeRole],
  );

  const openMobileMenu = useCallback(() => {
    setMenuOpen(true);
    if (typeof window !== 'undefined') {
      window.history.pushState({ driverOverlay: 'menu' }, '', window.location.href);
    }
  }, []);

  const openStatusUpdateModal = useCallback(
    (delivery: { deliveryId: string; shipmentCode: string; status: string; cargoQty?: number }) => {
      setStatusTarget(delivery);
    },
    [],
  );

  useEffect(() => {
    const handlePopState = () => {
      if (statusTarget) {
        setStatusTarget(null);
        return;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return;
      }
      setSection(readInitialSection());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [statusTarget, menuOpen]);

  useEffect(() => {
    const titles: Record<DriverSection, string> = {
      overview: 'Overview',
      routes: 'My Routes',
      jobs: 'My Jobs',
      tracking: 'Location & Tracking',
      earnings: 'Earnings & Transactions',
      profile: 'Profile & License',
      settings: 'Settings',
    };
    document.title = `${titles[section]} — AgriTech Driver Workspace`;
  }, [section]);

  useEffect(() => {
    if (!roleMenuOpen) return;
    const handlePointer = (event: PointerEvent) => {
      if (
        roleMenuOpen &&
        switcherRef.current &&
        event.target instanceof Node &&
        !switcherRef.current.contains(event.target)
      ) {
        setRoleMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointer);
    return () => document.removeEventListener('pointerdown', handlePointer);
  }, [roleMenuOpen]);

  async function handleToggleDuty() {
    if (!overview) return;
    setBannerError('');
    try {
      const next = !overview.driver.isAvailable;
      await availabilityMutation.mutateAsync(next);
    } catch (problem) {
      setBannerError(getErrorMessage(problem, 'Unable to update duty status.'));
    }
  }

  async function handleToggleSharing() {
    if (!overview) return;
    setBannerError('');
    try {
      const next = !overview.driver.locationSharingEnabled;
      await sharingMutation.mutateAsync(next);
    } catch (problem) {
      setBannerError(getErrorMessage(problem, 'Unable to update location sharing.'));
    }
  }

  const displayName = overview?.driver.name || user.name;
  const displayMobile = overview?.driver.mobile || user.mobile;
  const verificationDisplay = resolveDriverVerificationDisplay(overview?.driver);
  const isOnDuty = overview?.driver.isAvailable ?? false;
  const regionLabel = [overview?.driver.city, overview?.driver.district].filter(Boolean).join(', ');
  const displayedError =
    bannerError ||
    (overviewQuery.error
      ? getErrorMessage(overviewQuery.error, 'Unable to load driver workspace data.')
      : '');

  return (
    <div className="driver-app">
      <div
        className={clsx('drv-scrim', menuOpen && 'open')}
        aria-hidden="true"
        onClick={() => setMenuOpen(false)}
      />

      {/* Left Sidebar */}
      <aside className={clsx('drv-sidebar', menuOpen && 'open')} id="driver-sidebar">
        <div className="drv-sidebar-top">
          <Link href="/" className="drv-brand" aria-label="AgriTech home">
            <BrandLogo />
          </Link>
          <button
            type="button"
            className="drv-sidebar-close"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="drv-user-card">
          <Link
            href={resolveProfileHref(activeRole)}
            prefetch={false}
            className="drv-user-row text-inherit no-underline"
            aria-label="Open your user profile"
            onClick={(event) => {
              if (
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey &&
                event.button === 0
              ) {
                event.preventDefault();
                navigateSection('profile');
              }
            }}
          >
            <span className="drv-avatar" aria-hidden="true">
              {initialsOf(displayName)}
            </span>
            <div className="drv-user-meta">
              <strong>{displayName}</strong>
              <small>{displayMobile}</small>
            </div>
          </Link>

          <div className="drv-switcher" ref={switcherRef}>
            <span className="drv-switcher-label" id="driver-switcher-caption">
              Switch workspace
            </span>
            <button
              type="button"
              className="drv-switcher-btn"
              aria-label="Switch workspace"
              aria-haspopup="listbox"
              aria-expanded={roleMenuOpen}
              aria-controls="driver-workspace-options"
              onClick={() => setRoleMenuOpen((open) => !open)}
            >
              <span className="drv-switcher-text">
                <small>Current role</small>
                <strong>{roleLabels[activeRole]}</strong>
              </span>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            {roleMenuOpen ? (
              <div
                id="driver-workspace-options"
                role="listbox"
                aria-labelledby="driver-switcher-caption"
                className="drv-switcher-menu"
              >
                {roles.map((role) => {
                  const selected = role === activeRole;
                  return (
                    <button
                      key={role}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={clsx('drv-switcher-option', selected && 'selected')}
                      onClick={() => {
                        setRoleMenuOpen(false);
                        if (role !== activeRole) onSwitchRole(role);
                      }}
                    >
                      <span>
                        {roleLabels[role]}{' '}
                        <small style={{ color: '#5f6f62', fontWeight: 400 }}>
                          ({scopedModulesForRole(role, user.assignments).length})
                        </small>
                      </span>
                      {selected ? <Check size={14} aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div
            className={clsx(
              'drv-license-chip',
              loading && !overview ? 'pending' : verificationDisplay.chipClass,
            )}
          >
            {!loading && verificationDisplay.state === 'verified' ? (
              <Check size={13} aria-hidden="true" />
            ) : null}
            <span>{loading && !overview ? 'Loading...' : verificationDisplay.label}</span>
          </div>
        </div>

        <p className="drv-nav-heading" aria-hidden="true">
          Workspace
        </p>
        <nav className="drv-nav" aria-label="Driver workspace navigation">
          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'overview' && 'active')}
            aria-current={section === 'overview' ? 'page' : undefined}
            onClick={() => navigateSection('overview')}
          >
            <Home aria-hidden="true" />
            <span>Overview</span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'routes' && 'active')}
            aria-current={section === 'routes' ? 'page' : undefined}
            onClick={() => navigateSection('routes')}
          >
            <RouteIcon aria-hidden="true" />
            <span>
              My Routes{' '}
              {overview && overview.routeCount > 0 ? (
                <span className="drv-nav-count">({overview.routeCount})</span>
              ) : null}
            </span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'jobs' && 'active')}
            aria-current={section === 'jobs' ? 'page' : undefined}
            onClick={() => navigateSection('jobs')}
          >
            <Briefcase aria-hidden="true" />
            <span>
              My Jobs{' '}
              {overview && overview.availableOffersCount > 0 ? (
                <span className="drv-nav-count">({overview.availableOffersCount} Offers)</span>
              ) : null}
            </span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'tracking' && 'active')}
            aria-current={section === 'tracking' ? 'page' : undefined}
            onClick={() => navigateSection('tracking')}
          >
            <MapPin aria-hidden="true" />
            <span>Location &amp; Tracking</span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'earnings' && 'active')}
            aria-current={section === 'earnings' ? 'page' : undefined}
            onClick={() => navigateSection('earnings')}
          >
            <CreditCard aria-hidden="true" />
            <span>Earnings &amp; Transactions</span>
          </button>
        </nav>

        <AccountNavSection
          variant="driver"
          profileHref={resolveProfileHref(activeRole)}
          notificationsHref={resolveNotificationsHref(activeRole)}
          settingsHref={resolveSettingsHref(activeRole)}
          isProfileActive={section === 'profile'}
          isSettingsActive={section === 'settings'}
          unreadCount={unreadCount}
          onProfileClick={() => navigateSection('profile')}
          onSettingsClick={() => navigateSection('settings')}
          onLogout={onLogout}
        />
      </aside>

      {/* Top Header Bar */}
      <header className="drv-topbar">
        <button
          type="button"
          className="drv-menu-btn"
          aria-label="Open navigation"
          aria-expanded={menuOpen}
          aria-controls="driver-sidebar"
          onClick={() => (menuOpen ? setMenuOpen(false) : openMobileMenu())}
        >
          <Menu size={18} aria-hidden="true" />
        </button>

        <div className="drv-topbar-left">
          <span className="drv-workspace-label">
            <span className={clsx('drv-dot', !isOnDuty && 'off')} aria-hidden="true" />
            Driver Workspace
          </span>
          <button
            type="button"
            className={clsx(
              'drv-duty-pill',
              loading && !overview ? 'off' : isOnDuty ? 'on' : 'off',
            )}
            aria-label={
              loading && !overview
                ? 'Loading driver availability'
                : isOnDuty
                  ? 'Driver status: On Duty. Click to switch Off Duty'
                  : 'Driver status: Off Duty. Click to switch On Duty'
            }
            disabled={dutyBusy || !overview}
            onClick={() => void handleToggleDuty()}
            title="Toggle duty availability"
          >
            {loading && !overview ? 'Loading...' : isOnDuty ? 'On Duty' : 'Off Duty'}
          </button>
        </div>

        <NotificationBell activeRole={activeRole} />

        <TopbarProfileShortcut
          variant="driver"
          name={displayName}
          subtitle={displayMobile}
          href={resolveProfileHref(activeRole)}
          isActive={section === 'profile'}
          onClick={(event) => {
            if (
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.altKey &&
              event.button === 0
            ) {
              event.preventDefault();
              navigateSection('profile');
            }
          }}
        />

        <button type="button" className="drv-logout-btn" onClick={() => void onLogout()}>
          <LogOut size={14} aria-hidden="true" />
          <span>Log Out</span>
        </button>
      </header>

      {/* Main Content Area */}
      <div className="drv-main-shell">
        <main className="drv-main" id="main" tabIndex={-1}>
          {displayedError ? (
            <div className="drv-alert info" role="alert">
              <span>{displayedError}</span>
              <button type="button" className="drv-btn-link" onClick={triggerRefresh}>
                Retry
              </button>
            </div>
          ) : null}

          {section === 'overview' ? (
            <DriverOverview
              overview={overview}
              fallbackName={user.name}
              loading={loading}
              isRefreshing={overviewQuery.isFetching}
              onRefresh={triggerRefresh}
              onNavigate={navigateSection}
              onOpenStatusUpdate={openStatusUpdateModal}
            />
          ) : null}

          {section === 'routes' ? (
            <DriverRoutes
              regionLabel={regionLabel}
              refreshKey={refreshKey}
              onNavigate={navigateSection}
              onOpenStatusUpdate={openStatusUpdateModal}
            />
          ) : null}

          {section === 'jobs' ? (
            <DriverJobs
              regionLabel={regionLabel}
              refreshKey={refreshKey}
              onChanged={triggerRefresh}
              onOpenStatusUpdate={openStatusUpdateModal}
            />
          ) : null}

          {section === 'tracking' ? (
            <DriverTracking
              regionLabel={regionLabel}
              refreshKey={refreshKey}
              onChanged={triggerRefresh}
            />
          ) : null}

          {section === 'earnings' ? (
            <DriverEarnings regionLabel={regionLabel} refreshKey={refreshKey} />
          ) : null}

          {section === 'profile' ? (
            <DashboardSessionProvider value={{ user, activeRole, roles, onSwitchRole }}>
              <IdentityWorkspacePlaceholder onUpdated={triggerRefresh} />
            </DashboardSessionProvider>
          ) : null}

          {section === 'settings' ? (
            <DriverSettings
              driver={overview?.driver ?? null}
              regionLabel={regionLabel}
              dutyBusy={dutyBusy}
              sharingBusy={sharingBusy}
              onToggleDuty={() => void handleToggleDuty()}
              onToggleSharing={() => void handleToggleSharing()}
            />
          ) : null}
        </main>
      </div>

      {statusTarget ? (
        <StatusUpdateModal
          deliveryId={statusTarget.deliveryId}
          shipmentCode={statusTarget.shipmentCode}
          currentStatus={statusTarget.status}
          defaultQty={statusTarget.cargoQty}
          onClose={() => setStatusTarget(null)}
          onUpdated={() => {
            setStatusTarget(null);
            triggerRefresh();
          }}
        />
      ) : null}
    </div>
  );
}
