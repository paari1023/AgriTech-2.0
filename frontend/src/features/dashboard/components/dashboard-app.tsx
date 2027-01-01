'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  Gavel,
  Handshake,
  LogOut,
  Menu,
  Package,
  PackageCheck,
  ReceiptText,
  Store,
  Truck,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react';
import { clsx } from 'clsx';
import { CroplandRoleWorkspace } from '@/features/cropland/components/cropland-role-workspace';
import { AgricultureOfficerPortal } from '@/features/governance/components/agriculture-officer-portal';
import { AuditorPortal } from '@/features/governance/components/auditor-portal';
import { BankOfficerPortal } from '@/features/governance/components/bank-officer-portal';
import { ConsumerAffairsPortal } from '@/features/governance/components/consumer-affairs-portal';
import { DepartmentAdminPortal } from '@/features/governance/components/department-admin-portal';
import { EnvironmentalOfficerPortal } from '@/features/governance/components/environmental-officer-portal';
import { LandRegistryPortal } from '@/features/governance/components/land-registry-portal';
import { roleLabels } from '@/features/identity/constants';
import { useCurrentUser, useLogout, useRefreshCurrentUser } from '@/features/identity/api/hooks';
import { IdentityWorkspacePlaceholder } from '@/features/identity/components/workspace-placeholder';
import { WarehouseWorkspace } from '@/features/inventory/components/warehouse-workspace';
import { DriverWorkspace } from '@/features/logistics/components/driver-workspace';
import { VehicleOwnerWorkspace } from '@/features/logistics/components/vehicle-owner-workspace';
import { BrandLogo } from '@/components/brand-logo';
import { ApiError, isAbortError } from '@/lib/api';
import { EnsureQueryProvider } from '@/lib/query-client';
import { DashboardSessionProvider } from '@/lib/dashboard-session';
import { useUnreadNotificationCount } from '@/features/notifications/api/hooks';
import { NotificationBell } from '@/features/notifications/components';
import {
  resolveNotificationsHref,
  resolveProfileHref,
  resolveSettingsHref,
} from '@/features/notifications/types';
import { AccountNavSection } from './account-nav-section';
import { TopbarProfileShortcut } from './topbar-profile-shortcut';
import { initialsOf } from '@/lib/format';
import {
  ROLE_CODES,
  type AdminAssignmentSummary,
  type RoleCode,
  type UserProfile,
} from '@/types/auth';
import { scopedModulesForRole } from '../constants';
import { errorMessage } from '../lib/format';
import { Icon } from './icon';
import { moduleDescriptions, moduleLabels, type DashboardModule } from '../types';
import { SellerWorkspace } from '@/features/market/seller/components/seller-workspace';
import { sellerPages, type SellerPage } from '@/features/market/seller/types';
import { BuyerWorkspace } from '@/features/market/buyer/components/buyer-workspace';
import { buyerPages, type BuyerPage } from '@/features/market/buyer/types';

function isRoleCode(value: string): value is RoleCode {
  return ROLE_CODES.some((role) => role === value);
}

function isBuyerSellerRole(role: RoleCode): role is 'buyer' | 'seller' {
  return role === 'buyer' || role === 'seller';
}

const sellerPageIcons: Record<SellerPage, LucideIcon> = {
  marketplace: Store,
  listings: Package,
  bids: Gavel,
  dispatch: Truck,
  transactions: ReceiptText,
};

const buyerPageIcons: Record<BuyerPage, LucideIcon> = {
  marketplace: Store,
  bids: Handshake,
  orders: PackageCheck,
  transport: Truck,
  storage: Warehouse,
  forecast: ChartNoAxesCombined,
  'stored-goods': PackageCheck,
  transactions: ReceiptText,
};

type SidebarNavigationItem =
  | { kind: 'seller-page'; page: (typeof sellerPages)[number] }
  | { kind: 'buyer-page'; page: (typeof buyerPages)[number] }
  | { kind: 'module'; module: DashboardModule };

function sidebarNavigationForRole(
  role: RoleCode,
  assignments?: AdminAssignmentSummary[],
): SidebarNavigationItem[] {
  if (role === 'seller') {
    return sellerPages
      .filter((page) => page.id !== 'marketplace')
      .map((page) => ({ kind: 'seller-page', page }));
  }
  if (role === 'buyer') {
    return buyerPages.map((page) => ({ kind: 'buyer-page', page }));
  }
  return scopedModulesForRole(role, assignments)
    .filter((module) => module !== 'identity')
    .map((module) => ({ kind: 'module', module }));
}

function assignedRoles(user: UserProfile): RoleCode[] {
  return user.roles.filter(isRoleCode);
}

type SessionRestore = {
  nextRole: RoleCode;
  nextModule: DashboardModule | undefined;
  requestedWorkspace: string | null;
};

function resolveSessionRestore(
  user: UserProfile,
  moduleKey: DashboardModule,
  subView?: 'notifications' | 'settings',
  isProfileView = false,
): SessionRestore | null {
  const availableRoles = assignedRoles(user);
  if (availableRoles.length === 0) return null;
  const requestedModule = moduleKey;
  const expectedPath = subView ? `/dashboard/${subView}` : `/dashboard/${moduleKey}`;
  const isCommittedSamePath = window.location.pathname === expectedPath;
  const requestedWorkspace = isCommittedSamePath
    ? new URLSearchParams(window.location.search).get('workspace')
    : null;
  const storedRole = window.sessionStorage.getItem('agritech.activeRole');
  const storedRoleCode =
    storedRole && isRoleCode(storedRole) && availableRoles.includes(storedRole)
      ? storedRole
      : undefined;
  const requestedWorkspaceRole =
    requestedWorkspace &&
    isRoleCode(requestedWorkspace) &&
    availableRoles.includes(requestedWorkspace)
      ? requestedWorkspace
      : undefined;
  const storedRoleForModule =
    !isProfileView &&
    !subView &&
    storedRoleCode &&
    (!requestedModule ||
      scopedModulesForRole(storedRoleCode, user.assignments).includes(requestedModule))
      ? storedRoleCode
      : undefined;
  const moduleRole =
    !isProfileView && !subView && requestedModule
      ? availableRoles.find((role) =>
          scopedModulesForRole(role, user.assignments).includes(requestedModule),
        )
      : undefined;
  const nextRole =
    requestedWorkspaceRole ??
    storedRoleForModule ??
    moduleRole ??
    storedRoleCode ??
    availableRoles[0]!;
  const allowedForNextRole = scopedModulesForRole(nextRole, user.assignments);
  const nextModule =
    requestedModule && allowedForNextRole.includes(requestedModule)
      ? requestedModule
      : allowedForNextRole[0];
  return { nextRole, nextModule, requestedWorkspace };
}

export function DashboardApp({
  moduleKey,
  subView,
  view,
  children,
}: {
  moduleKey: DashboardModule;
  subView?: 'notifications' | 'settings';
  view?: string | null;
  children: ReactNode;
}) {
  return (
    <EnsureQueryProvider>
      <DashboardAppInner moduleKey={moduleKey} subView={subView} view={view}>
        {children}
      </DashboardAppInner>
    </EnsureQueryProvider>
  );
}

function DashboardAppInner({
  moduleKey,
  subView,
  view,
  children,
}: {
  moduleKey: DashboardModule;
  subView?: 'notifications' | 'settings';
  view?: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const { data: me, error: meError, refetch } = useCurrentUser();
  const refreshUserProfile = useRefreshCurrentUser();
  const logoutMutation = useLogout();
  const unreadQuery = useUnreadNotificationCount({ enabled: Boolean(me?.user) });
  const unreadCount = unreadQuery.data?.unreadCount ?? 0;
  const user = me?.user ?? null;
  const roles = useMemo(() => (user ? assignedRoles(user) : []), [user]);
  const [activeRole, setActiveRole] = useState<RoleCode | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState(() => {
    if (typeof window === 'undefined') return '';
    const denied = new URLSearchParams(window.location.search).get('denied');
    if (denied === 'super-admin') {
      return 'Access to the Super Admin portal is restricted to authorized Super Administrators.';
    }
    return denied ? 'Access to that workspace is restricted to authorized roles.' : '';
  });
  const sessionProcessedRef = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [sellerPage, setSellerPage] = useState<SellerPage>(() => {
    if (typeof window === 'undefined') return 'listings';
    const sellerId = window.location.hash.replace(/^#seller-/, '');
    return sellerPages.find((item) => item.id === sellerId)?.id ?? 'listings';
  });
  const [buyerPage, setBuyerPage] = useState<BuyerPage>('marketplace');
  const switcherRef = useRef<HTMLDivElement>(null);
  const switcherButtonRef = useRef<HTMLButtonElement>(null);
  const pendingOptionFocusRef = useRef<number | null>(null);

  const [urlView, setUrlView] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('view');
  });
  const effectiveView = view !== undefined ? view : urlView;
  const isProfileView = !subView && moduleKey === 'logistics' && effectiveView === 'profile';

  const allowedModules = useMemo(
    () => (activeRole ? scopedModulesForRole(activeRole, user?.assignments) : []),
    [activeRole, user?.assignments],
  );

  const activeModule = isProfileView
    ? activeRole
      ? 'logistics'
      : undefined
    : activeRole && allowedModules.includes(moduleKey)
      ? moduleKey
      : activeRole
        ? allowedModules[0]
        : undefined;

  const navigation = useMemo(
    () => (activeRole ? sidebarNavigationForRole(activeRole, user?.assignments) : []),
    [activeRole, user?.assignments],
  );
  const showError = useCallback((problem: unknown) => {
    setError(problem instanceof Error ? problem.message : errorMessage(problem));
  }, []);

  /* Derived session-restore states (previously a state machine):
     - unavailable: transient backend/network failure — retryable, never logged out
     - authLoadError: permanent load failure — shown with a return-to-login link
     Errors that arrive while a cached user exists belong to a silent profile
     refresh and are ignored, matching the old refreshUserProfile behaviour. */
  const authError = meError && !me && !isAbortError(meError) ? meError : null;
  const sessionUnavailable =
    authError instanceof ApiError &&
    (authError.status === 0 || authError.status === 408 || authError.status >= 500);
  const authLoadError =
    authError && !sessionUnavailable && !(authError instanceof ApiError && authError.status === 401)
      ? errorMessage(authError)
      : '';
  const noRolesError =
    user && roles.length === 0
      ? 'This account has no supported roles assigned. Please contact support.'
      : '';
  const effectiveLoadError = authLoadError || noRolesError;

  /* Session restore errors are handled once, and only when no cached user
     exists — a failed silent profile refresh keeps the previous session. */
  useEffect(() => {
    if (!meError || me) return;
    if (isAbortError(meError)) return;
    if (meError instanceof ApiError && meError.status === 401) {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.replace(`/login?next=${next}`);
    }
  }, [meError, me]);

  /* Role/module restoration runs once per successful session restore. The
     active role is derived during render (React "adjust state on prop change"
     pattern); the effect below only performs the external side effects. */
  const [sessionRestore, setSessionRestore] = useState<SessionRestore | null>(null);
  if (me && !sessionRestore && typeof window !== 'undefined') {
    const restored = resolveSessionRestore(me.user, moduleKey, subView, isProfileView);
    if (restored) {
      setSessionRestore(restored);
      setActiveRole(restored.nextRole);
    }
  }

  useEffect(() => {
    if (!sessionRestore || sessionProcessedRef.current) return;
    sessionProcessedRef.current = true;
    const { nextRole, nextModule, requestedWorkspace } = sessionRestore;
    window.sessionStorage.setItem('agritech.activeRole', nextRole);
    if (!subView && moduleKey === 'identity') {
      router.replace(resolveProfileHref(nextRole));
      return;
    }
    const workspaceQuery = `?workspace=${nextRole}`;
    const expectedPath = subView ? `/dashboard/${subView}` : `/dashboard/${moduleKey}`;
    const onTargetModule =
      Boolean(subView) || isProfileView || !nextModule || nextModule === moduleKey;
    if (!onTargetModule) {
      router.replace(
        nextModule === 'identity'
          ? resolveProfileHref(nextRole)
          : `/dashboard/${nextModule}${workspaceQuery}`,
      );
    } else if (requestedWorkspace !== nextRole) {
      const querySuffix = isProfileView ? `${workspaceQuery}&view=profile` : workspaceQuery;
      window.history.replaceState(null, '', `${expectedPath}${querySuffix}${window.location.hash}`);
    }
  }, [sessionRestore, router, moduleKey, subView, isProfileView]);

  useEffect(() => {
    let cancelled = false;
    const syncWorkspacePage = () => {
      queueMicrotask(() => {
        if (cancelled) return;
        setUrlView(new URLSearchParams(window.location.search).get('view'));
        const hash = window.location.hash;
        const sellerId = hash.replace(/^#seller-/, '');
        const sellerPage = sellerPages.find((item) => item.id === sellerId);
        setSellerPage(sellerPage?.id ?? 'listings');
        const buyerId = hash.replace(/^#buyer-/, '');
        const buyerPage = buyerPages.find((item) => item.id === buyerId);
        setBuyerPage(buyerPage?.id ?? 'marketplace');
      });
    };
    syncWorkspacePage();
    window.addEventListener('hashchange', syncWorkspacePage);
    window.addEventListener('popstate', syncWorkspacePage);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', syncWorkspacePage);
      window.removeEventListener('popstate', syncWorkspacePage);
    };
  }, []);

  useEffect(() => {
    const query = window.matchMedia('(max-width:760px)');
    const sync = () => setIsMobile(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      /* Escape closes the innermost layer first. */
      if (roleMenuOpen) {
        setRoleMenuOpen(false);
      } else {
        setMenuOpen(false);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [roleMenuOpen]);

  /* Close the workspace switcher when clicking or tapping outside it. */
  useEffect(() => {
    if (!roleMenuOpen) return;
    const handler = (event: PointerEvent) => {
      if (
        switcherRef.current &&
        event.target instanceof Node &&
        !switcherRef.current.contains(event.target)
      ) {
        setRoleMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [roleMenuOpen]);

  useEffect(() => {
    if (!activeRole || !activeModule) return;
    const title = isProfileView
      ? 'Profile'
      : activeRole === 'seller' && activeModule === 'market'
        ? 'Seller Workspace'
        : activeRole === 'buyer'
          ? 'Buyer Workspace'
          : moduleLabels[activeModule];
    document.title = `${title} — AgriTech ${roleLabels[activeRole]}`;
  }, [activeModule, activeRole, isProfileView]);

  /* Move focus into the menu once it has rendered (keyboard opening). */
  useEffect(() => {
    if (!roleMenuOpen || pendingOptionFocusRef.current === null) return;
    const index = pendingOptionFocusRef.current;
    pendingOptionFocusRef.current = null;
    const options = switcherRef.current?.querySelectorAll<HTMLElement>('[role="option"]');
    options?.[Math.min(index, (options?.length ?? 1) - 1)]?.focus();
  }, [roleMenuOpen]);

  const switchRole = useCallback(
    (role: RoleCode) => {
      if (!roles.includes(role) || !activeRole) return;
      const isCroplandDirectRole = role === 'farmer' || role === 'landowner';
      const roleModules = scopedModulesForRole(role, user?.assignments);
      const nextModule = isBuyerSellerRole(role)
        ? 'market'
        : isCroplandDirectRole
          ? 'cropland'
          : (roleModules.find((mod) => mod !== 'identity') ?? roleModules[0]);
      const stayingOnSameModule = !isProfileView && !subView && nextModule === moduleKey;
      window.sessionStorage.setItem('agritech.activeRole', role);
      setError('');
      setRoleMenuOpen(false);
      setMenuOpen(false);
      const targetUrl = `/dashboard/${nextModule}?workspace=${role}`;
      if (stayingOnSameModule) {
        setActiveRole(role);
        if (role === 'seller') setSellerPage('listings');
        if (role === 'buyer') setBuyerPage('marketplace');
        if (isBuyerSellerRole(role)) {
          router.push(targetUrl);
        } else {
          window.history.replaceState(null, '', targetUrl);
        }
      } else {
        router.push(targetUrl);
      }
    },
    [activeRole, isProfileView, moduleKey, roles, router, subView, user?.assignments],
  );

  function focusWorkspaceOption(index: number) {
    const options = switcherRef.current?.querySelectorAll<HTMLElement>('[role="option"]');
    if (!options || options.length === 0) return;
    const target = options[Math.min(Math.max(index, 0), options.length - 1)];
    target?.focus();
  }

  function onSwitcherButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const selectedIndex = Math.max(
      0,
      roles.findIndex((role) => role === activeRole),
    );
    pendingOptionFocusRef.current =
      event.key === 'ArrowUp' ? Math.max(0, roles.length - 1) : selectedIndex;
    setRoleMenuOpen(true);
  }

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
      focusWorkspaceOption(currentIndex < options.length - 1 ? currentIndex + 1 : 0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusWorkspaceOption(currentIndex > 0 ? currentIndex - 1 : options.length - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusWorkspaceOption(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusWorkspaceOption(options.length - 1);
    }
  }

  async function logout() {
    try {
      await logoutMutation.mutateAsync();
      window.location.replace('/login');
    } catch (problem) {
      if (problem instanceof ApiError && (problem.status === 502 || problem.status === 503)) {
        window.location.replace('/login');
        return;
      }
      showError(problem);
    }
  }

  const dashboardSessionValue = useMemo(
    () => (user && activeRole ? { user, activeRole, roles, onSwitchRole: switchRole } : null),
    [activeRole, roles, switchRole, user],
  );

  if (sessionUnavailable && !retrying) {
    return (
      <div className="dashboard-app">
        <main className="state-shell">
          <div className="state-card">
            <Link href="/" className="dash-brand" aria-label="AgriTech home">
              <BrandLogo />
            </Link>
            <p className="eyebrow">
              <span className="eyebrow-line" aria-hidden="true" />
              Temporarily unavailable
            </p>
            <h1>We could not verify this session</h1>
            <p>Your session has not been cleared. Try again when the connection is available.</p>
            <button
              className="primary"
              type="button"
              onClick={() => {
                setRetrying(true);
                void refetch().finally(() => setRetrying(false));
              }}
            >
              Try again
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (effectiveLoadError) {
    return (
      <div className="dashboard-app">
        <main className="state-shell">
          <div className="state-card">
            <Link href="/" className="dash-brand" aria-label="AgriTech home">
              <BrandLogo />
            </Link>
            <p className="eyebrow">
              <span className="eyebrow-line" aria-hidden="true" />
              Something went wrong
            </p>
            <h1>Your workspace could not be opened</h1>
            <p className="error-banner" role="alert">
              {effectiveLoadError}
            </p>
            <p>
              <Link className="primary" href="/login">
                Return to login
              </Link>
            </p>
          </div>
        </main>
      </div>
    );
  }

  if (!user || !activeRole || !activeModule) {
    return (
      <div className="dashboard-app">
        <main className="state-shell">
          <div className="state-card">
            <Link href="/" className="dash-brand" aria-label="AgriTech home">
              <BrandLogo />
            </Link>
            <p className="loading-state" role="status">
              <span className="loading-dot" aria-hidden="true" />
              Opening your workspace…
            </p>
          </div>
        </main>
      </div>
    );
  }

  const activeRoleLabel = roleLabels[activeRole];
  const activeModuleLabel = moduleLabels[activeModule];
  const isNotificationsView = subView === 'notifications';
  const isSettingsView = subView === 'settings';
  const isSellerWorkspace = activeRole === 'seller';
  const isSellerMarket =
    !isNotificationsView &&
    !isSettingsView &&
    !isProfileView &&
    isSellerWorkspace &&
    activeModule === 'market';
  const isBuyerWorkspace = activeRole === 'buyer';
  const isBuyerMarket =
    !isNotificationsView &&
    !isSettingsView &&
    !isProfileView &&
    isBuyerWorkspace &&
    activeModule === 'market';
  const isProfilePage =
    !isNotificationsView && !isSettingsView && (isProfileView || activeModule === 'identity');
  const hasDedicatedLogisticsProfileShell =
    isProfileView &&
    (activeRole === 'driver' ||
      activeRole === 'vehicle_owner' ||
      activeRole === 'warehouse_operator');
  const isSharedAccountPage =
    isNotificationsView || isSettingsView || (isProfilePage && !hasDedicatedLogisticsProfileShell);
  const profileHref = resolveProfileHref(activeRole);
  const notificationsHref = resolveNotificationsHref(activeRole);
  const settingsHref = resolveSettingsHref(activeRole);

  if (!isSharedAccountPage && activeRole === 'driver' && activeModule === 'logistics') {
    return (
      <DriverWorkspace
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={switchRole}
        onLogout={logout}
      />
    );
  }

  if (!isSharedAccountPage && activeRole === 'vehicle_owner' && activeModule === 'logistics') {
    return (
      <VehicleOwnerWorkspace
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={switchRole}
        onRefreshUser={refreshUserProfile}
        onLogout={logout}
      />
    );
  }

  if (
    !isSharedAccountPage &&
    activeRole === 'warehouse_operator' &&
    (activeModule === 'inventory' || activeModule === 'logistics')
  ) {
    return (
      <WarehouseWorkspace
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={switchRole}
        onLogout={logout}
      />
    );
  }

  if (
    !isSharedAccountPage &&
    (activeRole === 'farmer' || activeRole === 'landowner') &&
    activeModule === 'cropland'
  ) {
    return (
      <CroplandRoleWorkspace
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={switchRole}
        onLogout={logout}
      />
    );
  }

  if (!isSharedAccountPage && activeRole === 'department_admin') {
    return (
      <DepartmentAdminPortal
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={switchRole}
        onLogout={logout}
      />
    );
  }

  if (!isSharedAccountPage && activeRole === 'agriculture_officer') {
    return (
      <AgricultureOfficerPortal
        user={user}
        roles={roles}
        onSwitchRole={switchRole}
        onLogout={logout}
      />
    );
  }

  if (!isSharedAccountPage && activeRole === 'land_registry_officer') {
    return (
      <LandRegistryPortal user={user} roles={roles} onSwitchRole={switchRole} onLogout={logout} />
    );
  }

  if (!isSharedAccountPage && activeRole === 'environmental_officer') {
    return (
      <EnvironmentalOfficerPortal
        user={user}
        roles={roles}
        onSwitchRole={switchRole}
        onLogout={logout}
      />
    );
  }

  if (!isSharedAccountPage && activeRole === 'bank_officer') {
    return (
      <BankOfficerPortal user={user} roles={roles} onSwitchRole={switchRole} onLogout={logout} />
    );
  }

  if (!isSharedAccountPage && activeRole === 'consumer_affairs_officer') {
    return (
      <ConsumerAffairsPortal
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={switchRole}
        onLogout={logout}
      />
    );
  }

  if (!isSharedAccountPage && activeRole === 'auditor') {
    return (
      <AuditorPortal
        user={user}
        roles={roles}
        activeRole={activeRole}
        onSwitchRole={switchRole}
        onLogout={logout}
      />
    );
  }

  return (
    <div className="dashboard-app">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div
        className={clsx('mobile-scrim', menuOpen && 'open')}
        onClick={() => setMenuOpen(false)}
        aria-hidden="true"
      />
      <aside
        className={clsx('sidebar', menuOpen && 'open')}
        id="sidebar"
        inert={isMobile && !menuOpen}
      >
        <div className="sidebar-top">
          <Link href="/" className="dash-brand" aria-label="AgriTech home">
            <BrandLogo />
          </Link>
          <button
            className="sidebar-close"
            type="button"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
          >
            <X aria-hidden="true" />
          </button>
        </div>

        <div className="user-card">
          <Link
            href={profileHref}
            className={clsx('user-card-top user-card-link', isProfilePage && 'active')}
            aria-label="Open your user profile"
            aria-current={isProfilePage ? 'page' : undefined}
            onClick={() => {
              setMenuOpen(false);
              setRoleMenuOpen(false);
            }}
          >
            <span className="avatar" aria-hidden="true">
              {initialsOf(user.name)}
            </span>
            <span className="user-card-text">
              <strong>{user.name}</strong>
              <small>{user.mobile}</small>
            </span>
          </Link>

          <div className="workspace-switcher" ref={switcherRef}>
            <span className="switcher-caption" id="workspace-switcher-caption">
              Switch workspace
            </span>
            <button
              ref={switcherButtonRef}
              className="workspace-switcher-button"
              type="button"
              aria-label="Switch workspace"
              aria-haspopup="listbox"
              aria-expanded={roleMenuOpen}
              aria-controls="workspace-options"
              onClick={() => setRoleMenuOpen((open) => !open)}
              onKeyDown={onSwitcherButtonKeyDown}
            >
              <span className="switcher-button-text">
                <small>Current role</small>
                <strong>{activeRoleLabel}</strong>
              </span>
              <ChevronDown
                className={clsx('switcher-chevron', roleMenuOpen && 'open')}
                aria-hidden="true"
              />
            </button>
            {roleMenuOpen ? (
              <div
                className="workspace-menu"
                role="listbox"
                id="workspace-options"
                aria-labelledby="workspace-switcher-caption"
                onKeyDown={onSwitcherMenuKeyDown}
              >
                {roles.map((role) => {
                  const selected = role === activeRole;
                  return (
                    <button
                      key={role}
                      type="button"
                      role="option"
                      id={`workspace-option-${role}`}
                      aria-selected={selected}
                      className={clsx('workspace-option', selected && 'selected')}
                      onClick={() => switchRole(role)}
                    >
                      <span className="workspace-option-text">
                        <span>{roleLabels[role]}</span>
                        <small aria-hidden="true">
                          {scopedModulesForRole(role, user.assignments).length} modules
                        </small>
                      </span>
                      {selected ? (
                        <Check className="workspace-option-check" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>

        <p className="nav-section-label" aria-hidden="true">
          Workspace
        </p>
        <nav
          aria-label={
            isSellerWorkspace
              ? 'Seller navigation'
              : isBuyerWorkspace
                ? 'Buyer navigation'
                : `${activeRoleLabel} navigation`
          }
        >
          {navigation.map((item) => {
            if (item.kind === 'seller-page') {
              const { page } = item;
              const PageIcon = sellerPageIcons[page.id];
              const active = isSellerMarket && sellerPage === page.id;
              const href = isSellerMarket
                ? `#seller-${page.id}`
                : `/dashboard/market?workspace=seller#seller-${page.id}`;
              return (
                <Link
                  key={page.id}
                  prefetch={false}
                  className={clsx('nav-item', active && 'active')}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  onClick={(event) => {
                    if (isSellerMarket) {
                      event.preventDefault();
                      window.history.pushState(null, '', href);
                    }
                    setSellerPage(page.id);
                    setMenuOpen(false);
                    setRoleMenuOpen(false);
                  }}
                >
                  <PageIcon aria-hidden="true" />
                  <span>{page.label}</span>
                </Link>
              );
            }

            if (item.kind === 'buyer-page') {
              const { page } = item;
              const PageIcon = buyerPageIcons[page.id];
              const active = isBuyerMarket && buyerPage === page.id;
              const href = `/dashboard/market?workspace=buyer#buyer-${page.id}`;
              return (
                <Link
                  key={page.id}
                  prefetch={false}
                  className={clsx('nav-item', active && 'active')}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  onClick={(event) => {
                    if (isBuyerMarket) {
                      event.preventDefault();
                      window.history.pushState(null, '', href);
                    }
                    setBuyerPage(page.id);
                    setMenuOpen(false);
                    setRoleMenuOpen(false);
                  }}
                >
                  <PageIcon aria-hidden="true" />
                  <span>{page.label}</span>
                </Link>
              );
            }

            const { module } = item;
            const isActiveModule =
              module === activeModule && !isNotificationsView && !isSettingsView && !isProfilePage;
            return (
              <Link
                key={module}
                prefetch={false}
                className={clsx('nav-item', isActiveModule && 'active')}
                href={`/dashboard/${module}?workspace=${activeRole}`}
                aria-current={isActiveModule ? 'page' : undefined}
                onClick={() => {
                  setMenuOpen(false);
                  setRoleMenuOpen(false);
                }}
              >
                <Icon name={module} />
                <span>{moduleLabels[module]}</span>
              </Link>
            );
          })}
        </nav>

        <AccountNavSection
          profileHref={profileHref}
          notificationsHref={notificationsHref}
          settingsHref={settingsHref}
          isProfileActive={isProfilePage}
          isNotificationsActive={isNotificationsView}
          isSettingsActive={isSettingsView}
          unreadCount={unreadCount}
          onNavigate={() => {
            setMenuOpen(false);
            setRoleMenuOpen(false);
          }}
          onLogout={logout}
        />

        <div className="sidebar-bottom">
          {roles.includes('super_admin') ? (
            <Link href="/super-admin/dashboard" style={{ marginBottom: 4 }}>
              <span>Super Admin Control Centre</span>
              <ArrowUpRight aria-hidden="true" />
            </Link>
          ) : null}
          <Link href="/">
            <span>Back to public website</span>
            <ArrowUpRight aria-hidden="true" />
          </Link>
          <p>Growing together in Sri Lanka</p>
        </div>
      </aside>

      <header className="dash-topbar">
        <button
          className="menu-button"
          type="button"
          aria-label="Open navigation"
          aria-expanded={menuOpen}
          aria-controls="sidebar"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Menu aria-hidden="true" />
        </button>
        <span className="topbar-label">
          <span className="topbar-dot" aria-hidden="true" />
          {isSettingsView
            ? `${activeRoleLabel} · Settings`
            : isNotificationsView
              ? `${activeRoleLabel} · Notifications`
              : isProfilePage
                ? `${activeRoleLabel} · Profile`
                : isSellerMarket
                  ? 'Seller workspace'
                  : isBuyerMarket
                    ? 'Buyer workspace'
                    : `${activeModuleLabel} workspace`}
        </span>
        {isSellerMarket && sellerPage === 'listings' ? (
          <button
            type="button"
            className="topbar-browse-marketplace"
            onClick={() => {
              if (roles.includes('buyer')) {
                switchRole('buyer');
              } else {
                setSellerPage('marketplace');
                window.history.pushState(null, '', '#seller-marketplace');
              }
            }}
          >
            <Store aria-hidden="true" />
            <span>Browse Marketplace</span>
          </button>
        ) : null}
        <NotificationBell activeRole={activeRole} onNavigate={(href) => router.push(href)} />
        <TopbarProfileShortcut
          variant="dashboard"
          name={user.name}
          subtitle={user.mobile}
          href={profileHref}
          isActive={isProfilePage}
        />
        <button className="logout" type="button" onClick={() => void logout()}>
          <LogOut aria-hidden="true" />
          <span>Log Out</span>
        </button>
      </header>

      <div className="workspace">
        <main className="dash-content" id="main" tabIndex={-1}>
          {error ? (
            <p className="error-banner" role="alert">
              {error}
            </p>
          ) : null}
          {dashboardSessionValue ? (
            <DashboardSessionProvider value={dashboardSessionValue}>
              {isSellerMarket ? (
                <SellerWorkspace
                  page={sellerPage}
                  currentUserId={user.id}
                  onNavigatePage={(target) => {
                    setSellerPage(target);
                    window.location.hash = `#seller-${target}`;
                  }}
                />
              ) : isBuyerMarket ? (
                <BuyerWorkspace
                  page={buyerPage}
                  currentUserId={user.id}
                  onNavigatePage={(target) => {
                    setBuyerPage(target);
                    window.location.hash = `#buyer-${target}`;
                  }}
                />
              ) : (
                <>
                  <div className="page-heading">
                    <svg className="heading-curves" viewBox="0 0 720 220" aria-hidden="true">
                      <path
                        d="M760 -40H340c110 74 280 96 420 62V-40Z"
                        fill="#f2e8d6"
                        opacity="0.55"
                      />
                      <path
                        d="M-40 270C200 160 430 185 760 105v165H-40Z"
                        fill="#fffdf5"
                        opacity="0.6"
                      />
                    </svg>
                    <div className="page-heading-copy">
                      <p className="eyebrow">
                        <span className="eyebrow-line" aria-hidden="true" />
                        {activeRoleLabel} workspace
                      </p>
                      <h1>
                        {isSettingsView
                          ? 'Settings'
                          : isNotificationsView
                            ? 'Notifications'
                            : isProfilePage
                              ? 'My Profile'
                              : activeModuleLabel}
                      </h1>
                      {isSettingsView ? (
                        <p className="page-description">
                          Manage your account preferences, notifications, and session security
                          across AgriTech.
                        </p>
                      ) : isNotificationsView ? (
                        <p className="page-description">
                          Stay up to date on orders, bids, listings, deliveries, reviews, disputes,
                          and account activity across AgriTech.
                        </p>
                      ) : isProfilePage ? (
                        <p className="page-description">
                          View and manage your personal details, roles, and address information
                          across AgriTech.
                        </p>
                      ) : (
                        <>
                          <p className="page-intro">Welcome back, {user.name}.</p>
                          <p className="page-description">{moduleDescriptions[activeModule]}</p>
                        </>
                      )}
                    </div>
                  </div>
                  {isProfileView ? <IdentityWorkspacePlaceholder /> : children}
                </>
              )}
            </DashboardSessionProvider>
          ) : null}
        </main>
        <footer className="dash-footer">
          <p>AgriTech · Growing better, together.</p>
          <p className="dash-footer-tagline">From the land to the market.</p>
        </footer>
      </div>
    </div>
  );
}
