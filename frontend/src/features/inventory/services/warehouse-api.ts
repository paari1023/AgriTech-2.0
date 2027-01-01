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

function withWarehouseQuery(path: string, warehouseId?: string): string {
  if (!warehouseId) return path;
  const search = new URLSearchParams({ warehouseId });
  return `${path}?${search.toString()}`;
}

export const warehouseApi = {
  getSettings: (warehouseId?: string, signal?: AbortSignal) =>
    api.get<WarehouseSettingsOverview>(
      withWarehouseQuery('/api/inventory/warehouse/settings', warehouseId),
      { signal },
    ),

  saveSettings: (payload: {
    warehouseId?: string;
    warehouseName: string;
    operatorOrganization?: string;
    address: string;
    registrationNumber?: string;
    coldCapacityTonnes: number;
    dryCapacityTonnes: number;
    coldTempRange: string;
  }) =>
    api.put<WarehouseSettingsOverview>('/api/inventory/warehouse/settings', {
      ...payload,
      operatorOrganization: payload.operatorOrganization ?? '',
      registrationNumber: payload.registrationNumber ?? '',
    }),

  createWarehouse: (payload: {
    warehouseName: string;
    operatorOrganization?: string;
    address: string;
    registrationNumber?: string;
    coldCapacityTonnes: number;
    dryCapacityTonnes: number;
    coldTempRange: string;
  }) =>
    api.post<WarehouseSettingsOverview>('/api/inventory/warehouse/warehouses', {
      ...payload,
      operatorOrganization: payload.operatorOrganization ?? '',
      registrationNumber: payload.registrationNumber ?? '',
    }),

  getReceiving: (warehouseId?: string, signal?: AbortSignal) =>
    api.get<ReceivingOverview>(
      withWarehouseQuery('/api/inventory/warehouse/receiving', warehouseId),
      { signal },
    ),

  confirmHandover: (deliveryId: string) =>
    api.post<{ ok: boolean }>(
      `/api/inventory/warehouse/incoming/${encodeURIComponent(deliveryId)}/confirm-handover`,
      {},
    ),

  approveBooking: (bookingId: string) =>
    api.post<{ ok: boolean }>(
      `/api/inventory/warehouse/bookings/${encodeURIComponent(bookingId)}/approve`,
      {},
    ),

  declineBooking: (bookingId: string) =>
    api.post<{ ok: boolean }>(
      `/api/inventory/warehouse/bookings/${encodeURIComponent(bookingId)}/decline`,
      {},
    ),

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

  getCapacity: (warehouseId?: string, signal?: AbortSignal) =>
    api.get<CapacitySnapshot>(
      withWarehouseQuery('/api/inventory/warehouse/capacity', warehouseId),
      { signal },
    ),

  approveDeallocation: (bookingId: string) =>
    api.post<{ ok: boolean }>(
      `/api/inventory/warehouse/allocations/${encodeURIComponent(bookingId)}/approve-deallocate`,
      {},
    ),

  listPostedMovements: (
    params: { warehouseId?: string; q?: string; type?: string } = {},
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams();
    if (params.warehouseId) search.set('warehouseId', params.warehouseId);
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.type && params.type !== 'all') search.set('type', params.type);
    const qs = search.toString();
    return api.get<{ movements: StockMovement[] }>(
      `/api/inventory/warehouse/movements${qs ? `?${qs}` : ''}`,
      { signal },
    );
  },

  reportUrl: (params: { warehouseId?: string; q?: string; type?: string } = {}) => {
    const search = new URLSearchParams();
    if (params.warehouseId) search.set('warehouseId', params.warehouseId);
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.type && params.type !== 'all') search.set('type', params.type);
    const qs = search.toString();
    return `/api/inventory/warehouse/report${qs ? `?${qs}` : ''}`;
  },

  listTransactions: (
    params: {
      warehouseId?: string;
      q?: string;
      range?: string;
      type?: string;
      status?: string;
    } = {},
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams();
    if (params.warehouseId) search.set('warehouseId', params.warehouseId);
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

  uploadDocument: (payload: { documentType: string; fileName: string }) =>
    api.post<{ document: { id: string; documentType: string; fileName: string; status: string } }>(
      '/api/inventory/warehouse/documents',
      payload,
    ),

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
