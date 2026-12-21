/**
 * Cross-cutting auth query keys.
 *
 * `me` is shared by the dashboard shell, the auth flow, and the super-admin
 * portal — every consumer of `/api/auth/me` caches under the same key so a
 * profile refresh in one place is reflected everywhere. The array is also the
 * invalidation prefix for every session cache entry.
 */
export const authKeys = {
  all: ['auth'] as const,
  config: () => [...authKeys.all, 'config'] as const,
  me: () => [...authKeys.all, 'me'] as const,
};
