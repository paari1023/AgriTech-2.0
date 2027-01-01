import { api } from '@/lib/api';
import type { NotificationListParams, NotificationListResponse } from '../types';

export function listNotifications(params: NotificationListParams = {}, signal?: AbortSignal) {
  const search = new URLSearchParams();
  if (params.status && params.status !== 'all') search.set('status', params.status);
  if (params.category && params.category !== 'all') search.set('category', params.category);
  if (typeof params.limit === 'number') search.set('limit', String(params.limit));
  if (typeof params.offset === 'number') search.set('offset', String(params.offset));
  const qs = search.toString();
  return api.get<NotificationListResponse>(`/api/v1/notifications${qs ? `?${qs}` : ''}`, {
    signal,
  });
}

export function getUnreadNotificationCount(signal?: AbortSignal) {
  return api.get<{ unreadCount: number }>('/api/v1/notifications/unread-count', { signal });
}

export function markNotificationRead(id: string) {
  return api.post<{ ok: boolean }>(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {});
}

export function markAllNotificationsRead() {
  return api.post<{ ok: boolean; updated: number }>('/api/v1/notifications/read-all', {});
}
