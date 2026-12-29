// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proxy } from '@/proxy';

function dashboardRequest(cookie?: string) {
  return new NextRequest('http://localhost:3000/dashboard?tab=today', {
    headers: cookie ? { cookie } : undefined,
  });
}

describe('dashboard session guard', () => {
  beforeEach(() => {
    process.env.BACKEND_API_ORIGIN = 'http://backend.test';
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = 'auth.test.firebaseapp.com';
  });

  afterEach(() => {
    delete process.env.BACKEND_API_ORIGIN;
    delete process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
    vi.unstubAllGlobals();
  });

  it('redirects anonymous visitors and preserves the requested path', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await proxy(dashboardRequest());

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/login?next=%2Fdashboard%3Ftab%3Dtoday',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('clears an expired session when Go authoritatively returns 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ error: 'expired' }), { status: 401 })),
    );

    const response = await proxy(dashboardRequest('agri_session=expired-token'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/login?next=%2Fdashboard%3Ftab%3Dtoday&expired=1',
    );
    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('agri_session=');
    expect(setCookie.toLowerCase()).toContain('expires=');
  });

  it('keeps a session usable when the backend is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED')));

    const response = await proxy(dashboardRequest('agri_session=valid-token'));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain("'strict-dynamic'");
  });

  it('adds a nonce-based content security policy to ordinary pages', async () => {
    const response = await proxy(new NextRequest('http://localhost:3000/login'));

    const csp = response.headers.get('content-security-policy') ?? '';
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(csp).toContain('frame-src');
    expect(csp).toContain('https://auth.test.firebaseapp.com');
    expect(csp).toContain('https://*.tile.openstreetmap.org');
    expect(csp).toContain('https://nominatim.openstreetmap.org');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(response.headers.get('x-nonce')).toBeTruthy();
  });

  it('redirects unauthenticated visitors away from /super-admin/dashboard to /super-admin/login', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await proxy(new NextRequest('http://localhost:3000/super-admin/dashboard'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/super-admin/login?next=%2Fsuper-admin%2Fdashboard',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('blocks ordinary staff from entering /super-admin/* routes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ user: { id: 'u1', roles: ['department_admin'] } }), {
          status: 200,
        }),
      ),
    );

    const response = await proxy(
      new NextRequest('http://localhost:3000/super-admin/invitations', {
        headers: { cookie: 'agri_session=staff-token' },
      }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/dashboard?denied=super-admin',
    );
  });

  it('permits an authenticated super_admin into /super-admin/dashboard', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ user: { id: 'sa1', roles: ['super_admin'] } }), {
          status: 200,
        }),
      ),
    );

    const response = await proxy(
      new NextRequest('http://localhost:3000/super-admin/dashboard', {
        headers: { cookie: 'agri_session=super-admin-token' },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain("'strict-dynamic'");
  });

  it('clears cookies and redirects suspended or forbidden accounts on /super-admin/*', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ error: 'suspended' }), { status: 403 })),
    );

    const response = await proxy(
      new NextRequest('http://localhost:3000/super-admin/dashboard', {
        headers: { cookie: 'agri_session=suspended-token' },
      }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/super-admin/login?denied=1',
    );
    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('agri_session=');
  });

  it('allows unauthenticated access to /invite/accept with Firebase email-link parameters', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await proxy(
      new NextRequest(
        'http://localhost:3000/invite/accept?token=abc&apiKey=test&oobCode=xyz&mode=signIn&lang=en',
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('content-security-policy')).toContain("'strict-dynamic'");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('blocks users from accessing unauthorized dashboard modules by URL manipulation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ user: { id: 'drv-1', roles: ['driver'] } }), {
          status: 200,
        }),
      ),
    );

    const denied = await proxy(
      new NextRequest('http://localhost:3000/dashboard/payment', {
        headers: { cookie: 'agri_session=driver-token' },
      }),
    );

    expect(denied.status).toBe(307);
    expect(denied.headers.get('location')).toBe(
      'http://localhost:3000/dashboard/logistics?denied=payment',
    );

    const allowed = await proxy(
      new NextRequest('http://localhost:3000/dashboard/logistics', {
        headers: { cookie: 'agri_session=driver-token' },
      }),
    );

    expect(allowed.status).toBe(200);
  });
});
