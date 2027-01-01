import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SharedCheckoutPage } from '@/features/payment/components/shared-checkout-page';
import {
  CHECKOUT_CART_STORAGE_KEY,
  saveCheckoutCartDraft,
} from '@/features/payment/lib/cart-handoff';

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  apiGet: vi.fn(),
  apiPut: vi.fn(),
  apiPatch: vi.fn(),
}));

vi.mock('@/features/identity/services/auth-api', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      get: mocks.apiGet,
      put: mocks.apiPut,
      patch: mocks.apiPatch,
    },
  };
});

describe('SharedCheckoutPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.removeItem(CHECKOUT_CART_STORAGE_KEY);
    mocks.getCurrentUser.mockRejectedValue(new Error('Unauthenticated'));
    mocks.apiGet.mockRejectedValue(new Error('Unauthenticated'));
  });

  it('shows optional storage section in order mode', () => {
    render(<SharedCheckoutPage mode="order" />);
    expect(screen.getByRole('heading', { name: 'Order Checkout' })).toBeInTheDocument();
    expect(screen.getByText(/I also want to request storage for this order/i)).toBeInTheDocument();
  });

  it('hides optional storage section in standalone storage mode', () => {
    render(<SharedCheckoutPage mode="storage" />);
    expect(screen.getByRole('heading', { name: 'Storage Request Checkout' })).toBeInTheDocument();
    expect(
      screen.queryByText(/I also want to request storage for this order/i),
    ).not.toBeInTheDocument();
  });

  it('requires drop-off location when Delivery is selected', async () => {
    const user = userEvent.setup();
    render(<SharedCheckoutPage mode="order" />);

    await user.type(screen.getByLabelText(/Full Name/i), 'TEST Buyer');
    await user.type(screen.getByLabelText(/Phone Number/i), '0771234567');
    await user.click(screen.getByRole('radio', { name: /^Delivery/i }));
    await user.click(screen.getByRole('button', { name: /Continue to Payment/i }));

    expect(
      screen.getByText(/Please enter or select a drop-off location for delivery/i),
    ).toBeInTheDocument();
  });

  it('auto-fills buyer details when initialBuyer is provided', () => {
    render(
      <SharedCheckoutPage
        mode="order"
        initialBuyer={{ name: 'TEST Kamal', phone: '0712345678', email: 'kamal@example.com' }}
      />,
    );
    expect(screen.getByLabelText(/Full Name/i)).toHaveValue('TEST Kamal');
    expect(screen.getByLabelText(/Phone Number/i)).toHaveValue('0712345678');
    expect(screen.getByLabelText(/Email/i)).toHaveValue('kamal@example.com');
  });

  it('defaults Delivery Address to the saved Profile address and lists saved addresses', async () => {
    const user = userEvent.setup();
    const onProceed = vi.fn();
    mocks.getCurrentUser.mockResolvedValue({
      user: {
        id: 'u-1',
        name: 'Nimal Perera',
        mobile: '+94771234567',
        email: 'nimal@example.com',
        addressLine: '42 Temple Road',
        district: 'Kandy',
        city: 'Peradeniya',
        roles: ['buyer'],
        permissions: [],
      },
    });
    mocks.apiGet.mockResolvedValue({
      items: [
        {
          deliveryAddress: 'Dambulla Main Warehouse',
          deliveryNearestTown: 'Dambulla',
          deliveryLat: 7.874215,
          deliveryLng: 80.651123,
        },
      ],
    });

    render(<SharedCheckoutPage mode="order" onProceedToPayment={onProceed} />);

    // Saved Profile address is auto-populated as default
    expect(await screen.findByLabelText(/Street Address Line 1/i)).toHaveValue('42 Temple Road');
    expect(screen.getByLabelText(/Address Line 2/i)).toHaveValue('Kandy');
    expect(screen.getByLabelText(/City \/ Town/i)).toHaveValue('Peradeniya');

    const savedSection = screen.getByLabelText('Saved addresses');
    expect(within(savedSection).getByText('Profile Address (Default)')).toBeInTheDocument();
    expect(within(savedSection).getByText('42 Temple Road, Kandy, Peradeniya')).toBeInTheDocument();
    expect(await within(savedSection).findByText('Dambulla Main Warehouse')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Continue to Payment/i }));
    expect(onProceed).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'order',
        deliveryMethod: 'delivery',
        dropLocation: expect.objectContaining({
          address: '42 Temple Road, Kandy, Peradeniya',
        }),
      }),
    );
  });

  it('allows switching to another saved address or entering a custom address without overwriting Profile', async () => {
    const user = userEvent.setup();
    const onProceed = vi.fn();
    mocks.getCurrentUser.mockResolvedValue({
      user: {
        id: 'u-1',
        name: 'Nimal Perera',
        mobile: '+94771234567',
        email: 'nimal@example.com',
        addressLine: '42 Temple Road',
        district: 'Kandy',
        city: 'Peradeniya',
        roles: ['buyer'],
        permissions: [],
      },
    });
    mocks.apiGet.mockResolvedValue({
      items: [
        {
          deliveryAddress: 'Dambulla Main Warehouse',
          deliveryNearestTown: 'Dambulla',
          deliveryLat: 7.874215,
          deliveryLng: 80.651123,
        },
      ],
    });

    render(<SharedCheckoutPage mode="order" onProceedToPayment={onProceed} />);
    await screen.findByLabelText(/Street Address Line 1/i);
    const savedSection = screen.getByLabelText('Saved addresses');

    // Select another saved address
    await user.click(await within(savedSection).findByText('Dambulla Main Warehouse'));
    expect(screen.getByLabelText(/Street Address Line 1/i)).toHaveValue('Dambulla Main Warehouse');

    // Switch to a different one-off address for this order
    await user.click(
      within(savedSection).getByRole('button', { name: /Enter a different address/i }),
    );
    await user.type(screen.getByLabelText(/Street Address Line 1/i), '88 Galle Road');
    await user.type(screen.getByLabelText(/City \/ Town/i), 'Colombo 03');

    await user.click(screen.getByRole('button', { name: /Continue to Payment/i }));
    expect(onProceed).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'order',
        deliveryMethod: 'delivery',
        dropLocation: expect.objectContaining({
          address: '88 Galle Road, Colombo 03',
        }),
      }),
    );

    // Changing delivery address in checkout must NEVER overwrite saved Profile address
    expect(mocks.apiPut).not.toHaveBeenCalled();
    expect(mocks.apiPatch).not.toHaveBeenCalled();
  });

  it('hydrates cart items from sessionStorage when source=cart', async () => {
    saveCheckoutCartDraft({
      items: [
        {
          id: 'listing-2',
          listingId: 'listing-2',
          label: 'Red Onions',
          quantity: '5 kg',
          quantityKg: 5,
          pricePerKg: 320,
          subtotalLkr: 1600,
          pickupLocation: 'Dambulla',
        },
      ],
      pickupLocation: 'Dambulla',
      updatedAt: '2026-12-31T10:00:00Z',
    });

    render(<SharedCheckoutPage mode="order" source="cart" />);
    await waitFor(() => {
      expect(screen.getByLabelText('Checkout summary')).toHaveTextContent(
        'Red Onions — 5 kg (LKR 1,600)',
      );
    });
  });

  it('supports Rent a Vehicle (self-drive) and hands off details to payment placeholder', async () => {
    const user = userEvent.setup();
    const onProceed = vi.fn();
    render(<SharedCheckoutPage mode="order" onProceedToPayment={onProceed} />);

    await user.type(screen.getByLabelText(/Full Name/i), 'TEST Buyer');
    await user.type(screen.getByLabelText(/Phone Number/i), '0771234567');
    await user.click(screen.getByLabelText(/Rent a Vehicle \(Self-Drive\)/i));
    await user.click(screen.getByRole('button', { name: /Preferred Vehicle Type/i }));
    await user.click(screen.getByRole('button', { name: 'Small Lorry' }));
    await user.type(screen.getByLabelText(/Rental Start Date/i), '2026-12-31');
    await user.click(screen.getByRole('button', { name: /Continue to Payment/i }));

    expect(screen.getByText('Checkout Details Saved')).toBeInTheDocument();
    expect(onProceed).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'order',
        buyerName: 'TEST Buyer',
        buyerPhone: '0771234567',
        deliveryMethod: 'vehicle_rental',
        vehiclePreference: 'Small Lorry',
        rentalStartDate: '2026-12-31',
        rentalDurationDays: 1,
        wantsStorage: false,
      }),
    );
  });
});
