export const sellerPages = [
  {
    id: 'marketplace',
    label: 'Browse Marketplace',
    title: 'Shared Marketplace',
    subtitle:
      'Browse live agricultural listings across AgriTech and check visibility of your produce.',
  },
  {
    id: 'listings',
    label: 'My Listings',
    title: 'Product Listings',
    subtitle: 'Create, publish, and manage your produce listings and live stock.',
  },
  {
    id: 'bids',
    label: 'Buyer Bids',
    title: 'Buyer Bids',
    subtitle: 'Review and respond to incoming offers from buyers.',
  },
  {
    id: 'dispatch',
    label: 'My Orders',
    title: 'My Orders',
    subtitle:
      'Manage incoming buyer orders, filter by status, and track order progress and transport updates.',
  },
  {
    id: 'transactions',
    label: 'Transaction History',
    title: 'Transaction History',
    subtitle: 'Review confirmed sales and payment records in one place.',
  },
] as const;

export type SellerPage = (typeof sellerPages)[number]['id'];

import type { SaleType } from '@/features/market/shared/types';

export type ProductCategory = 'Vegetables' | 'Fruits' | 'Grains & Pulses' | 'Spices';
export type ListingStatus = 'draft' | 'published' | 'inactive' | 'unavailable';

export type SellerListing = {
  id: string;
  product: string;
  category?: string;
  variety?: string;
  quality?: string;
  description?: string;
  location?: string;
  nearestTown?: string;
  pickupAddress?: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  quantityKg: number;
  availableQuantityKg: number;
  minimumOrderKg?: number;
  pricePerKg: number;
  saleType?: SaleType;
  status: ListingStatus | string;
  harvestDate?: string;
  imageUrl?: string;
  listedAt: string;
  expiresAt?: string;
  updatedAt?: string;
  pendingBidCount: number;
  orderCount: number;
};

export type SellerBid = {
  id: string;
  listingId: string;
  reference: string;
  buyerId: string;
  buyerName: string;
  product: string;
  quantityKg: number;
  pricePerKg: number;
  total: number;
  status: string;
  createdAt: string;
};

export type SellerOrderStatusEvent = {
  id?: string;
  status: string;
  note?: string;
  actorId?: string;
  actorName?: string;
  recordedAt: string;
};

export type SellerOrderReview = {
  id: string;
  rating: number;
  comment?: string;
  createdAt: string;
};

export type SellerOrder = {
  id: string;
  listingId: string;
  bidId?: string;
  reference: string;
  buyerId: string;
  buyerName: string;
  buyerContact?: string;
  product: string;
  location?: string;
  pickupNearestTown?: string;
  pickupAddress?: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  quantityKg: number;
  pricePerKg: number;
  total: number;
  status: string;
  nextAllowedStatus?: string;
  canUndoReadyForPickup?: boolean;
  statusHistory?: SellerOrderStatusEvent[];
  review?: SellerOrderReview;
  deliveryAddress?: string;
  deliveryNearestTown?: string;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  notes?: string;
  createdAt: string;
  holdExpiresAt?: string;
  deliveryId?: string;
  deliveryStatus?: string;
  vehicleType?: string;
  pickupTime?: string;
  estimatedArrival?: string;
};

export type SellerDelivery = {
  id: string;
  orderId: string;
  status: string;
  vehicleType?: string;
  pickupAddress?: string;
  dropAddress?: string;
  notes?: string;
  cargoQuantityKg: number;
  requestedAt: string;
  pickupTime?: string;
  arrivalTime?: string;
  estimatedArrival?: string;
  tracking: { statusNote: string; recordedAt: string }[];
};

export type SellerTransaction = {
  id: string;
  reference: string;
  orderId?: string;
  buyerName?: string;
  product?: string;
  quantityKg?: number;
  amount: number;
  currency: string;
  paymentMethod?: string;
  status: string;
  escrowStatus?: string;
  createdAt?: string;
  receiptNumber?: string;
};

export type ProductFormValues = {
  product: string;
  category: string;
  variety: string;
  quality: string;
  description: string;
  location: string;
  nearestTown?: string;
  pickupLocationName?: string;
  pickupDistrict?: string;
  pickupAddress?: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  pricePerKg: string;
  quantityKg: string;
  minimumOrderKg: string;
  saleType: SaleType;
  status: ListingStatus;
  harvestDate: string;
  expiresAt: string;
  imageUrl: string;
};
