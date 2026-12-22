import { api } from '@/lib/api';
import type {
  CapacitySnapshot,
  OperatorNotification,
  OperatorProfile,
  ReceivingOverview,
  StockMovement,
  TransactionHistoryOverview,
  WarehouseSettingsOverview,
} from '@/types/warehouse';

export const warehouseApi = {
  getSettings: (signal?: AbortSignal) =>
    api.get<WarehouseSettingsOverview>('/api/inventory/warehouse/settings', { signal }),

  saveSettings: (payload: {
    warehouseName: string;
    operatorOrganization: string;
    address: string;
    registrationNumber: string;
    coldCapacityTonnes: number;
    dryCapacityTonnes: number;
    coldTempRange: string;
  }) => api.put<WarehouseSettingsOverview>('/api/inventory/warehouse/settings', payload),

  getReceiving: (signal?: AbortSignal) =>
    api.get<ReceivingOverview>('/api/inventory/warehouse/receiving', { signal }),

  recordGoodsReceived: (payload: {
    quantityKg: number;
    lotRef: string;
    commodity: string;
    storageKind: 'cold' | 'dry';
    bayLabel: string;
    conditionNote?: string;
    receivedByLabel?: string;
    postingStatus?: 'draft' | 'posted';
  }) =>
    api.post<{ movement: StockMovement }>('/api/inventory/warehouse/receiving/goods', {
      ...payload,
      movementType: 'in',
      postingStatus: payload.postingStatus ?? 'draft',
    }),

  recordMovement: (payload: {
    movementType: 'in' | 'out';
    postingStatus: 'draft' | 'posted';
    quantityKg: number;
    lotRef: string;
    commodity: string;
    storageKind: 'cold' | 'dry';
    bayLabel: string;
    ownerOrderRef?: string;
    conditionNote?: string;
  }) => api.post<{ movement: StockMovement }>('/api/inventory/warehouse/movements', payload),

  getCapacity: (signal?: AbortSignal) =>
    api.get<CapacitySnapshot>('/api/inventory/warehouse/capacity', { signal }),

  listPostedMovements: (params: { q?: string; type?: string } = {}, signal?: AbortSignal) => {
    const search = new URLSearchParams();
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.type && params.type !== 'all') search.set('type', params.type);
    const qs = search.toString();
    return api.get<{ movements: StockMovement[] }>(
      `/api/inventory/warehouse/movements${qs ? `?${qs}` : ''}`,
      { signal },
    );
  },

  reportUrl: (params: { q?: string; type?: string } = {}) => {
    const search = new URLSearchParams();
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.type && params.type !== 'all') search.set('type', params.type);
    const qs = search.toString();
    return `/api/inventory/warehouse/report${qs ? `?${qs}` : ''}`;
  },

  listTransactions: (
    params: { q?: string; range?: string; type?: string; status?: string } = {},
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams();
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.range && params.range !== 'all') search.set('range', params.range);
    if (params.type && params.type !== 'all') search.set('type', params.type);
    if (params.status && params.status !== 'all') search.set('status', params.status);
    const qs = search.toString();
    return api.get<TransactionHistoryOverview>(
      `/api/inventory/warehouse/transactions${qs ? `?${qs}` : ''}`,
      { signal },
    );
  },

  getProfile: (signal?: AbortSignal) =>
    api.get<{ profile: OperatorProfile }>('/api/inventory/warehouse/profile', { signal }),

  updateProfile: (payload: { name: string; email: string }) =>
    api.put<{ profile: OperatorProfile }>('/api/inventory/warehouse/profile', payload),

  listNotifications: (signal?: AbortSignal) =>
    api.get<{ notifications: OperatorNotification[] }>('/api/inventory/warehouse/notifications', {
      signal,
    }),

  markNotificationRead: (id: string) =>
    api.post<{ ok: boolean }>(
      `/api/inventory/warehouse/notifications/${encodeURIComponent(id)}/read`,
      {},
    ),
};
