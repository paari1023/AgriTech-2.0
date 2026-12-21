import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LandingPage } from '@/components/landing/landing-page';

describe('LandingPage role selection', () => {
  it('preselects multiple public roles for registration and supports deselection', async () => {
    const user = userEvent.setup();
    render(<LandingPage />);

    const farmer = screen.getByRole('button', { name: /Farmer/ });
    const buyer = screen.getByRole('button', { name: /Buyer/ });
    await user.click(farmer);
    await user.click(buyer);

    expect(farmer).toHaveAttribute('aria-pressed', 'true');
    expect(farmer).toHaveClass('role-card', 'selected');
    expect(buyer).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: /Continue to registration/ })).toHaveAttribute(
      'href',
      '/register?roles=farmer%2Cbuyer',
    );

    await user.click(farmer);
    expect(farmer).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('link', { name: /Continue to registration/ })).toHaveAttribute(
      'href',
      '/register?roles=buyer',
    );
  });

  it('provides an accessible local navigation and a marketplace route', () => {
    render(<LandingPage />);
    const navigation = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(navigation).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'Marketplace' })).toHaveAttribute(
      'href',
      '/marketplace',
    );
  });
});
