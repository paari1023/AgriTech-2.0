'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  Gauge,
  LogOut,
  Menu,
  ReceiptText,
  UserCheck,
  Warehouse,
  X,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { BrandLogo } from '@/components/brand-logo';
import { Alert, Button } from '@/components/ui';
import { scopedModulesForRole } from '@/features/dashboard/constants';
import { roleLabels } from '@/features/identity/constants';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode, UserProfile } from '@/types/auth';
import type { WarehouseSection } from '@/types/warehouse';
import { formatFullDate, isWarehouseSection } from '../constants';
import {
  useMarkNotificationRead,
  useWarehouseNotifications,
  useWarehouseSettings,
} from '../api/hooks';
import { warehouseKeys } from '../api/queries';
import { WarehouseCapacityView } from './warehouse-capacity-view';
import { WarehouseInventoryReportsView } from './warehouse-inventory-reports-view';
import { WarehouseProfileView } from './warehouse-profile-view';
import { WarehouseReceivingView } from './warehouse-receiving-view';
import { WarehouseSettingsView } from './warehouse-settings-view';
import { WarehouseTransactionsView } from './warehouse-transactions-view';

type WarehouseWorkspaceProps = {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: RoleCode;
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void>;
};

function readInitialWarehouseSection(): WarehouseSection {
  if (typeof window === 'undefined') return 'settings';
  const param = new URLSearchParams(window.location.search).get('view');
  return isWarehouseSection(param) ? param : 'settings';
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

function WarehouseWorkspaceContent({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onLogout,
}: WarehouseWorkspaceProps) {
  const [section, setSection] = useState<WarehouseSection>(readInitialWarehouseSection);

  const [menuOpen, setMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const switcherRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const queryClient = useQueryClient();
  const settingsQuery = useWarehouseSettings();
  const notificationsQuery = useWarehouseNotifications({ enabled: notifOpen });
  const markReadMutation = useMarkNotificationRead();

  const overview = settingsQuery.data ?? null;
  const loading = settingsQuery.isLoading;
  const notifications = notificationsQuery.data?.notifications ?? [];
  const bannerError = settingsQuery.error
    ? getErrorMessage(settingsQuery.error, 'Unable to load warehouse workspace data.')
    : '';

  const invalidateSettings = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
  }, [queryClient]);

  const navigateSection = useCallback((next: WarehouseSection) => {
    setSection(next);
    setMenuOpen(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (next === 'settings') {
        url.searchParams.delete('view');
      } else {
        url.searchParams.set('view', next);
      }
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  }, []);

  useEffect(() => {
    const titles: Record<WarehouseSection, string> = {
      settings: 'Warehouse Settings',
      receiving: 'Receiving & Stock Movements',
      capacity: 'Capacity',
      reports: 'Inventory & Reports',
      transactions: 'Transaction History',
      profile: 'Profile & Verification',
    };
    document.title = `${titles[section]} — AgriTech Warehouse Operator`;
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

  function handleToggleNotifications() {
    setNotifOpen((open) => !open);
  }

  function handleMarkRead(id: string) {
    markReadMutation.mutate(id);
  }

  const displayName = overview?.operator.name || user.name;
  const displayMobile = overview?.operator.mobile || user.mobile;
  const isVerifiedOperator = overview?.warehouse?.verificationStatus === 'verified';
  const regionLabel = [overview?.operator.city, overview?.operator.district]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="driver-app">
      <div
        className={clsx('drv-scrim', menuOpen && 'open')}
        aria-hidden="true"
        onClick={() => setMenuOpen(false)}
      />

      {/* Left Sidebar */}
      <aside className={clsx('drv-sidebar', menuOpen && 'open')} id="warehouse-sidebar">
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
              <small>Warehouse operator</small>
            </div>
          </div>

          {roles.length > 1 ? (
            <div className="drv-switcher" ref={switcherRef}>
              <span className="drv-switcher-label" id="warehouse-switcher-caption">
                Switch workspace
              </span>
              <button
                type="button"
                className="drv-switcher-btn"
                aria-label="Switch workspace"
                aria-haspopup="listbox"
                aria-expanded={roleMenuOpen}
                aria-controls="warehouse-workspace-options"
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
                  id="warehouse-workspace-options"
                  role="listbox"
                  aria-labelledby="warehouse-switcher-caption"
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
          ) : null}

          <div className={clsx('drv-license-chip', isVerifiedOperator ? 'verified' : 'pending')}>
            {isVerifiedOperator ? <Check size={13} aria-hidden="true" /> : null}
            <span>{isVerifiedOperator ? 'Verified Operator' : 'Verification Pending'}</span>
          </div>
        </div>

        <p className="drv-nav-heading" aria-hidden="true">
          Workspace
        </p>
        <nav className="drv-nav" aria-label="Warehouse operator workspace navigation">
          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'settings' && 'active')}
            aria-current={section === 'settings' ? 'page' : undefined}
            onClick={() => navigateSection('settings')}
          >
            <Warehouse aria-hidden="true" />
            <span>Warehouse Settings</span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'receiving' && 'active')}
            aria-current={section === 'receiving' ? 'page' : undefined}
            onClick={() => navigateSection('receiving')}
          >
            <ArrowLeftRight aria-hidden="true" />
            <span>Receiving &amp; Stock Movements</span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'capacity' && 'active')}
            aria-current={section === 'capacity' ? 'page' : undefined}
            onClick={() => navigateSection('capacity')}
          >
            <Gauge aria-hidden="true" />
            <span>Capacity</span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'reports' && 'active')}
            aria-current={section === 'reports' ? 'page' : undefined}
            onClick={() => navigateSection('reports')}
          >
            <BarChart3 aria-hidden="true" />
            <span>Inventory &amp; Reports</span>
          </button>

          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'transactions' && 'active')}
            aria-current={section === 'transactions' ? 'page' : undefined}
            onClick={() => navigateSection('transactions')}
          >
            <ReceiptText aria-hidden="true" />
            <span>Transaction History</span>
          </button>
        </nav>

        <p className="drv-nav-heading" aria-hidden="true">
          Account
        </p>
        <nav className="drv-nav" aria-label="Warehouse operator account navigation">
          <button
            type="button"
            className={clsx('drv-nav-btn', section === 'profile' && 'active')}
            aria-current={section === 'profile' ? 'page' : undefined}
            onClick={() => navigateSection('profile')}
          >
            <UserCheck aria-hidden="true" />
            <span>Profile &amp; Verification</span>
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
          aria-controls="warehouse-sidebar"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Menu size={18} aria-hidden="true" />
        </button>

        <div className="drv-topbar-left">
          <span className="drv-workspace-label">
            <span className="drv-dot" aria-hidden="true" />
            Warehouse Operator Workspace
          </span>
          <span className="drv-duty-pill on">Active · On Duty</span>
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
            <div className="drv-notif-popover" role="region" aria-label="Warehouse notifications">
              <strong style={{ display: 'block', fontSize: 13, marginBottom: 8 }}>
                Notifications
              </strong>
              {notifications.length === 0 ? (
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
                        <span>{formatFullDate(item.sentAt)}</span>
                        {!item.readStatus ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            style={{ fontSize: 11 }}
                            onClick={() => handleMarkRead(item.id)}
                          >
                            Mark read
                          </Button>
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
          {bannerError ? (
            <Alert variant="error">
              <span>{bannerError}</span>
              <Button variant="ghost" size="sm" onClick={() => void settingsQuery.refetch()}>
                Retry
              </Button>
            </Alert>
          ) : null}

          {section === 'settings' ? (
            <WarehouseSettingsView
              overview={overview}
              regionLabel={regionLabel}
              loading={loading}
              onSaved={invalidateSettings}
              onNavigate={navigateSection}
            />
          ) : null}

          {section === 'receiving' ? (
            <WarehouseReceivingView
              operatorName={displayName}
              regionLabel={regionLabel}
              onChanged={invalidateSettings}
            />
          ) : null}

          {section === 'capacity' ? <WarehouseCapacityView regionLabel={regionLabel} /> : null}

          {section === 'reports' ? (
            <WarehouseInventoryReportsView regionLabel={regionLabel} />
          ) : null}

          {section === 'transactions' ? (
            <WarehouseTransactionsView regionLabel={regionLabel} />
          ) : null}

          {section === 'profile' ? (
            <WarehouseProfileView regionLabel={regionLabel} onUpdated={invalidateSettings} />
          ) : null}

          <footer className="drv-footer-bar">AgriTech · Growing better, together.</footer>
        </main>
      </div>
    </div>
  );
}

export function WarehouseWorkspace(props: WarehouseWorkspaceProps) {
  return (
    <EnsureQueryProvider>
      <WarehouseWorkspaceContent {...props} />
    </EnsureQueryProvider>
  );
}
