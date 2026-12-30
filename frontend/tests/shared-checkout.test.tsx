import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SharedCheckoutPage } from '@/features/payment/components/shared-checkout-page';

describe('SharedCheckoutPage', () => {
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
    await user.click(screen.getByRole('radio', { name: /Delivery/i }));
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

  it('supports Rent a Vehicle (self-drive) and hands off details to payment placeholder', async () => {
    const user = userEvent.setup();
    const onProceed = vi.fn();
    render(<SharedCheckoutPage mode="order" onProceedToPayment={onProceed} />);

    await user.type(screen.getByLabelText(/Full Name/i), 'TEST Buyer');
    await user.type(screen.getByLabelText(/Phone Number/i), '0771234567');
    await user.click(screen.getByLabelText(/Rent a Vehicle \(Self-Drive\)/i));
    await user.selectOptions(screen.getByLabelText(/Preferred Vehicle Type/i), 'Small Lorry');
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
