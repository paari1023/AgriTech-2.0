export type MarketplaceRole = 'buyer' | 'seller';

export type SaleType = 'direct' | 'bid';
export type SaleTypeFilter = 'all' | 'direct' | 'bid';

export type CartItem = {
  listing: MarketplaceListing;
  quantityKg: number;
};

export type SellerReview = {
  id: string;
  product: string;
  reviewerName: string;
  rating: number;
  comment?: string;
  createdAt: string;
};

export type MarketplaceListing = {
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
  minimumOrderKg?: number;
  pricePerKg: number;
  saleType?: SaleType;
  status: string;
  harvestDate?: string;
  imageUrl?: string;
  listedAt: string;
  expiresAt?: string;
  reviews?: SellerReview[];
};

export type MarketplaceListingPage = {
  items: MarketplaceListing[];
  page: number;
  pageSize: number;
  totalItems: number;
};

export const MARKETPLACE_CATEGORIES = [
  'Vegetables',
  'Fruits',
  'Grains & Pulses',
  'Spices',
] as const;

export const SRI_LANKAN_DISTRICTS = [
  'Ampara',
  'Anuradhapura',
  'Badulla',
  'Batticaloa',
  'Colombo',
  'Galle',
  'Gampaha',
  'Hambantota',
  'Jaffna',
  'Kalutara',
  'Kandy',
  'Kegalle',
  'Kilinochchi',
  'Kurunegala',
  'Mannar',
  'Matale',
  'Matara',
  'Monaragala',
  'Mullaitivu',
  'Nuwara Eliya',
  'Polonnaruwa',
  'Puttalam',
  'Ratnapura',
  'Trincomalee',
  'Vavuniya',
] as const;

export const SALE_TYPE_OPTIONS: { value: SaleTypeFilter; label: string }[] = [
  { value: 'all', label: 'All sale types' },
  { value: 'direct', label: 'Direct Buy' },
  { value: 'bid', label: 'Bid' },
];

export const LISTING_SALE_TYPE_OPTIONS: { value: SaleType; label: string }[] = [
  { value: 'direct', label: 'Direct Buy' },
  { value: 'bid', label: 'Enable Bidding' },
];

export function getListingSaleType(listing: MarketplaceListing): SaleType {
  if (listing.saleType === 'bid') {
    return 'bid';
  }
  return 'direct';
}

export function listingSupportsDirectBuy(listing: MarketplaceListing): boolean {
  return getListingSaleType(listing) === 'direct';
}

export function listingSupportsBidding(listing: MarketplaceListing): boolean {
  return getListingSaleType(listing) === 'bid';
}

export const PRODUCE_IMAGE_PRESETS = [
  { label: 'Default produce', url: '/assets/produce-generic.svg' },
  { label: 'Tomatoes', url: '/assets/produce-tomatoes.jpg' },
  { label: 'Carrots', url: '/assets/produce-carrots.jpg' },
  { label: 'Green beans / chilli', url: '/assets/produce-beans.jpg' },
  { label: 'Vegetable crates', url: '/assets/vegetable-crates.jpg' },
] as const;
