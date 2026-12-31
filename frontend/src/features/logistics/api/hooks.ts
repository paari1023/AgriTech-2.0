'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TrackingTelemetry } from '@/types/driver';
import { driverApi } from '../services/driver-api';
import { vehicleOwnerApi } from '../services/vehicle-owner-api';
import {
  driverKeys,
  vehicleOwnerKeys,
  type EarningsQueryParams,
  type OwnerTransactionsQueryParams,
} from './queries';

export function useDriverOverview() {
  return useQuery({
    queryKey: driverKeys.overview(),
    queryFn: ({ signal }) => driverApi.getOverview(signal),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useDriverRoutes() {
  return useQuery({
    queryKey: driverKeys.routes(),
    queryFn: ({ signal }) => driverApi.listRoutes(signal),
  });
}

export function useDriverJobs() {
  return useQuery({
    queryKey: driverKeys.jobs(),
    queryFn: ({ signal }) => driverApi.listJobs(signal),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useDriverTracking() {
  return useQuery({
    queryKey: driverKeys.tracking(),
    queryFn: ({ signal }) => driverApi.getTracking(signal),
  });
}

export function useDriverEarnings(params: EarningsQueryParams = {}) {
  return useQuery({
    queryKey: driverKeys.earnings(params),
    queryFn: ({ signal }) => driverApi.getEarnings(params, signal),
  });
}

export function useDriverProfile({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: driverKeys.profile(),
    queryFn: ({ signal }) => driverApi.getProfile(signal),
    enabled,
  });
}

export function useDriverNotifications(enabled = true) {
  return useQuery({
    queryKey: driverKeys.notifications(),
    queryFn: ({ signal }) => driverApi.listNotifications(signal),
    enabled,
    staleTime: 0,
  });
}

function useDriverMutation<TVariables, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: driverKeys.all }),
  });
}

export function useSetDriverAvailability() {
  return useDriverMutation(driverApi.setAvailability);
}

export function useAcceptDriverOffer() {
  return useDriverMutation(driverApi.acceptOffer);
}

export function useDeclineDriverOffer() {
  return useDriverMutation(({ deliveryId, reason }: { deliveryId: string; reason?: string }) =>
    driverApi.declineOffer(deliveryId, reason),
  );
}

export function useUpdateDeliveryStatus() {
  return useDriverMutation(
    ({
      deliveryId,
      payload,
    }: {
      deliveryId: string;
      payload: Parameters<typeof driverApi.updateDeliveryStatus>[1];
    }) => driverApi.updateDeliveryStatus(deliveryId, payload),
  );
}

export function useSetLocationSharing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: driverApi.setLocationSharing,
    onSuccess: (res) => {
      queryClient.setQueryData<TrackingTelemetry | undefined>(driverKeys.tracking(), (prev) =>
        prev
          ? {
              ...prev,
              sharingEnabled: res.sharingEnabled,
              statusLabel:
                res.sharingEnabled && prev.onDuty
                  ? 'Tracking Active · On Duty'
                  : res.sharingEnabled
                    ? 'Location Enabled · Off Duty'
                    : prev.onDuty
                      ? 'Sharing Paused · On Duty'
                      : 'Tracking Paused · Off Duty',
            }
          : prev,
      );
      void queryClient.invalidateQueries({ queryKey: driverKeys.overview() });
    },
  });
}

export function useRecordTrackingPing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: driverApi.recordTrackingPing,
    onSuccess: (updated) => {
      queryClient.setQueryData(driverKeys.tracking(), updated);
    },
  });
}

export function useReportGPSIssue() {
  return useDriverMutation(driverApi.reportGPSIssue);
}

export function useUpdateDriverProfile() {
  return useDriverMutation(driverApi.updateProfile);
}

export function useMarkDriverNotificationRead() {
  return useDriverMutation(driverApi.markNotificationRead);
}

export function useVehicleOwnerOverview() {
  return useQuery({
    queryKey: vehicleOwnerKeys.overview(),
    queryFn: ({ signal }) => vehicleOwnerApi.getOverview(signal),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useOwnerVehicles() {
  return useQuery({
    queryKey: vehicleOwnerKeys.vehicles(),
    queryFn: ({ signal }) => vehicleOwnerApi.listVehicles(signal),
  });
}

export function useOwnerRentals() {
  return useQuery({
    queryKey: vehicleOwnerKeys.rentals(),
    queryFn: ({ signal }) => vehicleOwnerApi.listRentals(signal),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useOwnerTransactions(params: OwnerTransactionsQueryParams = {}) {
  return useQuery({
    queryKey: vehicleOwnerKeys.transactions(params),
    queryFn: ({ signal }) => vehicleOwnerApi.listTransactions(params, signal),
  });
}

export function useOwnerProfile() {
  return useQuery({
    queryKey: vehicleOwnerKeys.profile(),
    queryFn: ({ signal }) => vehicleOwnerApi.getProfile(signal),
  });
}

export function useOwnerNotifications(enabled = true) {
  return useQuery({
    queryKey: vehicleOwnerKeys.notifications(),
    queryFn: ({ signal }) => vehicleOwnerApi.listNotifications(signal),
    enabled,
    staleTime: 0,
  });
}

function useVehicleOwnerMutation<TVariables, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: vehicleOwnerKeys.all }),
  });
}

export function useCreateOwnerVehicle() {
  return useVehicleOwnerMutation(vehicleOwnerApi.createVehicle);
}

export function useUpdateOwnerVehicle() {
  return useVehicleOwnerMutation(
    ({
      vehicleId,
      payload,
    }: {
      vehicleId: string;
      payload: Parameters<typeof vehicleOwnerApi.updateVehicle>[1];
    }) => vehicleOwnerApi.updateVehicle(vehicleId, payload),
  );
}

export function useSetOwnerVehicleAvailability() {
  return useVehicleOwnerMutation(
    ({ vehicleId, available }: { vehicleId: string; available: boolean }) =>
      vehicleOwnerApi.setVehicleAvailability(vehicleId, available),
  );
}

export function useApproveRental() {
  return useVehicleOwnerMutation(vehicleOwnerApi.approveRental);
}

export function useDeclineRental() {
  return useVehicleOwnerMutation(({ rentalId, reason }: { rentalId: string; reason?: string }) =>
    vehicleOwnerApi.declineRental(rentalId, reason),
  );
}

export function useCompleteRentalReturn() {
  return useVehicleOwnerMutation(
    ({
      rentalId,
      payload,
    }: {
      rentalId: string;
      payload?: Parameters<typeof vehicleOwnerApi.completeRentalReturn>[1];
    }) => vehicleOwnerApi.completeRentalReturn(rentalId, payload),
  );
}

export function useUpdateOwnerProfile() {
  return useVehicleOwnerMutation(vehicleOwnerApi.updateProfile);
}

export function useSetActAsDriver() {
  return useVehicleOwnerMutation(vehicleOwnerApi.setActAsDriver);
}

export function useMarkOwnerNotificationRead() {
  return useVehicleOwnerMutation(vehicleOwnerApi.markNotificationRead);
}
