'use client';

import Image from 'next/image';
import {
  ArrowRight,
  ArrowUpDown,
  Check,
  Eye,
  Gavel,
  Info,
  MapPin,
  Package,
  RefreshCw,
  Scale,
  Search,
  ShoppingBag,
  Star,
  Store,
  Tag,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { EnsureQueryProvider } from '@/lib/query-client';
import { errorMessage } from '@/features/dashboard/lib/format';
import { formatDate, formatMoney, formatStatusLabel, statusTone } from '../format';
import {
  MARKETPLACE_CATEGORIES,
  type MarketplaceListing,
  type MarketplaceListingPage,
  type MarketplaceRole,
} from '../types';
import styles from './shared-marketplace.module.css';

type SharedMarketplaceProps = {
  role: MarketplaceRole;
  currentUserId?: string;
  onCountChange?: (count: number) => void;
  onNavigateToMyListings?: () => void;
  onNavigateToSellerBids?: () => void;
  onNavigateToBuyerBids?: () => void;
  onNavigateToBuyerOrders?: () => void;
};

type ActionMode = 'overview' | 'bid' | 'order';

function availabilityBadge(listing: MarketplaceListing) {
  if (listing.availableQuantityKg <= 0) {
    return { label: 'Sold out', tone: 'danger' as const };
  }
  if (listing.availableQuantityKg <= 100) {
    return { label: 'Low stock', tone: 'pending' as const };
  }
  return { label: 'Available', tone: 'positive' as const };
}

function toneClass(tone: ReturnType<typeof statusTone>) {
  switch (tone) {
    case 'positive':
      return styles.badgePositive;
    case 'pending':
      return styles.badgePending;
    case 'info':
      return styles.badgeInfo;
    case 'danger':
      return styles.badgeDanger;
    default:
      return styles.badgeNeutral;
  }
}

export function SharedMarketplace(props: SharedMarketplaceProps) {
  return (
    <EnsureQueryProvider>
      <SharedMarketplaceContent {...props} />
    </EnsureQueryProvider>
  );
}

function SharedMarketplaceContent({
  role,
  currentUserId,
  onCountChange,
  onNavigateToMyListings,
  onNavigateToSellerBids,
  onNavigateToBuyerBids,
  onNavigateToBuyerOrders,
}: SharedMarketplaceProps) {
  // Filters (debounced text/numeric inputs prevent API request storms and DB pool saturation)
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [availability, setAvailability] = useState('available');
  const [sort, setSort] = useState('newest');
  const [debouncedText, setDebouncedText] = useState({
    query: '',
    location: '',
    minPrice: '',
    maxPrice: '',
  });
  const onCountChangeRef = useRef(onCountChange);
  const detailAbortRef = useRef<AbortController | null>(null);
  const queryClient = useQueryClient();
  const listingsQuery = useQuery({
    queryKey: [
      'market',
      'listings',
      debouncedText,
      category,
      availability,
      sort,
    ],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        q: debouncedText.query,
        category,
        location: debouncedText.location,
        availability,
        sort,
      });
      if (debouncedText.minPrice) params.set('minPrice', debouncedText.minPrice);
      if (debouncedText.maxPrice) params.set('maxPrice', debouncedText.maxPrice);
      return api.get<MarketplaceListingPage>(`/api/market/listings?${params}`, { signal });
    },
  });
  const listings = useMemo(() => listingsQuery.data?.items ?? [], [listingsQuery.data]);
  const totalItems =
    typeof listingsQuery.data?.totalItems === 'number'
      ? listingsQuery.data.totalItems
      : listings.length;
  const loading = listingsQuery.isPending;
  const error = listingsQuery.error ? errorMessage(listingsQuery.error) : '';
  const submitMutation = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => api.post<unknown>(path, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['market'] }),
  });
  const busy = submitMutation.isPending;
  const reload = () => {
    void listingsQuery.refetch();
  };

  useEffect(() => {
    onCountChangeRef.current = onCountChange;
  }, [onCountChange]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedText({ query, location, minPrice, maxPrice });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, location, minPrice, maxPrice]);

  // Detail modal + Buyer bid/order forms
  const [selectedListing, setSelectedListing] = useState<MarketplaceListing | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionMode, setActionMode] = useState<ActionMode>('overview');
  const [bidQuantity, setBidQuantity] = useState('');
  const [bidPrice, setBidPrice] = useState('');
  const [orderQuantity, setOrderQuantity] = useState('');
  const [orderAddress, setOrderAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [modalError, setModalError] = useState('');

  // Compare (Buyer UX)
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!listingsQuery.data) return;
    onCountChangeRef.current?.(totalItems);
  }, [listingsQuery.data, totalItems]);

  useEffect(() => () => detailAbortRef.current?.abort(), []);

  const hasActiveFilters = Boolean(
    query ||
    category ||
    location ||
    minPrice ||
    maxPrice ||
    availability !== 'available' ||
    sort !== 'newest',
  );

  function clearFilters() {
    setQuery('');
    setCategory('');
    setLocation('');
    setMinPrice('');
    setMaxPrice('');
    setAvailability('available');
    setSort('newest');
  }

  const ownPublishedCount = useMemo(
    () => (currentUserId ? listings.filter((item) => item.sellerId === currentUserId).length : 0),
    [currentUserId, listings],
  );

  const comparedListings = useMemo(
    () => listings.filter((item) => compareIds.includes(item.id)),
    [compareIds, listings],
  );

  async function openDetail(listing: MarketplaceListing, initialMode: ActionMode = 'overview') {
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    setSelectedListing(listing);
    setActionMode(initialMode);
    setModalError('');
    const defaultQty =
      listing.minimumOrderKg && listing.minimumOrderKg > 0 ? String(listing.minimumOrderKg) : '';
    setBidQuantity(defaultQty);
    setBidPrice(String(listing.pricePerKg));
    setOrderQuantity(defaultQty);
    setOrderAddress('');
    setOrderNotes('');
    setDetailLoading(true);
    try {
      const full = await api.get<MarketplaceListing>(`/api/market/listings/${listing.id}`, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setSelectedListing(full);
      }
    } catch {
      // Keep the card listing details already loaded if detail refresh fails or is cancelled.
    } finally {
      if (!controller.signal.aborted) {
        setDetailLoading(false);
      }
    }
  }

  function toggleCompare(listingId: string) {
    setCompareIds((current) => {
      if (current.includes(listingId)) {
        return current.filter((id) => id !== listingId);
      }
      if (current.length >= 3) {
        setToast({ message: 'You can compare up to 3 listings at once.' });
        return current;
      }
      return [...current, listingId];
    });
  }

  async function submitBid(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedListing) return;
    setModalError('');
    try {
      await submitMutation.mutateAsync({
        path: '/api/market/bids',
        body: {
          listingId: selectedListing.id,
          quantityKg: Number(bidQuantity),
          pricePerKg: Number(bidPrice),
        },
      });
      setSelectedListing(null);
      setToast({
        message: `Bid sent for ${selectedListing.product}. Track seller responses in Bids & Offers.`,
        actionLabel: onNavigateToBuyerBids ? 'View Bids' : undefined,
        onAction: onNavigateToBuyerBids,
      });
    } catch (problem) {
      setModalError(errorMessage(problem));
    }
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedListing) return;
    setModalError('');
    try {
      await submitMutation.mutateAsync({
        path: '/api/market/orders',
        body: {
          listingId: selectedListing.id,
          quantityKg: Number(orderQuantity),
          deliveryAddress: orderAddress.trim(),
          notes: orderNotes.trim(),
        },
      });
      setSelectedListing(null);
      setToast({
        message: `Order request created for ${selectedListing.product}. Follow status in Orders & Delivery.`,
        actionLabel: onNavigateToBuyerOrders ? 'View Orders' : undefined,
        onAction: onNavigateToBuyerOrders,
      });
    } catch (problem) {
      setModalError(errorMessage(problem));
    }
  }

  const canBuyerActOn = (listing: MarketplaceListing) =>
    role === 'buyer' &&
    listing.sellerId !== currentUserId &&
    listing.availableQuantityKg > 0 &&
    listing.status.toLowerCase() === 'published';

  return (
    <div className={styles.marketplace}>
      {role === 'seller' ? (
        <aside className={styles.sellerBanner} aria-label="Seller marketplace summary">
          <div className={styles.sellerBannerCopy}>
            <span className={styles.sectionIcon}>
              <Store aria-hidden="true" />
            </span>
            <div>
              <strong>
                Shared AgriTech Marketplace · {ownPublishedCount} of your listings currently live
              </strong>
              <p>
                Browse live market pricing across all sellers or jump straight to managing your own
                listings and incoming buyer bids.
              </p>
            </div>
          </div>
          <div className={styles.sellerBannerActions}>
            {onNavigateToMyListings ? (
              <button
                className={styles.primaryButton}
                type="button"
                onClick={onNavigateToMyListings}
              >
                <Package aria-hidden="true" /> Manage My Listings
              </button>
            ) : null}
            {onNavigateToSellerBids ? (
              <button
                className={styles.outlineButton}
                type="button"
                onClick={onNavigateToSellerBids}
              >
                <Gavel aria-hidden="true" /> Incoming Buyer Bids
              </button>
            ) : null}
          </div>
        </aside>
      ) : null}

      <section className={styles.panel} aria-labelledby="shared-marketplace-heading">
        <div className={styles.panelHeader}>
          <div className={styles.panelTitle}>
            <span className={styles.sectionIcon}>
              <Store aria-hidden="true" />
            </span>
            <div>
              <p className={styles.overline}>Live Marketplace</p>
              <h2 id="shared-marketplace-heading">
                {role === 'buyer' ? 'Available produce' : 'Published marketplace listings'}
              </h2>
              <p className={styles.muted}>
                {role === 'buyer'
                  ? 'Search verified seller listings, inspect seller ratings, compare options, and place bids or order requests.'
                  : 'Inspect published listings across AgriTech to check market pricing, quantities, and visibility of your produce.'}
              </p>
            </div>
          </div>
          <div className={styles.headerMeta}>
            <span className={styles.countPill}>
              {totalItems} {totalItems === 1 ? 'listing' : 'listings'}
            </span>
            <button
              className={styles.outlineButton}
              type="button"
              onClick={reload}
              disabled={loading}
              aria-label="Refresh listings"
            >
              <RefreshCw aria-hidden="true" /> Refresh
            </button>
          </div>
        </div>

        <div className={styles.filtersGrid} role="search" aria-label="Marketplace filters">
          <label className={styles.inputWrap}>
            <Search aria-hidden="true" />
            <span className={styles.visuallyHidden}>Search produce</span>
            <input
              aria-label="Search produce"
              placeholder="Search crops, variety, seller or location…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query ? (
              <button
                className={styles.clearInput}
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                <X aria-hidden="true" />
              </button>
            ) : null}
          </label>
          <label className={styles.inputWrap}>
            <Tag aria-hidden="true" />
            <span className={styles.visuallyHidden}>Filter by category</span>
            <select
              aria-label="Filter by category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">All categories</option>
              {MARKETPLACE_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.inputWrap}>
            <MapPin aria-hidden="true" />
            <span className={styles.visuallyHidden}>Filter by location</span>
            <input
              aria-label="Filter by location"
              placeholder="Location or region"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </label>
          <label className={styles.inputWrap}>
            <Package aria-hidden="true" />
            <span className={styles.visuallyHidden}>Filter by availability</span>
            <select
              aria-label="Filter by availability"
              value={availability}
              onChange={(event) => setAvailability(event.target.value)}
            >
              <option value="available">In stock only</option>
              <option value="low_stock">Low stock (≤ 100 kg)</option>
              <option value="all">All published</option>
            </select>
          </label>
        </div>

        <div className={styles.filtersSecondRow}>
          <label className={styles.inputWrap}>
            <span className={styles.visuallyHidden}>Minimum price per kg</span>
            <input
              aria-label="Minimum price per kg"
              type="number"
              min="0"
              step="0.01"
              placeholder="Min LKR / kg"
              value={minPrice}
              onChange={(event) => setMinPrice(event.target.value)}
            />
          </label>
          <label className={styles.inputWrap}>
            <span className={styles.visuallyHidden}>Maximum price per kg</span>
            <input
              aria-label="Maximum price per kg"
              type="number"
              min="0"
              step="0.01"
              placeholder="Max LKR / kg"
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
            />
          </label>
          <label className={styles.inputWrap}>
            <ArrowUpDown aria-hidden="true" />
            <span className={styles.visuallyHidden}>Sort listings</span>
            <select
              aria-label="Sort listings"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="newest">Recently listed</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
              <option value="quantity_desc">Largest available stock</option>
              <option value="rating_desc">Highest rated seller</option>
            </select>
          </label>
          <div />
          {hasActiveFilters ? (
            <button className={styles.ghostButton} type="button" onClick={clearFilters}>
              <X aria-hidden="true" /> Reset filters
            </button>
          ) : null}
        </div>

        {role === 'buyer' && compareIds.length > 0 ? (
          <div className={styles.compareBar}>
            <span>
              Comparing {compareIds.length} {compareIds.length === 1 ? 'product' : 'products'} (up
              to 3)
            </span>
            <div className={styles.sellerBannerActions}>
              <button
                className={styles.primaryButton}
                type="button"
                disabled={comparedListings.length < 2}
                onClick={() => setCompareOpen(true)}
              >
                <Scale aria-hidden="true" /> Compare Selected
              </button>
              <button
                className={styles.outlineButton}
                type="button"
                onClick={() => setCompareIds([])}
              >
                Clear
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className={styles.errorBanner} role="alert">
            <span>{error}</span>
            <button className={styles.outlineButton} type="button" onClick={reload}>
              Try again
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className={styles.loadingBar} role="status">
            <RefreshCw aria-hidden="true" /> Loading live marketplace listings…
          </div>
        ) : null}

        {!loading && !error && listings.length === 0 ? (
          <div className={styles.emptyState}>
            <Store aria-hidden="true" />
            <h3>No matching listings</h3>
            <p className={styles.muted}>
              {hasActiveFilters
                ? 'Try widening your search, category, location, or price filters.'
                : 'No published seller listings are currently available in the marketplace.'}
            </p>
            {hasActiveFilters ? (
              <button className={styles.outlineButton} type="button" onClick={clearFilters}>
                Clear all filters
              </button>
            ) : role === 'seller' && onNavigateToMyListings ? (
              <button
                className={styles.primaryButton}
                type="button"
                onClick={onNavigateToMyListings}
              >
                Create & Publish a Listing <ArrowRight aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}

        {!loading && listings.length > 0 ? (
          <div className={styles.listingGrid}>
            {listings.map((listing) => {
              const isOwn = Boolean(currentUserId && listing.sellerId === currentUserId);
              const avail = availabilityBadge(listing);
              const isCompared = compareIds.includes(listing.id);
              return (
                <article className={styles.card} key={listing.id}>
                  <div>
                    <div className={styles.cardTop}>
                      <span className={styles.thumb}>
                        <Image
                          src={listing.imageUrl || '/assets/produce-generic.svg'}
                          alt=""
                          width={68}
                          height={68}
                          unoptimized
                        />
                      </span>
                      <div className={styles.cardHeading}>
                        <div className={styles.badgesRow}>
                          <span className={styles.categoryTag}>
                            {listing.category || 'Produce'}
                          </span>
                          <span className={`${styles.badge} ${toneClass(avail.tone)}`}>
                            {avail.label}
                          </span>
                          {isOwn ? <span className={styles.ownTag}>Your listing</span> : null}
                        </div>
                        <h3>
                          {listing.product}
                          {listing.variety ? ` · ${listing.variety}` : ''}
                        </h3>
                        <p className={styles.sellerLine}>
                          <span>{listing.sellerName}</span>
                          {listing.region ? (
                            <>
                              <span>·</span>
                              <MapPin aria-hidden="true" />
                              <span>{listing.region}</span>
                            </>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    {listing.description ? (
                      <p className={styles.description} style={{ marginTop: 10 }}>
                        {listing.description}
                      </p>
                    ) : null}

                    <div className={styles.metaGrid} style={{ marginTop: 10 }}>
                      <span>
                        <Package aria-hidden="true" />
                        {listing.availableQuantityKg.toLocaleString()} kg available
                      </span>
                      {listing.quality ? <span>Grade {listing.quality}</span> : null}
                      {listing.minimumOrderKg ? <span>Min {listing.minimumOrderKg} kg</span> : null}
                      <span>
                        <Star aria-hidden="true" />
                        {listing.sellerReviewCount > 0 && listing.sellerRating !== undefined
                          ? `${listing.sellerRating.toFixed(1)} (${listing.sellerReviewCount})`
                          : 'New seller'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className={styles.priceRow}>
                      <strong className={styles.price}>
                        {formatMoney(listing.pricePerKg)}
                        <small> / kg</small>
                      </strong>
                      <span className={styles.muted}>Listed {formatDate(listing.listedAt)}</span>
                    </div>

                    <div className={styles.cardActions}>
                      <button
                        className={styles.outlineButton}
                        type="button"
                        onClick={() => void openDetail(listing, 'overview')}
                      >
                        <Eye aria-hidden="true" /> View details
                      </button>

                      {canBuyerActOn(listing) ? (
                        <>
                          <button
                            className={styles.primaryButton}
                            type="button"
                            onClick={() => void openDetail(listing, 'bid')}
                          >
                            <Gavel aria-hidden="true" /> Place bid
                          </button>
                          <button
                            className={styles.outlineButton}
                            type="button"
                            onClick={() => void openDetail(listing, 'order')}
                          >
                            <ShoppingBag aria-hidden="true" /> Order
                          </button>
                          <button
                            className={styles.ghostButton}
                            type="button"
                            aria-pressed={isCompared}
                            onClick={() => toggleCompare(listing.id)}
                          >
                            {isCompared ? (
                              <Check aria-hidden="true" />
                            ) : (
                              <Scale aria-hidden="true" />
                            )}
                            {isCompared ? 'Comparing' : 'Compare'}
                          </button>
                        </>
                      ) : null}

                      {role === 'seller' && isOwn && onNavigateToMyListings ? (
                        <button
                          className={styles.primaryButton}
                          type="button"
                          onClick={onNavigateToMyListings}
                        >
                          <Package aria-hidden="true" /> Manage listing
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        {role === 'buyer' ? (
          <aside className={styles.notice}>
            <Info aria-hidden="true" />
            <p>
              Order requests create an unpaid inventory hold linked to the seller&apos;s listing.
              Online payment capture will be enabled once a verified payment provider is integrated.
            </p>
          </aside>
        ) : null}
      </section>

      {selectedListing ? (
        <div
          className={styles.modalScrim}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedListing(null);
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="marketplace-detail-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setSelectedListing(null);
            }}
          >
            <div className={styles.modalHeader}>
              <div>
                <p className={styles.overline}>
                  {selectedListing.category || 'Produce'} ·{' '}
                  {formatStatusLabel(selectedListing.status)}
                </p>
                <h2 id="marketplace-detail-title">
                  {selectedListing.product}
                  {selectedListing.variety ? ` — ${selectedListing.variety}` : ''}
                </h2>
              </div>
              <button
                className={styles.iconButton}
                type="button"
                aria-label="Close listing details"
                onClick={() => setSelectedListing(null)}
              >
                <X aria-hidden="true" />
              </button>
            </div>

            <div className={styles.detailHero}>
              <span className={styles.detailThumb}>
                <Image
                  src={selectedListing.imageUrl || '/assets/produce-generic.svg'}
                  alt=""
                  width={96}
                  height={96}
                  unoptimized
                />
              </span>
              <div style={{ flex: 1, display: 'grid', gap: 6 }}>
                <strong className={styles.price}>
                  {formatMoney(selectedListing.pricePerKg)}
                  <small> / kg</small>
                </strong>
                <p className={styles.muted}>
                  Seller: <strong>{selectedListing.sellerName}</strong>
                  {selectedListing.region ? ` · ${selectedListing.region}` : ''}
                </p>
                <p className={styles.muted}>
                  {selectedListing.sellerReviewCount > 0 &&
                  selectedListing.sellerRating !== undefined
                    ? `★ ${selectedListing.sellerRating.toFixed(1)} across ${selectedListing.sellerReviewCount} verified buyer reviews`
                    : 'No verified buyer reviews yet'}
                </p>
                {selectedListing.description ? (
                  <p style={{ fontSize: 13, lineHeight: 1.55 }}>{selectedListing.description}</p>
                ) : null}
              </div>
            </div>

            <dl className={styles.detailList}>
              <div>
                <dt>Available quantity</dt>
                <dd>{selectedListing.availableQuantityKg.toLocaleString()} kg</dd>
              </div>
              <div>
                <dt>Total listed stock</dt>
                <dd>{selectedListing.quantityKg.toLocaleString()} kg</dd>
              </div>
              <div>
                <dt>Minimum order</dt>
                <dd>
                  {selectedListing.minimumOrderKg
                    ? `${selectedListing.minimumOrderKg.toLocaleString()} kg`
                    : 'No minimum'}
                </dd>
              </div>
              <div>
                <dt>Quality grade</dt>
                <dd>{selectedListing.quality || 'Standard'}</dd>
              </div>
              <div>
                <dt>Harvest date</dt>
                <dd>{formatDate(selectedListing.harvestDate)}</dd>
              </div>
              <div>
                <dt>Listing expiry</dt>
                <dd>
                  {selectedListing.expiresAt ? formatDate(selectedListing.expiresAt) : 'Open'}
                </dd>
              </div>
            </dl>

            {canBuyerActOn(selectedListing) ? (
              <>
                <div className={styles.actionTabs} role="tablist" aria-label="Listing actions">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={actionMode === 'overview'}
                    className={`${styles.outlineButton} ${actionMode === 'overview' ? styles.tabActive : ''}`}
                    onClick={() => {
                      setActionMode('overview');
                      setModalError('');
                    }}
                  >
                    Seller reviews
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={actionMode === 'bid'}
                    className={`${styles.outlineButton} ${actionMode === 'bid' ? styles.tabActive : ''}`}
                    onClick={() => {
                      setActionMode('bid');
                      setModalError('');
                    }}
                  >
                    <Gavel aria-hidden="true" /> Place a bid
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={actionMode === 'order'}
                    className={`${styles.outlineButton} ${actionMode === 'order' ? styles.tabActive : ''}`}
                    onClick={() => {
                      setActionMode('order');
                      setModalError('');
                    }}
                  >
                    <ShoppingBag aria-hidden="true" /> Direct order request
                  </button>
                </div>

                {modalError ? (
                  <p className={styles.errorBanner} role="alert">
                    {modalError}
                  </p>
                ) : null}

                {actionMode === 'bid' ? (
                  <form className={styles.modalForm} onSubmit={submitBid}>
                    <div className={styles.formGrid}>
                      <label className={styles.field}>
                        <span>
                          Bid quantity (kg)
                          {selectedListing.minimumOrderKg
                            ? ` · min ${selectedListing.minimumOrderKg} kg`
                            : ''}
                        </span>
                        <input
                          type="number"
                          min={
                            selectedListing.minimumOrderKg && selectedListing.minimumOrderKg > 0
                              ? selectedListing.minimumOrderKg
                              : 0.001
                          }
                          max={selectedListing.availableQuantityKg}
                          step="0.001"
                          required
                          placeholder={`Up to ${selectedListing.availableQuantityKg} kg`}
                          value={bidQuantity}
                          onChange={(event) => setBidQuantity(event.target.value)}
                        />
                      </label>
                      <label className={styles.field}>
                        <span>Offer price per kg (LKR)</span>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          required
                          value={bidPrice}
                          onChange={(event) => setBidPrice(event.target.value)}
                        />
                      </label>
                    </div>
                    {Number(bidQuantity) > 0 && Number(bidPrice) > 0 ? (
                      <div className={styles.totalPreview}>
                        <span>Estimated bid total</span>
                        <strong>{formatMoney(Number(bidQuantity) * Number(bidPrice))}</strong>
                      </div>
                    ) : null}
                    <div className={styles.modalActions}>
                      <button
                        className={styles.outlineButton}
                        type="button"
                        onClick={() => setActionMode('overview')}
                      >
                        Cancel
                      </button>
                      <button className={styles.primaryButton} type="submit" disabled={busy}>
                        <Gavel aria-hidden="true" /> {busy ? 'Sending bid…' : 'Submit bid'}
                      </button>
                    </div>
                  </form>
                ) : null}

                {actionMode === 'order' ? (
                  <form className={styles.modalForm} onSubmit={submitOrder}>
                    <div className={styles.formGrid}>
                      <label className={styles.field}>
                        <span>
                          Order quantity (kg)
                          {selectedListing.minimumOrderKg
                            ? ` · min ${selectedListing.minimumOrderKg} kg`
                            : ''}
                        </span>
                        <input
                          type="number"
                          min={
                            selectedListing.minimumOrderKg && selectedListing.minimumOrderKg > 0
                              ? selectedListing.minimumOrderKg
                              : 0.001
                          }
                          max={selectedListing.availableQuantityKg}
                          step="0.001"
                          required
                          placeholder={`Up to ${selectedListing.availableQuantityKg} kg`}
                          value={orderQuantity}
                          onChange={(event) => setOrderQuantity(event.target.value)}
                        />
                      </label>
                      <label className={styles.field}>
                        <span>Delivery address</span>
                        <input
                          required
                          maxLength={500}
                          placeholder="Warehouse or market drop-off address"
                          value={orderAddress}
                          onChange={(event) => setOrderAddress(event.target.value)}
                        />
                      </label>
                    </div>
                    <label className={styles.field}>
                      <span>Delivery notes (optional)</span>
                      <textarea
                        maxLength={1000}
                        placeholder="Preferred receiving hours, packaging instructions…"
                        value={orderNotes}
                        onChange={(event) => setOrderNotes(event.target.value)}
                      />
                    </label>
                    {Number(orderQuantity) > 0 ? (
                      <div className={styles.totalPreview}>
                        <span>Estimated order total (unpaid hold)</span>
                        <strong>
                          {formatMoney(Number(orderQuantity) * selectedListing.pricePerKg)}
                        </strong>
                      </div>
                    ) : null}
                    <div className={styles.modalActions}>
                      <button
                        className={styles.outlineButton}
                        type="button"
                        onClick={() => setActionMode('overview')}
                      >
                        Cancel
                      </button>
                      <button className={styles.primaryButton} type="submit" disabled={busy}>
                        <ShoppingBag aria-hidden="true" />{' '}
                        {busy ? 'Creating order…' : 'Create order request'}
                      </button>
                    </div>
                  </form>
                ) : null}
              </>
            ) : null}

            {actionMode === 'overview' ? (
              <div className={styles.reviewsSection}>
                <h3 style={{ fontSize: 16 }}>Verified seller reviews</h3>
                {detailLoading ? (
                  <p className={styles.muted}>Loading seller reviews…</p>
                ) : selectedListing.reviews && selectedListing.reviews.length > 0 ? (
                  selectedListing.reviews.map((review) => (
                    <div className={styles.reviewCard} key={review.id}>
                      <div className={styles.reviewTop}>
                        <strong>
                          {review.reviewerName} · ★ {review.rating}/5
                        </strong>
                        <span className={styles.muted}>
                          {review.product} · {formatDate(review.createdAt)}
                        </span>
                      </div>
                      {review.comment ? <p className={styles.muted}>{review.comment}</p> : null}
                    </div>
                  ))
                ) : (
                  <p className={styles.muted}>
                    No delivered-order reviews have been recorded for this seller yet.
                  </p>
                )}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {compareOpen && comparedListings.length >= 2 ? (
        <div
          className={styles.modalScrim}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCompareOpen(false);
          }}
        >
          <section
            className={`${styles.modal} ${styles.modalWide}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="compare-modal-title"
          >
            <div className={styles.modalHeader}>
              <div>
                <p className={styles.overline}>Side-by-side comparison</p>
                <h2 id="compare-modal-title">Compare Marketplace Products</h2>
              </div>
              <button
                className={styles.iconButton}
                type="button"
                aria-label="Close comparison"
                onClick={() => setCompareOpen(false)}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <div className={styles.compareTableWrap}>
              <table className={styles.compareTable}>
                <thead>
                  <tr>
                    <th>Attribute</th>
                    {comparedListings.map((item) => (
                      <th key={item.id}>{item.product}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Price / kg</th>
                    {comparedListings.map((item) => (
                      <td key={item.id}>
                        <strong>{formatMoney(item.pricePerKg)}</strong>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>Available stock</th>
                    {comparedListings.map((item) => (
                      <td key={item.id}>{item.availableQuantityKg.toLocaleString()} kg</td>
                    ))}
                  </tr>
                  <tr>
                    <th>Seller</th>
                    {comparedListings.map((item) => (
                      <td key={item.id}>{item.sellerName}</td>
                    ))}
                  </tr>
                  <tr>
                    <th>Location</th>
                    {comparedListings.map((item) => (
                      <td key={item.id}>{item.region || '—'}</td>
                    ))}
                  </tr>
                  <tr>
                    <th>Quality</th>
                    {comparedListings.map((item) => (
                      <td key={item.id}>{item.quality || 'Standard'}</td>
                    ))}
                  </tr>
                  <tr>
                    <th>Seller rating</th>
                    {comparedListings.map((item) => (
                      <td key={item.id}>
                        {item.sellerReviewCount > 0 && item.sellerRating !== undefined
                          ? `★ ${item.sellerRating.toFixed(1)} (${item.sellerReviewCount})`
                          : 'New seller'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {toast ? (
        <div className={styles.toast} role="status">
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction ? (
            <button
              className={styles.toastAction}
              type="button"
              onClick={() => {
                toast.onAction?.();
                setToast(null);
              }}
            >
              {toast.actionLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
