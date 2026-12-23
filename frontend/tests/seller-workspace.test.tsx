import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SellerWorkspace } from '@/features/market/seller/components/seller-workspace';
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

  it('loads, creates, and publishes a listing through the Go Seller API', async () => {
    const user = userEvent.setup();
    const listings: Array<Record<string, unknown>> = [
      {
        id: 'list-1',
        product: 'Tomatoes',
        category: 'Vegetables',
        location: 'Mawathagama Farm',
        quantityKg: 500,
        availableQuantityKg: 500,
        pricePerKg: 250,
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

    render(<SellerWorkspace page="listings" currentUserId="seller-1" />);

    expect(await screen.findByRole('heading', { name: 'Tomatoes' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /My Products/ })).toHaveTextContent('(1)');

    await user.click(screen.getByRole('button', { name: 'Add Product' }));
    const dialog = screen.getByRole('dialog', { name: 'Create product listing' });
    await user.type(within(dialog).getByLabelText('Product name'), 'Pumpkin');
    await user.type(within(dialog).getByLabelText('Price per kg (LKR)'), '125');
    await user.type(within(dialog).getByLabelText('Available stock (kg)'), '80');
    await user.selectOptions(within(dialog).getByLabelText('Sale type'), 'direct');

    const locationSelect = within(dialog).getByLabelText('Farm / pickup location');
    // Placeholder + all 25 Sri Lankan districts
    expect(within(locationSelect).getAllByRole('option')).toHaveLength(26);
    expect(
      within(locationSelect).getByRole('option', { name: 'Nuwara Eliya' }),
    ).toBeInTheDocument();
    expect(within(locationSelect).getByRole('option', { name: 'Jaffna' })).toBeInTheDocument();
    await user.selectOptions(locationSelect, 'Matale');
    await user.click(within(dialog).getByRole('button', { name: 'Create & Publish' }));

    expect(mocks.apiPost).toHaveBeenCalledWith(
      '/api/seller/listings',
      expect.objectContaining({
        product: 'Pumpkin',
        location: 'Matale',
        pricePerKg: 125,
        quantityKg: 80,
        saleType: 'direct',
        status: 'published',
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Pumpkin' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /My Products/ })).toHaveTextContent('(2)');

    // Verify saved sale type and district display in product view modal
    await user.click(screen.getByRole('button', { name: 'View Pumpkin' }));
    const viewDialog = screen.getByRole('dialog', { name: 'Pumpkin' });
    expect(within(viewDialog).getByText('Direct Buy')).toBeInTheDocument();
    expect(within(viewDialog).getByText('Matale')).toBeInTheDocument();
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

  it('loads real orders and updates dispatch status + transport requests via Go APIs', async () => {
    const user = userEvent.setup();
    let orderStatus = 'awaiting_payment';
    let delivery: Record<string, unknown> | null = null;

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
        return Promise.resolve({ items: delivery ? [delivery] : [] });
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

    mocks.apiPost.mockImplementation((path: string, body: Record<string, unknown>) => {
      if (path === '/api/seller/orders/ord-1/delivery') {
        delivery = {
          id: 'del-1',
          orderId: 'ord-1',
          status: 'requested',
          vehicleType: body.vehicleType,
          pickupAddress: body.pickupAddress,
          dropAddress: body.dropAddress,
          cargoQuantityKg: 120,
          requestedAt: '2026-12-16T10:00:00Z',
          tracking: [{ statusNote: 'Transport requested', recordedAt: '2026-12-16T10:00:00Z' }],
        };
        return Promise.resolve(delivery);
      }
      return Promise.resolve({ ok: true });
    });

    const { rerender } = render(<SellerWorkspace page="dispatch" currentUserId="seller-1" />);

    expect(await screen.findByText('Colombo Buyer')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Mark Ready for Dispatch/ }));
    expect(mocks.apiPatch).toHaveBeenCalledWith('/api/seller/orders/ord-1/status', {
      status: 'ready_for_dispatch',
    });

    await user.click(screen.getByRole('button', { name: /Request Transport/ }));
    const transportDialog = screen.getByRole('dialog', { name: /Request transport/ });
    await user.click(
      within(transportDialog).getByRole('button', { name: /Submit Transport Request/ }),
    );
    expect(mocks.apiPost).toHaveBeenCalledWith(
      '/api/seller/orders/ord-1/delivery',
      expect.objectContaining({ vehicleType: 'Refrigerated Van' }),
    );

    openPage(rerender, 'transactions');
    expect(
      await screen.findByText('No verified payment transactions have been recorded yet.'),
    ).toBeInTheDocument();
  });
});
