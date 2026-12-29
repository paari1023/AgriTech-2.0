export const buyerPages = [
  { id: 'marketplace', label: 'Marketplace', title: 'Find fresh produce' },
  { id: 'bids', label: 'Bids & Offers', title: 'Your bids and offers' },
  { id: 'orders', label: 'Orders & Delivery', title: 'Orders and delivery' },
  { id: 'transport', label: 'Request Transport', title: 'Request transport' },
  { id: 'storage', label: 'Storage Finder', title: 'Find trusted storage' },
  { id: 'forecast', label: 'Demand Insights', title: 'Demand insights' },
  { id: 'stored-goods', label: 'Stored Goods', title: 'Your stored goods' },
  { id: 'transactions', label: 'Transactions', title: 'Transaction history' },
] as const;

export type BuyerPage = (typeof buyerPages)[number]['id'];

export type BuyerListing = {
  id: string;
  product: string;
  category?: string;
  variety?: string;
  quality?: string;
  description?: string;
  sellerId: string;
  sellerName: string;
  sellerRating?: number;
  sellerReviewCount: number;
  region?: string;
  quantityKg: number;
  availableQuantityKg: number;
  pricePerKg: number;
  status: string;
  listedAt: string;
  expiresAt?: string;
};

export type BuyerBid = {
  id: string;
  listingId: string;
  product: string;
  reference: string;
  quantityKg: number;
  pricePerKg: number;
  total: number;
  status: string;
  createdAt: string;
};

export type BuyerOrder = {
  id: string;
  listingId: string;
  bidId?: string;
  reference: string;
  product: string;
  sellerName: string;
  quantityKg: number;
  pricePerKg: number;
  total: number;
  status: string;
  deliveryAddress?: string;
  deliveryNearestTown?: string;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  pickupNearestTown?: string;
  pickupAddress?: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  notes?: string;
  review?: {
    id: string;
    rating: number;
    comment?: string;
    createdAt: string;
  };
  createdAt: string;
  holdExpiresAt?: string;
  paymentAvailable: boolean;
};
