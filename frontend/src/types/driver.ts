export type DriverSection =
  'overview' | 'routes' | 'jobs' | 'tracking' | 'earnings' | 'profile' | 'settings';

export type GeoPoint = {
  lat: number;
  lng: number;
};

export type DriverDocument = {
  id: string;
  documentType: string;
  fileName: string;
  status: string;
  reviewedAt?: string;
  reviewNote?: string;
};

export type DriverProfile = {
  userId: string;
  name: string;
  mobile: string;
  email: string;
  district: string;
  city: string;
  licenceNo: string;
  issuingAuthority: string;
  vehicleClass: string;
  licenceExpiry: string | null;
  verificationStatus: 'pending' | 'verified' | 'rejected' | 'expired' | string;
  verifiedAt?: string;
  isAvailable: boolean;
  locationSharingEnabled: boolean;
  documents: DriverDocument[];
};

export type DriverNotification = {
  id: string;
  type: string;
  subjectRef?: string;
  message: string;
  sentAt?: string;
  readStatus: boolean;
};

export type RouteStop = {
  deliveryId: string;
  shipmentCode: string;
  stopOrder: number;
  locationLabel: string;
  pickupLabel: string;
  dropLabel: string;
  produceSummary: string;
  cargoQty: number;
  crateCount?: number | null;
  status: string;
  pickupPoint?: GeoPoint | null;
  dropPoint?: GeoPoint | null;
  estimatedArrivalTime?: string;
  pickupTime?: string;
  arrivalTime?: string;
  handoverTime?: string;
};

export type BatchRoute = {
  id: string;
  batchCode: string;
  title: string;
  status: string;
  produceSummary: string;
  totalCargoKg: number;
  totalDistanceKm: number;
  estimatedMinutes: number;
  stopCount: number;
  completedStops: number;
  activeStop?: RouteStop | null;
  nextStop?: RouteStop | null;
  stops: RouteStop[];
  currentPosition?: GeoPoint | null;
  lastLocationLabel?: string;
};

export type DeliveryJob = {
  id: string;
  shipmentCode: string;
  batchCode?: string;
  produceSummary: string;
  cargoQty: number;
  crateCount?: number | null;
  pickupLabel: string;
  dropLabel: string;
  distanceKm: number;
  offeredFee: number;
  currency: string;
  status: string;
  scheduledPickupAt?: string;
  offerExpiresAt?: string;
  requestedDate?: string;
  assignedDate?: string;
  completedAt?: string;
  pickupPoint?: GeoPoint | null;
  dropPoint?: GeoPoint | null;
};

export type JobsOverview = {
  available: DeliveryJob[];
  active: DeliveryJob[];
  completed: DeliveryJob[];
  counts: {
    available: number;
    active: number;
    completed: number;
  };
  eligibility?: DriverEligibility;
};

export type TrackingTelemetry = {
  sharingEnabled: boolean;
  onDuty: boolean;
  statusLabel: string;
  activeRoute?: BatchRoute | null;
  activeDeliveryId?: string;
  currentPosition?: GeoPoint | null;
  accuracyMeters?: number | null;
  speedKmh?: number | null;
  headingDeg?: number | null;
  batteryPercent?: number | null;
  signalLabel?: string;
  lastUpdatedAt?: string | null;
  authorizedRecipients: string[];
};

export type EarningsEntry = {
  id: string;
  deliveryId: string;
  shipmentCode: string;
  routeLabel: string;
  date?: string;
  produceSummary: string;
  cargoQty: number;
  distanceKm: number;
  status: 'completed' | 'paid_out' | 'pending' | string;
  amount: number;
  currency: string;
  paymentMethod?: string;
  settledAt?: string;
};

export type EarningsOverview = {
  currency: string;
  totalEarnings: number;
  completedJobsCount: number;
  pendingVerification: number;
  activeJobsCount: number;
  todayEarnings: number;
  lastPayoutAmount: number;
  lastPayoutDate?: string;
  lastPayoutMethod?: string;
  entries: EarningsEntry[];
};

export type DriverEligibility = {
  eligible: boolean;
  blockers: string[];
  primaryBlocker?: string;
  primaryMessage?: string;
  activeDeliveryCode?: string;
};

export type DriverWorkspaceOverview = {
  driver: DriverProfile;
  activeRoute?: BatchRoute | null;
  routeCount: number;
  availableOffersCount: number;
  todayEarnings: number;
  pendingEarnings: number;
  currency: string;
  unreadNotifications: number;
  recentDeliveries: EarningsEntry[];
  eligibility?: DriverEligibility;
};
