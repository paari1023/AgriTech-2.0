export type MarketplaceListingsParams = {
  scope?: 'buyer' | 'seller';
  q: string;
  category: string;
  location: string;
  saleType?: string;
  minPrice: string;
  maxPrice: string;
  availability: string;
  sort: string;
};

export const marketKeys = {
  all: ['market'] as const,
  listings: (params: MarketplaceListingsParams) => [...marketKeys.all, 'listings', params] as const,
  listingDetail: (id: string) => [...marketKeys.all, 'listings', 'detail', id] as const,
  buyer: (page: string) => [...marketKeys.all, 'buyer', page] as const,
  seller: (page: string) => [...marketKeys.all, 'seller', page] as const,
};
