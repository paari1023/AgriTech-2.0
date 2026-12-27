'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Briefcase,
  Check,
  ChevronDown,
  CreditCard,
  Home,
  LogOut,
  MapPin,
  Menu,
  Route as RouteIcon,
  Settings,
  UserRound,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { BrandLogo } from '@/components/brand-logo';
import { EnsureQueryProvider } from '@/lib/query-client';
import { getErrorMessage } from '@/lib/format';
import { roleLabels } from '@/features/identity/constants';
import { scopedModulesForRole } from '@/features/dashboard/constants';
import type { RoleCode, UserProfile } from '@/types/auth';
import type { DriverSection } from '@/types/driver';
import { formatShortDate, isDriverSection, resolveDriverVerificationDisplay } from '../constants';
import {
  useDriverNotifications,
  useDriverOverview,
  useMarkDriverNotificationRead,
  useSetDriverAvailability,
  useSetLocationSharing,
} from '../api/hooks';
import { DriverEarnings } from './driver-earnings';
import { DriverJobs } from './driver-jobs';
import { DriverOverview } from './driver-overview';
import { DriverProfileView } from './driver-profile';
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

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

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
  const [notifOpen, setNotifOpen] = useState(false);
  const notificationsQuery = useDriverNotifications(notifOpen);
  const notifications = notificationsQuery.data?.notifications ?? [];
  const availabilityMutation = useSetDriverAvailability();
  const sharingMutation = useSetLocationSharing();
  const markReadMutation = useMarkDriverNotificationRead();
  const dutyBusy = availabilityMutation.isPending;
  const sharingBusy = sharingMutation.isPending;
  const [statusTarget, setStatusTarget] = useState<{
    deliveryId: string;
    shipmentCode: string;
    status: string;
    cargoQty?: number;
  } | null>(null);

  const switcherRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const refetchOverview = overviewQuery.refetch;
  const triggerRefresh = useCallback(() => {
    setRefreshKey((n) => n + 1);
    void refetchOverview();
  }, [refetchOverview]);

  const navigateSection = useCallback((next: DriverSection) => {
    setSection(next);
    setMenuOpen(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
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
  }, []);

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
    if (!roleMenuOpen && !notifOpen) return;
    const handlePointer = (event: PointerEvent) => {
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
    document.addEventListener('pointerdown', handlePointer);
    return () => document.removeEventListener('pointerdown', handlePointer);
  }, [roleMenuOpen, notifOpen]);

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

  async function handleToggleNotifications() {
    const nextOpen = !notifOpen;
    setNotifOpen(nextOpen);
  }

  async function handleMarkRead(id: string) {
    try {
      await markReadMutation.mutateAsync(id);
    } catch (problem) {
      setBannerError(getErrorMessage(problem, 'Unable to mark the notification as read.'));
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
          <div className="drv-user-row">
            <span className="drv-avatar" aria-hidden="true">
              {initialsOf(displayName)}
            </span>
            <div className="drv-user-meta">
              <strong>{displayName}</strong>
              <small>{displayMobile}</small>
            </div>
          </div>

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

        <p className="drv-nav-heading" aria-hidden="true">
          Account
        </p>
        <nav className="drv-nav" aria-label="Driver account navigation">
          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'profile' && 'active')}
            aria-current={section === 'profile' ? 'page' : undefined}
            onClick={() => navigateSection('profile')}
          >
            <UserRound aria-hidden="true" />
            <span>Profile &amp; License</span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'settings' && 'active')}
            aria-current={section === 'settings' ? 'page' : undefined}
            onClick={() => navigateSection('settings')}
          >
            <Settings aria-hidden="true" />
            <span>Settings</span>
          </button>

          <button type="button" className="drv-nav-btn" onClick={() => void onLogout()}>
            <LogOut aria-hidden="true" />
            <span>Log Out</span>
          </button>
        </nav>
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

        <div className="drv-notif-wrap" ref={notifRef}>
          <button
            type="button"
            className="drv-notif-btn"
            aria-label="Notifications"
            aria-expanded={notifOpen}
            onClick={() => void handleToggleNotifications()}
          >
            <Bell size={17} aria-hidden="true" />
            {overview && overview.unreadNotifications > 0 ? (
              <span className="drv-notif-badge">{overview.unreadNotifications}</span>
            ) : null}
          </button>

          {notifOpen ? (
            <div className="drv-notif-popover" role="region" aria-label="Driver notifications">
              <strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
                Notifications
              </strong>
              {notificationsQuery.error ? (
                <p className="drv-alert error" role="alert">
                  {getErrorMessage(
                    notificationsQuery.error,
                    'Unable to load driver notifications.',
                  )}
                </p>
              ) : notificationsQuery.isPending ? (
                <p className="drv-empty" role="status">
                  Loading notifications…
                </p>
              ) : notifications.length === 0 ? (
                <p style={{ margin: 0, fontSize: 12.5, color: '#5f6f62' }}>
                  No notifications right now.
                </p>
              ) : (
                <div style={{ display: 'grid', gap: 6 }}>
                  {notifications.map((item) => (
                    <div
                      key={item.id}
                      className={clsx('drv-notif-item', !item.readStatus && 'unread')}
                    >
                      <span style={{ fontSize: 12.5 }}>{item.message}</span>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: 11,
                          color: '#5f6f62',
                        }}
                      >
                        <span>{formatShortDate(item.sentAt)}</span>
                        {!item.readStatus ? (
                          <button
                            type="button"
                            className="drv-btn-link"
                            style={{ fontSize: 11 }}
                            onClick={() => void handleMarkRead(item.id)}
                          >
                            Mark read
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="drv-topbar-user">
          <span className="drv-avatar drv-avatar-sm" aria-hidden="true">
            {initialsOf(displayName)}
          </span>
          <div className="drv-topbar-user-text">
            <span>{displayName}</span>
            <small>{displayMobile}</small>
          </div>
        </div>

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
            <DriverProfileView
              regionLabel={regionLabel}
              refreshKey={refreshKey}
              onUpdated={triggerRefresh}
            />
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
