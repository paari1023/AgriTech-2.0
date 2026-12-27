import { api } from '@/lib/api';
import type { DriverNotification } from '@/types/driver';
import type {
  FleetVehicle,
  OwnerProfile,
  OwnerTransactionsOverview,
  RentalsOverview,
  VehicleOwnerOverview,
} from '@/types/vehicle-owner';

export const vehicleOwnerApi = {
  getOverview: (signal?: AbortSignal) =>
    api.get<VehicleOwnerOverview>('/api/logistics/vehicle-owner/overview', { signal }),

  listVehicles: (signal?: AbortSignal) =>
    api.get<{ vehicles: FleetVehicle[] }>('/api/logistics/vehicle-owner/vehicles', { signal }),

  createVehicle: (payload: {
    vehicleName: string;
    vehicleNo: string;
    vehicleType: string;
    capacityKg: number;
    operatingRegion: string;
    dailyRate: number;
    availability?: boolean;
  }) => api.post<{ vehicle: FleetVehicle }>('/api/logistics/vehicle-owner/vehicles', payload),

  updateVehicle: (
    vehicleId: string,
    payload: {
      vehicleName: string;
      vehicleNo: string;
      vehicleType: string;
      capacityKg: number;
      operatingRegion: string;
      dailyRate: number;
      availability: boolean;
    },
  ) =>
    api.put<{ vehicle: FleetVehicle }>(
      `/api/logistics/vehicle-owner/vehicles/${encodeURIComponent(vehicleId)}`,
      payload,
    ),

  setVehicleAvailability: (vehicleId: string, available: boolean) =>
    api.put<{ vehicle: FleetVehicle }>(
      `/api/logistics/vehicle-owner/vehicles/${encodeURIComponent(vehicleId)}/availability`,
      { available },
    ),

  listRentals: (signal?: AbortSignal) =>
    api.get<RentalsOverview>('/api/logistics/vehicle-owner/rentals', { signal }),

  approveRental: (rentalId: string) =>
    api.post<{ ok: boolean; rentalId: string; status: string }>(
      `/api/logistics/vehicle-owner/rentals/${encodeURIComponent(rentalId)}/approve`,
      {},
    ),

  declineRental: (rentalId: string, reason = '') =>
    api.post<{ ok: boolean; rentalId: string; status: string }>(
      `/api/logistics/vehicle-owner/rentals/${encodeURIComponent(rentalId)}/decline`,
      reason ? { reason } : {},
    ),

  completeRentalReturn: (
    rentalId: string,
    payload: { odometerKm?: number; conditionNote?: string } = {},
  ) =>
    api.post<{ ok: boolean; rentalId: string; status: string }>(
      `/api/logistics/vehicle-owner/rentals/${encodeURIComponent(rentalId)}/complete-return`,
      payload,
    ),

  listTransactions: (
    params: { q?: string; status?: string; range?: string } = {},
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams();
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.status && params.status !== 'all') search.set('status', params.status);
    if (params.range && params.range !== 'all') search.set('range', params.range);
    const qs = search.toString();
    return api.get<OwnerTransactionsOverview>(
      `/api/logistics/vehicle-owner/transactions${qs ? `?${qs}` : ''}`,
      { signal },
    );
  },

  getProfile: (signal?: AbortSignal) =>
    api.get<{ profile: OwnerProfile }>('/api/logistics/vehicle-owner/profile', { signal }),

  updateProfile: (payload: { name: string; email: string }) =>
    api.put<{ profile: OwnerProfile }>('/api/logistics/vehicle-owner/profile', payload),

  setActAsDriver: (enabled: boolean) =>
    api.put<{ ok: boolean; alsoActAsDriver: boolean }>(
      '/api/logistics/vehicle-owner/act-as-driver',
      { enabled },
    ),

  listNotifications: (signal?: AbortSignal) =>
    api.get<{ notifications: DriverNotification[] }>('/api/logistics/vehicle-owner/notifications', {
      signal,
    }),

  markNotificationRead: (id: string) =>
    api.post<{ ok: boolean }>(
      `/api/logistics/vehicle-owner/notifications/${encodeURIComponent(id)}/read`,
      {},
    ),

  listVehicleDocuments: (vehicleId: string, signal?: AbortSignal) =>
    api.get<{
      documents: Array<{
        id: string;
        documentType: string;
        fileName: string;
        status: string;
        rejectionReason?: string;
        expiryDate?: string | null;
      }>;
    }>(`/api/logistics/vehicle-owner/vehicles/${encodeURIComponent(vehicleId)}/documents`, {
      signal,
    }),

  uploadVehicleDocument: async (
    vehicleId: string,
    documentType: 'registration_book' | 'insurance' | 'revenue_license',
    file: File,
    expiryDate?: string,
  ) => {
    const form = new FormData();
    form.set('documentType', documentType);
    form.set('file', file);
    if (expiryDate) form.set('expiryDate', expiryDate);
    const res = await fetch(
      `/api/logistics/vehicle-owner/vehicles/${encodeURIComponent(vehicleId)}/documents`,
      {
        method: 'POST',
        credentials: 'include',
        body: form,
      },
    );
    const body = (await res.json().catch(() => ({}))) as { error?: string; document?: unknown };
    if (!res.ok) {
      throw new Error(body.error || 'Vehicle document upload failed.');
    }
    return body;
  },

  getVehicleDocumentSignedUrl: (vehicleId: string, docId: string) =>
    api.get<{ url: string; expiresIn: number }>(
      `/api/logistics/vehicle-owner/vehicles/${encodeURIComponent(vehicleId)}/documents/${encodeURIComponent(docId)}/signed-url`,
    ),

  deleteVehicleDocument: (vehicleId: string, docId: string) =>
    api.delete<{ ok: boolean }>(
      `/api/logistics/vehicle-owner/vehicles/${encodeURIComponent(vehicleId)}/documents/${encodeURIComponent(docId)}`,
    ),
};
