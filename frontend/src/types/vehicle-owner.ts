import type { DriverDocument } from './driver';

export type OwnerSection =
  'overview' | 'vehicles' | 'rentals' | 'transactions' | 'profile' | 'settings';

export type OwnerProfile = {
  userId: string;
  name: string;
  mobile: string;
  email: string;
  district: string;
  city: string;
  verificationStatus: 'pending' | 'verified' | 'rejected' | string;
  verifiedVehiclesCount: number;
  totalVehiclesCount: number;
  alsoActAsDriver: boolean;
  hasDriverRole: boolean;
  documents: DriverDocument[];
};

export type FleetVehicle = {
  id: string;
  vehicleNo: string;
  vehicleName: string;
  vehicleType: string;
  capacityKg: number;
  operatingRegion: string;
  dailyRate: number;
  currency: string;
  availability: boolean;
  verificationStatus: 'pending' | 'verified' | 'rejected' | string;
  rentalState: 'available' | 'rented_out' | 'docs_pending' | 'unavailable' | string;
  documentsCount?: number;
  hasRejectedDoc?: boolean;
  hasExpiredDoc?: boolean;
  docIssueReason?: string;
  activeRentalId?: string;
  activeRentalCode?: string;
  currentRenterName?: string;
  currentReturnDueAt?: string;
};

export type VehicleRental = {
  id: string;
  rentalCode: string;
  vehicleId: string;
  vehicleName: string;
  vehicleNo: string;
  renterId: string;
  renterName: string;
  renterVerified: boolean;
  renterRating?: number | null;
  startAt: string;
  endAt: string;
  purpose: string;
  dailyRate: number;
  totalAmount: number;
  currency: string;
  status: 'pending' | 'active' | 'completed' | 'declined' | 'cancelled' | string;
  paymentStatus: 'unpaid' | 'held' | 'released' | 'paid_out' | 'refunded' | string;
  handoverAt?: string;
  returnedAt?: string;
  returnOdometerKm?: number | null;
  returnConditionNote?: string;
  declineReason?: string;
  receiptReference?: string;
  paidOutAt?: string;
  createdAt: string;
};

export type RentalsOverview = {
  all: VehicleRental[];
  pending: VehicleRental[];
  active: VehicleRental[];
  completed: VehicleRental[];
  counts: {
    all: number;
    pending: number;
    active: number;
    completed: number;
  };
};

export type OwnerTransactionsOverview = {
  currency: string;
  recordedIncome: number;
  heldAmount: number;
  releasedAmount: number;
  paidOutAmount: number;
  entries: VehicleRental[];
  pendingOffers: VehicleRental[];
};

export type VehicleOwnerOverview = {
  owner: OwnerProfile;
  activeRental?: VehicleRental | null;
  totalVehicles: number;
  availableVehicles: number;
  rentedOutVehicles: number;
  pendingVehicles: number;
  pendingRequestsCount: number;
  latestPendingRequest?: VehicleRental | null;
  recordedRentalIncome: number;
  heldAmount: number;
  currency: string;
  unreadNotifications: number;
  recentRentals: VehicleRental[];
};
