'use client';

import Image from 'next/image';
import {
  ArrowRight,
  Check,
  Gavel,
  Info,
  MapPin,
  Package,
  RefreshCw,
  Scale,
  Search,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Dropdown,
  Input,
  RefreshButton,
} from '@/components/ui';
import { api } from '@/lib/api';
import { EnsureQueryProvider } from '@/lib/query-client';
import { errorMessage } from '@/features/dashboard/lib/format';
import { marketKeys } from '@/features/market/api/queries';
import { formatDate, formatMoney, formatStatusLabel, statusTone } from '../format';
import {
  getListingSaleType,
  listingSupportsBidding,
  listingSupportsDirectBuy,
  MARKETPLACE_CATEGORIES,
  SRI_LANKAN_DISTRICTS,
  type CartItem,
  type MarketplaceListing,
  type MarketplaceListingPage,
  type MarketplaceRole,
  type SaleTypeFilter as SaleTypeFilterValue,
} from '../types';
import { SaleTypeFilter } from './sale-type-filter';
import { LocationPicker } from './location-picker';
import styles from './shared-marketplace.module.css';

type SharedMarketplaceProps = {
  role: MarketplaceRole;
  currentUserId?: string;
  hideRefresh?: boolean;
  checkoutBidId?: string;
  onCheckoutBidClose?: () => void;
  onCountChange?: (count: number) => void;
  onNavigateToMyListings?: () => void;
  onNavigateToSellerBids?: () => void;
  onNavigateToBuyerBids?: () => void;
  onNavigateToBuyerOrders?: () => void;
};

type ActionMode = 'overview' | 'bid' | 'order' | 'cart' | 'bid-checkout';

type AcceptedBidRecord = {
  id: string;
  listingId: string;
  product: string;
  reference: string;
  quantityKg: number;
  pricePerKg: number;
  total: number;
  status: string;
};

function availabilityBadge(listing: MarketplaceListing) {
  if (listing.availableQuantityKg <= 0) {
    return { label: 'Sold out', tone: 'danger' as const };
  }
  if (listing.availableQuantityKg <= 100) {
    return { label: 'Low stock', tone: 'pending' as const };
  }
  return { label: 'Available', tone: 'positive' as const };
}

function saleTypeBadge(listing: MarketplaceListing) {
  const saleType = getListingSaleType(listing);
  if (saleType === 'bid') {
    return { label: 'Bidding', variant: 'warning' as const };
  }
  return { label: 'Direct Buy', variant: 'success' as const };
}

function badgeVariantForTone(tone: ReturnType<typeof statusTone>) {
  switch (tone) {
    case 'positive':
      return 'success' as const;
    case 'pending':
      return 'warning' as const;
    case 'danger':
      return 'danger' as const;
    default:
      return 'neutral' as const;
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
  hideRefresh = false,
  checkoutBidId,
  onCheckoutBidClose,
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
  const [saleTypeFilter, setSaleTypeFilter] = useState<SaleTypeFilterValue>('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [availability, setAvailability] = useState('available');
  const [sort, setSort] = useState('newest');
  const [debouncedText, setDebouncedText] = useState({
    query: '',
    minPrice: '',
    maxPrice: '',
  });
  const onCountChangeRef = useRef(onCountChange);
  const detailAbortRef = useRef<AbortController | null>(null);
  const queryClient = useQueryClient();
  const listingsQuery = useQuery({
    queryKey: marketKeys.listings({
      q: debouncedText.query,
      category,
      location,
      minPrice: debouncedText.minPrice,
      maxPrice: debouncedText.maxPrice,
      availability,
      sort,
    }),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        q: debouncedText.query,
        category,
        location,
        availability,
        sort,
      });
      if (debouncedText.minPrice) params.set('minPrice', debouncedText.minPrice);
      if (debouncedText.maxPrice) params.set('maxPrice', debouncedText.maxPrice);
      return api.get<MarketplaceListingPage>(`/api/market/listings?${params}`, { signal });
    },
  });
  const rawListings = useMemo(() => listingsQuery.data?.items ?? [], [listingsQuery.data]);
  const listings = useMemo(() => {
    if (saleTypeFilter === 'all') return rawListings;
    return rawListings.filter((item) =>
      saleTypeFilter === 'direct' ? listingSupportsDirectBuy(item) : listingSupportsBidding(item),
    );
  }, [rawListings, saleTypeFilter]);
  const locationOptions = useMemo(() => {
    const merged = new Set<string>(SRI_LANKAN_DISTRICTS);
    for (const item of rawListings) {
      if (item.region?.trim()) merged.add(item.region.trim());
    }
    return Array.from(merged).sort((a, b) => a.localeCompare(b));
  }, [rawListings]);
  const totalItems =
    saleTypeFilter === 'all' && typeof listingsQuery.data?.totalItems === 'number'
      ? listingsQuery.data.totalItems
      : listings.length;
  const loading = listingsQuery.isPending;
  const refreshing = listingsQuery.isFetching && !loading;
  const error = listingsQuery.error ? errorMessage(listingsQuery.error) : '';
  const submitMutation = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => api.post<unknown>(path, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: marketKeys.all }),
  });
  const checkoutMutation = useMutation({
    mutationFn: async ({
      items,
      deliveryAddress,
      deliveryNearestTown,
      deliveryLat,
      deliveryLng,
      notes,
    }: {
      items: CartItem[];
      deliveryAddress: string;
      deliveryNearestTown?: string;
      deliveryLat?: number | null;
      deliveryLng?: number | null;
      notes: string;
    }) => {
      for (const item of items) {
        const body: Record<string, unknown> = {
          listingId: item.listing.id,
          quantityKg: item.quantityKg,
          deliveryAddress,
          notes,
        };
        if (deliveryNearestTown) body.deliveryNearestTown = deliveryNearestTown;
        if (typeof deliveryLat === 'number' && typeof deliveryLng === 'number') {
          body.deliveryLat = deliveryLat;
          body.deliveryLng = deliveryLng;
        }
        await api.post<unknown>('/api/market/orders', body);
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: marketKeys.all }),
  });
  const busy = submitMutation.isPending || checkoutMutation.isPending;
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: marketKeys.all });
    void listingsQuery.refetch();
  };

  useEffect(() => {
    onCountChangeRef.current = onCountChange;
  }, [onCountChange]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedText({ query, minPrice, maxPrice });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, minPrice, maxPrice]);

  // Detail modal + Buyer bid/order forms
  const [selectedListing, setSelectedListing] = useState<MarketplaceListing | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionMode, setActionMode] = useState<ActionMode>('overview');
  const [previousActionMode, setPreviousActionMode] = useState<Exclude<
    ActionMode,
    'overview' | 'bid-checkout'
  > | null>(null);
  const [activeAcceptedBid, setActiveAcceptedBid] = useState<AcceptedBidRecord | null>(null);
  const [bidCheckoutError, setBidCheckoutError] = useState('');
  const [bidCheckoutLoading, setBidCheckoutLoading] = useState(false);
  const [bidQuantity, setBidQuantity] = useState('');
  const [bidPrice, setBidPrice] = useState('');
  const [orderQuantity, setOrderQuantity] = useState('');
  const [orderStep, setOrderStep] = useState<'quantity' | 'checkout'>('quantity');
  const [orderAddress, setOrderAddress] = useState('');
  const [orderNearestTown, setOrderNearestTown] = useState('');
  const [orderLat, setOrderLat] = useState<number | null>(null);
  const [orderLng, setOrderLng] = useState<number | null>(null);
  const [showOrderMap, setShowOrderMap] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [modalError, setModalError] = useState('');

  // Buyer cart state
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartAddress, setCartAddress] = useState('');
  const [cartNearestTown, setCartNearestTown] = useState('');
  const [cartLat, setCartLat] = useState<number | null>(null);
  const [cartLng, setCartLng] = useState<number | null>(null);
  const [showCartMap, setShowCartMap] = useState(false);
  const [cartNotes, setCartNotes] = useState('');
  const [cartError, setCartError] = useState('');

  const isCheckoutActive =
    (role === 'buyer' || role === 'seller') &&
    (cartOpen ||
      (Boolean(selectedListing) && actionMode === 'order' && orderStep === 'checkout') ||
      (Boolean(checkoutBidId) && actionMode === 'bid-checkout'));
  const savedOrdersQuery = useQuery({
    queryKey: ['market', 'buyer', 'saved-delivery-addresses'],
    enabled: isCheckoutActive,
    staleTime: 60_000,
    retry: false,
    queryFn: ({ signal }) =>
      api.get<{
        items?: Array<{
          deliveryAddress?: string;
          deliveryNearestTown?: string;
          deliveryLat?: number | null;
          deliveryLng?: number | null;
        }>;
      }>('/api/market/orders', { signal }),
  });
  const savedDeliveryAddresses = useMemo(() => {
    const items = savedOrdersQuery.data?.items ?? [];
    const seen = new Set<string>();
    const list: Array<{
      address: string;
      nearestTown: string;
      lat: number | null;
      lng: number | null;
    }> = [];
    for (const item of items) {
      const addr = item.deliveryAddress?.trim();
      if (!addr) continue;
      const key = addr.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        address: addr,
        nearestTown: item.deliveryNearestTown?.trim() || '',
        lat: typeof item.deliveryLat === 'number' ? item.deliveryLat : null,
        lng: typeof item.deliveryLng === 'number' ? item.deliveryLng : null,
      });
      if (list.length >= 3) break;
    }
    return list;
  }, [savedOrdersQuery.data]);

  // Compare (Buyer UX)
  const [compareMode, setCompareMode] = useState(false);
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

  // Load accepted bid and listing from backend when redirected from Your Bids -> Create order
  useEffect(() => {
    if (!checkoutBidId) return;
    let cancelled = false;
    const controller = new AbortController();

    async function loadAcceptedBidCheckout() {
      setBidCheckoutLoading(true);
      setBidCheckoutError('');
      setModalError('');
      setOrderAddress('');
      setOrderNearestTown('');
      setOrderLat(null);
      setOrderLng(null);
      setShowOrderMap(false);
      setOrderNotes('');
      try {
        const bidsResponse = await api.get<{ items?: AcceptedBidRecord[] }>('/api/market/bids', {
          signal: controller.signal,
        });
        if (cancelled) return;
        const matched = (bidsResponse.items ?? []).find((item) => item.id === checkoutBidId);
        if (!matched) {
          setActiveAcceptedBid(null);
          setBidCheckoutError(
            'This bid is no longer available for checkout. It may have already been converted into an order.',
          );
          return;
        }
        if (matched.status.toLowerCase() !== 'accepted') {
          setActiveAcceptedBid(null);
          setBidCheckoutError('Only accepted bids can proceed to checkout.');
          return;
        }
        const listing = await api.get<MarketplaceListing>(
          `/api/market/listings/${matched.listingId}`,
          { signal: controller.signal },
        );
        if (cancelled) return;
        setActiveAcceptedBid(matched);
        setSelectedListing(listing);
        setActionMode('bid-checkout');
        setOrderQuantity(String(matched.quantityKg));
      } catch (problem) {
        if (!cancelled && !controller.signal.aborted) {
          setActiveAcceptedBid(null);
          setBidCheckoutError(errorMessage(problem));
        }
      } finally {
        if (!cancelled) {
          setBidCheckoutLoading(false);
        }
      }
    }

    void loadAcceptedBidCheckout();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [checkoutBidId]);

  const hasActiveFilters = Boolean(
    query ||
    category ||
    location ||
    saleTypeFilter !== 'all' ||
    minPrice ||
    maxPrice ||
    availability !== 'available' ||
    sort !== 'newest',
  );

  function clearFilters() {
    setQuery('');
    setCategory('');
    setLocation('');
    setSaleTypeFilter('all');
    setMinPrice('');
    setMaxPrice('');
    setAvailability('available');
    setSort('newest');
  }

  const cartTotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.listing.pricePerKg * item.quantityKg, 0),
    [cartItems],
  );

  const ownPublishedCount = useMemo(
    () =>
      currentUserId ? rawListings.filter((item) => item.sellerId === currentUserId).length : 0,
    [currentUserId, rawListings],
  );

  const comparedListings = useMemo(
    () => listings.filter((item) => compareIds.includes(item.id)),
    [compareIds, listings],
  );

  function addToCart(listing: MarketplaceListing, quantityKg?: number) {
    const defaultQty =
      listing.minimumOrderKg && listing.minimumOrderKg > 0 ? listing.minimumOrderKg : 1;
    const requestedQty = quantityKg && quantityKg > 0 ? quantityKg : defaultQty;
    const boundedQty = Math.min(requestedQty, listing.availableQuantityKg);
    setCartItems((current) => {
      const existing = current.find((item) => item.listing.id === listing.id);
      if (existing) {
        const nextQty = Math.min(existing.quantityKg + boundedQty, listing.availableQuantityKg);
        return current.map((item) =>
          item.listing.id === listing.id ? { ...item, quantityKg: nextQty } : item,
        );
      }
      return [...current, { listing, quantityKg: boundedQty }];
    });
    setToast({
      message: `${listing.product} added to your cart.`,
      actionLabel: 'View cart',
      onAction: () => setCartOpen(true),
    });
  }

  function updateCartQuantity(listingId: string, nextQty: number) {
    setCartItems((current) =>
      current.map((item) => {
        if (item.listing.id !== listingId) return item;
        const clamped = Math.max(0.001, Math.min(nextQty, item.listing.availableQuantityKg));
        return { ...item, quantityKg: clamped };
      }),
    );
  }

  function removeFromCart(listingId: string) {
    setCartItems((current) => current.filter((item) => item.listing.id !== listingId));
  }

  async function submitCartCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cartItems.length) return;
    const trimmedAddress = cartAddress.trim();
    if (!trimmedAddress) {
      setCartError('Enter or select a delivery address before confirming your order.');
      return;
    }
    setCartError('');
    try {
      await checkoutMutation.mutateAsync({
        items: cartItems,
        deliveryAddress: trimmedAddress,
        deliveryNearestTown: cartNearestTown.trim() || undefined,
        deliveryLat: cartLat,
        deliveryLng: cartLng,
        notes: cartNotes.trim(),
      });
      const count = cartItems.length;
      setCartItems([]);
      setCartAddress('');
      setCartNearestTown('');
      setCartLat(null);
      setCartLng(null);
      setShowCartMap(false);
      setCartNotes('');
      setCartOpen(false);
      setToast({
        message: `${count} ${count === 1 ? 'order request' : 'order requests'} created from your cart.`,
        actionLabel: onNavigateToBuyerOrders ? 'View Orders' : undefined,
        onAction: onNavigateToBuyerOrders,
      });
    } catch (problem) {
      setCartError(errorMessage(problem));
    }
  }

  async function openDetail(listing: MarketplaceListing, initialMode: ActionMode = 'overview') {
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    setSelectedListing(listing);
    setActionMode(initialMode);
    setPreviousActionMode(
      initialMode === 'overview' || initialMode === 'bid-checkout' ? null : initialMode,
    );
    setModalError('');
    const defaultQty =
      listing.minimumOrderKg && listing.minimumOrderKg > 0 ? String(listing.minimumOrderKg) : '';
    setBidQuantity(defaultQty);
    setBidPrice(String(listing.pricePerKg));
    setOrderQuantity(defaultQty);
    setOrderStep('quantity');
    setOrderAddress('');
    setOrderNearestTown('');
    setOrderLat(null);
    setOrderLng(null);
    setShowOrderMap(false);
    setOrderNotes('');
    setDetailLoading(true);
    try {
      const full = await api.get<MarketplaceListing>(`/api/market/listings/${listing.id}`, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted && full?.id) {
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
      if (current.length >= 4) {
        setToast({ message: 'You can compare up to 4 products at once.' });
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
    const trimmedAddress = orderAddress.trim();
    if (!trimmedAddress) {
      setModalError('Enter or select a delivery address before confirming your order.');
      return;
    }
    setModalError('');
    const body: Record<string, unknown> = {
      listingId: selectedListing.id,
      quantityKg: Number(orderQuantity),
      deliveryAddress: trimmedAddress,
      notes: orderNotes.trim(),
    };
    if (orderNearestTown.trim()) {
      body.deliveryNearestTown = orderNearestTown.trim();
    }
    if (typeof orderLat === 'number' && typeof orderLng === 'number') {
      body.deliveryLat = orderLat;
      body.deliveryLng = orderLng;
    }
    try {
      await submitMutation.mutateAsync({
        path: '/api/market/orders',
        body,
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

  async function submitAcceptedBidOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeAcceptedBid) return;
    const trimmedAddress = orderAddress.trim();
    if (!trimmedAddress) {
      setModalError('Enter or select a delivery address before confirming your order.');
      return;
    }
    setModalError('');
    const body: Record<string, unknown> = {
      bidId: activeAcceptedBid.id,
      deliveryAddress: trimmedAddress,
      notes: orderNotes.trim(),
    };
    if (orderNearestTown.trim()) {
      body.deliveryNearestTown = orderNearestTown.trim();
    }
    if (typeof orderLat === 'number' && typeof orderLng === 'number') {
      body.deliveryLat = orderLat;
      body.deliveryLng = orderLng;
    }
    try {
      await submitMutation.mutateAsync({
        path: '/api/market/orders',
        body,
      });
      const productName = activeAcceptedBid.product;
      setSelectedListing(null);
      setActiveAcceptedBid(null);
      setActionMode('overview');
      onCheckoutBidClose?.();
      setToast({
        message: `Order request created from accepted bid for ${productName}. Follow status in Orders & Delivery.`,
        actionLabel: onNavigateToBuyerOrders ? 'View Orders' : undefined,
        onAction: onNavigateToBuyerOrders,
      });
      onNavigateToBuyerOrders?.();
    } catch (problem) {
      setModalError(errorMessage(problem));
    }
  }

  function closeBidCheckoutToBids() {
    setSelectedListing(null);
    setActiveAcceptedBid(null);
    setBidCheckoutError('');
    setModalError('');
    setActionMode('overview');
    onCheckoutBidClose?.();
    onNavigateToBuyerBids?.();
  }

  const canBuyerActOn = (listing: MarketplaceListing) =>
    (role === 'buyer' || role === 'seller') &&
    listing.sellerId !== currentUserId &&
    listing.availableQuantityKg > 0 &&
    listing.status.toLowerCase() === 'published';

  return (
    <div className={styles.marketplace}>
      <section className={styles.panel} aria-labelledby="shared-marketplace-heading">
        <div className={styles.panelHeader}>
          <div className={styles.panelTitle}>
            <span className={styles.sectionIcon}>
              <Store aria-hidden="true" />
            </span>
            <div>
              <p className={styles.overline}>Live Marketplace</p>
              <h2 id="shared-marketplace-heading">Published marketplace listings</h2>
              <p className={styles.muted}>
                Browse published agricultural products, compare current market pricing, and view
                live listings across AgriTech.
              </p>
            </div>
          </div>
          <div className={styles.headerMeta}>
            <span className={styles.countPill}>
              {totalItems} {totalItems === 1 ? 'listing' : 'listings'}
            </span>
            {role === 'seller' ? (
              <>
                <span className={styles.countPill}>
                  {ownPublishedCount} of your listings currently live
                </span>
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
              </>
            ) : null}
            {role === 'buyer' || role === 'seller' ? (
              <>
                <Button
                  variant={compareMode ? 'secondary' : 'outline'}
                  size="sm"
                  aria-pressed={compareMode}
                  onClick={() => {
                    setCompareMode((prev) => {
                      const next = !prev;
                      if (!next) setCompareIds([]);
                      return next;
                    });
                  }}
                >
                  <Scale className="h-4 w-4" aria-hidden="true" />
                  Compare{compareIds.length > 0 ? ` (${compareIds.length})` : ''}
                </Button>
                <Button
                  variant={cartItems.length > 0 ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() => setCartOpen(true)}
                  aria-label={`Open cart with ${cartItems.length} items`}
                >
                  <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                  Cart{cartItems.length > 0 ? ` (${cartItems.length})` : ''}
                </Button>
              </>
            ) : null}
            {!hideRefresh ? (
              <RefreshButton
                isRefreshing={listingsQuery.isFetching || refreshing}
                onClick={reload}
                aria-label="Refresh listings"
              />
            ) : null}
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
          <Dropdown
            fullWidth
            aria-label="Filter by category"
            value={category}
            onChange={setCategory}
            options={[
              { value: '', label: 'All categories' },
              ...MARKETPLACE_CATEGORIES.map((item) => ({ value: item, label: item })),
            ]}
          />
          <Dropdown
            fullWidth
            aria-label="Filter by location"
            value={location}
            onChange={setLocation}
            options={[
              { value: '', label: 'All locations' },
              ...locationOptions.map((district) => ({ value: district, label: district })),
            ]}
          />
          <SaleTypeFilter
            ariaLabel="Filter by sale type"
            value={saleTypeFilter}
            onChange={setSaleTypeFilter}
          />
        </div>

        <div className={styles.filtersSecondRow}>
          <Dropdown
            fullWidth
            aria-label="Filter by availability"
            value={availability}
            onChange={setAvailability}
            options={[
              { value: 'available', label: 'In stock only' },
              { value: 'low_stock', label: 'Low stock (≤ 100 kg)' },
              { value: 'all', label: 'All published' },
            ]}
          />
          <label className={styles.inputWrap}>
            <span className={styles.visuallyHidden}>Minimum price per kg</span>
            <input
              aria-label="Minimum price per kg"
              type="number"
              min="0.1"
              step="0.1"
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
              min="0.1"
              step="0.1"
              placeholder="Max LKR / kg"
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
            />
          </label>
          <Dropdown
            fullWidth
            aria-label="Sort listings"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'newest', label: 'Recently listed' },
              { value: 'price_asc', label: 'Price: low to high' },
              { value: 'price_desc', label: 'Price: high to low' },
              { value: 'quantity_desc', label: 'Largest available stock' },
              { value: 'rating_desc', label: 'Highest rated seller' },
            ]}
          />
          {hasActiveFilters ? (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<X size={14} aria-hidden="true" />}
              onClick={clearFilters}
            >
              Reset filters
            </Button>
          ) : null}
        </div>

        {(role === 'buyer' || role === 'seller') && compareMode ? (
          <div className={styles.compareBar}>
            <span>Select products to compare · {compareIds.length} of 4 selected</span>
            <div className={styles.sellerBannerActions}>
              <button
                className={styles.primaryButton}
                type="button"
                disabled={comparedListings.length < 2}
                onClick={() => setCompareOpen(true)}
              >
                <Scale aria-hidden="true" /> View Comparison ({compareIds.length})
              </button>
              {compareIds.length > 0 ? (
                <button
                  className={styles.outlineButton}
                  type="button"
                  onClick={() => setCompareIds([])}
                >
                  Clear
                </button>
              ) : null}
              <button
                className={styles.outlineButton}
                type="button"
                onClick={() => {
                  setCompareMode(false);
                  setCompareIds([]);
                }}
              >
                Cancel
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
              const saleBadge = saleTypeBadge(listing);
              const supportsDirect = listingSupportsDirectBuy(listing);
              const supportsBid = listingSupportsBidding(listing);
              const isCompared = compareIds.includes(listing.id);
              return (
                <article
                  className={`${styles.card}${compareMode && isCompared ? ` ${styles.cardSelected}` : ''}`}
                  key={listing.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={compareMode ? isCompared : undefined}
                  aria-label={
                    compareMode
                      ? `${isCompared ? 'Deselect' : 'Select'} ${listing.product}${listing.variety ? ` ${listing.variety}` : ''} for comparison`
                      : `View details for ${listing.product}${listing.variety ? ` ${listing.variety}` : ''}`
                  }
                  onClick={() => {
                    if (compareMode) {
                      toggleCompare(listing.id);
                    } else {
                      void openDetail(listing, 'overview');
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      if (compareMode) {
                        toggleCompare(listing.id);
                      } else {
                        void openDetail(listing, 'overview');
                      }
                    }
                  }}
                >
                  <div>
                    <div className={styles.cardTop}>
                      {compareMode ? (
                        <span
                          className={`${styles.compareCheck}${isCompared ? ` ${styles.compareCheckSelected}` : ''}`}
                          aria-hidden="true"
                        >
                          {isCompared ? <Check size={14} /> : null}
                        </span>
                      ) : null}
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
                          <Badge variant="default">{listing.category || 'Produce'}</Badge>
                          <Badge variant={badgeVariantForTone(avail.tone)}>{avail.label}</Badge>
                          <Badge variant={saleBadge.variant}>{saleBadge.label}</Badge>
                          {isOwn ? <Badge variant="neutral">Your listing</Badge> : null}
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

                    <div
                      className={styles.cardActions}
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      {canBuyerActOn(listing) ? (
                        <>
                          {supportsDirect ? (
                            <>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => addToCart(listing)}
                              >
                                <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                                Add to Cart
                              </Button>
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => void openDetail(listing, 'order')}
                              >
                                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" /> Buy Now
                              </Button>
                            </>
                          ) : null}
                          {supportsBid ? (
                            <Button
                              variant={supportsDirect ? 'outline' : 'primary'}
                              size="sm"
                              onClick={() => void openDetail(listing, 'bid')}
                            >
                              <Gavel className="h-3.5 w-3.5" aria-hidden="true" /> Place Bid
                            </Button>
                          ) : null}
                        </>
                      ) : null}

                      {role === 'seller' && isOwn && onNavigateToMyListings ? (
                        <Button variant="primary" size="sm" onClick={onNavigateToMyListings}>
                          <Package className="h-3.5 w-3.5" aria-hidden="true" /> Manage listing
                        </Button>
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

      <Dialog
        open={Boolean(selectedListing)}
        onOpenChange={(open) => {
          if (!open) {
            if (actionMode === 'bid-checkout') {
              closeBidCheckoutToBids();
            } else {
              setSelectedListing(null);
            }
          }
        }}
      >
        {selectedListing ? (
          <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <p className={styles.overline}>
                {selectedListing.category || 'Produce'} ·{' '}
                {formatStatusLabel(selectedListing.status)}
              </p>
              <DialogTitle>
                {selectedListing.product}
                {selectedListing.variety ? ` — ${selectedListing.variety}` : ''}
              </DialogTitle>
              <DialogDescription>
                Seller: <strong>{selectedListing.sellerName}</strong>
                {selectedListing.region ? ` · ${selectedListing.region}` : ''}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4">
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
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className={styles.price}>
                      {formatMoney(selectedListing.pricePerKg)}
                      <small> / kg</small>
                    </strong>
                    <Badge variant={saleTypeBadge(selectedListing).variant}>
                      {saleTypeBadge(selectedListing).label}
                    </Badge>
                  </div>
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
                  <dt>Category</dt>
                  <dd>{selectedListing.category || 'Produce'}</dd>
                </div>
                <div>
                  <dt>Listing Status</dt>
                  <dd>{formatStatusLabel(selectedListing.status)}</dd>
                </div>
                <div>
                  <dt>Sale Type</dt>
                  <dd>{saleTypeBadge(selectedListing).label}</dd>
                </div>
                <div>
                  <dt>Price per kg (LKR)</dt>
                  <dd>{formatMoney(selectedListing.pricePerKg)}</dd>
                </div>
                <div>
                  <dt>Available Stock (kg)</dt>
                  <dd>{(selectedListing.availableQuantityKg ?? 0).toLocaleString()} kg</dd>
                </div>
                <div>
                  <dt>Total listed stock</dt>
                  <dd>{(selectedListing.quantityKg ?? 0).toLocaleString()} kg</dd>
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

              {actionMode === 'bid-checkout' && activeAcceptedBid ? (
                <form
                  className={styles.modalForm}
                  onSubmit={(event) => void submitAcceptedBidOrder(event)}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="success">Accepted Bid Checkout</Badge>
                    <span className="text-xs text-[#6e756f]">
                      Bid Ref: {activeAcceptedBid.reference.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                  <div className={styles.totalPreview}>
                    <span>
                      {activeAcceptedBid.product} · {activeAcceptedBid.quantityKg.toLocaleString()}{' '}
                      kg @ {formatMoney(activeAcceptedBid.pricePerKg)} / kg
                    </span>
                    <strong>{formatMoney(activeAcceptedBid.total)}</strong>
                  </div>
                  <p className="text-xs text-[#526155]">
                    Pickup: {selectedListing.region || 'Confirmed seller location'} · Seller:{' '}
                    {selectedListing.sellerName}
                  </p>
                  {modalError ? (
                    <p className={styles.errorBanner} role="alert">
                      {modalError}
                    </p>
                  ) : null}
                  {savedDeliveryAddresses.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-[#45544a]">Saved addresses:</span>
                      {savedDeliveryAddresses.map((saved) => (
                        <button
                          key={saved.address}
                          type="button"
                          className={styles.outlineButton}
                          onClick={() => {
                            setOrderAddress(saved.address);
                            setOrderNearestTown(saved.nearestTown);
                            setOrderLat(saved.lat);
                            setOrderLng(saved.lng);
                            setModalError('');
                          }}
                        >
                          Use: {saved.address}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <label className={styles.field}>
                    <span>Delivery address</span>
                    <Input
                      required
                      maxLength={500}
                      placeholder="Warehouse or market drop-off address"
                      value={orderAddress}
                      onChange={(event) => setOrderAddress(event.target.value)}
                    />
                  </label>
                  <div>
                    <button
                      type="button"
                      className={styles.outlineButton}
                      onClick={() => setShowOrderMap((prev) => !prev)}
                    >
                      <MapPin aria-hidden="true" />
                      {showOrderMap
                        ? 'Hide delivery map'
                        : orderLat !== null && orderLng !== null
                          ? 'Edit delivery pin on map'
                          : 'Pin delivery location on map (optional)'}
                    </button>
                  </div>
                  {showOrderMap ? (
                    <LocationPicker
                      value={{
                        nearestTown: orderNearestTown,
                        address: orderAddress,
                        lat: orderLat,
                        lng: orderLng,
                      }}
                      onChange={(next) => {
                        setOrderNearestTown(next.nearestTown);
                        if (next.address) setOrderAddress(next.address);
                        setOrderLat(next.lat);
                        setOrderLng(next.lng);
                      }}
                      townLabel="Nearest Town"
                      exactLabel="Delivery Location"
                      selectButtonLabel="Select Delivery Location"
                      confirmLabel="Confirm Delivery Location"
                    />
                  ) : null}
                  <label className={styles.field}>
                    <span>Delivery notes (optional)</span>
                    <textarea
                      maxLength={1000}
                      placeholder="Preferred receiving hours, packaging instructions…"
                      value={orderNotes}
                      onChange={(event) => setOrderNotes(event.target.value)}
                    />
                  </label>
                  <DialogFooter className="mt-2">
                    <Button variant="outline" type="button" onClick={closeBidCheckoutToBids}>
                      Cancel
                    </Button>
                    <Button variant="primary" type="submit" disabled={busy}>
                      <ShoppingBag className="h-4 w-4" aria-hidden="true" />{' '}
                      {busy ? 'Creating order…' : 'Confirm Order'}
                    </Button>
                  </DialogFooter>
                </form>
              ) : null}

              {actionMode !== 'bid-checkout' && canBuyerActOn(selectedListing) ? (
                <>
                  <div className={styles.actionTabs} role="tablist" aria-label="Listing actions">
                    {(() => {
                      const returnMode: Exclude<ActionMode, 'overview' | 'bid-checkout'> | null =
                        previousActionMode &&
                        ((previousActionMode === 'bid' &&
                          listingSupportsBidding(selectedListing)) ||
                          ((previousActionMode === 'order' || previousActionMode === 'cart') &&
                            listingSupportsDirectBuy(selectedListing)))
                          ? previousActionMode
                          : listingSupportsDirectBuy(selectedListing)
                            ? 'order'
                            : null;
                      const isShowingReviewsWithReturn =
                        actionMode === 'overview' && returnMode !== null;
                      return (
                        <button
                          type="button"
                          role="tab"
                          aria-selected={actionMode === 'overview'}
                          className={`${styles.outlineButton} ${actionMode === 'overview' ? styles.tabActive : ''}`}
                          onClick={() => {
                            if (actionMode !== 'overview') {
                              setPreviousActionMode(actionMode);
                              setActionMode('overview');
                            } else if (returnMode) {
                              setActionMode(returnMode);
                            }
                            setModalError('');
                          }}
                        >
                          {isShowingReviewsWithReturn ? 'Back' : 'Seller Reviews'}
                        </button>
                      );
                    })()}
                    {listingSupportsBidding(selectedListing) ? (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={actionMode === 'bid'}
                        className={`${styles.outlineButton} ${actionMode === 'bid' ? styles.tabActive : ''}`}
                        onClick={() => {
                          setActionMode('bid');
                          setPreviousActionMode('bid');
                          setModalError('');
                        }}
                      >
                        <Gavel aria-hidden="true" /> Place a bid
                      </button>
                    ) : null}
                  </div>

                  {modalError ? (
                    <p className={styles.errorBanner} role="alert">
                      {modalError}
                    </p>
                  ) : null}

                  {actionMode === 'bid' && listingSupportsBidding(selectedListing) ? (
                    <form className={styles.modalForm} onSubmit={submitBid}>
                      <div className={styles.formGrid}>
                        <label className={styles.field}>
                          <span>
                            Bid quantity (kg)
                            {selectedListing.minimumOrderKg
                              ? ` · min ${selectedListing.minimumOrderKg} kg`
                              : ''}
                          </span>
                          <Input
                            type="number"
                            min={
                              selectedListing.minimumOrderKg && selectedListing.minimumOrderKg > 0
                                ? selectedListing.minimumOrderKg
                                : 0.1
                            }
                            max={selectedListing.availableQuantityKg}
                            step="0.1"
                            required
                            placeholder={`Up to ${selectedListing.availableQuantityKg} kg`}
                            value={bidQuantity}
                            onChange={(event) => setBidQuantity(event.target.value)}
                          />
                        </label>
                        <label className={styles.field}>
                          <span>Offer price per kg (LKR)</span>
                          <Input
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
                      <DialogFooter className="mt-2">
                        <Button variant="outline" onClick={() => setActionMode('overview')}>
                          Cancel
                        </Button>
                        <Button variant="primary" type="submit" disabled={busy}>
                          <Gavel className="h-4 w-4" aria-hidden="true" />{' '}
                          {busy ? 'Sending bid…' : 'Submit bid'}
                        </Button>
                      </DialogFooter>
                    </form>
                  ) : null}

                  {(actionMode === 'order' || actionMode === 'cart') &&
                  listingSupportsDirectBuy(selectedListing) ? (
                    <form
                      className={styles.modalForm}
                      onSubmit={(event) => {
                        event.preventDefault();
                        const qty = Number(orderQuantity);
                        if (!Number.isFinite(qty) || qty <= 0) {
                          setModalError('Enter a valid quantity in kg.');
                          return;
                        }
                        if (
                          selectedListing.minimumOrderKg &&
                          selectedListing.minimumOrderKg > 0 &&
                          qty < selectedListing.minimumOrderKg
                        ) {
                          setModalError(
                            `Minimum order quantity is ${selectedListing.minimumOrderKg} kg.`,
                          );
                          return;
                        }
                        if (qty > selectedListing.availableQuantityKg) {
                          setModalError(
                            `Only ${selectedListing.availableQuantityKg} kg available.`,
                          );
                          return;
                        }
                        setModalError('');
                        if (actionMode === 'cart') {
                          addToCart(selectedListing, qty);
                          setSelectedListing(null);
                          return;
                        }
                        if (orderStep === 'quantity') {
                          setOrderStep('checkout');
                          return;
                        }
                        void submitOrder(event);
                      }}
                    >
                      {actionMode === 'cart' || orderStep === 'quantity' ? (
                        <>
                          <label className={styles.field}>
                            <span>
                              Order quantity (kg)
                              {selectedListing.minimumOrderKg
                                ? ` · min ${selectedListing.minimumOrderKg} kg`
                                : ''}
                            </span>
                            <Input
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
                          {Number(orderQuantity) > 0 ? (
                            <div className={styles.totalPreview}>
                              <span>
                                {actionMode === 'cart'
                                  ? 'Estimated item total'
                                  : 'Estimated order total (unpaid hold)'}
                              </span>
                              <strong>
                                {formatMoney(Number(orderQuantity) * selectedListing.pricePerKg)}
                              </strong>
                            </div>
                          ) : null}
                          <DialogFooter className="mt-2">
                            {actionMode === 'order' ? (
                              <Button variant="primary" type="submit">
                                <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Continue to
                                Checkout
                              </Button>
                            ) : (
                              <Button variant="primary" type="submit">
                                <ShoppingCart className="h-4 w-4" aria-hidden="true" /> Add to Cart
                              </Button>
                            )}
                          </DialogFooter>
                        </>
                      ) : (
                        <>
                          <div className={styles.totalPreview}>
                            <span>
                              Checkout · {selectedListing.product} ({Number(orderQuantity)} kg)
                            </span>
                            <strong>
                              {formatMoney(Number(orderQuantity) * selectedListing.pricePerKg)}
                            </strong>
                          </div>
                          {savedDeliveryAddresses.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-medium text-[#45544a]">Saved addresses:</span>
                              {savedDeliveryAddresses.map((saved) => (
                                <button
                                  key={saved.address}
                                  type="button"
                                  className={styles.outlineButton}
                                  onClick={() => {
                                    setOrderAddress(saved.address);
                                    setOrderNearestTown(saved.nearestTown);
                                    setOrderLat(saved.lat);
                                    setOrderLng(saved.lng);
                                    setModalError('');
                                  }}
                                >
                                  Use: {saved.address}
                                </button>
                              ))}
                            </div>
                          ) : null}
                          <label className={styles.field}>
                            <span>Delivery address</span>
                            <Input
                              required
                              maxLength={500}
                              placeholder="Warehouse or market drop-off address"
                              value={orderAddress}
                              onChange={(event) => setOrderAddress(event.target.value)}
                            />
                          </label>
                          <div>
                            <button
                              type="button"
                              className={styles.outlineButton}
                              onClick={() => setShowOrderMap((prev) => !prev)}
                            >
                              <MapPin aria-hidden="true" />
                              {showOrderMap
                                ? 'Hide delivery map'
                                : orderLat !== null && orderLng !== null
                                  ? 'Edit delivery pin on map'
                                  : 'Pin delivery location on map (optional)'}
                            </button>
                          </div>
                          {showOrderMap ? (
                            <LocationPicker
                              value={{
                                nearestTown: orderNearestTown,
                                address: orderAddress,
                                lat: orderLat,
                                lng: orderLng,
                              }}
                              onChange={(next) => {
                                setOrderNearestTown(next.nearestTown);
                                if (next.address) setOrderAddress(next.address);
                                setOrderLat(next.lat);
                                setOrderLng(next.lng);
                              }}
                              townLabel="Nearest Town"
                              exactLabel="Delivery Location"
                              selectButtonLabel="Select Delivery Location"
                              confirmLabel="Confirm Delivery Location"
                            />
                          ) : null}
                          <label className={styles.field}>
                            <span>Delivery notes (optional)</span>
                            <textarea
                              maxLength={1000}
                              placeholder="Preferred receiving hours, packaging instructions…"
                              value={orderNotes}
                              onChange={(event) => setOrderNotes(event.target.value)}
                            />
                          </label>
                          <DialogFooter className="mt-2">
                            <Button
                              variant="outline"
                              type="button"
                              onClick={() => {
                                setOrderStep('quantity');
                                setModalError('');
                              }}
                            >
                              Back
                            </Button>
                            <Button variant="primary" type="submit" disabled={busy}>
                              <ShoppingBag className="h-4 w-4" aria-hidden="true" />{' '}
                              {busy ? 'Creating order…' : 'Confirm Order'}
                            </Button>
                          </DialogFooter>
                        </>
                      )}
                    </form>
                  ) : null}
                </>
              ) : null}

              {actionMode === 'overview'
                ? (() => {
                    const returnMode: Exclude<ActionMode, 'overview' | 'bid-checkout'> | null =
                      previousActionMode &&
                      ((previousActionMode === 'bid' && listingSupportsBidding(selectedListing)) ||
                        ((previousActionMode === 'order' || previousActionMode === 'cart') &&
                          listingSupportsDirectBuy(selectedListing)))
                        ? previousActionMode
                        : listingSupportsDirectBuy(selectedListing)
                          ? 'order'
                          : null;
                    const canToggleBack = Boolean(canBuyerActOn(selectedListing) && returnMode);
                    return (
                      <div className={styles.reviewsSection}>
                        <h3 style={{ fontSize: 16 }}>
                          {canToggleBack && returnMode ? (
                            <button
                              type="button"
                              className={styles.reviewsToggleHeading}
                              onClick={() => {
                                setActionMode(returnMode);
                                setModalError('');
                              }}
                            >
                              Verified seller reviews
                            </button>
                          ) : (
                            'Verified seller reviews'
                          )}
                        </h3>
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
                              {review.comment ? (
                                <p className={styles.muted}>{review.comment}</p>
                              ) : null}
                            </div>
                          ))
                        ) : (
                          <p className={styles.muted}>
                            No delivered-order reviews have been recorded for this seller yet.
                          </p>
                        )}
                      </div>
                    );
                  })()
                : null}
            </div>
          </DialogContent>
        ) : null}
      </Dialog>

      <Dialog
        open={
          Boolean(checkoutBidId) &&
          !selectedListing &&
          (bidCheckoutLoading || Boolean(bidCheckoutError))
        }
        onOpenChange={(open) => {
          if (!open) closeBidCheckoutToBids();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Accepted Bid Checkout</DialogTitle>
            <DialogDescription>
              {bidCheckoutLoading
                ? 'Loading accepted bid details from the backend…'
                : 'Unable to open checkout for this bid.'}
            </DialogDescription>
          </DialogHeader>
          {bidCheckoutError ? (
            <p className={styles.errorBanner} role="alert">
              {bidCheckoutError}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={closeBidCheckoutToBids}>
              Back to Your Bids
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cartOpen} onOpenChange={setCartOpen}>
        <DialogContent className="max-h-[88vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Your Marketplace Cart</DialogTitle>
            <DialogDescription>
              Review direct-buy items and submit order requests. Each item creates an unpaid
              inventory hold linked to the seller&apos;s listing.
            </DialogDescription>
          </DialogHeader>

          {cartItems.length === 0 ? (
            <div className="py-6 text-center">
              <p className={styles.muted}>Your cart is empty. Add direct-buy listings to begin.</p>
            </div>
          ) : (
            <form className="grid gap-4" onSubmit={submitCartCheckout}>
              <div className="grid gap-3">
                {cartItems.map((item) => (
                  <div
                    key={item.listing.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6e2d8] bg-white p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#093B18]">{item.listing.product}</p>
                      <p className="text-xs text-[#6e756f]">
                        {item.listing.sellerName} · {formatMoney(item.listing.pricePerKg)} / kg
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label
                        className={styles.visuallyHidden}
                        htmlFor={`cart-qty-${item.listing.id}`}
                      >
                        Quantity in kg for {item.listing.product}
                      </label>
                      <Input
                        id={`cart-qty-${item.listing.id}`}
                        type="number"
                        className="w-24"
                        min={
                          item.listing.minimumOrderKg && item.listing.minimumOrderKg > 0
                            ? item.listing.minimumOrderKg
                            : 0.001
                        }
                        max={item.listing.availableQuantityKg}
                        step="0.001"
                        value={item.quantityKg}
                        onChange={(event) =>
                          updateCartQuantity(item.listing.id, Number(event.target.value))
                        }
                      />
                      <span className="text-xs text-[#6e756f]">kg</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${item.listing.product} from cart`}
                        onClick={() => removeFromCart(item.listing.id)}
                      >
                        <Trash2 className="h-4 w-4 text-[#b42318]" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {savedDeliveryAddresses.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium text-[#45544a]">Saved addresses:</span>
                  {savedDeliveryAddresses.map((saved) => (
                    <button
                      key={saved.address}
                      type="button"
                      className={styles.outlineButton}
                      onClick={() => {
                        setCartAddress(saved.address);
                        setCartNearestTown(saved.nearestTown);
                        setCartLat(saved.lat);
                        setCartLng(saved.lng);
                        setCartError('');
                      }}
                    >
                      Use: {saved.address}
                    </button>
                  ))}
                </div>
              ) : null}

              <label className={styles.field}>
                <span>Delivery address</span>
                <Input
                  required
                  maxLength={500}
                  placeholder="Warehouse or market drop-off address"
                  value={cartAddress}
                  onChange={(event) => setCartAddress(event.target.value)}
                />
              </label>

              <div>
                <button
                  type="button"
                  className={styles.outlineButton}
                  onClick={() => setShowCartMap((prev) => !prev)}
                >
                  <MapPin aria-hidden="true" />
                  {showCartMap
                    ? 'Hide delivery map'
                    : cartLat !== null && cartLng !== null
                      ? 'Edit delivery pin on map'
                      : 'Pin delivery location on map (optional)'}
                </button>
              </div>

              {showCartMap ? (
                <LocationPicker
                  value={{
                    nearestTown: cartNearestTown,
                    address: cartAddress,
                    lat: cartLat,
                    lng: cartLng,
                  }}
                  onChange={(next) => {
                    setCartNearestTown(next.nearestTown);
                    if (next.address) setCartAddress(next.address);
                    setCartLat(next.lat);
                    setCartLng(next.lng);
                  }}
                  townLabel="Nearest Town"
                  exactLabel="Delivery Location"
                  selectButtonLabel="Select Delivery Location"
                  confirmLabel="Confirm Delivery Location"
                />
              ) : null}

              <label className={styles.field}>
                <span>Delivery notes (optional)</span>
                <textarea
                  maxLength={1000}
                  placeholder="Preferred receiving hours, packaging instructions…"
                  value={cartNotes}
                  onChange={(event) => setCartNotes(event.target.value)}
                />
              </label>

              <div className={styles.totalPreview}>
                <span>Estimated cart total (unpaid hold)</span>
                <strong>{formatMoney(cartTotal)}</strong>
              </div>

              {cartError ? (
                <p className={styles.errorBanner} role="alert">
                  {cartError}
                </p>
              ) : null}

              <DialogFooter>
                <Button variant="outline" onClick={() => setCartOpen(false)}>
                  Continue browsing
                </Button>
                <Button variant="primary" type="submit" disabled={busy}>
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  {busy ? 'Submitting orders…' : 'Place order requests'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={compareOpen && comparedListings.length >= 2}
        onOpenChange={(open) => setCompareOpen(open)}
      >
        <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <p className={styles.overline}>Side-by-side comparison</p>
            <DialogTitle>Compare Marketplace Products</DialogTitle>
          </DialogHeader>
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
                  <th>Category</th>
                  {comparedListings.map((item) => (
                    <td key={item.id}>{item.category || 'Produce'}</td>
                  ))}
                </tr>
                <tr>
                  <th>Sale type</th>
                  {comparedListings.map((item) => (
                    <td key={item.id}>
                      <Badge variant={saleTypeBadge(item).variant}>
                        {saleTypeBadge(item).label}
                      </Badge>
                    </td>
                  ))}
                </tr>
                <tr>
                  <th>Availability</th>
                  {comparedListings.map((item) => {
                    const avail = availabilityBadge(item);
                    return (
                      <td key={item.id}>
                        <Badge variant={badgeVariantForTone(avail.tone)}>{avail.label}</Badge>
                      </td>
                    );
                  })}
                </tr>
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
          <DialogFooter className="mt-2">
            <Button variant="outline" onClick={() => setCompareOpen(false)}>
              Back to Marketplace
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
