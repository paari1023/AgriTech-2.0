'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  CreditCard,
  FileText,
  Home,
  LogOut,
  Menu,
  Settings,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { BrandLogo } from '@/components/brand-logo';
import { EnsureQueryProvider } from '@/lib/query-client';
import { getErrorMessage } from '@/lib/format';
import { scopedModulesForRole } from '@/features/dashboard/constants';
import { roleLabels } from '@/features/identity/constants';
import type { RoleCode, UserProfile } from '@/types/auth';
import type { OwnerSection } from '@/types/vehicle-owner';
import { formatShortDate } from '../constants';
import {
  useMarkOwnerNotificationRead,
  useOwnerNotifications,
  useSetActAsDriver,
  useVehicleOwnerOverview,
} from '../api/hooks';
import { OwnerOverview } from './owner-overview';
import { OwnerProfileView } from './owner-profile';
import { OwnerRentals } from './owner-rentals';
import { OwnerTransactions } from './owner-transactions';
import { OwnerVehicles } from './owner-vehicles';

type VehicleOwnerWorkspaceProps = {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: RoleCode;
  onSwitchRole: (role: RoleCode) => void;
  onRefreshUser?: () => Promise<void>;
  onLogout: () => Promise<void>;
};

const OWNER_SECTIONS: readonly OwnerSection[] = [
  'overview',
  'vehicles',
  'rentals',
  'transactions',
  'profile',
  'settings',
] as const;

function isOwnerSection(value: string | null | undefined): value is OwnerSection {
  return Boolean(value && OWNER_SECTIONS.includes(value as OwnerSection));
}

function readInitialOwnerSection(): OwnerSection {
  if (typeof window === 'undefined') return 'overview';
  const param = new URLSearchParams(window.location.search).get('view');
  return isOwnerSection(param) ? param : 'overview';
}

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function VehicleOwnerWorkspace({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onRefreshUser,
  onLogout,
}: VehicleOwnerWorkspaceProps) {
  return (
    <EnsureQueryProvider>
      <VehicleOwnerWorkspaceContent
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={onSwitchRole}
        onRefreshUser={onRefreshUser}
        onLogout={onLogout}
      />
    </EnsureQueryProvider>
  );
}

function VehicleOwnerWorkspaceContent({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onRefreshUser,
  onLogout,
}: VehicleOwnerWorkspaceProps) {
  const [section, setSection] = useState<OwnerSection>(readInitialOwnerSection);
  const [rentalsTab, setRentalsTab] = useState<'all' | 'pending' | 'active'>('all');
  const overviewQuery = useVehicleOwnerOverview();
  const overview = overviewQuery.data ?? null;
  const loading = overviewQuery.isPending;
  const [bannerError, setBannerError] = useState('');
  const [driverAccessSource, setDriverAccessSource] = useState<
    'sidebar' | 'overview' | 'settings' | null
  >(null);
  const [driverAccessError, setDriverAccessError] = useState('');
  const [driverAccessErrorCode, setDriverAccessErrorCode] = useState('');
  const [driverAccessInfo, setDriverAccessInfo] = useState('');
  const [confirmDisableSidebar, setConfirmDisableSidebar] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [menuOpen, setMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notificationsQuery = useOwnerNotifications(notifOpen);
  const notifications = notificationsQuery.data?.notifications ?? [];
  const setActAsDriverMutation = useSetActAsDriver();
  const markReadMutation = useMarkOwnerNotificationRead();
  const driverModeBusy = setActAsDriverMutation.isPending;

  const switcherRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const refetchOverview = overviewQuery.refetch;
  const triggerRefresh = useCallback(() => {
    setRefreshKey((n) => n + 1);
    void refetchOverview();
  }, [refetchOverview]);

  const navigateSection = useCallback(
    (next: OwnerSection, options?: { rentalsTab?: 'all' | 'pending' | 'active' }) => {
      if (options?.rentalsTab) {
        setRentalsTab(options.rentalsTab);
      }
      setSection(next);
      setMenuOpen(false);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (next === 'overview') {
          url.searchParams.delete('view');
        } else {
          url.searchParams.set('view', next);
        }
        window.history.pushState({ ownerSection: next }, '', url.pathname + url.search);
      }
    },
    [],
  );

  const openMobileMenu = useCallback(() => {
    setMenuOpen(true);
    if (typeof window !== 'undefined') {
      window.history.pushState({ ownerOverlay: 'menu' }, '', window.location.href);
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      if (menuOpen) {
        setMenuOpen(false);
        return;
      }
      setSection(readInitialOwnerSection());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [menuOpen]);

  useEffect(() => {
    const titles: Record<OwnerSection, string> = {
      overview: 'Overview',
      vehicles: 'My Vehicles',
      rentals: 'Rentals',
      transactions: 'Transactions',
      profile: 'Profile & Verification',
      settings: 'Settings',
    };
    document.title = `${titles[section]} — AgriTech Vehicle Owner Workspace`;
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

  async function handleToggleActAsDriver(source: 'sidebar' | 'overview' | 'settings') {
    if (!overview) return;
    setDriverAccessSource(source);
    setDriverAccessError('');
    setDriverAccessErrorCode('');
    setDriverAccessInfo('');
    setConfirmDisableSidebar(false);
    try {
      const next = !overview.owner.alsoActAsDriver;
      const res = await setActAsDriverMutation.mutateAsync(next);
      if (onRefreshUser) {
        await onRefreshUser();
      }
      setDriverAccessInfo(
        res.alsoActAsDriver
          ? 'Driver Access enabled. You can now open the Driver workspace to complete your profile and verification.'
          : 'Driver Access disabled. Your driver profile and history are preserved.',
      );
      triggerRefresh();
    } catch (problem) {
      const code =
        problem &&
        typeof problem === 'object' &&
        'code' in problem &&
        typeof problem.code === 'string'
          ? problem.code
          : '';
      setDriverAccessErrorCode(code);
      setDriverAccessError(getErrorMessage(problem, 'Unable to update Driver Access setting.'));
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

  const displayName = overview?.owner.name || user.name;
  const displayMobile = overview?.owner.mobile || user.mobile;
  const isVerifiedOwner = overview?.owner.verificationStatus === 'verified';
  const regionLabel = [overview?.owner.city, overview?.owner.district].filter(Boolean).join(', ');
  const displayedError =
    bannerError ||
    (overviewQuery.error
      ? getErrorMessage(overviewQuery.error, 'Unable to load vehicle owner workspace data.')
      : '');

  return (
    <div className="driver-app">
      <div
        className={clsx('drv-scrim', menuOpen && 'open')}
        aria-hidden="true"
        onClick={() => setMenuOpen(false)}
      />

      {/* Left Sidebar */}
      <aside className={clsx('drv-sidebar', menuOpen && 'open')} id="vehicle-owner-sidebar">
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
            <span className="drv-switcher-label" id="owner-switcher-caption">
              Switch workspace
            </span>
            <button
              type="button"
              className="drv-switcher-btn"
              aria-label="Switch workspace"
              aria-haspopup="listbox"
              aria-expanded={roleMenuOpen}
              aria-controls="owner-workspace-options"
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
                id="owner-workspace-options"
                role="listbox"
                aria-labelledby="owner-switcher-caption"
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

          <div className={clsx('drv-license-chip', isVerifiedOwner ? 'verified' : 'pending')}>
            {isVerifiedOwner ? <Check size={13} aria-hidden="true" /> : null}
            <span>{isVerifiedOwner ? 'Verified Owner' : 'Verification Pending'}</span>
          </div>

          <div className="drv-sidebar-toggle-row">
            <span>Driver Access</span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(overview?.owner.alsoActAsDriver)}
              aria-label="Driver Access"
              disabled={driverModeBusy || !overview}
              className={clsx('drv-switch', overview?.owner.alsoActAsDriver && 'on')}
              onClick={() => {
                if (overview?.owner.alsoActAsDriver) {
                  setConfirmDisableSidebar(true);
                } else {
                  void handleToggleActAsDriver('sidebar');
                }
              }}
            >
              <span className="drv-switch-knob" />
            </button>
          </div>
          {confirmDisableSidebar ? (
            <div
              style={{ marginTop: 8, fontSize: 11.5, color: '#9c5b10', display: 'grid', gap: 6 }}
            >
              <span>Disable Driver Access? Your profile and history will be kept.</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="drv-btn-primary"
                  style={{ padding: '4px 8px', fontSize: 11, minHeight: 32 }}
                  disabled={driverModeBusy}
                  onClick={() => void handleToggleActAsDriver('sidebar')}
                >
                  Confirm
                </button>
                <button
                  type="button"
                  className="drv-btn-outline"
                  style={{ padding: '4px 8px', fontSize: 11, minHeight: 32 }}
                  disabled={driverModeBusy}
                  onClick={() => setConfirmDisableSidebar(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
          {driverAccessSource === 'sidebar' && driverAccessInfo ? (
            <div
              className="drv-alert success"
              role="status"
              style={{ marginTop: 8, fontSize: 11.5 }}
            >
              <span>{driverAccessInfo}</span>
            </div>
          ) : null}
          {driverAccessSource === 'sidebar' && driverAccessError ? (
            <div className="drv-alert error" role="alert" style={{ marginTop: 8, fontSize: 11.5 }}>
              <span>{driverAccessError}</span>
              {driverAccessErrorCode === 'ACTIVE_DELIVERY_IN_PROGRESS' ? (
                <button
                  type="button"
                  className="drv-btn-link"
                  onClick={() => onSwitchRole('driver')}
                >
                  View Active Delivery
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <p className="drv-nav-heading" aria-hidden="true">
          Workspace
        </p>
        <nav className="drv-nav" aria-label="Vehicle owner workspace navigation">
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
            className={clsx('drv-nav-btn', section === 'vehicles' && 'active')}
            aria-current={section === 'vehicles' ? 'page' : undefined}
            onClick={() => navigateSection('vehicles')}
          >
            <Truck aria-hidden="true" />
            <span>My Vehicles</span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'rentals' && 'active')}
            aria-current={section === 'rentals' ? 'page' : undefined}
            onClick={() => navigateSection('rentals')}
          >
            <FileText aria-hidden="true" />
            <span>Rentals</span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'transactions' && 'active')}
            aria-current={section === 'transactions' ? 'page' : undefined}
            onClick={() => navigateSection('transactions')}
          >
            <CreditCard aria-hidden="true" />
            <span>Transactions</span>
          </button>
        </nav>

        <p className="drv-nav-heading" aria-hidden="true">
          Account
        </p>
        <nav className="drv-nav" aria-label="Vehicle owner account navigation">
          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'profile' && 'active')}
            aria-current={section === 'profile' ? 'page' : undefined}
            onClick={() => navigateSection('profile')}
          >
            <UserCheck aria-hidden="true" />
            <span>Profile &amp; Verification</span>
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

      {/* Top Header */}
      <header className="drv-topbar">
        <button
          type="button"
          className="drv-menu-btn"
          aria-label="Open navigation"
          aria-expanded={menuOpen}
          aria-controls="vehicle-owner-sidebar"
          onClick={() => (menuOpen ? setMenuOpen(false) : openMobileMenu())}
        >
          <Menu size={18} aria-hidden="true" />
        </button>

        <div className="drv-topbar-left">
          <span className="drv-workspace-label">
            <span className="drv-dot" aria-hidden="true" />
            Vehicle Owner Workspace
          </span>
          {overview && overview.pendingVehicles > 0 ? (
            <span className="drv-duty-pill">
              {overview.pendingVehicles === 1
                ? '1 vehicle needs documents'
                : `${overview.pendingVehicles} vehicles need documents`}
            </span>
          ) : overview && overview.availableVehicles > 0 ? (
            <span className="drv-duty-pill on">
              {overview.availableVehicles === 1
                ? '1 vehicle available'
                : `${overview.availableVehicles} vehicles available`}
            </span>
          ) : null}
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
            <div className="drv-notif-popover" role="region" aria-label="Owner notifications">
              <strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
                Notifications
              </strong>
              {notificationsQuery.error ? (
                <p className="drv-alert error" role="alert">
                  {getErrorMessage(notificationsQuery.error, 'Unable to load owner notifications.')}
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

      {/* Main Content */}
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
            <OwnerOverview
              overview={overview}
              fallbackName={user.name}
              loading={loading}
              isRefreshing={overviewQuery.isFetching}
              onRefresh={triggerRefresh}
              driverModeBusy={driverModeBusy}
              driverModeError={driverAccessSource === 'overview' ? driverAccessError : ''}
              driverModeErrorCode={driverAccessSource === 'overview' ? driverAccessErrorCode : ''}
              driverModeInfo={driverAccessSource === 'overview' ? driverAccessInfo : ''}
              onToggleDriverMode={() => void handleToggleActAsDriver('overview')}
              onSwitchToDriver={() => onSwitchRole('driver')}
              onNavigate={navigateSection}
            />
          ) : null}

          {section === 'vehicles' ? (
            <OwnerVehicles
              refreshKey={refreshKey}
              onChanged={triggerRefresh}
              onNavigate={navigateSection}
            />
          ) : null}

          {section === 'rentals' ? (
            <OwnerRentals
              key={rentalsTab}
              regionLabel={regionLabel}
              refreshKey={refreshKey}
              initialTab={rentalsTab}
              onChanged={triggerRefresh}
            />
          ) : null}

          {section === 'transactions' ? (
            <OwnerTransactions regionLabel={regionLabel} refreshKey={refreshKey} />
          ) : null}

          {section === 'profile' ? (
            <OwnerProfileView
              mode="profile"
              regionLabel={regionLabel}
              refreshKey={refreshKey}
              driverModeBusy={driverModeBusy}
              onToggleDriverMode={() => void handleToggleActAsDriver('settings')}
              onSwitchToDriver={() => onSwitchRole('driver')}
              onUpdated={triggerRefresh}
            />
          ) : null}

          {section === 'settings' ? (
            <OwnerProfileView
              mode="settings"
              regionLabel={regionLabel}
              refreshKey={refreshKey}
              driverModeBusy={driverModeBusy}
              driverModeError={driverAccessSource === 'settings' ? driverAccessError : ''}
              driverModeErrorCode={driverAccessSource === 'settings' ? driverAccessErrorCode : ''}
              driverModeInfo={driverAccessSource === 'settings' ? driverAccessInfo : ''}
              onToggleDriverMode={() => void handleToggleActAsDriver('settings')}
              onSwitchToDriver={() => onSwitchRole('driver')}
              onUpdated={triggerRefresh}
            />
          ) : null}

          <footer className="drv-footer-bar">AgriTech · Growing better, together.</footer>
        </main>
      </div>
    </div>
  );
}
