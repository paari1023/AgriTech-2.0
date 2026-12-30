'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notifications-api';
import type { NotificationListParams, NotificationListResponse } from '../types';
import { notificationKeys } from './queries';

const UNREAD_POLL_INTERVAL_MS = 30_000;

export function useNotifications(
  params: NotificationListParams = {},
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: notificationKeys.list(params),
    queryFn: ({ signal }) => listNotifications(params, signal),
    enabled,
  });
}

export function useUnreadNotificationCount({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: notificationKeys.unreadCount(),
    queryFn: ({ signal }) => getUnreadNotificationCount(signal),
    enabled,
    refetchInterval: UNREAD_POLL_INTERVAL_MS,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });

      queryClient.setQueriesData<NotificationListResponse>(
        { queryKey: notificationKeys.lists() },
        (current) => {
          if (!current) return current;
          let changed = false;
          const items = current.items.map((item) => {
            if (item.id === id && !item.readStatus) {
              changed = true;
              return { ...item, readStatus: true };
            }
            return item;
          });
          if (!changed) return current;
          return {
            ...current,
            items,
            unreadCount: Math.max(0, current.unreadCount - 1),
          };
        },
      );

      queryClient.setQueryData<{ unreadCount: number }>(
        notificationKeys.unreadCount(),
        (current) => (current ? { unreadCount: Math.max(0, current.unreadCount - 1) } : current),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });

      queryClient.setQueriesData<NotificationListResponse>(
        { queryKey: notificationKeys.lists() },
        (current) =>
          current
            ? {
                ...current,
                items: current.items.map((item) => ({ ...item, readStatus: true })),
                unreadCount: 0,
              }
            : current,
      );

      queryClient.setQueryData<{ unreadCount: number }>(notificationKeys.unreadCount(), {
        unreadCount: 0,
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}
