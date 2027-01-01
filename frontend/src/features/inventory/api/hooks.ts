'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { warehouseApi } from '../services/warehouse-api';
import {
  warehouseKeys,
  type PostedMovementListParams,
  type TransactionListParams,
} from './queries';

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export function useWarehouseSettings(warehouseId?: string) {
  return useQuery({
    queryKey: warehouseKeys.settings(warehouseId),
    queryFn: ({ signal }) => warehouseApi.getSettings(warehouseId, signal),
  });
}

export function useWarehouseReceiving(warehouseId?: string) {
  return useQuery({
    queryKey: warehouseKeys.receiving(warehouseId),
    queryFn: ({ signal }) => warehouseApi.getReceiving(warehouseId, signal),
  });
}

export function useWarehouseCapacity(warehouseId?: string) {
  return useQuery({
    queryKey: warehouseKeys.capacity(warehouseId),
    queryFn: ({ signal }) => warehouseApi.getCapacity(warehouseId, signal),
  });
}

export function usePostedMovements(params: PostedMovementListParams = {}) {
  return useQuery({
    queryKey: warehouseKeys.movements(params),
    queryFn: ({ signal }) => warehouseApi.listPostedMovements(params, signal),
  });
}

export function useWarehouseTransactions(params: TransactionListParams = {}) {
  return useQuery({
    queryKey: warehouseKeys.transactions(params),
    queryFn: ({ signal }) => warehouseApi.listTransactions(params, signal),
  });
}

export function useWarehouseProfile() {
  return useQuery({
    queryKey: warehouseKeys.profile(),
    queryFn: ({ signal }) => warehouseApi.getProfile(signal),
  });
}

/**
 * The notification popover only loads while open; each opening refetches so the
 * list stays as fresh as the previous manual fetch-per-open behaviour.
 */
export function useWarehouseNotifications({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: warehouseKeys.notifications(),
    queryFn: ({ signal }) => warehouseApi.listNotifications(signal),
    enabled,
    staleTime: 0,
  });
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

/** Posted stock changes ripple into receiving, capacity, and both ledger views. */
function useInvalidateMovementData() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: warehouseKeys.receiving() });
    void queryClient.invalidateQueries({ queryKey: warehouseKeys.capacity() });
    void queryClient.invalidateQueries({ queryKey: warehouseKeys.transactions() });
    void queryClient.invalidateQueries({ queryKey: warehouseKeys.movements() });
  };
}

export function useSaveWarehouseSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: warehouseApi.saveSettings,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
    },
  });
}

export function useCreateWarehouse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: warehouseApi.createWarehouse,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
    },
  });
}

export function useRecordGoodsReceived() {
  const invalidate = useInvalidateMovementData();
  return useMutation({
    mutationFn: warehouseApi.recordGoodsReceived,
    onSuccess: invalidate,
  });
}

export function useRecordStockMovement() {
  const invalidate = useInvalidateMovementData();
  return useMutation({
    mutationFn: warehouseApi.recordMovement,
    onSuccess: invalidate,
  });
}

export function useConfirmWarehouseHandover() {
  const invalidate = useInvalidateMovementData();
  return useMutation({
    mutationFn: warehouseApi.confirmHandover,
    onSuccess: invalidate,
  });
}

export function useApproveStorageBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: warehouseApi.approveBooking,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.receiving() });
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.capacity() });
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
    },
  });
}

export function useDeclineStorageBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: warehouseApi.declineBooking,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.receiving() });
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.capacity() });
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
    },
  });
}

export function useApproveDeallocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: warehouseApi.approveDeallocation,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.capacity() });
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
    },
  });
}

export function useUpdateWarehouseProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: warehouseApi.updateProfile,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.profile() });
      // The workspace header shows operator identity from the settings overview.
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
    },
  });
}

export function useUploadWarehouseDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: warehouseApi.uploadDocument,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.profile() });
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
    },
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: warehouseApi.markNotificationRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.notifications() });
      // The top-bar unread badge comes from the settings overview.
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.settings() });
    },
  });
}
