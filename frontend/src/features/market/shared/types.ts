export type MarketplaceRole = 'buyer' | 'seller';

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

export const PRODUCE_IMAGE_PRESETS = [
  { label: 'Default produce', url: '/assets/produce-generic.svg' },
  { label: 'Tomatoes', url: '/assets/produce-tomatoes.jpg' },
  { label: 'Carrots', url: '/assets/produce-carrots.jpg' },
  { label: 'Green beans / chilli', url: '/assets/produce-beans.jpg' },
  { label: 'Vegetable crates', url: '/assets/vegetable-crates.jpg' },
] as const;
