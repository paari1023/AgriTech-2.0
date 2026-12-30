import type { SharedLocationValue } from '@/components/maps/google-address-picker';

export type CheckoutMode = 'order' | 'storage';

export type DeliveryMethod = 'self_pickup' | 'delivery' | 'vehicle_rental';

export type StorageTypeOption = 'ambient' | 'cold' | 'dry' | 'controlled_atmosphere';

export type CheckoutItemSummary = {
  id: string;
  label: string;
  quantity?: string;
  subtotalLkr?: number;
};

export type CheckoutSubmission = {
  mode: CheckoutMode;
  buyerName: string;
  buyerPhone: string;
  buyerEmail?: string;
  deliveryMethod: DeliveryMethod;
  pickupLocation?: string;
  dropLocation?: SharedLocationValue;
  landmarkNote?: string;
  vehiclePreference?: string;
  rentalStartDate?: string;
  rentalDurationDays?: number;
  wantsStorage: boolean;
  storageType?: StorageTypeOption;
  storageDurationDays?: number;
  storageNotes?: string;
  notes?: string;
};
