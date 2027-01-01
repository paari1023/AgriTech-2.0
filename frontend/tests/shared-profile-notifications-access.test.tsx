import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardApp } from '@/features/dashboard/components/dashboard-app';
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

  it.each(allRoles)('renders all four Account nav items in order for role %s', async (role) => {
    window.history.replaceState(null, '', `/dashboard/identity?workspace=${role}`);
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
      <DashboardApp moduleKey="identity">
        <div>Shared Profile Content</div>
      </DashboardApp>,
    );

    expect(await screen.findByRole('heading', { name: 'My Profile' })).toBeInTheDocument();
    expect(screen.getByText('Shared Profile Content')).toBeInTheDocument();

    const accountNav = screen.getByRole('navigation', { name: 'Account navigation' });
    const controls = Array.from(accountNav.querySelectorAll('a, button'));
    expect(controls.map((el) => el.textContent?.trim())).toEqual([
      'Profile',
      'Notifications',
      'Settings',
      'Log Out',
    ]);
    expect(within(accountNav).getByRole('link', { name: 'Profile' })).toHaveAttribute(
      'href',
      `/dashboard/identity?workspace=${role}`,
    );
    expect(within(accountNav).getByRole('link', { name: 'Notifications' })).toHaveAttribute(
      'href',
      `/dashboard/notifications?workspace=${role}`,
    );
    expect(within(accountNav).getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      `/dashboard/settings?workspace=${role}`,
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
});
