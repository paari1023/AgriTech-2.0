import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Home } from 'lucide-react';
import { DashboardApp } from '@/features/dashboard/components/dashboard-app';
import { SubAdminShell } from '@/features/governance/components/sub-admin-shell';
import { ROLE_CODES, type RoleCode, type UserProfile } from '@/types/auth';

const routerMocks = {
  push: vi.fn(),
  replace: vi.fn(),
};

vi.mock('next/navigation', () => ({
  useRouter: () => routerMocks,
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeUser(role: RoleCode): UserProfile {
  return {
    id: `usr-${role}`,
    name: `Test ${role}`,
    mobile: '+94771234567',
    email: `${role}@agritech.lk`,
    status: 'active',
    roles: [role],
    permissions: [],
  };
}

describe('Shared Profile, Notifications, Settings, and Log Out access across all roles', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    routerMocks.push.mockReset();
    routerMocks.replace.mockReset();
  });

  const allRoles: RoleCode[] = [...ROLE_CODES];

  it.each(allRoles)('renders shared Profile route and Account nav for role %s', async (role) => {
    window.history.replaceState(null, '', `/dashboard/logistics?workspace=${role}&view=profile`);
    window.sessionStorage.setItem('agritech.activeRole', role);

    const hasDedicatedShell =
      role === 'vehicle_owner' || role === 'driver' || role === 'warehouse_operator';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/me') {
          return jsonResponse({ user: makeUser(role) });
        }
        if (url === '/api/v1/notifications/unread-count') {
          return jsonResponse({ unreadCount: 0 });
        }
        if (url.startsWith('/api/logistics/driver/overview')) {
          return jsonResponse({
            driver: {
              userId: `usr-${role}`,
              name: `Test ${role}`,
              mobile: '+94771234567',
              isAvailable: false,
              locationSharingEnabled: false,
              verificationStatus: 'unverified',
            },
            routeCount: 0,
            availableOffersCount: 0,
            activeDeliveriesCount: 0,
            completedDeliveriesCount: 0,
            pendingPayoutLkr: 0,
            totalEarningsLkr: 0,
          });
        }
        if (url.startsWith('/api/logistics/vehicle-owner/overview')) {
          return jsonResponse({
            owner: {
              userId: `usr-${role}`,
              name: `Test ${role}`,
              mobile: '+94771234567',
              verificationStatus: 'unverified',
              alsoActAsDriver: false,
            },
            totalVehicles: 0,
            availableVehicles: 0,
            pendingVehicles: 0,
            activeRentals: 0,
            pendingRentalRequests: 0,
            totalEarningsLkr: 0,
          });
        }
        if (url.startsWith('/api/inventory/warehouse/settings')) {
          return jsonResponse({
            operator: {
              userId: `usr-${role}`,
              name: `Test ${role}`,
              mobile: '+94771234567',
              documents: [],
            },
            warehouse: null,
          });
        }
        return jsonResponse({ items: [], total: 0, unreadCount: 0 });
      }),
    );

    render(
      <DashboardApp moduleKey="logistics" view="profile">
        <div>Logistics Module Placeholder</div>
      </DashboardApp>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Personal & Account Information' }),
    ).toBeInTheDocument();

    const accountNav = screen.getByRole('navigation', { name: 'Account navigation' });
    const controls = Array.from(accountNav.querySelectorAll('a, button'));
    expect(controls.map((el) => el.textContent?.trim())).toEqual([
      'Profile',
      'Notifications',
      'Settings',
      'Log Out',
    ]);
    if (!hasDedicatedShell) {
      expect(screen.getByRole('heading', { name: 'My Profile' })).toBeInTheDocument();
      expect(within(accountNav).getByRole('link', { name: 'Profile' })).toHaveAttribute(
        'href',
        `/dashboard/logistics?workspace=${role}&view=profile`,
      );
      expect(within(accountNav).getByRole('link', { name: 'Notifications' })).toHaveAttribute(
        'href',
        `/dashboard/notifications?workspace=${role}`,
      );
      expect(within(accountNav).getByRole('link', { name: 'Settings' })).toHaveAttribute(
        'href',
        `/dashboard/settings?workspace=${role}`,
      );
    }
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Open your user profile' })).toHaveAttribute(
      'href',
      `/dashboard/logistics?workspace=${role}&view=profile`,
    );
    expect(document.querySelector('a[href*="/dashboard/identity"]')).toBeNull();
  });

  it('redirects legacy /dashboard/identity?workspace=vehicle_owner to the canonical logistics profile route', async () => {
    window.history.replaceState(null, '', '/dashboard/identity?workspace=vehicle_owner');
    window.sessionStorage.setItem('agritech.activeRole', 'vehicle_owner');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/me') {
          return jsonResponse({ user: makeUser('vehicle_owner') });
        }
        return jsonResponse({ unreadCount: 0, items: [] });
      }),
    );

    render(
      <DashboardApp moduleKey="identity">
        <div>Legacy Identity Content</div>
      </DashboardApp>,
    );

    await screen.findByRole('heading', { name: 'My Profile' });
    expect(routerMocks.replace).toHaveBeenCalledWith(
      '/dashboard/logistics?workspace=vehicle_owner&view=profile',
    );
  });

  it('prevents a Buyer-only user from spoofing workspace=vehicle_owner on the shared profile route', async () => {
    window.history.replaceState(
      null,
      '',
      '/dashboard/logistics?workspace=vehicle_owner&view=profile',
    );
    window.sessionStorage.removeItem('agritech.activeRole');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/me') {
          return jsonResponse({ user: makeUser('buyer') });
        }
        return jsonResponse({ unreadCount: 0, items: [] });
      }),
    );

    render(
      <DashboardApp moduleKey="logistics" view="profile">
        <div>Logistics placeholder</div>
      </DashboardApp>,
    );

    expect(await screen.findByRole('heading', { name: 'My Profile' })).toBeInTheDocument();
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Open your user profile' })).toHaveAttribute(
      'href',
      '/dashboard/logistics?workspace=buyer&view=profile',
    );
  });

  it.each([
    'buyer',
    'seller',
    'driver',
    'vehicle_owner',
    'warehouse_operator',
    'farmer',
    'landowner',
    'department_admin',
    'auditor',
    'super_admin',
  ] as RoleCode[])(
    'renders shared Notifications route without workspace hijack for role %s',
    async (role) => {
      window.history.replaceState(null, '', `/dashboard/notifications?workspace=${role}`);
      window.sessionStorage.setItem('agritech.activeRole', role);

      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url === '/api/auth/me') {
            return jsonResponse({ user: makeUser(role) });
          }
          if (url === '/api/v1/notifications/unread-count') {
            return jsonResponse({ unreadCount: 0 });
          }
          return jsonResponse({ items: [], total: 0, unreadCount: 0 });
        }),
      );

      render(
        <DashboardApp moduleKey="identity" subView="notifications">
          <div>Shared Notifications Content</div>
        </DashboardApp>,
      );

      expect(await screen.findByRole('heading', { name: 'Notifications' })).toBeInTheDocument();
      expect(screen.getByText('Shared Notifications Content')).toBeInTheDocument();
      expect(routerMocks.replace).not.toHaveBeenCalled();
    },
  );

  it.each([
    'buyer',
    'seller',
    'driver',
    'vehicle_owner',
    'warehouse_operator',
    'farmer',
    'landowner',
    'department_admin',
    'auditor',
    'super_admin',
  ] as RoleCode[])(
    'renders shared Settings route without workspace hijack for role %s',
    async (role) => {
      window.history.replaceState(null, '', `/dashboard/settings?workspace=${role}`);
      window.sessionStorage.setItem('agritech.activeRole', role);

      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url === '/api/auth/me') {
            return jsonResponse({ user: makeUser(role) });
          }
          if (url === '/api/v1/notifications/unread-count') {
            return jsonResponse({ unreadCount: 0 });
          }
          return jsonResponse({ items: [], total: 0, unreadCount: 0 });
        }),
      );

      render(
        <DashboardApp moduleKey="identity" subView="settings">
          <div>Shared Settings Content</div>
        </DashboardApp>,
      );

      expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
      expect(screen.getByText('Shared Settings Content')).toBeInTheDocument();
      expect(routerMocks.replace).not.toHaveBeenCalled();
    },
  );

  it('renders TopbarProfileShortcut, NotificationBell, and unread badge in SubAdminShell', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/v1/notifications/unread-count') {
          return jsonResponse({ unreadCount: 4 });
        }
        return jsonResponse({ items: [], total: 0, unreadCount: 4 });
      }),
    );

    render(
      <SubAdminShell
        user={makeUser('department_admin')}
        roles={['department_admin']}
        activeRole="department_admin"
        navItems={[{ id: 'overview', label: 'Overview', icon: Home }]}
        activeTab="overview"
        onTabChange={vi.fn()}
        onSwitchRole={vi.fn()}
        onLogout={vi.fn()}
      >
        <div>Portal body</div>
      </SubAdminShell>,
    );

    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Open your user profile' })).toHaveAttribute(
      'href',
      '/dashboard/logistics?workspace=department_admin&view=profile',
    );
    expect(
      await within(header).findByRole('button', { name: /Notifications \(4 unread\)/i }),
    ).toBeInTheDocument();

    const accountNav = screen.getByRole('navigation', { name: 'Account navigation' });
    expect(within(accountNav).getByRole('link', { name: /Notifications/i })).toHaveTextContent('4');
  });
});
