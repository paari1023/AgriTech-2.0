'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Check,
  ChevronDown,
  Gauge,
  LogOut,
  Menu,
  ReceiptText,
  Warehouse,
  X,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { BrandLogo } from '@/components/brand-logo';
import { Alert, Button } from '@/components/ui';
import { AccountNavSection } from '@/features/dashboard/components/account-nav-section';
import { TopbarProfileShortcut } from '@/features/dashboard/components/topbar-profile-shortcut';
import { scopedModulesForRole } from '@/features/dashboard/constants';
import { IdentityWorkspacePlaceholder } from '@/features/identity/components/workspace-placeholder';
import { roleLabels } from '@/features/identity/constants';
import { useUnreadNotificationCount } from '@/features/notifications/api/hooks';
import { NotificationBell } from '@/features/notifications/components';
import {
  resolveNotificationsHref,
  resolveProfileHref,
  resolveSettingsHref,
} from '@/features/notifications/types';
import { DashboardSessionProvider } from '@/lib/dashboard-session';
import { getErrorMessage, initialsOf } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { RoleCode, UserProfile } from '@/types/auth';
import type { WarehouseSection } from '@/types/warehouse';
import { isWarehouseSection } from '../constants';
import { useWarehouseSettings } from '../api/hooks';
import { warehouseKeys } from '../api/queries';
import { WarehouseCapacityView } from './warehouse-capacity-view';
import { WarehouseInventoryReportsView } from './warehouse-inventory-reports-view';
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

function WarehouseWorkspaceContent({
  user,
  roles,
  activeRole,
  onSwitchRole,
  onLogout,
}: WarehouseWorkspaceProps) {
  const [section, setSection] = useState<WarehouseSection>(readInitialWarehouseSection);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string | undefined>(undefined);

  const [menuOpen, setMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);

  const switcherRef = useRef<HTMLDivElement>(null);

  const queryClient = useQueryClient();
  const settingsQuery = useWarehouseSettings(selectedWarehouseId);
  const unreadQuery = useUnreadNotificationCount();
  const unreadCount = unreadQuery.data?.unreadCount ?? 0;

  const overview = settingsQuery.data ?? null;
  const activeWarehouseId = selectedWarehouseId ?? overview?.warehouse?.id;
  const loading = settingsQuery.isLoading;
  const bannerError = settingsQuery.error
    ? getErrorMessage(settingsQuery.error, 'Unable to load warehouse workspace data.')
    : '';

  const invalidateSettings = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
  }, [queryClient]);

  const navigateSection = useCallback(
    (next: WarehouseSection) => {
      setSection(next);
      setMenuOpen(false);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('workspace', activeRole);
        if (next === 'profile') {
          url.pathname = '/dashboard/logistics';
          url.searchParams.set('view', 'profile');
        } else {
          url.pathname = '/dashboard/inventory';
          if (next === 'settings') {
            url.searchParams.delete('view');
          } else {
            url.searchParams.set('view', next);
          }
        }
        window.history.pushState({ warehouseSection: next }, '', url.pathname + url.search);
      }
    },
    [activeRole],
  );

  useEffect(() => {
    const handlePopState = () => {
      setSection(readInitialWarehouseSection());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const titles: Record<WarehouseSection, string> = {
      settings: 'Warehouse Settings',
      receiving: 'Incoming Stock',
      capacity: 'Capacity',
      reports: 'Inventory & Reports',
      transactions: 'Transaction History',
      profile: 'Profile',
    };
    document.title = `${titles[section]} — AgriTech Warehouse Operator`;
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

  const displayName = overview?.operator.name || user.name;
  const displayMobile = overview?.operator.mobile || user.mobile;
  const hasWarehouse = Boolean(overview?.warehouse);
  const hasDocuments = (overview?.operator.documents?.length ?? 0) > 0;
  const isVerifiedOperator = overview?.warehouse?.verificationStatus === 'verified';
  const sidebarVerificationLabel = isVerifiedOperator
    ? 'Verified Operator'
    : hasDocuments
      ? 'Verification Pending'
      : 'Upload Documents';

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
              <small>Warehouse operator</small>
            </div>
          </Link>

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

          {hasWarehouse ? (
            <div className={clsx('drv-license-chip', isVerifiedOperator ? 'verified' : 'pending')}>
              {isVerifiedOperator ? <Check size={13} aria-hidden="true" /> : null}
              <span>{sidebarVerificationLabel}</span>
            </div>
          ) : null}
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
            <span>Incoming Stock</span>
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

        <AccountNavSection
          variant="driver"
          profileHref={resolveProfileHref(activeRole)}
          notificationsHref={resolveNotificationsHref(activeRole)}
          settingsHref={resolveSettingsHref(activeRole)}
          isProfileActive={section === 'profile'}
          isSettingsActive={false}
          unreadCount={unreadCount}
          onProfileClick={() => navigateSection('profile')}
          onLogout={onLogout}
        />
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
              loading={loading}
              selectedWarehouseId={activeWarehouseId}
              onSelectWarehouse={setSelectedWarehouseId}
              onSaved={invalidateSettings}
              onNavigate={navigateSection}
            />
          ) : null}

          {section === 'receiving' ? (
            <WarehouseReceivingView
              operatorName={displayName}
              warehouseId={activeWarehouseId}
              onChanged={invalidateSettings}
            />
          ) : null}

          {section === 'capacity' ? (
            <WarehouseCapacityView warehouseId={activeWarehouseId} />
          ) : null}

          {section === 'reports' ? (
            <WarehouseInventoryReportsView warehouseId={activeWarehouseId} />
          ) : null}

          {section === 'transactions' ? (
            <WarehouseTransactionsView warehouseId={activeWarehouseId} />
          ) : null}

          {section === 'profile' ? (
            <DashboardSessionProvider value={{ user, activeRole, roles, onSwitchRole }}>
              <IdentityWorkspacePlaceholder onUpdated={invalidateSettings} />
            </DashboardSessionProvider>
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
