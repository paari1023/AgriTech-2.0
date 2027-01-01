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
    expect(screen.queryByRole('button', { name: /Browse Marketplace/i })).not.toBeInTheDocument();
    // No separate View Details or Edit button on listing card itself
    expect(screen.queryByRole('button', { name: 'View Tomatoes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Tomatoes' })).not.toBeInTheDocument();
    const tomatoesCard = screen.getByRole('heading', { name: 'Tomatoes' }).closest('article')!;
    expect(within(tomatoesCard).getByText('Vegetables')).toBeInTheDocument();
    expect(within(tomatoesCard).getByText('Direct Buy')).toBeInTheDocument();
    expect(within(tomatoesCard).getByText('450.0 / 500.0 kg available')).toBeInTheDocument();
    expect(within(tomatoesCard).getByText(/LKR 250/)).toBeInTheDocument();
    expect(within(tomatoesCard).getByText(/Listed /)).toBeInTheDocument();
    expect(
      screen.getByText(/Mawathagama Farm · Mawathagama Collection Center/),
    ).toBeInTheDocument();

    // Create Product workflow (using reusable Dropdown + 0.1 kg precision)
    await user.click(screen.getByRole('button', { name: 'Add Product' }));
    const dialog = screen.getByRole('dialog', { name: 'Create product listing' });
    await user.type(within(dialog).getByLabelText('Product name'), 'Pumpkin');
    await user.click(within(dialog).getByRole('button', { name: 'Category' }));
    await user.click(
      within(within(dialog).getByRole('listbox')).getByRole('button', { name: 'Fruits' }),
    );
    await user.type(within(dialog).getByLabelText('Price per kg (LKR)'), '125');
    await user.type(within(dialog).getByLabelText('Available stock (kg)'), '80.5');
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
        quantityKg: 80.5,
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

    // Filter by status (reusable Dropdown)
    await user.click(screen.getByRole('button', { name: 'Filter by listing status' }));
    await user.click(
      within(screen.getByRole('listbox')).getByRole('button', { name: 'Published' }),
    );
    expect(screen.getByRole('heading', { name: 'Pumpkin' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tomatoes' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filter by listing status' }));
    await user.click(
      within(screen.getByRole('listbox')).getByRole('button', { name: 'All statuses' }),
    );

    // Filter by stock availability and price range
    await user.click(screen.getByRole('button', { name: 'Filter by stock availability' }));
    await user.click(
      within(screen.getByRole('listbox')).getByRole('button', { name: /Low stock/i }),
    );
    expect(screen.getByRole('heading', { name: 'Pumpkin' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tomatoes' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filter by stock availability' }));
    await user.click(
      within(screen.getByRole('listbox')).getByRole('button', { name: 'All stock' }),
    );

    await user.type(screen.getByLabelText(/Minimum price per kg/i), '200');
    expect(screen.getByRole('heading', { name: 'Tomatoes' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pumpkin' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('heading', { name: /My Products/ })).toHaveTextContent('(2)');

    // Click listing card -> opens Details modal -> Edit Listing -> save -> refreshes Details view
    await user.click(screen.getByRole('heading', { name: 'Tomatoes' }).closest('article')!);
    const detailsDialog = await screen.findByRole('dialog', { name: 'Tomatoes' });
    expect(
      within(detailsDialog).getByRole('heading', { name: 'Inventory & Quality' }),
    ).toBeInTheDocument();
    expect(
      within(detailsDialog).getByRole('heading', { name: 'Schedule & Pickup' }),
    ).toBeInTheDocument();
    expect(
      within(detailsDialog).getByRole('heading', { name: 'Pricing & Activity' }),
    ).toBeInTheDocument();
    expect(within(detailsDialog).getByText('Quality grade')).toBeInTheDocument();
    expect(within(detailsDialog).getByText('Pending bids')).toBeInTheDocument();
    expect(within(detailsDialog).getByText('Active orders')).toBeInTheDocument();
    expect(within(detailsDialog).getByText('450.0 / 500.0 kg')).toBeInTheDocument();
    expect(within(detailsDialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    await user.click(within(detailsDialog).getByRole('button', { name: /Edit Listing/i }));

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
    // Returns to refreshed Details view showing the updated price
    const refreshedDetails = await screen.findByRole('dialog', { name: 'Tomatoes' });
    expect(within(refreshedDetails).getAllByText(/LKR 275/).length).toBeGreaterThanOrEqual(1);
    await user.click(within(refreshedDetails).getByRole('button', { name: 'Close dialog' }));

    // Clicking Pumpkin card displays sale type, 0.1 kg stock, and pickup location
    await user.click(screen.getByRole('heading', { name: 'Pumpkin' }).closest('article')!);
    const viewDialog = screen.getByRole('dialog', { name: 'Pumpkin' });
    expect(within(viewDialog).getAllByText('Direct Buy').length).toBeGreaterThanOrEqual(1);
    expect(within(viewDialog).getAllByText('Matale').length).toBeGreaterThanOrEqual(1);
    expect(within(viewDialog).getByText('80.5 / 80.5 kg')).toBeInTheDocument();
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

  it('loads real orders in a filterable table, opens horizontal timeline details, updates dispatch status, and loads transaction history via Go APIs', async () => {
    const user = userEvent.setup();
    let orderStatus = 'awaiting_payment';
    let failNextStatusPatch = true;
    const statusHistory: Array<{
      id: string;
      status: string;
      note?: string;
      actorId: string;
      actorName: string;
      recordedAt: string;
    }> = [];
    const nextAllowedFor = (status: string, isBid: boolean) => {
      if (isBid && status === 'awaiting_payment') return 'confirmed';
      if (!isBid && status === 'awaiting_payment') return 'processing';
      if (status === 'confirmed') return 'processing';
      if (status === 'processing') return 'ready_for_dispatch';
      return '';
    };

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
              buyerContact: '+94771112222',
              product: 'Tomatoes',
              location: 'Kandy Farm',
              pickupNearestTown: 'Kandy',
              quantityKg: 120,
              pricePerKg: 250,
              total: 30000,
              status: orderStatus,
              nextAllowedStatus: nextAllowedFor(orderStatus, false),
              canUndoReadyForPickup: orderStatus === 'ready_for_dispatch',
              statusHistory: [...statusHistory],
              deliveryAddress: 'Manning Market, Colombo',
              createdAt: '2026-12-16T09:00:00Z',
            },
            {
              id: 'ord-2',
              listingId: 'list-2',
              reference: 'AGR-ORD00002',
              buyerId: 'buyer-2',
              buyerName: 'Galle Grocers',
              product: 'Carrots',
              location: 'Nuwara Eliya',
              pickupNearestTown: 'Nuwara Eliya',
              quantityKg: 25.5,
              pricePerKg: 320,
              total: 8160,
              status: 'delivered',
              nextAllowedStatus: '',
              review: {
                id: 'rev-2',
                rating: 5,
                comment: 'Very fresh carrots delivered on time!',
                createdAt: '2026-12-19T14:00:00Z',
              },
              deliveryAddress: 'Galle Fort Market',
              createdAt: '2026-12-18T11:30:00Z',
            },
          ],
        });
      }
      if (path === '/api/seller/deliveries') {
        return Promise.resolve({ items: [] });
      }
      if (path === '/api/seller/transactions') {
        return Promise.resolve({
          items: [
            {
              id: 'tx-2',
              orderId: 'ord-2',
              reference: 'PAY-00002',
              amount: 8160,
              currency: 'LKR',
              status: 'paid',
              escrowStatus: 'released',
              createdAt: '2026-12-18T12:00:00Z',
            },
          ],
        });
      }
      return Promise.resolve({ items: [] });
    });

    mocks.apiPatch.mockImplementation((path: string, body: { status: string; note?: string }) => {
      if (path === '/api/seller/orders/ord-1/status') {
        if (failNextStatusPatch) {
          failNextStatusPatch = false;
          return Promise.reject(
            new ApiError(409, 'The record cannot be changed in its current state.'),
          );
        }
        orderStatus = body.status;
        statusHistory.push({
          id: `hist-${statusHistory.length + 1}`,
          status: body.status,
          note: body.note ?? `Updated to ${body.status}`,
          actorId: 'seller-1',
          actorName: 'Kandy Farm Seller',
          recordedAt: '2026-12-17T10:15:00Z',
        });
      }
      return Promise.resolve({ ok: true });
    });

    const { rerender } = render(<SellerWorkspace page="dispatch" currentUserId="seller-1" />);

    const table = await screen.findByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.trim());
    expect(headers).toEqual([
      'Order ID',
      'Product',
      'Buyer',
      'Order Date',
      'Quantity (kg)',
      'Total Amount (LKR)',
      'Payment Status',
      'Order Status',
    ]);
    expect(within(table).queryByRole('button', { name: /View/i })).not.toBeInTheDocument();

    const firstRow = within(table).getByText('AGR-ORD00001').closest('tr')!;
    expect(within(firstRow).getByText('Tomatoes')).toBeInTheDocument();
    expect(within(firstRow).getByText('Colombo Buyer')).toBeInTheDocument();
    expect(within(firstRow).getByText('120.0 kg')).toBeInTheDocument();
    expect(within(firstRow).getByText('LKR 30,000')).toBeInTheDocument();
    expect(within(firstRow).getByText('Awaiting payment')).toBeInTheDocument();
    expect(within(firstRow).getByText('Order Confirmed')).toBeInTheDocument();

    const secondRow = within(table).getByText('AGR-ORD00002').closest('tr')!;
    expect(within(secondRow).getByText('Carrots')).toBeInTheDocument();
    expect(within(secondRow).getByText('Galle Grocers')).toBeInTheDocument();
    expect(within(secondRow).getByText('25.5 kg')).toBeInTheDocument();
    expect(within(secondRow).getByText('LKR 8,160')).toBeInTheDocument();
    expect(within(secondRow).getByText('Paid')).toBeInTheDocument();
    expect(within(secondRow).getByText('Reviewed')).toBeInTheDocument();

    // Search filters orders by ID, product, or buyer
    const searchInput = screen.getByPlaceholderText('Search by order ID, product or buyer...');
    await user.type(searchInput, 'Galle');
    expect(within(table).queryByText('AGR-ORD00001')).not.toBeInTheDocument();
    expect(within(table).getByText('AGR-ORD00002')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 orders')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear order search' }));
    expect(within(table).getByText('AGR-ORD00001')).toBeInTheDocument();

    // Status dropdown filters orders and Clear filters restores all rows
    await user.click(screen.getByRole('button', { name: 'Filter by order status' }));
    await user.click(within(screen.getByRole('listbox')).getByRole('button', { name: 'Reviewed' }));
    expect(within(table).queryByText('AGR-ORD00001')).not.toBeInTheDocument();
    expect(within(table).getByText('AGR-ORD00002')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(within(table).getByText('AGR-ORD00001')).toBeInTheDocument();

    // Clicking anywhere on an order row opens in-page Order Details with horizontal Order Progress Timeline
    await user.click(within(table).getByText('Colombo Buyer'));
    const detailHeading = await screen.findByRole('heading', { name: 'Order AGR-ORD00001' });
    const detailSection = detailHeading.closest('section')!;
    const timeline = within(detailSection).getByRole('list', { name: 'Order progress steps' });
    expect(timeline.closest('[data-orientation="horizontal"]')).not.toBeNull();
    expect(within(detailSection).getByText('Order Progress Timeline')).toBeInTheDocument();
    expect(within(timeline).getByText('Reviewed')).toBeInTheDocument();
    expect(within(timeline).queryByText('Completed', { selector: 'p' })).not.toBeInTheDocument();
    expect(within(detailSection).getByText('Tomatoes')).toBeInTheDocument();
    expect(within(detailSection).getByText('Colombo Buyer')).toBeInTheDocument();
    expect(within(detailSection).getAllByText('120.0 kg').length).toBeGreaterThanOrEqual(1);
    expect(within(detailSection).getAllByText('LKR 30,000').length).toBeGreaterThanOrEqual(1);
    expect(within(detailSection).getByText('Manning Market, Colombo')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Direct order is auto-confirmed (Stage 2 of 8); Seller updates Processing -> Ready for Pickup
    expect(within(detailSection).getByText('Stage 2 of 8')).toBeInTheDocument();
    expect(
      within(detailSection).queryByRole('button', { name: /Undo Ready for Pickup/i }),
    ).not.toBeInTheDocument();
    const updateStatusButton = within(detailSection).getByRole('button', {
      name: /Update Order Status/i,
    });
    expect(updateStatusButton).toBeEnabled();
    await user.click(updateStatusButton);

    const statusDialog = await screen.findByRole('dialog', { name: 'Update Order Status' });
    expect(within(statusDialog).getByText('Current Status')).toBeInTheDocument();
    expect(within(statusDialog).getByText('Next Permitted Status')).toBeInTheDocument();
    expect(within(statusDialog).getByText('Order Confirmed')).toBeInTheDocument();
    expect(within(statusDialog).getByText('Processing')).toBeInTheDocument();

    // First attempt fails -> error alert displayed clearly and modal stays open
    await user.click(within(statusDialog).getByRole('button', { name: /Confirm Status Update/i }));
    expect(await within(statusDialog).findByRole('alert')).toHaveTextContent(
      'The record cannot be changed in its current state.',
    );

    // Retry with optional note -> updates status, closes modal, shows toast, refreshes timeline
    await user.type(within(statusDialog).getByLabelText(/Status note/i), 'Packing started at farm');
    await user.click(within(statusDialog).getByRole('button', { name: /Confirm Status Update/i }));
    expect(mocks.apiPatch).toHaveBeenLastCalledWith('/api/seller/orders/ord-1/status', {
      status: 'processing',
      note: 'Packing started at farm',
    });
    expect(
      await screen.findByText('Order AGR-ORD00001 updated to Processing.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await within(detailSection).findByText(/Packing started at farm/)).toBeInTheDocument();
    expect(
      within(detailSection).queryByRole('button', { name: /Undo Ready for Pickup/i }),
    ).not.toBeInTheDocument();

    // Next Seller-owned step: Ready for Pickup (ready_for_dispatch)
    await user.click(within(detailSection).getByRole('button', { name: /Update Order Status/i }));
    const readyDialog = await screen.findByRole('dialog', { name: 'Update Order Status' });
    expect(within(readyDialog).getByText('Ready for Pickup')).toBeInTheDocument();
    await user.click(within(readyDialog).getByRole('button', { name: /Confirm Status Update/i }));
    expect(mocks.apiPatch).toHaveBeenLastCalledWith('/api/seller/orders/ord-1/status', {
      status: 'ready_for_dispatch',
    });
    expect(
      await screen.findByText('Order AGR-ORD00001 updated to Ready for Pickup.'),
    ).toBeInTheDocument();

    // Dispatched, In Transit, and Delivered are Driver-owned -> Update button disabled, Undo Ready for Pickup visible
    expect(
      within(detailSection).getByRole('button', { name: /Update Order Status/i }),
    ).toBeDisabled();
    expect(
      within(detailSection).getByText(/Driver updates Dispatched, In Transit, and Delivered/i),
    ).toBeInTheDocument();
    const undoButton = within(detailSection).getByRole('button', {
      name: /Undo Ready for Pickup/i,
    });
    expect(undoButton).toBeEnabled();

    // Undo Ready for Pickup returns the order to Processing and hides stale Ready for Pickup timestamp
    await user.click(undoButton);
    const undoDialog = await screen.findByRole('dialog', { name: 'Undo Ready for Pickup' });
    expect(within(undoDialog).getByText('Revert To Status')).toBeInTheDocument();
    expect(within(undoDialog).getByText('Ready for Pickup')).toBeInTheDocument();
    expect(within(undoDialog).getByText('Processing')).toBeInTheDocument();
    await user.type(within(undoDialog).getByLabelText(/Reason for undoing/i), 'Need to re-weigh');
    await user.click(within(undoDialog).getByRole('button', { name: /Confirm Undo/i }));
    expect(mocks.apiPatch).toHaveBeenLastCalledWith('/api/seller/orders/ord-1/status', {
      status: 'processing',
      note: 'Need to re-weigh',
    });
    expect(
      await screen.findByText('Order AGR-ORD00001 reverted to Processing.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      within(detailSection).queryByRole('button', { name: /Undo Ready for Pickup/i }),
    ).not.toBeInTheDocument();
    expect(
      within(detailSection).getByRole('button', { name: /Update Order Status/i }),
    ).toBeEnabled();
    expect(await within(detailSection).findByText(/Need to re-weigh/)).toBeInTheDocument();
    const readyStepItem = within(detailSection)
      .getByRole('button', { name: 'Update status to Ready for Pickup' })
      .closest('li')!;
    expect(within(readyStepItem).queryByText(/2026/)).not.toBeInTheDocument();

    // Back to My Orders returns to the orders table
    await user.click(screen.getAllByRole('button', { name: /Back to My Orders/i })[0]!);
    const restoredTable = await screen.findByRole('table');
    expect(within(restoredTable).getByText('AGR-ORD00001')).toBeInTheDocument();
    const restoredSecondRow = within(restoredTable).getByText('AGR-ORD00002').closest('tr')!;

    // Keyboard accessibility: pressing Enter on a reviewed order opens details & shows customer review
    restoredSecondRow.focus();
    await user.keyboard('{Enter}');
    const secondDetailHeading = await screen.findByRole('heading', { name: 'Order AGR-ORD00002' });
    const secondDetailSection = secondDetailHeading.closest('section')!;
    const secondTimeline = within(secondDetailSection).getByRole('list', {
      name: 'Order progress steps',
    });
    expect(secondTimeline.closest('[data-orientation="horizontal"]')).not.toBeNull();
    expect(within(secondDetailSection).getByText('Stage 8 of 8')).toBeInTheDocument();
    expect(within(secondDetailSection).getByText('Customer Review')).toBeInTheDocument();
    expect(
      within(secondDetailSection).getAllByText(/Very fresh carrots delivered on time!/i).length,
    ).toBeGreaterThanOrEqual(1);
    expect(within(secondDetailSection).getByText('Carrots')).toBeInTheDocument();
    expect(within(secondDetailSection).getByText('Galle Grocers')).toBeInTheDocument();
    expect(within(secondDetailSection).getAllByText('25.5 kg').length).toBeGreaterThanOrEqual(1);
    expect(within(secondDetailSection).getAllByText('LKR 8,160').length).toBeGreaterThanOrEqual(1);
    expect(within(secondDetailSection).getAllByText('Paid').length).toBeGreaterThanOrEqual(1);
    expect(within(secondDetailSection).getAllByText('Reviewed').length).toBeGreaterThanOrEqual(1);
    expect(
      within(secondDetailSection).getByRole('button', { name: /Update Order Status/i }),
    ).toBeDisabled();
    expect(
      within(secondDetailSection).queryByRole('button', { name: /Undo Ready for Pickup/i }),
    ).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /Back to My Orders/i })[0]!);
    expect(await screen.findByRole('table')).toBeInTheDocument();

    openPage(rerender, 'transactions');
    expect(await screen.findByText('PAY-00002')).toBeInTheDocument();
  });

  it('normalizes legacy expired bid orders, hides Expired/Completed filters, and lets Seller confirm bid orders', async () => {
    const user = userEvent.setup();
    let orderStatus = 'expired';

    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/seller/orders') {
        return Promise.resolve({
          items: [
            {
              id: 'ord-open-1',
              listingId: 'list-1',
              bidId: 'bid-1',
              reference: 'AGR-6B96B25B',
              buyerId: 'buyer-1',
              buyerName: 'Kandy Buyer',
              product: 'ddd',
              location: 'Kandy',
              quantityKg: 90,
              pricePerKg: 12,
              total: 1080,
              status: orderStatus,
              deliveryAddress: 'Kandy Town',
              createdAt: '2026-01-01T09:34:00Z',
              holdExpiresAt: '2026-01-01T09:49:00Z',
            },
          ],
        });
      }
      return Promise.resolve({ items: [] });
    });

    mocks.apiPatch.mockImplementation((path: string, body: { status: string }) => {
      if (path === '/api/seller/orders/ord-open-1/status') {
        orderStatus = body.status;
      }
      return Promise.resolve({ ok: true });
    });

    render(<SellerWorkspace page="dispatch" currentUserId="seller-1" />);

    const table = await screen.findByRole('table');
    // Seller status filter must follow the 8-stage timeline sequence and exclude legacy labels
    await user.click(screen.getByRole('button', { name: 'Filter by order status' }));
    const listbox = screen.getByRole('listbox');
    const optionLabels = within(listbox)
      .getAllByRole('button')
      .map((btn) => btn.textContent?.trim());
    expect(optionLabels).toEqual([
      'All statuses',
      'Order Placed',
      'Order Confirmed',
      'Processing',
      'Ready for Pickup',
      'Dispatched',
      'In Transit',
      'Delivered',
      'Reviewed',
      'Cancelled',
    ]);
    expect(within(listbox).queryByRole('button', { name: 'Expired' })).not.toBeInTheDocument();
    expect(within(listbox).queryByRole('button', { name: 'Completed' })).not.toBeInTheDocument();
    expect(
      within(listbox).queryByRole('button', { name: 'Awaiting payment' }),
    ).not.toBeInTheDocument();
    expect(
      within(listbox).queryByRole('button', { name: 'Ready for dispatch' }),
    ).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(within(table).getByText('AGR-6B96B25B'));
    const detailHeading = await screen.findByRole('heading', { name: 'Order AGR-6B96B25B' });
    const detailSection = detailHeading.closest('section')!;

    expect(within(detailSection).queryByText(/Expired/i)).not.toBeInTheDocument();
    expect(within(detailSection).queryByText(/Hold until/i)).not.toBeInTheDocument();
    expect(within(detailSection).getByText('Stage 1 of 8')).toBeInTheDocument();
    expect(within(detailSection).getAllByText('Order Placed').length).toBeGreaterThanOrEqual(2);
    expect(within(detailSection).getAllByText('Awaiting payment').length).toBeGreaterThanOrEqual(1);
    expect(
      within(detailSection).getByRole('button', { name: /Update Order Status/i }),
    ).toBeEnabled();

    // Clicking the highlighted next stage on the timeline opens the confirmation modal
    await user.click(
      within(detailSection).getByRole('button', { name: /Update status to Order Confirmed/i }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Update Order Status' });
    expect(within(dialog).getByText('Order Placed')).toBeInTheDocument();
    expect(within(dialog).getByText('Order Confirmed')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Confirm Status Update/i }));
    expect(mocks.apiPatch).toHaveBeenCalledWith('/api/seller/orders/ord-open-1/status', {
      status: 'confirmed',
    });
    expect(
      await screen.findByText('Order AGR-6B96B25B updated to Order Confirmed.'),
    ).toBeInTheDocument();
  });

  it('hides Undo Ready for Pickup once a driver has accepted the delivery', async () => {
    const user = userEvent.setup();
    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/seller/orders') {
        return Promise.resolve({
          items: [
            {
              id: 'ord-driver-1',
              listingId: 'list-1',
              reference: 'AGR-DRV00001',
              buyerId: 'buyer-1',
              buyerName: 'Colombo Buyer',
              product: 'Tomatoes',
              location: 'Kandy',
              quantityKg: 50,
              pricePerKg: 200,
              total: 10000,
              status: 'ready_for_dispatch',
              nextAllowedStatus: '',
              canUndoReadyForPickup: false,
              deliveryId: 'del-1',
              deliveryStatus: 'assigned',
              deliveryAddress: 'Colombo',
              createdAt: '2026-12-20T08:00:00Z',
            },
          ],
        });
      }
      if (path === '/api/seller/deliveries') {
        return Promise.resolve({
          items: [
            {
              id: 'del-1',
              orderId: 'ord-driver-1',
              status: 'assigned',
              pickupAddress: 'Kandy',
              dropAddress: 'Colombo',
            },
          ],
        });
      }
      return Promise.resolve({ items: [] });
    });

    render(<SellerWorkspace page="dispatch" currentUserId="seller-1" />);
    const table = await screen.findByRole('table');
    await user.click(within(table).getByText('AGR-DRV00001'));
    const detailHeading = await screen.findByRole('heading', { name: 'Order AGR-DRV00001' });
    const detailSection = detailHeading.closest('section')!;
    expect(
      within(detailSection).queryByRole('button', { name: /Undo Ready for Pickup/i }),
    ).not.toBeInTheDocument();
    expect(
      within(detailSection).getByRole('button', { name: /Update Order Status/i }),
    ).toBeDisabled();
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
