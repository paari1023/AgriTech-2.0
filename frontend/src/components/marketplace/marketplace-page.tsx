'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import { ApiError } from '@/lib/api';
import { EnsureQueryProvider } from '@/lib/query-client';
import { useCurrentUser } from '@/features/identity/api/hooks';
import { SharedMarketplace } from '@/features/market/shared/components/shared-marketplace';
import { SaleTypeFilter } from '@/features/market/shared/components/sale-type-filter';
import {
  SRI_LANKAN_DISTRICTS,
  type SaleTypeFilter as SaleTypeFilterValue,
} from '@/features/market/shared/types';

const categories = ['All categories', 'Produce', 'Grains', 'Seeds', 'Equipment', 'Storage'];

export function MarketplacePage() {
  return (
    <EnsureQueryProvider>
      <MarketplacePageContent />
    </EnsureQueryProvider>
  );
}

function MarketplacePageContent() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(categories[0]!);
  const [location, setLocation] = useState('');
  const [saleType, setSaleType] = useState<SaleTypeFilterValue>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const currentUserQuery = useCurrentUser();
  const user = currentUserQuery.data?.user ?? null;
  const session: 'checking' | 'anonymous' | 'authenticated' | 'error' = currentUserQuery.isPending
    ? 'checking'
    : user
      ? 'authenticated'
      : currentUserQuery.error instanceof ApiError && currentUserQuery.error.status === 401
        ? 'anonymous'
        : currentUserQuery.isError
          ? 'error'
          : 'anonymous';
  const sessionError =
    session === 'error'
      ? currentUserQuery.error instanceof Error
        ? currentUserQuery.error.message
        : 'Account status could not be checked.'
      : '';

  const matchingListings = useMemo(() => {
    const listings: Array<{ name: string; category: string }> = [];
    return listings.filter(
      (listing) =>
        (!query || listing.name.toLowerCase().includes(query.toLowerCase())) &&
        (category === categories[0] || listing.category === category),
    );
  }, [category, query]);

  const isBuyer = Boolean(user?.roles.includes('buyer'));
  const isSeller = Boolean(user?.roles.includes('seller'));
  const canBrowseLiveMarketplace = session === 'authenticated' && (isBuyer || isSeller);
  const liveRole: 'buyer' | 'seller' = isBuyer ? 'buyer' : 'seller';

  return (
    <>
      <a className="skip-link" href="#marketplace-main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="nav-wrap marketplace-nav-wrap container">
          <Link href="/" className="brand" aria-label="AgriTech home">
            <BrandLogo />
          </Link>
          <button
            className="menu-toggle"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="marketplace-navigation"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span />
            <span />
          </button>
          <nav
            className={menuOpen ? 'marketplace-nav is-open' : 'marketplace-nav'}
            id="marketplace-navigation"
            aria-label="Main navigation"
          >
            <Link href="/" onClick={() => setMenuOpen(false)}>
              Home
            </Link>
            <Link href="/#about" onClick={() => setMenuOpen(false)}>
              About
            </Link>
            <Link href="/marketplace" aria-current="page" onClick={() => setMenuOpen(false)}>
              Marketplace
            </Link>
            <Link href="/#faq" onClick={() => setMenuOpen(false)}>
              FAQ
            </Link>
            <Link href="/#contact" onClick={() => setMenuOpen(false)}>
              Contact Us
            </Link>
          </nav>
          <div className="marketplace-nav-actions">
            {session === 'authenticated' ? (
              <Link className="button button-small" href="/dashboard">
                Open workspace
              </Link>
            ) : (
              <>
                <Link className="text-link" href="/login?next=%2Fmarketplace">
                  Log in
                </Link>
                <Link className="button button-small" href="/register">
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="marketplace-main">
        <section className="marketplace-hero">
          <div className="marketplace-hero-layout container">
            <div>
              <p className="eyebrow">AgriTech marketplace</p>
              <h1>Good things grow when they find each other.</h1>
              <p>
                Browse public agricultural listings as they become available. You can visit this
                marketplace without an account.
              </p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/vegetable-crates.jpg"
              width="900"
              height="620"
              alt="Freshly harvested vegetables arranged in market crates"
              fetchPriority="high"
            />
          </div>
        </section>

        <section className="section marketplace-browse">
          <div className="container">
            <header className="section-heading">
              <p className="eyebrow">Browse</p>
              <h2>Find what you&apos;re looking for.</h2>
            </header>

            {canBrowseLiveMarketplace ? (
              <SharedMarketplace role={liveRole} currentUserId={user?.id} />
            ) : (
              <>
                <div className="marketplace-filters" aria-label="Marketplace filters">
                  <label className="marketplace-search">
                    <span>Search listings</span>
                    <input
                      type="search"
                      placeholder="Search products"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                  <label className="marketplace-category">
                    <span>Category</span>
                    <select value={category} onChange={(event) => setCategory(event.target.value)}>
                      {categories.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                  <label className="marketplace-category">
                    <span>Location</span>
                    <select value={location} onChange={(event) => setLocation(event.target.value)}>
                      <option value="">All locations</option>
                      {SRI_LANKAN_DISTRICTS.map((district) => (
                        <option key={district} value={district}>
                          {district}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="marketplace-category">
                    <span>Sale type</span>
                    <SaleTypeFilter ariaLabel="Sale type" value={saleType} onChange={setSaleType} />
                  </label>
                </div>

                {matchingListings.length ? (
                  <div className="marketplace-listings" aria-live="polite">
                    {matchingListings.map((listing) => (
                      <article key={listing.name}>{listing.name}</article>
                    ))}
                  </div>
                ) : (
                  <div className="marketplace-empty" aria-live="polite">
                    <span className="marketplace-empty-mark" aria-hidden="true">
                      <svg viewBox="0 0 24 24">
                        <path d="M12 21v-9M12 15C5 15 3 11 3 4c7 0 10 4 9 11Zm0 3c0-7 3-11 9-11 0 7-3 11-9 11Z" />
                      </svg>
                    </span>
                    <p className="eyebrow">No published listings</p>
                    <h3>
                      {query || category !== categories[0] || location || saleType !== 'all'
                        ? 'Nothing matches these filters yet.'
                        : 'The first harvest is still to come.'}
                    </h3>
                    <p>
                      Product listings, prices and quantities will appear here when the Market
                      module publishes real information. No sample or unpublished listings are
                      shown.
                    </p>
                  </div>
                )}
              </>
            )}

            <aside className="marketplace-action-panel" aria-live="polite">
              <div>
                <p className="eyebrow">Selling on AgriTech</p>
                <h3>Have something to offer?</h3>
                {canBrowseLiveMarketplace ? (
                  <p>
                    Welcome, {user?.name}. Open your authenticated {isSeller ? 'Seller' : 'Buyer'}{' '}
                    workspace to manage listings, bids, and orders.
                  </p>
                ) : session === 'authenticated' ? (
                  <p>
                    Welcome, {user?.name}. Listing and ordering are not available yet; the Market
                    module will verify assigned roles before enabling those actions.
                  </p>
                ) : session === 'error' ? (
                  <p className="marketplace-error" role="alert">
                    {sessionError}
                  </p>
                ) : (
                  <p>Sign in to continue when seller listings become available.</p>
                )}
              </div>
              {canBrowseLiveMarketplace ? (
                <Link
                  className="button"
                  href={
                    isSeller
                      ? '/dashboard/market?workspace=seller#seller-listings'
                      : '/dashboard/market?workspace=buyer#buyer-marketplace'
                  }
                >
                  Open {isSeller ? 'Seller' : 'Buyer'} workspace <span aria-hidden="true">→</span>
                </Link>
              ) : session === 'anonymous' ? (
                <Link className="button" href="/login?next=%2Fmarketplace">
                  Log in to list produce <span aria-hidden="true">→</span>
                </Link>
              ) : null}
            </aside>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-content marketplace-footer container">
          <Link href="/" className="brand brand-on-dark" aria-label="AgriTech home">
            <BrandLogo />
          </Link>
          <nav aria-label="Footer navigation">
            <Link href="/">Home</Link>
            <Link href="/#about">About</Link>
            <Link href="/#faq">FAQ</Link>
            <Link href="/#contact">Contact us</Link>
          </nav>
          <span>Public marketplace · No account required to browse</span>
        </div>
      </footer>
    </>
  );
}
