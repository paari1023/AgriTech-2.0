import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardApp } from '@/features/dashboard/components/dashboard-app';
import { ApiError } from '@/lib/api';

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
  router: {
    push: vi.fn(),
    replace: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    onClick,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          event.preventDefault();
          window.history.pushState({}, '', href);
        }
      }}
    >
      {children}
    </a>
  ),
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

describe('Seller and Buyer dashboard shell integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/dashboard/market');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockImplementation((media: string) => ({
        matches: media === '(max-width:760px)',
        media,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/auth/me') {
        return Promise.resolve({
          user: {
            id: 'seller-buyer',
            name: 'Amina Perera',
            mobile: '+94771234567',
            status: 'active',
            roles: ['buyer', 'seller'],
            permissions: [],
          },
        });
      }
      if (path.startsWith('/api/market/listings')) {
        return Promise.resolve({ items: [], page: 1, pageSize: 20, totalItems: 0 });
      }
      return Promise.resolve({ items: [] });
    });
    mocks.apiPost.mockResolvedValue({ ok: true });
    mocks.apiPatch.mockResolvedValue({ ok: true });
    mocks.apiDelete.mockResolvedValue({ ok: true });
  });

  it('keeps an unavailable session in a retryable state instead of forcing logout', async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, '', '/dashboard/market?workspace=seller');
    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/auth/me') {
        return Promise.reject(new ApiError(503, 'Temporarily unavailable.'));
      }
      return Promise.resolve({ items: [] });
    });
    render(
      <DashboardApp moduleKey="market">
        <p>Market module placeholder</p>
      </DashboardApp>,
    );

    expect(
      await screen.findByRole('heading', { name: 'We could not verify this session' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Log in again/)).not.toBeInTheDocument();

    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/auth/me') {
        return Promise.resolve({
          user: {
            id: 'seller-buyer',
            name: 'Amina Perera',
            mobile: '+94771234567',
            status: 'active',
            roles: ['buyer', 'seller'],
            permissions: [],
          },
        });
      }
      return Promise.resolve({ items: [] });
    });
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Product Listings' })).toBeInTheDocument();
  });

  it('shows Browse Marketplace without old Marketplace item in Seller sidebar and switches cleanly to Buyer', async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, '', '/dashboard/market?workspace=seller');
    render(
      <DashboardApp moduleKey="market">
        <p>Market module placeholder</p>
      </DashboardApp>,
    );

    expect(await screen.findByRole('heading', { name: 'Product Listings' })).toBeInTheDocument();
    expect(screen.getAllByText('Amina Perera').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Switch workspace' })).toHaveTextContent('Seller');
    const sellerNavigation = screen.getByRole('navigation', { name: 'Seller navigation' });
    expect(within(sellerNavigation).getAllByRole('link')).toHaveLength(4);
    expect(
      within(sellerNavigation).queryByRole('link', { name: /Marketplace/i }),
    ).not.toBeInTheDocument();
    expect(within(sellerNavigation).getByRole('link', { name: 'My Listings' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    for (const [label, pageId] of [
      ['My Listings', 'listings'],
      ['Buyer Bids', 'bids'],
      ['My Orders', 'dispatch'],
      ['Transaction History', 'transactions'],
    ]) {
      expect(within(sellerNavigation).getByRole('link', { name: label })).toHaveAttribute(
        'href',
        `#seller-${pageId}`,
      );
    }

    // Browse Marketplace appears ONLY in the My Listings topbar, left of the Notification Bell
    const header = screen.getByRole('banner');
    const browseButton = within(header).getByRole('button', { name: 'Browse Marketplace' });
    const bellButton = within(header).getByRole('button', { name: /Notifications/i });
    expect(
      browseButton.compareDocumentPosition(bellButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Navigating away from My Listings hides Browse Marketplace
    await user.click(within(sellerNavigation).getByRole('link', { name: 'Buyer Bids' }));
    expect(await screen.findByRole('heading', { name: 'Buyer Bids' })).toBeInTheDocument();
    expect(
      within(header).queryByRole('button', { name: 'Browse Marketplace' }),
    ).not.toBeInTheDocument();

    // Return to My Listings and click Browse Marketplace -> opens Buyer Marketplace for dual-role user
    await user.click(within(sellerNavigation).getByRole('link', { name: 'My Listings' }));
    await user.click(within(header).getByRole('button', { name: 'Browse Marketplace' }));

    expect(mocks.router.push).toHaveBeenLastCalledWith('/dashboard/market?workspace=buyer');
    expect(await screen.findByRole('heading', { name: 'Find fresh produce' })).toBeInTheDocument();
    expect(await screen.findByText('No matching listings')).toBeInTheDocument();
    const buyerNavigation = screen.getByRole('navigation', { name: 'Buyer navigation' });
    for (const [label, pageId] of [
      ['Marketplace', 'marketplace'],
      ['Bids & Offers', 'bids'],
      ['Orders & Delivery', 'orders'],
      ['Storage Finder', 'storage'],
      ['Demand Insights', 'forecast'],
      ['Stored Goods', 'stored-goods'],
      ['Transactions', 'transactions'],
    ]) {
      expect(within(buyerNavigation).getByRole('link', { name: label })).toHaveAttribute(
        'href',
        `/dashboard/market?workspace=buyer#buyer-${pageId}`,
      );
    }
    await user.click(within(buyerNavigation).getByRole('link', { name: 'Bids & Offers' }));
    expect(
      await screen.findByRole('heading', { name: 'Your bids and offers' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('No bids yet')).toBeInTheDocument();
  });

  it('opens Shared Marketplace directly on #seller-marketplace URL and hides topbar Browse Marketplace', async () => {
    window.history.replaceState({}, '', '/dashboard/market?workspace=seller#seller-marketplace');
    render(
      <DashboardApp moduleKey="market">
        <p>Market module placeholder</p>
      </DashboardApp>,
    );

    expect(await screen.findByRole('heading', { name: 'Shared Marketplace' })).toBeInTheDocument();
    const header = screen.getByRole('banner');
    expect(
      within(header).queryByRole('button', { name: 'Browse Marketplace' }),
    ).not.toBeInTheDocument();
  });

  it('restores the selected Buyer workspace from the dashboard URL', async () => {
    window.history.replaceState({}, '', '/dashboard/market?workspace=buyer');
    render(
      <DashboardApp moduleKey="market">
        <p>Market module placeholder</p>
      </DashboardApp>,
    );

    expect(await screen.findByRole('heading', { name: 'Find fresh produce' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Buyer navigation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Switch workspace' })).toHaveTextContent('Buyer');
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it('renders shared Profile for Seller on the canonical logistics profile route with Seller sidebar intact', async () => {
    window.history.replaceState({}, '', '/dashboard/logistics?workspace=seller&view=profile');
    render(
      <DashboardApp moduleKey="logistics" view="profile">
        <p>Logistics module placeholder</p>
      </DashboardApp>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Personal & Account Information' }),
    ).toBeInTheDocument();
    const sellerNavigation = screen.getByRole('navigation', { name: 'Seller navigation' });
    expect(within(sellerNavigation).getAllByRole('link')).toHaveLength(4);
    expect(within(sellerNavigation).getByRole('link', { name: 'My Listings' })).toHaveAttribute(
      'href',
      '/dashboard/market?workspace=seller#seller-listings',
    );
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });
});
