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
    saleType: 'bid',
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
    saleType: 'direct',
    status: 'published',
    listedAt: '2026-12-16T06:00:00Z',
  },
  {
    id: 'listing-3',
    product: 'Ceylon Cinnamon',
    category: 'Spices',
    sellerId: 'seller-3',
    sellerName: 'Southern Spice Co.',
    sellerReviewCount: 3,
    sellerRating: 4.9,
    region: 'Galle',
    quantityKg: 100,
    availableQuantityKg: 100,
    pricePerKg: 1800,
    saleType: 'bid',
    status: 'published',
    listedAt: '2026-12-17T06:00:00Z',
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
    expect(
      screen.getByRole('heading', { name: 'Published marketplace listings' }),
    ).toBeInTheDocument();
    expect(screen.getByText('3 listings')).toBeInTheDocument();
    expect(screen.getByText('Highland Growers')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Manage My Listings/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Incoming Buyer Bids/i })).not.toBeInTheDocument();
    const buyerCarrotCard = screen.getByText('Organic Carrots · Nuwara Eliya').closest('article')!;
    expect(within(buyerCarrotCard).getByText('Vegetables')).toBeInTheDocument();
    expect(within(buyerCarrotCard).getByText('Available')).toBeInTheDocument();
    expect(within(buyerCarrotCard).getByText('Bidding')).toBeInTheDocument();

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
    await user.click(firstCard);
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

  it('allows Sellers to manage own listings while purchasing or bidding on other sellers listings', async () => {
    const user = userEvent.setup();
    const onManage = vi.fn();
    const onBids = vi.fn();
    render(
      <SharedMarketplace
        role="seller"
        currentUserId="seller-1"
        onNavigateToMyListings={onManage}
        onNavigateToSellerBids={onBids}
      />,
    );

    expect(await screen.findByText('Organic Carrots · Nuwara Eliya')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Published marketplace listings' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Your listing')).toBeInTheDocument();
    expect(screen.getByText(/1 of your listings currently live/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Manage My Listings/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Incoming Buyer Bids/i })).toBeInTheDocument();

    // Own listing (seller-1): ONLY Your listing + Manage listing, NO purchase or bid actions
    const ownCard = screen.getByText('Organic Carrots · Nuwara Eliya').closest('article')!;
    expect(within(ownCard).getByText('Vegetables')).toBeInTheDocument();
    expect(within(ownCard).getByText('Available')).toBeInTheDocument();
    expect(within(ownCard).getByText('Bidding')).toBeInTheDocument();
    expect(within(ownCard).queryByRole('button', { name: /Add to Cart/i })).not.toBeInTheDocument();
    expect(within(ownCard).queryByRole('button', { name: /Buy Now/i })).not.toBeInTheDocument();
    expect(within(ownCard).queryByRole('button', { name: /Place Bid/i })).not.toBeInTheDocument();
    expect(within(ownCard).getByRole('button', { name: /Manage listing/i })).toBeInTheDocument();

    // Other seller's Direct Buy listing (seller-2): shows Add to Cart + Buy Now
    const otherDirectCard = screen.getByText('Red Onions').closest('article')!;
    expect(
      within(otherDirectCard).getByRole('button', { name: /Add to Cart/i }),
    ).toBeInTheDocument();
    expect(within(otherDirectCard).getByRole('button', { name: /Buy Now/i })).toBeInTheDocument();
    expect(
      within(otherDirectCard).queryByRole('button', { name: /Place Bid/i }),
    ).not.toBeInTheDocument();

    // Other seller's Bidding listing (seller-3): shows Place Bid
    const otherBidCard = screen.getByText('Ceylon Cinnamon').closest('article')!;
    expect(within(otherBidCard).getByRole('button', { name: /Place Bid/i })).toBeInTheDocument();
    expect(
      within(otherBidCard).queryByRole('button', { name: /Add to Cart/i }),
    ).not.toBeInTheDocument();
    expect(
      within(otherBidCard).queryByRole('button', { name: /Buy Now/i }),
    ).not.toBeInTheDocument();

    // Seller can reuse Add to Cart on another seller's direct-buy listing
    await user.click(within(otherDirectCard).getByRole('button', { name: /Add to Cart/i }));
    expect(await screen.findByText(/Red Onions added to your cart/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open cart with 1 items/i })).toBeInTheDocument();
  });

  it('displays an error banner with retry when the backend request fails', async () => {
    mocks.apiGet.mockRejectedValueOnce(new Error('Market service unavailable'));
    render(<SharedMarketplace role="buyer" currentUserId="buyer-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Market service unavailable');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('filters by location dropdown and sale type, and supports direct-buy cart checkout', async () => {
    const user = userEvent.setup();
    render(<SharedMarketplace role="buyer" currentUserId="buyer-1" />);

    expect(await screen.findByText('Red Onions')).toBeInTheDocument();
    expect(screen.getByText('Ceylon Cinnamon')).toBeInTheDocument();

    // Direct-only listing shows Add to Cart & Buy Now, not Place Bid
    const onionCard = screen.getByText('Red Onions').closest('article')!;
    expect(within(onionCard).getByRole('button', { name: /Add to Cart/i })).toBeInTheDocument();
    expect(within(onionCard).getByRole('button', { name: /Buy Now/i })).toBeInTheDocument();
    expect(within(onionCard).queryByRole('button', { name: /Place Bid/i })).not.toBeInTheDocument();

    // Bid-only listing shows Place Bid, not Add to Cart / Buy Now
    const cinnamonCard = screen.getByText('Ceylon Cinnamon').closest('article')!;
    expect(within(cinnamonCard).getByRole('button', { name: /Place Bid/i })).toBeInTheDocument();
    expect(
      within(cinnamonCard).queryByRole('button', { name: /Add to Cart/i }),
    ).not.toBeInTheDocument();
    expect(
      within(cinnamonCard).queryByRole('button', { name: /Buy Now/i }),
    ).not.toBeInTheDocument();

    // Location dropdown populated from real listing locations + Sri Lankan districts
    const locationTrigger = screen.getByRole('button', { name: 'Filter by location' });
    await user.click(locationTrigger);
    const locationListbox = screen.getByRole('listbox');
    expect(within(locationListbox).getByRole('option', { name: 'Dambulla' })).toBeInTheDocument();
    expect(within(locationListbox).getByRole('option', { name: 'Colombo' })).toBeInTheDocument();
    await user.click(within(locationListbox).getByRole('button', { name: 'Dambulla' }));
    await waitFor(() =>
      expect(mocks.apiGet).toHaveBeenCalledWith(
        expect.stringContaining('location=Dambulla'),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );

    // Sale type filter narrows visible listings
    await user.click(screen.getByRole('button', { name: 'Filter by sale type' }));
    await user.click(within(screen.getByRole('listbox')).getByRole('button', { name: 'Bid' }));
    expect(screen.queryByText('Red Onions')).not.toBeInTheDocument();
    expect(screen.getByText('Ceylon Cinnamon')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Filter by sale type' }));
    await user.click(
      within(screen.getByRole('listbox')).getByRole('button', { name: 'Direct Buy' }),
    );
    expect(screen.getByText('Red Onions')).toBeInTheDocument();
    expect(screen.queryByText('Ceylon Cinnamon')).not.toBeInTheDocument();

    // Add to Cart directly from card WITHOUT opening any delivery address form or location picker
    const filteredOnionCard = screen.getByText('Red Onions').closest('article')!;
    await user.click(within(filteredOnionCard).getByRole('button', { name: /Add to Cart/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/Red Onions added to your cart/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Open cart with 1 items/i }));

    const cartDialog = await screen.findByRole('dialog', { name: 'Your Marketplace Cart' });
    await user.type(within(cartDialog).getByLabelText('Delivery address'), 'Colombo Market Bay 4');
    await user.click(within(cartDialog).getByRole('button', { name: /Place order requests/i }));

    await waitFor(() =>
      expect(mocks.apiPost).toHaveBeenCalledWith('/api/market/orders', {
        listingId: 'listing-2',
        quantityKg: 1,
        deliveryAddress: 'Colombo Market Bay 4',
        notes: '',
      }),
    );
  });

  it('toggles between Seller Reviews and Order Details and requires delivery address only at Checkout', async () => {
    const user = userEvent.setup();
    render(<SharedMarketplace role="buyer" currentUserId="buyer-1" />);

    expect(await screen.findByText('Red Onions')).toBeInTheDocument();

    // Open Buy Now popup: Step 1 asks ONLY for quantity (no delivery address required to initiate Buy Now)
    const onionCard = screen.getByText('Red Onions').closest('article')!;
    await user.click(within(onionCard).getByRole('button', { name: /Buy Now/i }));
    const dialog = await screen.findByRole('dialog');

    const qtyInput = within(dialog).getByLabelText(/Order quantity \(kg\)/);
    expect(within(dialog).queryByLabelText('Delivery address')).not.toBeInTheDocument();
    await user.type(qtyInput, '12');

    // Initially shows "Seller Reviews"
    const reviewsToggle = within(dialog).getByRole('tab', { name: 'Seller Reviews' });
    await user.click(reviewsToggle);

    // Once Seller Reviews is open, the same control dynamically changes to "Back"
    expect(
      within(dialog).getByRole('heading', { name: 'Verified seller reviews' }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Order quantity \(kg\)/)).not.toBeInTheDocument();
    expect(reviewsToggle).toHaveTextContent('Back');
    expect(within(dialog).getAllByRole('tab', { name: 'Back' })).toHaveLength(1);

    // Clicking "Back" returns to Order Details and restores the text to "Seller Reviews"
    await user.click(reviewsToggle);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(reviewsToggle).toHaveTextContent('Seller Reviews');
    expect(within(dialog).getByLabelText(/Order quantity \(kg\)/)).toHaveValue(12);

    // Proceed to Checkout step without needing a pre-saved address
    await user.click(within(dialog).getByRole('button', { name: /Continue to Checkout/i }));
    const addressInput = await within(dialog).findByLabelText('Delivery address');
    const notesInput = within(dialog).getByLabelText('Delivery notes (optional)');
    await user.type(addressInput, 'Kandy Stall 7');
    await user.type(notesInput, 'Morning');
    await user.click(within(dialog).getByRole('button', { name: /Confirm Order/i }));

    await waitFor(() =>
      expect(mocks.apiPost).toHaveBeenCalledWith('/api/market/orders', {
        listingId: 'listing-2',
        quantityKg: 12,
        deliveryAddress: 'Kandy Stall 7',
        notes: 'Morning',
      }),
    );
  });

  it('offers saved delivery addresses from real order history during checkout', async () => {
    const user = userEvent.setup();
    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/market/orders') {
        return Promise.resolve({
          items: [
            {
              deliveryAddress: 'Dambulla Main Warehouse',
              deliveryNearestTown: 'Dambulla',
              deliveryLat: 7.874215,
              deliveryLng: 80.651123,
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

    render(<SharedMarketplace role="buyer" currentUserId="buyer-1" />);
    expect(await screen.findByText('Red Onions')).toBeInTheDocument();

    const onionCard = screen.getByText('Red Onions').closest('article')!;
    await user.click(within(onionCard).getByRole('button', { name: /Add to Cart/i }));
    await user.click(screen.getByRole('button', { name: /Open cart with 1 items/i }));

    const cartDialog = await screen.findByRole('dialog', { name: 'Your Marketplace Cart' });
    const savedBtn = await within(cartDialog).findByRole('button', {
      name: 'Use: Dambulla Main Warehouse',
    });
    await user.click(savedBtn);
    await user.click(within(cartDialog).getByRole('button', { name: /Place order requests/i }));

    await waitFor(() =>
      expect(mocks.apiPost).toHaveBeenCalledWith('/api/market/orders', {
        listingId: 'listing-2',
        quantityKg: 1,
        deliveryAddress: 'Dambulla Main Warehouse',
        deliveryNearestTown: 'Dambulla',
        deliveryLat: 7.874215,
        deliveryLng: 80.651123,
        notes: '',
      }),
    );
  });

  it('loads accepted bid details into Checkout without creating an order until confirmed', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onBids = vi.fn();
    const onOrders = vi.fn();

    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/market/bids') {
        return Promise.resolve({
          items: [
            {
              id: 'bid-accepted-1',
              listingId: 'listing-1',
              product: 'Organic Carrots',
              reference: 'BID12345678',
              quantityKg: 40,
              pricePerKg: 250,
              total: 10000,
              status: 'accepted',
            },
          ],
        });
      }
      if (path === '/api/market/listings/listing-1') {
        return Promise.resolve(liveListings[0]);
      }
      if (path === '/api/market/orders') {
        return Promise.resolve({ items: [] });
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

    render(
      <SharedMarketplace
        role="buyer"
        currentUserId="buyer-1"
        checkoutBidId="bid-accepted-1"
        onCheckoutBidClose={onClose}
        onNavigateToBuyerBids={onBids}
        onNavigateToBuyerOrders={onOrders}
      />,
    );

    const confirmButton = await screen.findByRole('button', { name: /Confirm Order/i });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Accepted Bid Checkout')).toBeInTheDocument();
    expect(confirmButton).toBeInTheDocument();
    expect(within(dialog).getAllByText(/Highland Growers/).length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getAllByText(/Nuwara Eliya/).length).toBeGreaterThanOrEqual(1);
    // No order created just by opening Checkout
    expect(mocks.apiPost).not.toHaveBeenCalled();

    // Cancel returns to Your Bids without creating an order
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onBids).toHaveBeenCalledTimes(1);
    expect(mocks.apiPost).not.toHaveBeenCalled();
  });

  it('triggers a query refetch from the unified refresh button', async () => {
    const user = userEvent.setup();
    render(<SharedMarketplace role="buyer" currentUserId="buyer-1" />);

    expect(await screen.findByText('Organic Carrots · Nuwara Eliya')).toBeInTheDocument();
    const initialCalls = mocks.apiGet.mock.calls.length;

    await user.click(screen.getByRole('button', { name: 'Refresh listings' }));
    await waitFor(() => expect(mocks.apiGet.mock.calls.length).toBeGreaterThan(initialCalls));
  });
});
