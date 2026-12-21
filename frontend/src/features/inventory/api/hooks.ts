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

export function useWarehouseSettings() {
  return useQuery({
    queryKey: warehouseKeys.settings(),
    queryFn: ({ signal }) => warehouseApi.getSettings(signal),
  });
}

export function useWarehouseReceiving() {
  return useQuery({
    queryKey: warehouseKeys.receiving(),
    queryFn: ({ signal }) => warehouseApi.getReceiving(signal),
  });
}

export function useWarehouseCapacity() {
  return useQuery({
    queryKey: warehouseKeys.capacity(),
    queryFn: ({ signal }) => warehouseApi.getCapacity(signal),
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
