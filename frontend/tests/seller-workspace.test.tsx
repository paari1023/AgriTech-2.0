import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SellerWorkspace } from '@/features/market/seller/components/seller-workspace';
import { ApiError } from '@/lib/api';
import type { SellerPage } from '@/features/market/seller/types';

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      get: mocks.apiGet,
      post: mocks.apiPost,
      patch: mocks.apiPatch,
      delete: mocks.apiDelete,
    },
  };
});

function openPage(rerender: ReturnType<typeof render>['rerender'], page: SellerPage) {
  rerender(<SellerWorkspace page={page} currentUserId="seller-1" />);
}

describe('Seller workspace live API integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads, filters, searches, creates, edits, and refreshes listings through the Go Seller API', async () => {
    const user = userEvent.setup();
    const listings: Array<Record<string, unknown>> = [
      {
        id: 'list-1',
        product: 'Tomatoes',
        category: 'Vegetables',
        location: 'Mawathagama Farm',
        nearestTown: 'Mawathagama',
        pickupAddress: 'Mawathagama Collection Center',
        quantityKg: 500,
        availableQuantityKg: 450,
        pricePerKg: 250,
        saleType: 'direct',
        status: 'draft',
        listedAt: '2026-12-15T10:00:00Z',
        pendingBidCount: 0,
        orderCount: 0,
      },
    ];

    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/seller/listings') {
        return Promise.resolve({ items: [...listings] });
      }
      return Promise.resolve({ items: [] });
    });

    mocks.apiPost.mockImplementation((path: string, body: Record<string, unknown>) => {
      if (path === '/api/seller/listings') {
        const created = {
          id: 'list-2',
          ...body,
          availableQuantityKg: body.quantityKg,
          listedAt: '2026-12-16T10:00:00Z',
          pendingBidCount: 0,
          orderCount: 0,
        };
        listings.unshift(created);
        return Promise.resolve(created);
      }
      return Promise.resolve({ ok: true });
    });

    mocks.apiPatch.mockImplementation((path: string, body: Record<string, unknown>) => {
      if (path === '/api/seller/listings/list-1') {
        const idx = listings.findIndex((item) => item.id === 'list-1');
        if (idx >= 0) {
          listings[idx] = {
            ...listings[idx],
            ...body,
            availableQuantityKg: body.quantityKg ?? listings[idx]!.availableQuantityKg,
          };
        }
        return Promise.resolve(listings[idx]);
      }
      return Promise.resolve({ ok: true });
    });

    render(<SellerWorkspace page="listings" currentUserId="seller-1" />);

    // Avoid false (0) count while initial request is loading
    expect(screen.getByRole('heading', { name: /^My Products$/ })).not.toHaveTextContent('(0)');

    expect(await screen.findByRole('heading', { name: 'Tomatoes' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /My Products/ })).toHaveTextContent('(1)');
    expect(screen.getByText('Vegetables')).toBeInTheDocument();
    expect(
      screen.getByText(/Mawathagama Farm · Mawathagama Collection Center/),
    ).toBeInTheDocument();

    // Create Product workflow
    await user.click(screen.getByRole('button', { name: 'Add Product' }));
    const dialog = screen.getByRole('dialog', { name: 'Create product listing' });
    await user.type(within(dialog).getByLabelText('Product name'), 'Pumpkin');
    await user.selectOptions(within(dialog).getByLabelText('Category'), 'Fruits');
    await user.type(within(dialog).getByLabelText('Price per kg (LKR)'), '125');
    await user.type(within(dialog).getByLabelText('Available stock (kg)'), '80');
    await user.type(within(dialog).getByLabelText(/Nearest Town/), 'Matale');
    await user.click(within(dialog).getByRole('button', { name: 'Create & Publish' }));

    expect(mocks.apiPost).toHaveBeenCalledWith(
      '/api/seller/listings',
      expect.objectContaining({
        product: 'Pumpkin',
        category: 'Fruits',
        location: 'Matale',
        nearestTown: 'Matale',
        pricePerKg: 125,
        quantityKg: 80,
        saleType: 'direct',
        status: 'published',
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Pumpkin' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /My Products/ })).toHaveTextContent('(2)');

    // Search by product name, category, or pickup location
    const searchInput = screen.getByPlaceholderText(
      /Search your products by name, category or location/i,
    );
    await user.type(searchInput, 'Collection Center');
    expect(screen.getByRole('heading', { name: 'Tomatoes' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pumpkin' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /My Products/ })).toHaveTextContent('(1)');

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByRole('heading', { name: /My Products/ })).toHaveTextContent('(2)');

    // Filter by status
    const statusSelect = screen.getByLabelText(/Filter by listing status/i);
    await user.selectOptions(statusSelect, 'published');
    expect(screen.getByRole('heading', { name: 'Pumpkin' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tomatoes' })).not.toBeInTheDocument();
    await user.selectOptions(statusSelect, 'all');

    // Edit Product workflow preserves pickup location and updates listing
    await user.click(screen.getByRole('button', { name: 'Edit Tomatoes' }));
    const editDialog = screen.getByRole('dialog', { name: 'Edit product listing' });
    expect(within(editDialog).getByLabelText(/Nearest Town/)).toHaveValue('Mawathagama');
    const priceInput = within(editDialog).getByLabelText('Price per kg (LKR)');
    await user.clear(priceInput);
    await user.type(priceInput, '275');
    await user.click(within(editDialog).getByRole('button', { name: 'Save changes' }));

    expect(mocks.apiPatch).toHaveBeenCalledWith(
      '/api/seller/listings/list-1',
      expect.objectContaining({
        product: 'Tomatoes',
        pricePerKg: 275,
        nearestTown: 'Mawathagama',
      }),
    );

    // View Product modal displays sale type and pickup location
    await user.click(screen.getByRole('button', { name: 'View Pumpkin' }));
    const viewDialog = screen.getByRole('dialog', { name: 'Pumpkin' });
    expect(within(viewDialog).getByText('Direct Buy')).toBeInTheDocument();
    expect(within(viewDialog).getByText('Matale')).toBeInTheDocument();
    await user.click(within(viewDialog).getByRole('button', { name: 'Close dialog' }));

    // Refresh button reloads listings
    const callsBeforeRefresh = mocks.apiGet.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Refresh workspace' }));
    expect(mocks.apiGet.mock.calls.length).toBeGreaterThan(callsBeforeRefresh);
  });

  it('displays an error state with Retry instead of a false empty state when the Seller API fails', async () => {
    const user = userEvent.setup();
    let shouldFail = true;

    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/seller/listings') {
        if (shouldFail) {
          return Promise.reject(new ApiError(503, 'The Seller service is not available.'));
        }
        return Promise.resolve({
          items: [
            {
              id: 'list-99',
              product: 'Red Onions',
              category: 'Vegetables',
              location: 'Dambulla',
              quantityKg: 300,
              availableQuantityKg: 300,
              pricePerKg: 320,
              status: 'published',
              listedAt: '2026-12-20T10:00:00Z',
              pendingBidCount: 0,
              orderCount: 0,
            },
          ],
        });
      }
      return Promise.resolve({ items: [] });
    });

    render(<SellerWorkspace page="listings" currentUserId="seller-1" />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The Seller service is not available.');
    expect(screen.queryByText(/No products listed yet/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^My Products$/ })).not.toHaveTextContent('(0)');

    shouldFail = false;
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('heading', { name: 'Red Onions' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /My Products/ })).toHaveTextContent('(1)');
  });

  it('displays "No products listed yet." only after a successful empty API response', async () => {
    mocks.apiGet.mockResolvedValue({ items: [] });

    render(<SellerWorkspace page="listings" currentUserId="seller-1" />);

    expect(
      await screen.findByRole('heading', { name: 'No products listed yet.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /My Products/ })).toHaveTextContent('(0)');
    expect(screen.getAllByRole('button', { name: /Add Product/i }).length).toBeGreaterThanOrEqual(
      2,
    );
  });

  it('loads incoming buyer bids and submits accept decision to Go API', async () => {
    const user = userEvent.setup();
    let bidStatus = 'pending';

    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/seller/bids') {
        return Promise.resolve({
          items: [
            {
              id: 'bid-1',
              listingId: 'list-1',
              reference: 'BID-12345678',
              buyerId: 'buyer-1',
              buyerName: 'Freshway Ltd.',
              product: 'Carrots',
              quantityKg: 200,
              pricePerKg: 190,
              total: 38000,
              status: bidStatus,
              createdAt: '2026-12-16T08:00:00Z',
            },
          ],
        });
      }
      return Promise.resolve({ items: [] });
    });

    mocks.apiPost.mockImplementation((path: string) => {
      if (path === '/api/seller/bids/bid-1/decision') {
        bidStatus = 'accepted';
      }
      return Promise.resolve({ ok: true });
    });

    render(<SellerWorkspace page="bids" currentUserId="seller-1" />);

    const bidRow = (await screen.findByText(/BID-12345678/)).closest('tr');
    expect(bidRow).not.toBeNull();
    await user.click(within(bidRow!).getByRole('button', { name: /Accept/ }));

    const dialog = screen.getByRole('dialog', { name: 'Accept this buyer offer?' });
    await user.click(within(dialog).getByRole('button', { name: 'Accept offer' }));

    expect(mocks.apiPost).toHaveBeenCalledWith('/api/seller/bids/bid-1/decision', {
      decision: 'accept',
    });
    expect(await screen.findByText(/BID-12345678 accepted/)).toBeInTheDocument();
  });

  it('loads real orders, updates dispatch status, and loads transaction history via Go APIs', async () => {
    const user = userEvent.setup();
    let orderStatus = 'awaiting_payment';

    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/seller/orders') {
        return Promise.resolve({
          items: [
            {
              id: 'ord-1',
              listingId: 'list-1',
              reference: 'AGR-ORD00001',
              buyerId: 'buyer-1',
              buyerName: 'Colombo Buyer',
              product: 'Tomatoes',
              location: 'Kandy Farm',
              pickupNearestTown: 'Kandy',
              quantityKg: 120,
              pricePerKg: 250,
              total: 30000,
              status: orderStatus,
              deliveryAddress: 'Manning Market, Colombo',
              createdAt: '2026-12-16T09:00:00Z',
            },
          ],
        });
      }
      if (path === '/api/seller/deliveries') {
        return Promise.resolve({ items: [] });
      }
      if (path === '/api/seller/transactions') {
        return Promise.resolve({ items: [] });
      }
      return Promise.resolve({ items: [] });
    });

    mocks.apiPatch.mockImplementation((path: string, body: { status: string }) => {
      if (path === '/api/seller/orders/ord-1/status') {
        orderStatus = body.status;
      }
      return Promise.resolve({ ok: true });
    });

    const { rerender } = render(<SellerWorkspace page="dispatch" currentUserId="seller-1" />);

    expect(await screen.findByText('Colombo Buyer')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Mark Ready for Dispatch/ }));
    expect(mocks.apiPatch).toHaveBeenCalledWith('/api/seller/orders/ord-1/status', {
      status: 'ready_for_dispatch',
    });

    openPage(rerender, 'transactions');
    expect(
      await screen.findByText('No verified payment transactions have been recorded yet.'),
    ).toBeInTheDocument();
  });

  it.skip('persists searched and marker-adjusted pickup location through Create and Edit Product Listing', async () => {
    const user = userEvent.setup();
    const listings: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn((input: string | URL) => {
      const url = String(input);
      if (url.includes('/search') && url.includes('University')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                place_id: 901,
                name: 'University of Moratuwa',
                display_name:
                  'University of Moratuwa, Bandaranayake Mawatha, Katubedda, Moratuwa, Colombo District, Western Province, 10400, Sri Lanka',
                lat: '6.795128',
                lon: '79.900867',
                address: {
                  university: 'University of Moratuwa',
                  town: 'Moratuwa',
                  state_district: 'Colombo District',
                  country_code: 'lk',
                },
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/reverse') && url.includes('lat=6.7956')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              place_id: 902,
              name: 'University of Moratuwa East Gate',
              display_name:
                'University of Moratuwa East Gate, Bandaranayake Mawatha, Katubedda, Moratuwa, Colombo District, Western Province, 10400, Sri Lanka',
              lat: '6.7956',
              lon: '79.9014',
              address: {
                amenity: 'University of Moratuwa East Gate',
                town: 'Moratuwa',
                state_district: 'Colombo District',
                country_code: 'lk',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/seller/listings') {
        return Promise.resolve({ items: [...listings] });
      }
      return Promise.resolve({ items: [] });
    });

    mocks.apiPost.mockImplementation((path: string, body: Record<string, unknown>) => {
      if (path === '/api/seller/listings') {
        const created = {
          id: 'list-uom',
          ...body,
          availableQuantityKg: body.quantityKg,
          listedAt: '2026-12-28T08:00:00Z',
          pendingBidCount: 0,
          orderCount: 0,
        };
        listings.unshift(created);
        return Promise.resolve(created);
      }
      return Promise.resolve({ ok: true });
    });

    mocks.apiPatch.mockImplementation((path: string, body: Record<string, unknown>) => {
      if (path === '/api/seller/listings/list-uom') {
        listings[0] = { ...listings[0], ...body };
        return Promise.resolve(listings[0]);
      }
      return Promise.resolve({ ok: true });
    });

    render(<SellerWorkspace page="listings" currentUserId="seller-1" />);
    expect(
      await screen.findByRole('heading', { name: 'No products listed yet.' }),
    ).toBeInTheDocument();

    // Open Create Product Listing modal
    await user.click(screen.getAllByRole('button', { name: /Add Product/i })[0]!);
    const createDialog = screen.getByRole('dialog', { name: 'Create product listing' });

    await user.type(within(createDialog).getByLabelText('Product name'), 'King Coconuts');
    await user.type(within(createDialog).getByLabelText('Price per kg (LKR)'), '180');
    await user.type(within(createDialog).getByLabelText('Available stock (kg)'), '250');

    // Open Pickup Location Map
    await user.click(within(createDialog).getByRole('button', { name: 'Select Pickup Location' }));
    const mapDialog = await screen.findByRole('dialog', { name: 'Select Pickup Location' });
    const mapEl = within(mapDialog).getByTestId('pickup-leaflet-map');
    await waitFor(() => expect(mapEl.__agritechPickupMap).toBeDefined());

    // Search and select "University of Moratuwa"
    await user.type(
      within(mapDialog).getByRole('combobox', { name: 'Search pickup location' }),
      'University of Moratuwa',
    );
    const listbox = await within(mapDialog).findByRole('listbox', { name: 'Location suggestions' });
    await user.click(within(listbox).getByRole('button'));

    expect(mapEl.__agritechPickupMap!.getMarkerLatLng()).toEqual({
      lat: 6.795128,
      lng: 79.900867,
    });

    // Drag green marker to adjust exact pickup point
    act(() => {
      mapEl.__agritechPickupMap!.simulateMarkerDrag(6.7956, 79.9014);
    });
    await waitFor(() => {
      expect(within(mapDialog).getByTestId('selected-location-name')).toHaveTextContent(
        'University of Moratuwa East Gate',
      );
    });

    // Confirm Pickup Location
    await user.click(within(mapDialog).getByRole('button', { name: 'Confirm Pickup Location' }));

    // Nearest Town and Pickup Summary on Create Product Listing form reflect confirmed location
    expect(within(createDialog).getByLabelText(/Nearest Town/)).toHaveValue('Moratuwa');
    expect(within(createDialog).getByTestId('confirmed-pickup-summary')).toHaveTextContent(
      'University of Moratuwa East Gate',
    );

    // Submit Create Product Listing
    await user.click(within(createDialog).getByRole('button', { name: 'Create & Publish' }));

    expect(mocks.apiPost).toHaveBeenCalledWith(
      '/api/seller/listings',
      expect.objectContaining({
        product: 'King Coconuts',
        location: 'Moratuwa, Colombo',
        nearestTown: 'Moratuwa',
        pickupAddress:
          'University of Moratuwa East Gate, Bandaranayake Mawatha, Katubedda, Moratuwa, Colombo District, Western Province, 10400, Sri Lanka',
        pickupLat: 6.7956,
        pickupLng: 79.9014,
      }),
    );

    expect(await screen.findByRole('heading', { name: 'King Coconuts' })).toBeInTheDocument();

    // Edit listing and verify Edit Location reopens map with saved marker coordinates
    await user.click(screen.getByRole('button', { name: 'Edit King Coconuts' }));
    const editDialog = screen.getByRole('dialog', { name: 'Edit product listing' });
    expect(within(editDialog).getByTestId('confirmed-pickup-summary')).toHaveTextContent(
      '6.795600, 79.901400',
    );

    await user.click(within(editDialog).getByRole('button', { name: 'Edit Location' }));
    const reopenedMapDialog = await screen.findByRole('dialog', { name: 'Select Pickup Location' });
    const reopenedMapEl = within(reopenedMapDialog).getByTestId('pickup-leaflet-map');
    await waitFor(() => expect(reopenedMapEl.__agritechPickupMap).toBeDefined());
    expect(reopenedMapEl.__agritechPickupMap!.getMarkerLatLng()).toEqual({
      lat: 6.7956,
      lng: 79.9014,
    });
    expect(within(reopenedMapDialog).getByTestId('selected-location-district')).toHaveTextContent(
      'Colombo',
    );

    await user.click(
      within(reopenedMapDialog).getByRole('button', { name: 'Confirm Pickup Location' }),
    );
    await user.click(within(editDialog).getByRole('button', { name: 'Save changes' }));

    expect(mocks.apiPatch).toHaveBeenCalledWith(
      '/api/seller/listings/list-uom',
      expect.objectContaining({
        location: 'Moratuwa, Colombo',
        nearestTown: 'Moratuwa',
        pickupLat: 6.7956,
        pickupLng: 79.9014,
      }),
    );
  });
});
