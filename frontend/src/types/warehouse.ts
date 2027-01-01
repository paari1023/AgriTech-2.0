export type WarehouseSection =
  'settings' | 'receiving' | 'capacity' | 'reports' | 'transactions' | 'profile';

export type OperatorDocument = {
  id: string;
  documentType: string;
  fileName: string;
  status: string;
  reviewedAt?: string;
  reviewNote?: string;
};

export type OperatorNotification = {
  id: string;
  type: string;
  subjectRef?: string;
  message: string;
  sentAt?: string;
  readStatus: boolean;
};

export type OperatorProfile = {
  userId: string;
  name: string;
  mobile: string;
  email: string;
  district: string;
  city: string;
  verificationStatus: 'pending' | 'verified' | 'rejected' | string;
  documents: OperatorDocument[];
};

export type WarehouseBay = {
  id: string;
  bayCode: string;
  type: string;
  storageKind: 'cold' | 'dry' | string;
  capacityKg: number;
  currentStockKg: number;
  availability: boolean;
};

export type WarehouseRecord = {
  id: string;
  warehouseCode: string;
  warehouseName: string;
  operatorOrganization: string;
  address: string;
  registrationNumber: string;
  coldCapacityTonnes: number;
  dryCapacityTonnes: number;
  coldTempRange: string;
  totalCapacityTonnes: number;
  verificationStatus: 'pending' | 'verified' | 'rejected' | string;
  verifiedAt?: string;
  verifiedAuthority?: string;
  currentTempCelsius?: number | null;
  tempStatus: 'normal' | 'warning' | 'critical' | string;
  tempRecordedAt?: string;
  availability: boolean;
};

export type AllocatedStorageUnit = {
  id: string;
  bookingCode: string;
  bayId?: string;
  bayCode: string;
  storageKind: 'cold' | 'dry' | string;
  requestedQtyKg: number;
  allocatedQtyKg: number;
  fromDate?: string;
  toDate?: string;
  status: string;
  deallocationRequested?: boolean;
  notes?: string;
};

export type IncomingDelivery = {
  id: string;
  deliveryCode: string;
  driverName: string;
  commodity: string;
  quantityKg: number;
  deliveryStatus: 'assigned' | 'in_transit' | 'arrived' | 'completed' | string;
  handoverConfirmed: boolean;
  assignedAt?: string;
  completedAt?: string;
};

export type CapacitySnapshot = {
  warehouseCode: string;
  coldTotalTonnes: number;
  coldUsedTonnes: number;
  coldAvailableTonnes: number;
  coldOccupancyPercent: number;
  dryTotalTonnes: number;
  dryUsedTonnes: number;
  dryAvailableTonnes: number;
  dryOccupancyPercent: number;
  totalCapacityTonnes: number;
  totalUsedTonnes: number;
  totalOccupancyPercent: number;
  currentTempCelsius?: number | null;
  tempStatus: 'normal' | 'warning' | 'critical' | string;
  snapshotAt: string;
  bays?: WarehouseBay[];
  allocatedUnits?: AllocatedStorageUnit[];
};

export type WarehouseSettingsOverview = {
  operator: OperatorProfile;
  warehouse?: WarehouseRecord | null;
  warehouses?: WarehouseRecord[];
  capacity: CapacitySnapshot;
  bays: WarehouseBay[];
  unreadNotifications: number;
};

export type StockMovement = {
  id: string;
  movementCode: string;
  lotRef: string;
  commodity: string;
  movementType: 'in' | 'out' | string;
  postingStatus: 'draft' | 'posted' | string;
  quantityKg: number;
  balanceAfterKg?: number | null;
  bayLabel: string;
  storageKind: 'cold' | 'dry' | string;
  ownerOrderRef?: string;
  conditionNote?: string;
  receivedByLabel?: string;
  recordedAt: string;
};

export type StorageBookingSummary = {
  id: string;
  bookingCode: string;
  warehouseCode: string;
  requestedQtyKg: number;
  durationDays: number;
  plannedFee: number;
  currency: string;
  status: string;
  providerPaymentState: string;
  escrowStatus: string;
  notes?: string;
};

export type IncomingStorageBooking = {
  id: string;
  bookingCode: string;
  buyerName: string;
  bayCode: string;
  storageKind: 'cold' | 'dry' | string;
  requestedQtyKg: number;
  allocatedQtyKg: number;
  fromDate?: string;
  toDate?: string;
  durationDays: number;
  status: string;
  notes?: string;
};

export type ReceivingOverview = {
  warehouse?: WarehouseRecord | null;
  bays: WarehouseBay[];
  draftReceipts: StockMovement[];
  incomingDeliveries?: IncomingDelivery[];
  incomingBookings?: IncomingStorageBooking[];
  plannedBooking?: StorageBookingSummary | null;
};

export type StorageFeeTransaction = {
  id: string;
  bookingCode: string;
  reference: string;
  date: string;
  amount: number;
  currency: string;
  direction: string;
  feeType: string;
  paymentStatus: string;
  paymentMethod?: string;
};

export type TransactionHistoryOverview = {
  currency: string;
  entries: StorageFeeTransaction[];
  futureBookings: StorageBookingSummary[];
};
