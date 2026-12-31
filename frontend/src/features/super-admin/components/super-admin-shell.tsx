'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  Building2,
  FileSearch,
  KeyRound,
  Layers,
  LayoutDashboard,
  Menu,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import { AccountNavSection } from '@/features/dashboard/components/account-nav-section';
import { ApiError } from '@/lib/api';
import { useCurrentUser, useLogout } from '@/features/identity/api/hooks';
import { useUnreadNotificationCount } from '@/features/notifications/api/hooks';
import { NotificationBell } from '@/features/notifications/components';
import {
  resolveNotificationsHref,
  resolveProfileHref,
  resolveSettingsHref,
} from '@/features/notifications/types';
import { getErrorMessage } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import type { UserProfile } from '@/types/auth';
import { SUPER_ADMIN_NAV_ITEMS, type SuperAdminNavItem } from '../constants';

const SuperAdminUserContext = createContext<UserProfile | null>(null);

export function useSuperAdminUser() {
  return useContext(SuperAdminUserContext);
}

function NavIcon({ name }: { name: SuperAdminNavItem['icon'] }) {
  switch (name) {
    case 'overview':
      return <LayoutDashboard aria-hidden="true" />;
    case 'administrators':
      return <Users aria-hidden="true" />;
    case 'sectors':
      return <Layers aria-hidden="true" />;
    case 'units':
      return <Building2 aria-hidden="true" />;
    case 'roles':
      return <KeyRound aria-hidden="true" />;
    case 'audit-logs':
      return <FileSearch aria-hidden="true" />;
  }
}

function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'SA'
  );
}

export function SuperAdminShell({ children }: { children: ReactNode }) {
  return (
    <EnsureQueryProvider>
      <SuperAdminShellContent>{children}</SuperAdminShellContent>
    </EnsureQueryProvider>
  );
}

function SuperAdminShellContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const currentUserQuery = useCurrentUser();
  const logoutMutation = useLogout();
  const user = currentUserQuery.data?.user ?? null;
  const unreadQuery = useUnreadNotificationCount({ enabled: Boolean(user) });
  const unreadCount = unreadQuery.data?.unreadCount ?? 0;
  const loadError =
    currentUserQuery.error &&
    !(currentUserQuery.error instanceof ApiError && currentUserQuery.error.status === 401)
      ? getErrorMessage(
          currentUserQuery.error,
          'Unable to verify Super Admin authority with the backend.',
        )
      : null;
  const [menuOpen, setMenuOpen] = useState(false);

  const currentNav =
    SUPER_ADMIN_NAV_ITEMS.find((item) => pathname.startsWith(item.href)) ??
    SUPER_ADMIN_NAV_ITEMS[0]!;

  useEffect(() => {
    if (user && !user.roles.includes('super_admin')) {
      window.location.replace('/dashboard?denied=super-admin');
      return;
    }
    if (currentUserQuery.error instanceof ApiError && currentUserQuery.error.status === 401) {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.replace(`/super-admin/login?next=${next}`);
    }
  }, [currentUserQuery.error, user]);

  async function handleSignOut() {
    try {
      await logoutMutation.mutateAsync();
    } finally {
      window.location.replace('/super-admin/login');
    }
  }

  if (loadError) {
    return (
      <div className="sa-app" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
        <div className="sa-panel" style={{ width: 'min(480px, 100%)' }}>
          <div className="sa-panel-body">
            <BrandLogo />
            <h2 style={{ marginTop: 18 }}>Super Admin portal unavailable</h2>
            <div className="sa-alert sa-alert-error" role="alert" style={{ marginTop: 14 }}>
              {loadError}
            </div>
            <Link href="/super-admin/login" className="sa-btn sa-btn-primary">
              Return to Super Admin Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (currentUserQuery.isPending || !user) {
    return (
      <div className="sa-app" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
        <div className="sa-panel" style={{ width: 'min(420px, 100%)' }}>
          <div className="sa-panel-body">
            <BrandLogo />
            <p className="sa-help" role="status" style={{ marginTop: 16 }}>
              Verifying Super Admin session and platform authority…
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <SuperAdminUserContext.Provider value={user}>
      <div className="sa-app">
        <div
          className={clsx('sa-scrim', menuOpen && 'open')}
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />

        <aside
          className={clsx('sa-sidebar', menuOpen && 'open')}
          aria-label="Super Admin navigation"
        >
          <div className="sa-sidebar-head">
            <Link
              href="/super-admin/dashboard"
              className="sa-brand"
              aria-label="AgriTech Super Admin"
            >
              <BrandLogo />
              <span className="sa-brand-tag">Super Admin Control</span>
            </Link>
            <button
              type="button"
              className="sa-sidebar-close"
              aria-label="Close navigation"
              onClick={() => setMenuOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          <div className="sa-nav-wrap">
            <p className="sa-nav-group-label">Platform Governance</p>
            <nav className="sa-nav">
              {SUPER_ADMIN_NAV_ITEMS.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={clsx('sa-nav-link', active && 'active')}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    <NavIcon name={item.icon} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <AccountNavSection
              variant="super-admin"
              profileHref={resolveProfileHref('super_admin')}
              notificationsHref={resolveNotificationsHref('super_admin')}
              settingsHref={resolveSettingsHref('super_admin')}
              isProfileActive={false}
              isSettingsActive={false}
              unreadCount={unreadCount}
              onNavigate={() => setMenuOpen(false)}
              onLogout={handleSignOut}
            />
          </div>
        </aside>

        <header className="sa-header">
          <div className="sa-header-left">
            <button
              type="button"
              className="sa-menu-btn"
              aria-label="Open navigation"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Menu size={18} />
            </button>
            <div>
              <div className="sa-breadcrumbs" aria-label="Breadcrumb">
                <span>Super Admin</span>
                <span>/</span>
                <strong>{currentNav.label}</strong>
              </div>
            </div>
          </div>

          <div className="sa-header-right">
            <NotificationBell activeRole="super_admin" />
            <span className="sa-role-badge">
              <Shield size={12} aria-hidden="true" />
              Super Admin
            </span>
            <Link
              href={resolveProfileHref('super_admin')}
              prefetch={false}
              className="sa-identity"
              aria-label="Open your user profile"
              style={{ textDecoration: 'none', color: 'inherit' }}
            >
              <span className="sa-avatar" aria-hidden="true">
                {initialsOf(user.name)}
              </span>
              <div className="sa-identity-text">
                <strong>{user.name}</strong>
                <small>{user.email || user.mobile}</small>
              </div>
            </Link>
          </div>
        </header>

        <div className="sa-main-wrap">
          <main className="sa-main" id="super-admin-main">
            {children}
          </main>
        </div>
      </div>
    </SuperAdminUserContext.Provider>
  );
}
