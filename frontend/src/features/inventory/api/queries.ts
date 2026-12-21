/**
 * Typed query-key factory for the Warehouse Operator (Inventory) module.
 *
 * Conventions:
 * - `all` is the module root: invalidate it to drop every cached warehouse query.
 * - List keys embed their filter arguments so each filter combination caches separately.
 * - Detail keys (settings, receiving, capacity, profile, notifications) are singletons.
 */

export type PostedMovementListParams = {
  q?: string;
  type?: string;
};

export type TransactionListParams = {
  q?: string;
  range?: string;
  type?: string;
  status?: string;
};

export const warehouseKeys = {
  all: ['warehouse'] as const,

  settings: () => [...warehouseKeys.all, 'settings'] as const,

  receiving: () => [...warehouseKeys.all, 'receiving'] as const,

  capacity: () => [...warehouseKeys.all, 'capacity'] as const,

  movements: (params: PostedMovementListParams = {}) =>
    [...warehouseKeys.all, 'movements', params] as const,

  transactions: (params: TransactionListParams = {}) =>
    [...warehouseKeys.all, 'transactions', params] as const,

  profile: () => [...warehouseKeys.all, 'profile'] as const,

  notifications: () => [...warehouseKeys.all, 'notifications'] as const,
};
