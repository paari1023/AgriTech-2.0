import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { scopedModulesForRole } from '@/features/dashboard/constants';
import { DASHBOARD_MODULES, type DashboardModule } from '@/features/dashboard/types';
import { ROLE_CODES, type AdminAssignmentSummary, type RoleCode } from '@/types/auth';

const SESSION_COOKIES = ['agri_session', '__Host-agri_session'] as const;

function isRoleCode(value: string): value is RoleCode {
  return ROLE_CODES.some((role) => role === value);
}

function isDashboardModule(value: string): value is DashboardModule {
  return DASHBOARD_MODULES.some((mod) => mod === value);
}

function createNonce() {
  return Buffer.from(crypto.randomUUID()).toString('base64');
}

function buildCsp(nonce: string) {
  const development = process.env.NODE_ENV !== 'production';
  const firebaseAuthDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim();
  const firebaseAuthOrigin = firebaseAuthDomain ? `https://${firebaseAuthDomain}` : '';
  const scriptSources = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    'https://www.gstatic.com/recaptcha/',
    'https://www.google.com/recaptcha/',
    'https://www.recaptcha.net/recaptcha/',
    ...(development ? ["'unsafe-eval'", 'https://*.vercel.app'] : []),
  ];
  const connectSources = [
    "'self'",
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://www.googleapis.com',
    'https://www.google.com/recaptcha/',
    'https://www.recaptcha.net',
    'https://maps.googleapis.com',
    'https://maps.gstatic.com',
    ...(firebaseAuthOrigin ? [firebaseAuthOrigin] : []),
    ...(development ? ['ws:', 'wss:'] : []),
  ];
  const frameSources = [
    "'self'",
    'https://www.google.com/recaptcha/',
    'https://recaptcha.google.com/recaptcha/',
    'https://www.recaptcha.net/recaptcha/',
    ...(firebaseAuthOrigin ? [firebaseAuthOrigin] : []),
  ];

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com",
    `connect-src ${connectSources.join(' ')}`,
    `frame-src ${frameSources.join(' ')}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isSuperAdminArea = pathname === '/super-admin' || pathname.startsWith('/super-admin/');
  const isSuperAdminLogin =
    pathname === '/super-admin/login' || pathname.startsWith('/super-admin/login/');

  if (isSuperAdminArea && !isSuperAdminLogin) {
    const hasSession = SESSION_COOKIES.some((name) => request.cookies.get(name)?.value);
    if (!hasSession) {
      const loginUrl = new URL('/super-admin/login', request.url);
      loginUrl.searchParams.set('next', pathname + search);
      return NextResponse.redirect(loginUrl);
    }

    const isPrefetch =
      request.headers.get('next-router-prefetch') !== null ||
      request.headers.get('purpose') === 'prefetch';
    const backendOrigin = process.env.BACKEND_API_ORIGIN?.replace(/\/+$/, '');
    if (backendOrigin && !isPrefetch) {
      try {
        const response = await fetch(`${backendOrigin}/api/auth/me`, {
          headers: { cookie: request.headers.get('cookie') ?? '' },
          cache: 'no-store',
        });
        if (response.status === 401 || response.status === 403) {
          const loginUrl = new URL('/super-admin/login', request.url);
          if (response.status === 401) {
            loginUrl.searchParams.set('next', pathname + search);
            loginUrl.searchParams.set('expired', '1');
          } else {
            loginUrl.searchParams.set('denied', '1');
          }
          const redirect = NextResponse.redirect(loginUrl);
          SESSION_COOKIES.forEach((name) => redirect.cookies.delete(name));
          return redirect;
        }
        if (response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            user?: { roles?: string[] };
          } | null;
          const roles = payload?.user?.roles ?? [];
          if (!roles.includes('super_admin')) {
            const staffUrl = new URL('/dashboard', request.url);
            staffUrl.searchParams.set('denied', 'super-admin');
            return NextResponse.redirect(staffUrl);
          }
        }
      } catch {
        // Keep the cookie guard and let the Super Admin shell verify with Go on load.
      }
    }
  }

  if (pathname.startsWith('/dashboard')) {
    const hasSession = SESSION_COOKIES.some((name) => request.cookies.get(name)?.value);
    if (!hasSession) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('next', pathname + search);
      return NextResponse.redirect(loginUrl);
    }

    // Confirm the cookie with the authoritative Go service. Only an explicit
    // 401 signs the user out; an unreachable backend must not redirect a valid
    // session to the login screen.
    const isPrefetch =
      request.headers.get('next-router-prefetch') !== null ||
      request.headers.get('purpose') === 'prefetch';
    const backendOrigin = process.env.BACKEND_API_ORIGIN?.replace(/\/+$/, '');
    if (backendOrigin && !isPrefetch) {
      try {
        const response = await fetch(`${backendOrigin}/api/auth/me`, {
          headers: { cookie: request.headers.get('cookie') ?? '' },
          cache: 'no-store',
          signal: AbortSignal.timeout(4000),
        });
        if (response.status === 401) {
          const loginUrl = new URL('/login', request.url);
          loginUrl.searchParams.set('next', pathname + search);
          loginUrl.searchParams.set('expired', '1');
          const redirect = NextResponse.redirect(loginUrl);
          SESSION_COOKIES.forEach((name) => redirect.cookies.delete(name));
          return redirect;
        }
        if (response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            user?: { roles?: string[]; assignments?: AdminAssignmentSummary[] };
          } | null;
          const roles = (payload?.user?.roles ?? []).filter(isRoleCode);
          const assignments = payload?.user?.assignments ?? [];
          const requestedSegment = pathname.split('/')[2];
          if (roles.length > 0 && requestedSegment && isDashboardModule(requestedSegment)) {
            const allowedModules = new Set<DashboardModule>();
            for (const role of roles) {
              for (const mod of scopedModulesForRole(role, assignments)) {
                allowedModules.add(mod);
              }
            }
            if (!allowedModules.has(requestedSegment)) {
              const firstAllowed =
                scopedModulesForRole(roles[0]!, assignments)[0] ?? Array.from(allowedModules)[0];
              if (firstAllowed) {
                const fallbackUrl = new URL(`/dashboard/${firstAllowed}`, request.url);
                fallbackUrl.searchParams.set('denied', requestedSegment);
                return NextResponse.redirect(fallbackUrl);
              }
            }
          }
        }
      } catch {
        // Keep the cookie guard and let the client workspace retry on load.
      }
    }
  }

  const nonce = createNonce();
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('x-nonce', nonce);
  return response;
}

export const config = {
  matcher: ['/((?!api|_next|favicon.ico|assets).*)'],
};
