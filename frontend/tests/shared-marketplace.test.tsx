import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SharedMarketplace } from '@/features/market/shared/components/shared-marketplace';
import type { MarketplaceListing } from '@/features/market/shared/types';

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      get: mocks.apiGet,
      post: mocks.apiPost,
    },
  };
});

const liveListings: MarketplaceListing[] = [
  {
    id: 'listing-1',
    product: 'Organic Carrots',
    category: 'Vegetables',
    variety: 'Nuwara Eliya',
    quality: 'A',
    description: 'Fresh highland carrots harvested this morning.',
    sellerId: 'seller-1',
    sellerName: 'Highland Growers',
    sellerRating: 4.8,
    sellerReviewCount: 5,
    region: 'Nuwara Eliya',
    quantityKg: 500,
    availableQuantityKg: 350,
    minimumOrderKg: 20,
    pricePerKg: 260,
    status: 'published',
    harvestDate: '2026-12-15',
    listedAt: '2026-12-15T06:00:00Z',
  },
  {
    id: 'listing-2',
    product: 'Red Onions',
    category: 'Vegetables',
    sellerId: 'seller-2',
    sellerName: 'Dambulla Farms',
    sellerReviewCount: 0,
    region: 'Dambulla',
    quantityKg: 200,
    availableQuantityKg: 80,
    pricePerKg: 320,
    status: 'published',
    listedAt: '2026-12-16T06:00:00Z',
  },
];

describe('SharedMarketplace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.apiGet.mockImplementation((path: string) => {
      if (path.startsWith('/api/market/listings/listing-1')) {
        return Promise.resolve({
          ...liveListings[0],
          reviews: [
            {
              id: 'rev-1',
              product: 'Organic Carrots',
              reviewerName: 'Colombo Buyer',
              rating: 5,
              comment: 'Consistent Grade A quality.',
              createdAt: '2026-12-10T10:00:00Z',
            },
          ],
        });
      }
      if (path.startsWith('/api/market/listings')) {
        return Promise.resolve({
          items: liveListings,
          page: 1,
          pageSize: 20,
          totalItems: liveListings.length,
        });
      }
      return Promise.resolve({ items: [] });
    });
    mocks.apiPost.mockResolvedValue({ id: 'bid-1' });
  });

  it('allows Buyers to browse live listings, inspect seller reviews, and place a bid', async () => {
    const user = userEvent.setup();
    render(<SharedMarketplace role="buyer" currentUserId="buyer-1" />);

    expect(await screen.findByText('Organic Carrots · Nuwara Eliya')).toBeInTheDocument();
    expect(screen.getByText('2 listings')).toBeInTheDocument();
    expect(screen.getByText('Highland Growers')).toBeInTheDocument();

    // Verify debounced search & immediate category filter send real API queries
    await user.type(screen.getByLabelText('Search produce'), 'Carrots');
    await waitFor(() =>
      expect(mocks.apiGet).toHaveBeenCalledWith(
        expect.stringContaining('q=Carrots'),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );

    await user.click(screen.getByLabelText('Filter by category'));
    await user.click(screen.getByRole('button', { name: 'Vegetables' }));
    await waitFor(() =>
      expect(mocks.apiGet).toHaveBeenCalledWith(
        expect.stringContaining('category=Vegetables'),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );

    // Open details & place bid
    const firstCard = screen.getByText('Organic Carrots · Nuwara Eliya').closest('article')!;
    await user.click(within(firstCard).getByRole('button', { name: /View details/ }));
    expect(await screen.findByText('Consistent Grade A quality.')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Place a bid/ }));
    const qtyInput = screen.getByLabelText(/Bid quantity \(kg\)/);
    await user.clear(qtyInput);
    await user.type(qtyInput, '50');
    await user.click(screen.getByRole('button', { name: /Submit bid/ }));

    expect(mocks.apiPost).toHaveBeenCalledWith('/api/market/bids', {
      listingId: 'listing-1',
      quantityKg: 50,
      pricePerKg: 260,
    });
  });

  it('allows Sellers to browse shared listings and manage own listings without exposing Buyer bid/order buttons', async () => {
    const onManage = vi.fn();
    render(
      <SharedMarketplace
        role="seller"
        currentUserId="seller-1"
        onNavigateToMyListings={onManage}
      />,
    );

    expect(await screen.findByText('Organic Carrots · Nuwara Eliya')).toBeInTheDocument();
    expect(screen.getByText('Your listing')).toBeInTheDocument();
    expect(screen.getByText(/1 of your listings currently live/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Place bid/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Order$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Manage listing/ })).toBeInTheDocument();
  });

  it('displays an error banner with retry when the backend request fails', async () => {
    mocks.apiGet.mockRejectedValueOnce(new Error('Market service unavailable'));
    render(<SharedMarketplace role="buyer" currentUserId="buyer-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Market service unavailable');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
