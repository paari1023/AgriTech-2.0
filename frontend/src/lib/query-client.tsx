'use client';

import {
  QueryClient,
  QueryClientContext,
  QueryClientProvider,
} from '@tanstack/react-query';
import { useContext, useState, type ReactNode } from 'react';
import { ApiError } from './api';

export function createAppQueryClient(): QueryClient {
  const isTest = typeof process !== 'undefined' && process.env.NODE_ENV === 'test';
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: isTest ? 0 : 30_000,
        gcTime: isTest ? Infinity : 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (isTest) return false;
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
            return false;
          }
          return failureCount < 1;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createAppQueryClient);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

/**
 * Ensures a QueryClientProvider is present in the tree. In the Next.js app this
 * reuses the root QueryProvider; in isolated component unit tests it supplies a
 * fresh per-render QueryClient without cross-test cache leaks.
 */
export function EnsureQueryProvider({ children }: { children: ReactNode }) {
  const existing = useContext(QueryClientContext);
  if (existing) return <>{children}</>;
  return <QueryProvider>{children}</QueryProvider>;
}
