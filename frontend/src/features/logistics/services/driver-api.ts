import { api } from '@/lib/api';
import type {
  BatchRoute,
  DriverNotification,
  DriverProfile,
  DriverWorkspaceOverview,
  EarningsOverview,
  JobsOverview,
  TrackingTelemetry,
} from '@/types/driver';

export const driverApi = {
  getOverview: (signal?: AbortSignal) =>
    api.get<DriverWorkspaceOverview>('/api/logistics/driver/overview', { signal }),

  listRoutes: (signal?: AbortSignal) =>
    api.get<{ routes: BatchRoute[] }>('/api/logistics/driver/routes', { signal }),

  listJobs: (signal?: AbortSignal) =>
    api.get<JobsOverview>('/api/logistics/driver/jobs', { signal }),

  acceptOffer: (deliveryId: string) =>
    api.post<{ ok: boolean; deliveryId: string; status: string }>(
      `/api/logistics/driver/jobs/${encodeURIComponent(deliveryId)}/accept`,
      {},
    ),

  declineOffer: (deliveryId: string, reason = '') =>
    api.post<{ ok: boolean; deliveryId: string }>(
      `/api/logistics/driver/jobs/${encodeURIComponent(deliveryId)}/decline`,
      reason ? { reason } : {},
    ),

  updateDeliveryStatus: (
    deliveryId: string,
    payload: {
      status: 'in_transit' | 'arrived' | 'completed';
      receivedQty?: number;
      note?: string;
    },
  ) =>
    api.patch<{ ok: boolean; deliveryId: string; status: string }>(
      `/api/logistics/driver/jobs/${encodeURIComponent(deliveryId)}/status`,
      payload,
    ),

  getTracking: (signal?: AbortSignal) =>
    api.get<TrackingTelemetry>('/api/logistics/driver/tracking', { signal }),

  setLocationSharing: (enabled: boolean) =>
    api.put<{ ok: boolean; sharingEnabled: boolean }>('/api/logistics/driver/tracking/sharing', {
      enabled,
    }),

  recordTrackingPing: (payload: {
    deliveryId?: string;
    lat: number;
    lng: number;
    accuracyMeters?: number;
    speedKmh?: number;
    headingDeg?: number;
    batteryPercent?: number;
    signalLabel?: string;
    statusNote?: string;
  }) => api.post<TrackingTelemetry>('/api/logistics/driver/tracking/ping', payload),

  reportGPSIssue: (payload: {
    deliveryId?: string;
    routeId?: string;
    issueType: string;
    description: string;
  }) =>
    api.post<{ ok: boolean; issueId: string }>('/api/logistics/driver/tracking/issues', payload),

  getEarnings: (params: { q?: string; status?: string } = {}, signal?: AbortSignal) => {
    const search = new URLSearchParams();
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.status && params.status !== 'all') search.set('status', params.status);
    const qs = search.toString();
    return api.get<EarningsOverview>(`/api/logistics/driver/earnings${qs ? `?${qs}` : ''}`, {
      signal,
    });
  },

  getProfile: (signal?: AbortSignal) =>
    api.get<{ profile: DriverProfile }>('/api/logistics/driver/profile', { signal }),

  updateProfile: (payload: {
    name: string;
    email: string;
    licenceNo: string;
    issuingAuthority: string;
    vehicleClass: string;
    licenceExpiry: string | null;
  }) => api.put<{ profile: DriverProfile }>('/api/logistics/driver/profile', payload),

  setAvailability: (available: boolean) =>
    api.put<{ ok: boolean; isAvailable: boolean }>('/api/logistics/driver/availability', {
      available,
    }),

  listNotifications: (signal?: AbortSignal) =>
    api.get<{ notifications: DriverNotification[] }>('/api/logistics/driver/notifications', {
      signal,
    }),

  markNotificationRead: (id: string) =>
    api.post<{ ok: boolean }>(
      `/api/logistics/driver/notifications/${encodeURIComponent(id)}/read`,
      {},
    ),

  uploadDocument: async (documentType: 'licence_front' | 'licence_back', file: File) => {
    const form = new FormData();
    form.set('documentType', documentType);
    form.set('file', file);
    const res = await fetch('/api/logistics/driver/documents', {
      method: 'POST',
      credentials: 'include',
      body: form,
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; document?: unknown };
    if (!res.ok) {
      throw new Error(body.error || 'Document upload failed.');
    }
    return body;
  },

  getDocumentSignedUrl: (docId: string) =>
    api.get<{ url: string; expiresIn: number }>(
      `/api/logistics/driver/documents/${encodeURIComponent(docId)}/signed-url`,
    ),

  deleteDocument: (docId: string) =>
    api.delete<{ ok: boolean }>(`/api/logistics/driver/documents/${encodeURIComponent(docId)}`),
};
