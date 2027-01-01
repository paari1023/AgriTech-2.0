'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowUpRight, Lock, Menu, Search, Shield, X, type LucideIcon } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Dropdown,
  Input,
  Skeleton,
  type DropdownOption,
} from '@/components/ui';
import { AccountNavSection } from '@/features/dashboard/components/account-nav-section';
import { TopbarProfileShortcut } from '@/features/dashboard/components/topbar-profile-shortcut';
import { roleLabels } from '@/features/identity/constants';
import { useUnreadNotificationCount } from '@/features/notifications/api/hooks';
import { NotificationBell } from '@/features/notifications/components';
import {
  resolveNotificationsHref,
  resolveProfileHref,
  resolveSettingsHref,
} from '@/features/notifications/types';
import { initialsOf } from '@/lib/format';
import { EnsureQueryProvider } from '@/lib/query-client';
import { cn } from '@/lib/utils';
import type { RoleCode, UserProfile } from '@/types/auth';
import {
  SUB_ADMIN_ROLE_META,
  formatAssignmentScopeBadge,
  type SubAdminRoleCode,
} from '../sub-admin/constants';

export type SubAdminNavItem<TTab extends string = string> = {
  id: TTab;
  label: string;
  description?: string;
  icon: LucideIcon;
  badgeCount?: number;
};

export type SubAdminShellProps<TTab extends string = string> = {
  user: UserProfile;
  roles: RoleCode[];
  activeRole: SubAdminRoleCode;
  navItems: SubAdminNavItem<TTab>[];
  activeTab: TTab;
  onTabChange: (tab: TTab) => void;
  onSwitchRole: (role: RoleCode) => void;
  onLogout: () => Promise<void> | void;
  headerActions?: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
};

export function SubAdminShell<TTab extends string = string>(props: SubAdminShellProps<TTab>) {
  return (
    <EnsureQueryProvider>
      <SubAdminShellContent {...props} />
    </EnsureQueryProvider>
  );
}

function SubAdminShellContent<TTab extends string = string>({
  user,
  roles,
  activeRole,
  navItems,
  activeTab,
  onTabChange,
  onSwitchRole,
  onLogout,
  headerActions,
  banner,
  children,
}: SubAdminShellProps<TTab>) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const unreadQuery = useUnreadNotificationCount();
  const unreadCount = unreadQuery.data?.unreadCount ?? 0;
  const roleMeta = SUB_ADMIN_ROLE_META[activeRole];
  const scopeSummary = formatAssignmentScopeBadge(activeRole, user.assignments);
  const activeNav = navItems.find((item) => item.id === activeTab) ?? navItems[0];

  const roleOptions: DropdownOption[] = roles.map((role) => ({
    value: role,
    label: roleLabels[role] ?? role,
  }));

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="min-h-screen bg-[#f8f5ec] text-[#1a241d]">
      <a
        href="#sub-admin-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#093B18] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#FBFAF4]"
      >
        Skip to content
      </a>

      {/* Mobile Drawer Scrim */}
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
      ) : null}

      {/* Sidebar / Mobile Drawer */}
      <aside
        id="sub-admin-sidebar"
        aria-label={`${roleMeta.label} workspace navigation`}
        className={cn(
          'border-[#093B18]/12 fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r bg-[#fffdf8] transition-transform duration-200 lg:z-30 lg:translate-x-0',
          drawerOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full',
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#093B18]/10 px-5 py-4">
          <Link href="/" className="flex flex-col gap-1" aria-label="AgriTech Sub-Admin Home">
            <BrandLogo />
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#5b6656]">
              Sub-Admin Workspace
            </span>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 lg:hidden"
            aria-label="Close navigation drawer"
            onClick={() => setDrawerOpen(false)}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {/* User & Scope Card */}
        <div className="space-y-3 border-b border-[#093B18]/10 px-4 py-4">
          <Link
            href={resolveProfileHref(activeRole)}
            prefetch={false}
            className="flex items-center gap-3 rounded-lg p-1 transition-colors hover:bg-[#f3efe3]"
            aria-label="Open your user profile"
          >
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#093B18] text-xs font-bold text-[#FBFAF4]"
              aria-hidden="true"
            >
              {initialsOf(user.name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#093B18]">{user.name}</p>
              <p className="truncate text-xs text-[#5b6656]">{user.email || user.mobile}</p>
            </div>
          </Link>

          <div className="border-[#093B18]/12 rounded-lg border bg-[#f4f7f1] px-3 py-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#5b6656]">
              Assigned Scope
            </p>
            <p className="mt-0.5 text-xs font-semibold text-[#093B18]">{scopeSummary}</p>
          </div>

          {roles.length > 1 ? (
            <div className="space-y-1">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#5b6656]">
                Switch Workspace
              </span>
              <Dropdown
                aria-label="Switch workspace role"
                value={activeRole}
                options={roleOptions}
                className="w-full min-w-0"
                onChange={(next) => {
                  setDrawerOpen(false);
                  onSwitchRole(next as RoleCode);
                }}
              />
            </div>
          ) : null}
        </div>

        {/* Role Navigation */}
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <p className="px-2.5 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#5b6656]">
            {roleMeta.portalSubtitle}
          </p>
          <nav className="space-y-1" aria-label={`${roleMeta.label} sections`}>
            {navItems.map((item) => {
              const NavIcon = item.icon;
              const isActive = item.id === activeTab;
              return (
                <Button
                  key={item.id}
                  variant="ghost"
                  size="md"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    onTabChange(item.id);
                    setDrawerOpen(false);
                  }}
                  className={cn(
                    'h-auto w-full justify-between px-3 py-2.5 text-left text-[13px]',
                    isActive
                      ? 'bg-[#d8e9b6]/55 font-semibold text-[#093B18] hover:bg-[#d8e9b6]/70'
                      : 'font-medium text-[#364538] hover:bg-[#f3efe3] hover:text-[#093B18]',
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <NavIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badgeCount === 'number' && item.badgeCount > 0 ? (
                    <Badge variant="warning" className="ml-2 shrink-0">
                      {item.badgeCount}
                    </Badge>
                  ) : null}
                </Button>
              );
            })}
          </nav>

          <AccountNavSection
            variant="sub-admin"
            profileHref={resolveProfileHref(activeRole)}
            notificationsHref={resolveNotificationsHref(activeRole)}
            settingsHref={resolveSettingsHref(activeRole)}
            isProfileActive={false}
            isSettingsActive={false}
            unreadCount={unreadCount}
            onNavigate={() => setDrawerOpen(false)}
            onLogout={onLogout}
          />
        </div>

        {/* Sidebar Footer */}
        <div className="space-y-2 border-t border-[#093B18]/10 px-3 py-3.5">
          {roles.includes('super_admin') ? (
            <Link
              href="/super-admin/dashboard"
              className="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-[#093B18] transition-colors hover:bg-[#f3efe3]"
            >
              <span>Super Admin Control Centre</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
          <Link
            href="/"
            className="flex items-center justify-between rounded-lg px-3 py-1.5 text-xs font-medium text-[#5b6656] transition-colors hover:bg-[#f3efe3] hover:text-[#093B18]"
          >
            <span>Public AgriTech Home</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </aside>

      {/* Top Sticky Header */}
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#093B18]/10 bg-[#fffdf8]/95 px-4 backdrop-blur sm:px-6 lg:ml-64 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            className="h-9 w-9 p-0 lg:hidden"
            aria-label="Open navigation drawer"
            aria-expanded={drawerOpen}
            aria-controls="sub-admin-sidebar"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </Button>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 truncate text-xs">
            <span className="text-[#5b6656]">{roleMeta.label}</span>
            <span className="text-[#5b6656]" aria-hidden="true">
              /
            </span>
            <strong className="truncate font-semibold text-[#093B18]">
              {activeNav?.label ?? 'Overview'}
            </strong>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {headerActions}
          <NotificationBell activeRole={activeRole} />
          <TopbarProfileShortcut
            variant="sub-admin"
            name={user.name}
            subtitle={user.mobile || user.email}
            href={resolveProfileHref(activeRole)}
          />
          {roleMeta.readOnly ? (
            <Badge variant="neutral" className="gap-1 border border-[#093B18]/15">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Read-Only Access
            </Badge>
          ) : null}
          <Badge className="hidden gap-1 border border-[#093B18]/20 bg-[#d8e9b6]/55 text-[#093B18] sm:inline-flex">
            <Shield className="h-3 w-3" aria-hidden="true" />
            {roleMeta.label}
          </Badge>
        </div>
      </header>

      {/* Main Content */}
      <div className="lg:ml-64">
        <main
          id="sub-admin-main"
          tabIndex={-1}
          className="mx-auto max-w-7xl px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
        >
          {roleMeta.readOnly ? <SubAdminReadOnlyBanner /> : null}
          {banner ? <div className="mb-5">{banner}</div> : null}
          {children}
        </main>
      </div>
    </div>
  );
}

export function SubAdminReadOnlyBanner() {
  return (
    <div className="mb-5">
      <Alert variant="info">
        <span className="inline-flex items-center gap-2 font-medium">
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Auditor Assurance Mode: All governance logs, payment ledger records, and compliance
            reports in this workspace are strictly read-only.
          </span>
        </span>
      </Alert>
    </div>
  );
}

export type SubAdminKpiTone = 'default' | 'success' | 'warning' | 'danger';

export type SubAdminKpiItem = {
  id: string;
  label: string;
  value: ReactNode;
  meta?: ReactNode;
  icon?: LucideIcon;
  tone?: SubAdminKpiTone;
};

const KPI_TONE_CLASSES: Record<SubAdminKpiTone, string> = {
  default: 'bg-[#edf5e1] text-[#093B18]',
  success: 'bg-[#e6f6e6] text-[#15622a]',
  warning: 'bg-[#fff4e5] text-[#9a4d00]',
  danger: 'bg-[#fdecec] text-[#a32018]',
};

export function SubAdminKpiGrid({
  items,
  isLoading = false,
  ariaLabel = 'Workspace key metrics',
}: {
  items: SubAdminKpiItem[];
  isLoading?: boolean;
  ariaLabel?: string;
}) {
  return (
    <section
      aria-label={ariaLabel}
      className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {items.map((item) => {
        const MetricIcon = item.icon;
        const tone = item.tone ?? 'default';
        return (
          <Card key={item.id} className="border-[#093B18]/12 bg-[#fffdf8]">
            <CardContent className="p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#556358]">
                  {item.label}
                </p>
                {MetricIcon ? (
                  <span
                    className={cn(
                      'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                      KPI_TONE_CLASSES[tone],
                    )}
                    aria-hidden="true"
                  >
                    <MetricIcon className="h-4 w-4" />
                  </span>
                ) : null}
              </div>
              <div className="mt-2.5">
                {isLoading ? (
                  <Skeleton className="h-8 w-24" />
                ) : (
                  <p className="font-serif text-2xl font-semibold tracking-tight text-[#093B18]">
                    {item.value}
                  </p>
                )}
              </div>
              {item.meta ? (
                <div className="mt-1.5 text-xs text-[#556358]">
                  {isLoading ? <Skeleton className="h-3.5 w-36" /> : item.meta}
                </div>
              ) : null}
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}

export type SubAdminFilterBarProps = {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  filters?: ReactNode;
  actions?: ReactNode;
  summary?: ReactNode;
  onReset?: () => void;
  hasActiveFilters?: boolean;
};

export function SubAdminFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records…',
  searchAriaLabel = 'Search records',
  filters,
  actions,
  summary,
  onReset,
  hasActiveFilters = false,
}: SubAdminFilterBarProps) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-1 flex-wrap items-center gap-2.5">
        {onSearchChange !== undefined ? (
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b776e]"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchValue ?? ''}
              aria-label={searchAriaLabel}
              placeholder={searchPlaceholder}
              onChange={(event) => onSearchChange(event.target.value)}
              className="h-9 pl-9"
            />
          </div>
        ) : null}
        {filters}
        {hasActiveFilters && onReset ? (
          <Button variant="ghost" size="sm" onClick={onReset}>
            Clear filters
          </Button>
        ) : null}
      </div>
      {summary || actions ? (
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#556358]">
          {summary}
          {actions}
        </div>
      ) : null}
    </div>
  );
}
