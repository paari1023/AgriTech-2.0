export const sellerPages = [{ id: 'listings', title: 'Listings', subtitle: '' }] as const;
export type SellerPage = (typeof sellerPages)[number]['id'];
