export type EarningsQueryParams = { q?: string; status?: string };
export type OwnerTransactionsQueryParams = { q?: string; status?: string; range?: string };

export const driverKeys = {
  all: ['logistics', 'driver'] as const,
  overview: () => [...driverKeys.all, 'overview'] as const,
  routes: () => [...driverKeys.all, 'routes'] as const,
  jobs: () => [...driverKeys.all, 'jobs'] as const,
  tracking: () => [...driverKeys.all, 'tracking'] as const,
  earnings: (params: EarningsQueryParams = {}) => [...driverKeys.all, 'earnings', params] as const,
  profile: () => [...driverKeys.all, 'profile'] as const,
  notifications: () => [...driverKeys.all, 'notifications'] as const,
};

export const vehicleOwnerKeys = {
  all: ['logistics', 'vehicle-owner'] as const,
  overview: () => [...vehicleOwnerKeys.all, 'overview'] as const,
  vehicles: () => [...vehicleOwnerKeys.all, 'vehicles'] as const,
  rentals: () => [...vehicleOwnerKeys.all, 'rentals'] as const,
  transactions: (params: OwnerTransactionsQueryParams = {}) =>
    [...vehicleOwnerKeys.all, 'transactions', params] as const,
  profile: () => [...vehicleOwnerKeys.all, 'profile'] as const,
  notifications: () => [...vehicleOwnerKeys.all, 'notifications'] as const,
};
