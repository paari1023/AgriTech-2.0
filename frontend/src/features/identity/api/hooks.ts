'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAuthConfig, getCurrentUser, logout } from '../services/auth-api';
import { authKeys } from './queries';

/** Server-side authentication configuration (OTP provider, length, backend). */
export function useAuthConfig() {
  return useQuery({
    queryKey: authKeys.config(),
    queryFn: ({ signal }) => getAuthConfig(signal),
    retry: false,
  });
}

/** Signed-in user session (`GET /api/auth/me`). */
export function useCurrentUser({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: authKeys.me(),
    queryFn: ({ signal }) => getCurrentUser(signal),
    enabled,
    retry: false,
  });
}

/** Ends the backend session and clears the cached user. */
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => logout(),
    onSuccess: () => {
      void queryClient.removeQueries({ queryKey: authKeys.me() });
    },
  });
}

/**
 * Silently revalidates the session. On failure the previously cached user is
 * kept, matching the old "keep current session state on transient refresh
 * failure" behaviour.
 */
export function useRefreshCurrentUser() {
  const queryClient = useQueryClient();
  return async () => {
    try {
      await queryClient.invalidateQueries({ queryKey: authKeys.me() });
    } catch {
      // Keep current session state on transient refresh failure.
    }
  };
}
