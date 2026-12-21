export const buyerPages = [{ id: 'marketplace', title: 'Marketplace', subtitle: '' }] as const; export type BuyerPage = (typeof buyerPages)[number]['id'];
