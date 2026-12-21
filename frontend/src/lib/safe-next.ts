const SITE_ORIGIN = 'http://agritech.invalid';

/**
 * Only allow same-origin absolute paths as post-login destinations.
 *
 * Rejects protocol-relative URLs, absolute URLs, backslashes (which browsers
 * normalize to slashes), control characters, and the login page itself.
 */
export function safeNextPath(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (!value.startsWith('/') || value.startsWith('//')) return undefined;
  if (value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) return undefined;

  let url: URL;
  try {
    url = new URL(value, SITE_ORIGIN);
  } catch {
    return undefined;
  }

  if (url.origin !== SITE_ORIGIN) return undefined;
  if (
    url.pathname === '/login' ||
    url.pathname.startsWith('/login/') ||
    url.pathname === '/super-admin/login' ||
    url.pathname.startsWith('/super-admin/login/')
  ) {
    return undefined;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
