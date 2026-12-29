'use client';

import Image from 'next/image';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  CreditCard,
  Eye,
  FileText,
  Gavel,
  Globe,
  Info,
  Leaf,
  MapPin,
  Package,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Store,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, RefreshButton } from '@/components/ui';
import { api, isAbortError } from '@/lib/api';
import { EnsureQueryProvider } from '@/lib/query-client';
import { errorMessage } from '@/features/dashboard/lib/format';
import { marketKeys } from '@/features/market/api/queries';
import { SaleTypeFilter } from '@/features/market/shared/components/sale-type-filter';
import { SharedMarketplace } from '@/features/market/shared/components/shared-marketplace';
import {
  findSriLankanDistrict,
  LocationPicker,
} from '@/features/market/shared/components/location-picker';
import { OrderTimeline } from '@/features/market/shared/components/order-timeline';
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatStatusLabel,
  statusTone,
} from '@/features/market/shared/format';
import {
  LISTING_SALE_TYPE_OPTIONS,
  MARKETPLACE_CATEGORIES,
  PRODUCE_IMAGE_PRESETS,
  type SaleType,
} from '@/features/market/shared/types';
import {
  sellerPages,
  type ListingStatus,
  type ProductFormValues,
  type SellerBid,
  type SellerDelivery,
  type SellerListing,
  type SellerOrder,
  type SellerPage,
  type SellerTransaction,
} from '../types';
import styles from './seller-workspace.module.css';

type PageResult<T> = { items: T[] };

type ModalState =
  | { kind: 'product-form'; listingId?: string }
  | { kind: 'product-view'; listingId: string }
  | { kind: 'product-delete'; listingId: string }
  | { kind: 'bid-decision'; bidId: string; decision: 'accept' | 'decline' }
  | { kind: 'order-view'; orderId: string }
  | { kind: 'transport-request'; orderId: string }
  | { kind: 'shipment-view'; orderId: string }
  | { kind: 'transaction-view'; transactionId: string }
  | { kind: 'receipt-view'; transactionId: string };

type DateFilter = 'all' | '7' | '30' | '90';

const blankProduct: ProductFormValues = {
  product: '',
  category: 'Vegetables',
  variety: '',
  quality: '',
  description: '',
  location: '',
  nearestTown: '',
  pickupLocationName: '',
  pickupDistrict: '',
  pickupAddress: '',
  pickupLat: null,
  pickupLng: null,
  pricePerKg: '',
  quantityKg: '',
  minimumOrderKg: '',
  saleType: 'direct',
  status: 'published',
  harvestDate: '',
  expiresAt: '',
  imageUrl: '/assets/produce-generic.svg',
};

function formatListingLocation(listing: {
  location?: string;
  nearestTown?: string;
  pickupAddress?: string;
}): string {
  const town = listing.nearestTown?.trim() || '';
  const region = listing.location?.trim() || '';
  const address = listing.pickupAddress?.trim() || '';
  const primary =
    town && region && !region.toLowerCase().includes(town.toLowerCase())
      ? `${town}, ${region}`
      : region || town;
  if (address && primary && !address.toLowerCase().includes(primary.toLowerCase())) {
    return `${primary} · ${address}`;
  }
  return address || primary;
}

function normalizeSaleType(value?: string): SaleType {
  if (value === 'bid') return 'bid';
  return 'direct';
}

function formatSaleTypeLabel(value?: string): string {
  const normalized = normalizeSaleType(value);
  return (
    LISTING_SALE_TYPE_OPTIONS.find((option) => option.value === normalized)?.label ?? 'Direct Buy'
  );
}

function withinDays(value: string | undefined, filter: DateFilter): boolean {
  if (filter === 'all' || !value) return true;
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return true;
  const days = Number(filter);
  return timestamp >= Date.now() - days * 24 * 60 * 60 * 1000;
}

function StatusBadge({ status }: { status: string }) {
  const tone = statusTone(status);
  const className =
    tone === 'positive'
      ? styles.badgePositive
      : tone === 'pending'
        ? styles.badgePending
        : tone === 'info'
          ? styles.badgeHeld
          : tone === 'danger'
            ? styles.badgeDanger
            : styles.badgeNeutral;
  return <span className={`${styles.badge} ${className}`}>{formatStatusLabel(status)}</span>;
}

function InfoBanner({ children }: { children: ReactNode }) {
  return (
    <aside className={styles.infoBanner}>
      <Info aria-hidden="true" />
      <p>{children}</p>
    </aside>
  );
}

function ErrorStateCard({
  title,
  message,
  onRetry,
  retrying = false,
}: {
  title: string;
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <div className={styles.errorState} role="alert">
      <AlertCircle aria-hidden="true" />
      <h3>{title}</h3>
      <p>{message}</p>
      <button className={styles.primaryButton} type="button" disabled={retrying} onClick={onRetry}>
        <RefreshCw className={retrying ? 'animate-spin' : undefined} aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={styles.modalScrim}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`${styles.modal} ${wide ? styles.modalWide : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="seller-modal-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <div className={styles.modalHeader}>
          <div>
            <p className={styles.modalEyebrow}>Seller workspace</p>
            <h2 id="seller-modal-title">{title}</h2>
          </div>
          <button
            className={styles.iconButton}
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function ProductThumbnail({ imageUrl, large = false }: { imageUrl?: string; large?: boolean }) {
  return (
    <span className={`${styles.productImage} ${large ? styles.productImageLarge : ''}`}>
      <Image
        src={imageUrl || '/assets/produce-generic.svg'}
        alt=""
        width={large ? 96 : 72}
        height={large ? 96 : 72}
        unoptimized
      />
    </span>
  );
}

function SellerPageHeading({
  page,
  action,
  onRefresh,
  refreshing = false,
}: {
  page: SellerPage;
  action?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const detail = sellerPages.find((item) => item.id === page)!;
  return (
    <div className={styles.pageHeading}>
      <div>
        <p className={styles.eyebrow}>
          <span aria-hidden="true" /> Seller workspace
        </p>
        <h1>{detail.title}</h1>
        <p>{detail.subtitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onRefresh ? (
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Refresh workspace"
          >
            <RefreshCw
              className={refreshing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
              aria-hidden="true"
            />
            Refresh
          </Button>
        ) : null}
        {action}
      </div>
    </div>
  );
}

export function SellerWorkspace(props: {
  page: SellerPage;
  currentUserId?: string;
  onNavigatePage?: (page: SellerPage) => void;
}) {
  return (
    <EnsureQueryProvider>
      <SellerWorkspaceContent {...props} />
    </EnsureQueryProvider>
  );
}

function SellerWorkspaceContent({
  page,
  currentUserId,
  onNavigatePage,
}: {
  page: SellerPage;
  currentUserId?: string;
  onNavigatePage?: (page: SellerPage) => void;
}) {
  const [error, setError] = useState('');

  const [modal, setModal] = useState<ModalState | null>(null);
  const [productForm, setProductForm] = useState<ProductFormValues>(blankProduct);
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [transportForm, setTransportForm] = useState({
    vehicleType: 'Refrigerated Van',
    pickupTime: '',
    pickupAddress: '',
    dropAddress: '',
    notes: '',
  });
  const [toast, setToast] = useState('');

  const queryClient = useQueryClient();
  const pageQuery = useQuery({
    queryKey: marketKeys.seller(page),
    enabled: page !== 'marketplace',
    queryFn: async ({ signal }) => {
      const result = {
        listings: [] as SellerListing[],
        bids: [] as SellerBid[],
        orders: [] as SellerOrder[],
        deliveries: [] as SellerDelivery[],
        transactions: [] as SellerTransaction[],
        ordersLoadError: '',
        partialErrors: [] as string[],
      };
      const opts = { signal };
      if (page === 'listings') {
        const res = await api.get<PageResult<SellerListing>>('/api/seller/listings', opts);
        result.listings = res.items ?? [];
      } else if (page === 'bids') {
        const res = await api.get<PageResult<SellerBid>>('/api/seller/bids', opts);
        result.bids = res.items ?? [];
      } else if (page === 'dispatch') {
        const [ordersRes, deliveriesRes, txRes] = await Promise.allSettled([
          api.get<PageResult<SellerOrder>>('/api/seller/orders', opts),
          api.get<PageResult<SellerDelivery>>('/api/seller/deliveries', opts),
          api.get<PageResult<SellerTransaction>>('/api/seller/transactions', opts),
        ]);
        if (
          [ordersRes, deliveriesRes, txRes].some(
            (e) => e.status === 'rejected' && isAbortError(e.reason),
          )
        ) {
          throw new DOMException('The request was cancelled.', 'AbortError');
        }
        if (ordersRes.status === 'fulfilled') {
          result.orders = ordersRes.value.items ?? [];
        } else {
          const msg = errorMessage(ordersRes.reason);
          result.ordersLoadError = msg;
          result.partialErrors.push(`Orders: ${msg}`);
        }
        if (deliveriesRes.status === 'fulfilled')
          result.deliveries = deliveriesRes.value.items ?? [];
        else result.partialErrors.push(`Deliveries: ${errorMessage(deliveriesRes.reason)}`);
        if (txRes.status === 'fulfilled') result.transactions = txRes.value.items ?? [];
        else result.partialErrors.push(`Payments: ${errorMessage(txRes.reason)}`);
      } else if (page === 'transactions') {
        const res = await api.get<PageResult<SellerTransaction>>('/api/seller/transactions', opts);
        result.transactions = res.items ?? [];
      }
      return result;
    },
  });

  const pageData = pageQuery.data;
  const listings = useMemo(() => pageData?.listings ?? [], [pageData]);
  const bids = useMemo(() => pageData?.bids ?? [], [pageData]);
  const orders = useMemo(() => pageData?.orders ?? [], [pageData]);
  const deliveries = useMemo(() => pageData?.deliveries ?? [], [pageData]);
  const transactions = useMemo(() => pageData?.transactions ?? [], [pageData]);
  const loading = page !== 'marketplace' && pageQuery.isPending;
  const refreshing = pageQuery.isFetching && !loading;
  const primaryLoadFailed =
    page !== 'marketplace' &&
    ((Boolean(pageQuery.error) && !pageData) ||
      (page === 'dispatch' && Boolean(pageData?.ordersLoadError)));
  const pageError = pageQuery.error
    ? errorMessage(pageQuery.error)
    : (pageData?.partialErrors.join(' · ') ?? '');
  const displayedError = error || (!primaryLoadFailed ? pageError : '');

  const sellerMutation = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: marketKeys.all }),
  });
  const busy = sellerMutation.isPending;

  const refetchPage = pageQuery.refetch;
  const reload = useCallback(() => {
    setError('');
    void queryClient.invalidateQueries({ queryKey: marketKeys.all });
    if (page !== 'marketplace') {
      void refetchPage();
    }
  }, [page, queryClient, refetchPage]);

  const [prevPage, setPrevPage] = useState<SellerPage>(page);
  if (prevPage !== page) {
    setPrevPage(page);
    setQuery('');
    setStatusFilter('all');
    setDateFilter('all');
    setError('');
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selectedOrder = orders.find((order) => order.id === selectedOrderId) ?? orders[0];
  const selectedDelivery = selectedOrder
    ? deliveries.find((item) => item.orderId === selectedOrder.id)
    : undefined;
  const selectedOrderTx = selectedOrder
    ? transactions.find((item) => item.orderId === selectedOrder.id)
    : undefined;

  const activeListingId = modal && 'listingId' in modal ? modal.listingId : undefined;
  const modalListing = listings.find((item) => item.id === activeListingId);
  const modalOrderId = modal && 'orderId' in modal ? modal.orderId : undefined;
  const modalOrder = orders.find((item) => item.id === modalOrderId);
  const modalOrderDelivery = modalOrder
    ? deliveries.find((item) => item.orderId === modalOrder.id)
    : undefined;
  const modalBid =
    modal?.kind === 'bid-decision' ? bids.find((item) => item.id === modal.bidId) : undefined;
  const modalTransactionId = modal && 'transactionId' in modal ? modal.transactionId : undefined;
  const modalTransaction = transactions.find((item) => item.id === modalTransactionId);

  const openProductForm = useCallback((listing?: SellerListing) => {
    setProductForm(
      listing
        ? {
            product: listing.product,
            category: listing.category || 'Vegetables',
            variety: listing.variety || '',
            quality: listing.quality || '',
            description: listing.description || '',
            location: listing.location || '',
            nearestTown: listing.nearestTown || listing.location || '',
            pickupLocationName:
              listing.pickupAddress?.split(',')[0]?.trim() ||
              listing.nearestTown ||
              listing.location ||
              '',
            pickupDistrict: findSriLankanDistrict(listing.location, listing.pickupAddress),
            pickupAddress: listing.pickupAddress || '',
            pickupLat: listing.pickupLat ?? null,
            pickupLng: listing.pickupLng ?? null,
            pricePerKg: String(listing.pricePerKg),
            quantityKg: String(listing.quantityKg),
            minimumOrderKg:
              listing.minimumOrderKg !== undefined ? String(listing.minimumOrderKg) : '',
            saleType: normalizeSaleType(listing.saleType),
            status: (['draft', 'published', 'inactive', 'unavailable'].includes(
              listing.status.toLowerCase(),
            )
              ? listing.status.toLowerCase()
              : 'draft') as ListingStatus,
            harvestDate: listing.harvestDate || '',
            expiresAt: listing.expiresAt ? listing.expiresAt.slice(0, 10) : '',
            imageUrl: listing.imageUrl || '/assets/produce-generic.svg',
          }
        : { ...blankProduct },
    );
    setFormError('');
    setModal({ kind: 'product-form', listingId: listing?.id });
  }, []);

  function updateProductForm<K extends keyof ProductFormValues>(
    key: K,
    value: ProductFormValues[K],
  ) {
    setProductForm((current) => ({ ...current, [key]: value }));
  }

  async function saveListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const price = Number(productForm.pricePerKg);
    const quantity = Number(productForm.quantityKg);
    const isEditing = modal?.kind === 'product-form' && Boolean(modal.listingId);
    const minOrder = productForm.minimumOrderKg.trim()
      ? Number(productForm.minimumOrderKg)
      : isEditing
        ? 0
        : undefined;

    const effectiveLocation = (
      productForm.location.trim() ||
      productForm.nearestTown?.trim() ||
      productForm.pickupAddress?.trim() ||
      ''
    ).slice(0, 140);

    if (productForm.product.trim().length < 2 || effectiveLocation.length < 2) {
      setFormError('Enter a product name and farm or pickup location (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setFormError('Price per kg must be greater than zero.');
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setFormError('Available stock must be greater than zero.');
      return;
    }
    if (
      minOrder !== undefined &&
      (!Number.isFinite(minOrder) || minOrder < 0 || minOrder > quantity)
    ) {
      setFormError('Minimum order must be between 0 and total stock.');
      return;
    }

    const payload = {
      product: productForm.product.trim(),
      category: productForm.category.trim(),
      variety: productForm.variety.trim(),
      quality: productForm.quality.trim(),
      description: productForm.description.trim(),
      location: effectiveLocation,
      nearestTown: productForm.nearestTown?.trim() || undefined,
      pickupAddress: productForm.pickupAddress?.trim() || undefined,
      pickupLat: productForm.pickupLat ?? undefined,
      pickupLng: productForm.pickupLng ?? undefined,
      quantityKg: quantity,
      minimumOrderKg: minOrder,
      pricePerKg: price,
      saleType: productForm.saleType,
      status: productForm.status,
      harvestDate: productForm.harvestDate,
      expiresAt: productForm.expiresAt,
      imageUrl: productForm.imageUrl,
    };

    setFormError('');
    try {
      if (modal?.kind === 'product-form' && modal.listingId) {
        const listingId = modal.listingId;
        await sellerMutation.mutateAsync(() =>
          api.patch(`/api/seller/listings/${listingId}`, payload),
        );
        setToast(
          payload.status === 'published'
            ? 'Listing updated and live in the Marketplace.'
            : 'Listing updated.',
        );
      } else {
        await sellerMutation.mutateAsync(() => api.post('/api/seller/listings', payload));
        setToast(
          payload.status === 'published'
            ? 'Listing created and published to the shared Marketplace.'
            : 'Draft listing saved.',
        );
      }
      setModal(null);
    } catch (problem) {
      setFormError(errorMessage(problem));
    }
  }

  async function quickToggleListingStatus(listing: SellerListing, nextStatus: ListingStatus) {
    setError('');
    try {
      await sellerMutation.mutateAsync(() =>
        api.patch(`/api/seller/listings/${listing.id}`, { status: nextStatus }),
      );
      setToast(
        nextStatus === 'published'
          ? `${listing.product} is now published in the shared Marketplace.`
          : `${listing.product} marked ${formatStatusLabel(nextStatus).toLowerCase()}.`,
      );
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }

  async function deleteListing(listing: SellerListing) {
    setError('');
    try {
      await sellerMutation.mutateAsync(() => api.delete(`/api/seller/listings/${listing.id}`));
      setModal(null);
      setToast(`${listing.product} was removed from your listings.`);
    } catch (problem) {
      setModal(null);
      setError(errorMessage(problem));
    }
  }

  async function decideBid(bid: SellerBid, decision: 'accept' | 'decline') {
    setError('');
    try {
      await sellerMutation.mutateAsync(() =>
        api.post(`/api/seller/bids/${bid.id}/decision`, { decision }),
      );
      setModal(null);
      setToast(
        decision === 'accept'
          ? `${bid.reference} accepted. The buyer can now confirm delivery details and create the order.`
          : `${bid.reference} was declined.`,
      );
    } catch (problem) {
      setModal(null);
      setError(errorMessage(problem));
    }
  }

  async function updateOrderStatus(orderId: string, nextStatus: string, message: string) {
    setError('');
    try {
      await sellerMutation.mutateAsync(() =>
        api.patch(`/api/seller/orders/${orderId}/status`, { status: nextStatus }),
      );
      setToast(message);
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }

  async function requestTransport(event: FormEvent<HTMLFormElement>, order: SellerOrder) {
    event.preventDefault();
    setFormError('');
    try {
      await sellerMutation.mutateAsync(() =>
        api.post(`/api/seller/orders/${order.id}/delivery`, {
          vehicleType: transportForm.vehicleType,
          pickupTime: transportForm.pickupTime,
          pickupAddress: transportForm.pickupAddress.trim(),
          dropAddress: transportForm.dropAddress.trim(),
          notes: transportForm.notes.trim(),
        }),
      );
      setModal(null);
      setToast('Transport request recorded in logistics.');
    } catch (problem) {
      setFormError(errorMessage(problem));
    }
  }

  async function advanceDelivery(delivery: SellerDelivery) {
    const nextStatus =
      delivery.status === 'requested' || delivery.status === 'assigned'
        ? 'in_transit'
        : delivery.status === 'in_transit'
          ? 'delivered'
          : '';
    if (!nextStatus) return;
    setError('');
    try {
      await sellerMutation.mutateAsync(() =>
        api.patch(`/api/seller/deliveries/${delivery.id}/status`, { status: nextStatus }),
      );
      setToast(
        nextStatus === 'in_transit'
          ? 'Delivery marked in transit. The buyer can now see live progress.'
          : 'Delivery marked delivered. The buyer can now submit a seller review.',
      );
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }

  const filteredListings = useMemo(
    () =>
      listings.filter((item) => {
        const searchable = [
          item.product,
          item.variety || '',
          item.category || '',
          item.location || '',
          item.nearestTown || '',
          item.pickupAddress || '',
        ]
          .join(' ')
          .toLowerCase();
        const matchesQuery = searchable.includes(query.trim().toLowerCase());
        const matchesStatus = statusFilter === 'all' || item.status.toLowerCase() === statusFilter;
        return matchesQuery && matchesStatus;
      }),
    [listings, query, statusFilter],
  );

  const filteredBids = useMemo(
    () =>
      bids.filter((bid) => {
        const matchesQuery = `${bid.buyerName} ${bid.reference} ${bid.product}`
          .toLowerCase()
          .includes(query.toLowerCase());
        const matchesStatus = statusFilter === 'all' || bid.status.toLowerCase() === statusFilter;
        return matchesQuery && matchesStatus && withinDays(bid.createdAt, dateFilter);
      }),
    [bids, dateFilter, query, statusFilter],
  );

  const filteredTransactions = useMemo(
    () =>
      transactions.filter((item) => {
        const matchesQuery =
          `${item.reference} ${item.buyerName || ''} ${item.product || ''} ${item.receiptNumber || ''}`
            .toLowerCase()
            .includes(query.toLowerCase());
        const matchesStatus = statusFilter === 'all' || item.status.toLowerCase() === statusFilter;
        return matchesQuery && matchesStatus && withinDays(item.createdAt, dateFilter);
      }),
    [dateFilter, query, statusFilter, transactions],
  );

  const sellerReviewsQuery = useQuery({
    queryKey: ['market', 'seller', 'reviews'],
    enabled: page === 'dispatch',
    retry: false,
    queryFn: ({ signal }) =>
      api.get<{
        averageRating?: number | null;
        totalReviews: number;
        items: Array<{
          id: string;
          orderId: string;
          product: string;
          reviewerName: string;
          rating: number;
          comment?: string;
          createdAt: string;
        }>;
      }>('/api/seller/reviews', { signal }),
  });
  const sellerReviewsSummary = sellerReviewsQuery.data;

  function goToPage(target: SellerPage) {
    if (onNavigatePage) {
      onNavigatePage(target);
    } else {
      window.history.pushState(null, '', `#seller-${target}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  }

  function renderPage() {
    if (page === 'marketplace') {
      return (
        <>
          <SellerPageHeading
            page={page}
            onRefresh={reload}
            refreshing={refreshing}
            action={
              <button
                className={styles.primaryButton}
                type="button"
                onClick={() => {
                  goToPage('listings');
                  openProductForm();
                }}
              >
                <Plus aria-hidden="true" /> Create Listing
              </button>
            }
          />
          <SharedMarketplace
            role="seller"
            currentUserId={currentUserId}
            hideRefresh
            onNavigateToMyListings={() => goToPage('listings')}
            onNavigateToSellerBids={() => goToPage('bids')}
          />
        </>
      );
    }

    if (page === 'listings') {
      return (
        <>
          <SellerPageHeading
            page={page}
            onRefresh={reload}
            refreshing={loading || refreshing}
            action={
              <button
                className={styles.secondaryButton}
                type="button"
                onClick={() => goToPage('marketplace')}
              >
                <Store aria-hidden="true" />
                Browse Marketplace
                <ArrowUpRight aria-hidden="true" />
              </button>
            }
          />
          {displayedError ? (
            <div className={styles.errorBanner} role="alert">
              <span>{displayedError}</span>
              <button className={styles.outlineButton} type="button" onClick={reload}>
                Retry
              </button>
            </div>
          ) : null}
          <section className={styles.toolbarCard} aria-label="Product listing tools">
            <button
              className={styles.primaryButton}
              type="button"
              onClick={() => openProductForm()}
            >
              <Plus aria-hidden="true" />
              Add Product
            </button>
            <label className={styles.searchField}>
              <Search aria-hidden="true" />
              <span className={styles.visuallyHidden}>Search products by name</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search your products by name, category or location..."
              />
              {query ? (
                <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
                  <X aria-hidden="true" />
                </button>
              ) : null}
            </label>
            <label className={styles.selectField}>
              <CheckCircle2 aria-hidden="true" />
              <span className={styles.visuallyHidden}>Filter by listing status</span>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="inactive">Inactive</option>
                <option value="unavailable">Unavailable</option>
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
          </section>
          <section className={styles.listingSection} id="seller-listings">
            <div className={styles.sectionTitle}>
              <div>
                <span className={styles.sectionIcon}>
                  <Package aria-hidden="true" />
                </span>
                <div>
                  <p className={styles.overline}>Your Inventory</p>
                  <h2>
                    My Products{' '}
                    {!loading && !primaryLoadFailed ? (
                      <span>({filteredListings.length})</span>
                    ) : null}
                  </h2>
                </div>
              </div>
              <RefreshButton isRefreshing={pageQuery.isFetching} onClick={reload} />
            </div>

            {loading ? (
              <div className={styles.loadingState} role="status">
                <RefreshCw className="animate-spin" aria-hidden="true" /> Loading your product
                listings…
              </div>
            ) : primaryLoadFailed ? (
              <ErrorStateCard
                title="Unable to load your product listings"
                message={pageError || 'The Seller service could not load your listings right now.'}
                onRetry={reload}
                retrying={refreshing}
              />
            ) : filteredListings.length ? (
              <div className={styles.productList}>
                {filteredListings.map((listing) => {
                  const isPublished = listing.status.toLowerCase() === 'published';
                  const pickupDisplay = formatListingLocation(listing);
                  return (
                    <article className={styles.productCard} key={listing.id}>
                      <ProductThumbnail imageUrl={listing.imageUrl} />
                      <div className={styles.productMain}>
                        <h3>
                          {listing.product}
                          {listing.variety ? ` · ${listing.variety}` : ''}
                        </h3>
                        <p className={styles.productMeta}>
                          {listing.category ? (
                            <>
                              <span>
                                <Leaf aria-hidden="true" /> {listing.category}
                              </span>
                              <span className={styles.metaDivider} aria-hidden="true" />
                            </>
                          ) : null}
                          <span>
                            <Tag aria-hidden="true" /> {formatMoney(listing.pricePerKg)} / kg
                          </span>
                          <span className={styles.metaDivider} aria-hidden="true" />
                          <span>
                            <Package aria-hidden="true" /> Available:{' '}
                            {listing.availableQuantityKg.toLocaleString()} /{' '}
                            {listing.quantityKg.toLocaleString()} kg
                          </span>
                          {pickupDisplay ? (
                            <>
                              <span className={styles.metaDivider} aria-hidden="true" />
                              <span>
                                <MapPin aria-hidden="true" /> {pickupDisplay}
                              </span>
                            </>
                          ) : null}
                          {listing.pendingBidCount > 0 ? (
                            <>
                              <span className={styles.metaDivider} aria-hidden="true" />
                              <span>
                                <Gavel aria-hidden="true" /> {listing.pendingBidCount} pending bids
                              </span>
                            </>
                          ) : null}
                        </p>
                        <StatusBadge status={listing.status} />
                      </div>
                      <div className={styles.productActions}>
                        <button
                          type="button"
                          className={`${isPublished ? styles.outlineButton : styles.primaryButton} ${styles.smallButton}`}
                          disabled={busy}
                          onClick={() =>
                            void quickToggleListingStatus(
                              listing,
                              isPublished ? 'inactive' : 'published',
                            )
                          }
                        >
                          <Globe aria-hidden="true" />
                          {isPublished ? 'Unpublish' : 'Publish'}
                        </button>
                        <button
                          type="button"
                          className={`${styles.roundAction} ${styles.viewAction}`}
                          aria-label={`View ${listing.product}`}
                          onClick={() => setModal({ kind: 'product-view', listingId: listing.id })}
                        >
                          <Eye aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={`${styles.roundAction} ${styles.editAction}`}
                          aria-label={`Edit ${listing.product}`}
                          onClick={() => openProductForm(listing)}
                        >
                          <Pencil aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={`${styles.roundAction} ${styles.deleteAction}`}
                          aria-label={`Delete ${listing.product}`}
                          onClick={() =>
                            setModal({ kind: 'product-delete', listingId: listing.id })
                          }
                        >
                          <Trash2 aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <Package aria-hidden="true" />
                <h3>
                  {query || statusFilter !== 'all'
                    ? 'No matching products'
                    : 'No products listed yet.'}
                </h3>
                <p>
                  {query || statusFilter !== 'all'
                    ? 'Try clearing your search or status filter.'
                    : 'Create your first listing and publish it so buyers can discover it in the shared Marketplace.'}
                </p>
                {query || statusFilter !== 'all' ? (
                  <button
                    className={styles.textButton}
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setStatusFilter('all');
                    }}
                  >
                    Clear filters
                  </button>
                ) : (
                  <button
                    className={styles.primaryButton}
                    type="button"
                    onClick={() => openProductForm()}
                  >
                    <Plus aria-hidden="true" /> Add Product
                  </button>
                )}
              </div>
            )}
          </section>
          <InfoBanner>
            Published listings with available stock appear immediately in the shared Marketplace for
            buyers. Draft, inactive, and unavailable listings remain hidden from buyers.
          </InfoBanner>
        </>
      );
    }

    if (page === 'bids') {
      return (
        <>
          <SellerPageHeading page={page} onRefresh={reload} refreshing={loading || refreshing} />
          {displayedError ? (
            <div className={styles.errorBanner} role="alert">
              <span>{displayedError}</span>
              <button className={styles.outlineButton} type="button" onClick={reload}>
                Retry
              </button>
            </div>
          ) : null}
          <section className={styles.tableCard} id="seller-bids">
            <div className={styles.sectionTitle}>
              <div>
                <span className={styles.sectionIcon}>
                  <Gavel aria-hidden="true" />
                </span>
                <div>
                  <p className={styles.overline}>Marketplace Offers</p>
                  <h2>Incoming Buyer Bids</h2>
                  <p className={styles.sectionDescription}>
                    Accept or decline bids submitted on your published listings.
                  </p>
                </div>
              </div>
              {!loading && !primaryLoadFailed ? (
                <span className={styles.countPill}>{filteredBids.length} offers</span>
              ) : null}
            </div>
            <div className={styles.filterBar}>
              <label className={`${styles.searchField} ${styles.filterSearch}`}>
                <Search aria-hidden="true" />
                <span className={styles.visuallyHidden}>Search by buyer, product or reference</span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search by buyer, product or reference..."
                />
              </label>
              <label className={styles.selectField}>
                <CalendarDays aria-hidden="true" />
                <span className={styles.visuallyHidden}>Date range</span>
                <select
                  value={dateFilter}
                  onChange={(event) => setDateFilter(event.target.value as DateFilter)}
                >
                  <option value="all">All dates</option>
                  <option value="7">Last 7 days</option>
                  <option value="30">Last 30 days</option>
                  <option value="90">Last 90 days</option>
                </select>
                <ChevronDown aria-hidden="true" />
              </label>
              <label className={styles.selectField}>
                <CheckCircle2 aria-hidden="true" />
                <span className={styles.visuallyHidden}>Bid status</span>
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">All statuses</option>
                  <option value="pending">Pending</option>
                  <option value="accepted">Accepted</option>
                  <option value="declined">Declined</option>
                  <option value="withdrawn">Withdrawn</option>
                </select>
                <ChevronDown aria-hidden="true" />
              </label>
            </div>
            {loading ? (
              <div className={styles.loadingState} role="status">
                <RefreshCw className="animate-spin" aria-hidden="true" /> Loading buyer bids…
              </div>
            ) : primaryLoadFailed ? (
              <ErrorStateCard
                title="Unable to load buyer bids"
                message={pageError || 'Buyer bids could not be loaded right now.'}
                onRetry={reload}
                retrying={refreshing}
              />
            ) : (
              <div className={styles.tableScroll}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>Buyer / Bid Reference</th>
                      <th>Quantity</th>
                      <th>Offer per kg</th>
                      <th>Bid Total</th>
                      <th>Submitted</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBids.map((bid) => (
                      <tr key={bid.id}>
                        <td>
                          <strong>
                            {bid.buyerName} <span className={styles.refSeparator}>·</span>{' '}
                            {bid.reference}
                          </strong>
                          <small>
                            {bid.quantityKg.toLocaleString()} kg {bid.product}
                          </small>
                        </td>
                        <td>{bid.quantityKg.toLocaleString()} kg</td>
                        <td>{formatMoney(bid.pricePerKg)}</td>
                        <td>
                          <strong>{formatMoney(bid.total)}</strong>
                        </td>
                        <td>{formatDate(bid.createdAt)}</td>
                        <td>
                          {bid.status.toLowerCase() === 'pending' ? (
                            <div className={styles.rowActions}>
                              <button
                                className={`${styles.primaryButton} ${styles.smallButton}`}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setModal({
                                    kind: 'bid-decision',
                                    bidId: bid.id,
                                    decision: 'accept',
                                  })
                                }
                              >
                                <Check aria-hidden="true" /> Accept
                              </button>
                              <button
                                className={`${styles.outlineButton} ${styles.smallButton}`}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setModal({
                                    kind: 'bid-decision',
                                    bidId: bid.id,
                                    decision: 'decline',
                                  })
                                }
                              >
                                <X aria-hidden="true" /> Decline
                              </button>
                            </div>
                          ) : (
                            <StatusBadge status={bid.status} />
                          )}
                        </td>
                      </tr>
                    ))}
                    {!filteredBids.length ? (
                      <tr>
                        <td className={styles.tableEmpty} colSpan={6}>
                          {bids.length
                            ? 'No bids match these filters.'
                            : 'No buyer bids have been received yet.'}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <InfoBanner>
            Accepting a buyer bid reserves the requested quantity on your listing. Once the buyer
            confirms delivery details, the order appears in Dispatch &amp; Transport.
          </InfoBanner>
        </>
      );
    }

    if (page === 'dispatch') {
      const canMarkReady =
        selectedOrder &&
        ['awaiting_payment', 'pending', 'confirmed', 'accepted'].includes(
          selectedOrder.status.toLowerCase(),
        );
      return (
        <>
          <SellerPageHeading
            page={page}
            onRefresh={reload}
            refreshing={loading || refreshing}
            action={
              orders.length > 0 ? (
                <label className={styles.orderSelect}>
                  <span>Selected order</span>
                  <select
                    value={selectedOrder?.id ?? ''}
                    onChange={(event) => setSelectedOrderId(event.target.value)}
                  >
                    {orders.map((order) => (
                      <option key={order.id} value={order.id}>
                        {order.reference} — {order.buyerName} ({order.product})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null
            }
          />
          {displayedError ? (
            <div className={styles.errorBanner} role="alert">
              <span>{displayedError}</span>
              <button className={styles.outlineButton} type="button" onClick={reload}>
                Retry
              </button>
            </div>
          ) : null}
          {loading ? (
            <div className={styles.loadingState} role="status">
              <RefreshCw className="animate-spin" aria-hidden="true" /> Loading orders and transport
              records…
            </div>
          ) : primaryLoadFailed ? (
            <ErrorStateCard
              title="Unable to load your orders"
              message={
                pageData?.ordersLoadError ||
                pageError ||
                'Orders could not be loaded from the Seller service right now.'
              }
              onRetry={reload}
              retrying={refreshing}
            />
          ) : selectedOrder ? (
            <div className={styles.dispatchStack} id="seller-dispatch">
              <section className={styles.dispatchCard}>
                <div className={styles.sectionTitle}>
                  <div>
                    <span className={styles.sectionIcon}>
                      <PackageCheck aria-hidden="true" />
                    </span>
                    <div>
                      <h2>Order Dispatch</h2>
                      <p className={styles.sectionDescription}>
                        Live order details from PostgreSQL ({selectedOrder.reference}).
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={selectedOrder.status} />
                </div>
                <div className={styles.dispatchColumns}>
                  <div className={styles.orderProduct}>
                    <ProductThumbnail large />
                    <div>
                      <h3>{selectedOrder.buyerName}</h3>
                      <p>
                        {selectedOrder.quantityKg.toLocaleString()} kg {selectedOrder.product}
                      </p>
                      <p className={styles.escrowLine}>
                        <Clock3 aria-hidden="true" /> Ordered {formatDate(selectedOrder.createdAt)}
                        {selectedOrder.status.toLowerCase() === 'expired'
                          ? ' · Hold expired'
                          : selectedOrder.status.toLowerCase() === 'awaiting_payment' &&
                              selectedOrder.holdExpiresAt
                            ? ` · Hold until ${formatDateTime(selectedOrder.holdExpiresAt)}`
                            : ''}
                      </p>
                      <strong>{formatMoney(selectedOrder.total)}</strong>
                    </div>
                  </div>
                  <div className={styles.scheduleBlock}>
                    <div>
                      <Clock3 aria-hidden="true" />
                      <span>
                        <small>Pickup schedule</small>
                        <strong>
                          {selectedDelivery?.pickupTime
                            ? formatDateTime(selectedDelivery.pickupTime)
                            : 'Not scheduled yet'}
                        </strong>
                      </span>
                    </div>
                    <div>
                      <MapPin aria-hidden="true" />
                      <span>
                        <small>Pickup location</small>
                        <strong>
                          {selectedDelivery?.pickupAddress ||
                            selectedOrder.pickupAddress ||
                            selectedOrder.pickupNearestTown ||
                            selectedOrder.location ||
                            'Seller location'}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <div className={styles.dispatchActions}>
                    <button
                      className={styles.primaryButton}
                      type="button"
                      disabled={busy || !canMarkReady}
                      onClick={() =>
                        void updateOrderStatus(
                          selectedOrder.id,
                          'ready_for_dispatch',
                          'Order marked ready for dispatch.',
                        )
                      }
                    >
                      <Check aria-hidden="true" />{' '}
                      {canMarkReady
                        ? 'Mark Ready for Dispatch'
                        : formatStatusLabel(selectedOrder.status)}
                    </button>
                    <button
                      className={styles.outlineButton}
                      type="button"
                      onClick={() => setModal({ kind: 'order-view', orderId: selectedOrder.id })}
                    >
                      <Eye aria-hidden="true" /> View Order Details
                    </button>
                  </div>
                </div>
              </section>

              <section className={styles.dispatchCard}>
                <div className={styles.sectionTitle}>
                  <div>
                    <span className={styles.sectionIcon}>
                      <Truck aria-hidden="true" />
                    </span>
                    <div>
                      <h2>Dispatch &amp; Transport</h2>
                      <p className={styles.sectionDescription}>
                        Monitor transport requests initiated by the buyer and live shipment
                        milestones.
                      </p>
                    </div>
                  </div>
                  {selectedDelivery ? <StatusBadge status={selectedDelivery.status} /> : null}
                </div>
                <div className="mb-4">
                  <OrderTimeline
                    orderStatus={selectedOrder.status}
                    transportStatus={selectedDelivery?.status}
                    createdAt={selectedOrder.createdAt}
                  />
                </div>
                <div className={styles.transportGrid}>
                  <div className={styles.routeTimeline}>
                    <div>
                      <span className={styles.routeDot} />
                      <p>
                        <small>Pickup</small>
                        <strong>
                          {selectedDelivery?.pickupAddress ||
                            selectedOrder.pickupAddress ||
                            selectedOrder.pickupNearestTown ||
                            selectedOrder.location ||
                            'Seller farm / pickup'}
                        </strong>
                      </p>
                    </div>
                    <span className={styles.routeLine} />
                    <div>
                      <MapPin aria-hidden="true" />
                      <p>
                        <small>Destination</small>
                        <strong>
                          {selectedDelivery?.dropAddress ||
                            selectedOrder.deliveryAddress ||
                            selectedOrder.deliveryNearestTown ||
                            'Buyer delivery address pending'}
                        </strong>
                      </p>
                    </div>
                  </div>
                  <div className={styles.driverCard}>
                    <div className={styles.vehicleRow}>
                      <Truck aria-hidden="true" />
                      <span>
                        <small>Vehicle</small>
                        <strong>
                          {selectedDelivery?.vehicleType || 'No transport requested yet'}
                        </strong>
                      </span>
                    </div>
                    <div className={styles.vehicleRow}>
                      <Package aria-hidden="true" />
                      <span>
                        <small>Cargo weight</small>
                        <strong>
                          {(
                            selectedDelivery?.cargoQuantityKg ?? selectedOrder.quantityKg
                          ).toLocaleString()}{' '}
                          kg
                        </strong>
                      </span>
                    </div>
                    <StatusBadge status={selectedDelivery?.status ?? 'Not Requested'} />
                  </div>
                  <div className={styles.routePreview}>
                    <div className={styles.routeActions}>
                      {!selectedDelivery ? (
                        <p className="text-xs text-slate-500">
                          Transport not requested yet. Buyers initiate transport requests from their
                          workspace.
                        </p>
                      ) : (
                        <button
                          className={styles.primaryButton}
                          type="button"
                          onClick={() =>
                            setModal({ kind: 'shipment-view', orderId: selectedOrder.id })
                          }
                        >
                          <Eye aria-hidden="true" /> Manage Shipment
                        </button>
                      )}
                    </div>
                    {selectedDelivery?.tracking?.length ? (
                      <div className={styles.trackingFeed}>
                        {selectedDelivery.tracking.slice(0, 3).map((ev, idx) => (
                          <div className={styles.trackingRow} key={`${ev.recordedAt}-${idx}`}>
                            <span>{ev.statusNote}</span>
                            <small>{formatDateTime(ev.recordedAt)}</small>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </section>

              <section className={styles.dispatchCard}>
                <div className={styles.sectionTitle}>
                  <div>
                    <span className={styles.sectionIcon}>
                      <ShieldCheck aria-hidden="true" />
                    </span>
                    <div>
                      <h2>Payment Status</h2>
                      <p className={styles.sectionDescription}>
                        Only provider-verified payment records from PostgreSQL are shown.
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={selectedOrderTx?.status ?? 'Awaiting Payment'} />
                </div>
                <div className={styles.paymentStepper}>
                  <div className={styles.paymentAmount}>
                    <strong>{formatMoney(selectedOrder.total)}</strong>
                    <small>
                      {selectedOrderTx
                        ? `Reference ${selectedOrderTx.reference}`
                        : 'No payment transaction recorded yet'}
                    </small>
                  </div>
                  <InfoBanner>
                    {selectedOrderTx
                      ? `Recorded status: ${formatStatusLabel(selectedOrderTx.status)}${selectedOrderTx.escrowStatus ? ` · Escrow: ${formatStatusLabel(selectedOrderTx.escrowStatus)}` : ''}.`
                      : 'No payment has been captured yet. Provider-verified payment and escrow records will appear here once processed.'}
                  </InfoBanner>
                </div>
              </section>
            </div>
          ) : (
            <div className={styles.emptyState}>
              <PackageCheck aria-hidden="true" />
              <h2>No orders yet</h2>
              <p>
                Orders placed directly by buyers or created from accepted bids will appear here for
                dispatch and transport coordination.
              </p>
              <button
                className={styles.primaryButton}
                type="button"
                onClick={() => goToPage('bids')}
              >
                Review Buyer Bids <ArrowRight aria-hidden="true" />
              </button>
            </div>
          )}

          <section className={styles.dispatchCard} style={{ marginTop: 18 }}>
            <div className={styles.sectionTitle}>
              <div>
                <span className={styles.sectionIcon}>
                  <Star aria-hidden="true" />
                </span>
                <div>
                  <h2>Buyer Ratings &amp; Reviews</h2>
                  <p className={styles.sectionDescription}>
                    Verified reviews submitted by buyers for delivered orders.
                  </p>
                </div>
              </div>
              {sellerReviewsSummary && sellerReviewsSummary.totalReviews > 0 ? (
                <span className={styles.badge}>
                  ★ {sellerReviewsSummary.averageRating?.toFixed(1) ?? '—'} (
                  {sellerReviewsSummary.totalReviews}{' '}
                  {sellerReviewsSummary.totalReviews === 1 ? 'review' : 'reviews'})
                </span>
              ) : (
                <span className={styles.badge}>No reviews yet</span>
              )}
            </div>
            {sellerReviewsSummary && sellerReviewsSummary.items.length > 0 ? (
              <div className="grid gap-3">
                {sellerReviewsSummary.items.map((review) => (
                  <article
                    key={review.id}
                    className="rounded-xl border border-[#e6e2d8] bg-white p-3.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-[#093B18]">
                        {review.reviewerName} · ★ {review.rating}/5
                      </strong>
                      <span className="text-xs text-[#6e756f]">
                        {review.product} · AGR-{review.orderId.slice(0, 8).toUpperCase()} ·{' '}
                        {formatDate(review.createdAt)}
                      </span>
                    </div>
                    {review.comment ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-[#45544a]">
                        {review.comment}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : (
              <p className={styles.sectionDescription}>
                Genuine buyer ratings and feedback will appear here after orders are delivered and
                reviewed.
              </p>
            )}
          </section>
        </>
      );
    }

    return (
      <>
        <SellerPageHeading page={page} onRefresh={reload} refreshing={loading || refreshing} />
        {displayedError ? (
          <div className={styles.errorBanner} role="alert">
            <span>{displayedError}</span>
            <button className={styles.outlineButton} type="button" onClick={reload}>
              Retry
            </button>
          </div>
        ) : null}
        <section className={styles.tableCard} id="seller-transactions">
          <div className={styles.sectionTitle}>
            <div>
              <span className={styles.sectionIcon}>
                <CreditCard aria-hidden="true" />
              </span>
              <div>
                <p className={styles.overline}>Payments</p>
                <h2>Order Payments</h2>
                <p className={styles.sectionDescription}>
                  Provider-recorded sales and payment transactions credited to your account.
                </p>
              </div>
            </div>
            {!loading && !primaryLoadFailed ? (
              <span className={styles.countPill}>{filteredTransactions.length} records</span>
            ) : null}
          </div>
          <div className={styles.filterBar}>
            <label className={`${styles.searchField} ${styles.filterSearch}`}>
              <Search aria-hidden="true" />
              <span className={styles.visuallyHidden}>Search order or transaction</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by reference, buyer, product or receipt..."
              />
            </label>
            <label className={styles.selectField}>
              <CalendarDays aria-hidden="true" />
              <span className={styles.visuallyHidden}>Transaction date range</span>
              <select
                value={dateFilter}
                onChange={(event) => setDateFilter(event.target.value as DateFilter)}
              >
                <option value="all">All dates</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
            <label className={styles.selectField}>
              <CheckCircle2 aria-hidden="true" />
              <span className={styles.visuallyHidden}>Payment status</span>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="held">Held</option>
                <option value="released">Released</option>
                <option value="completed">Completed</option>
                <option value="paid">Paid</option>
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
          </div>
          {loading ? (
            <div className={styles.loadingState} role="status">
              <RefreshCw className="animate-spin" aria-hidden="true" /> Loading transactions…
            </div>
          ) : primaryLoadFailed ? (
            <ErrorStateCard
              title="Unable to load transaction history"
              message={pageError || 'Transaction records could not be loaded right now.'}
              onRetry={reload}
              retrying={refreshing}
            />
          ) : (
            <div className={styles.tableScroll}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>Transaction / Reference</th>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Payment Status</th>
                    <th>Receipt</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td>
                        <div className={styles.transactionRef}>
                          <span className={styles.transactionIcon}>
                            <Package aria-hidden="true" />
                          </span>
                          <span>
                            <strong>{transaction.reference}</strong>
                            {transaction.buyerName ? <small>{transaction.buyerName}</small> : null}
                            {transaction.product ? (
                              <small>
                                {transaction.quantityKg ? `${transaction.quantityKg} kg ` : ''}
                                {transaction.product}
                              </small>
                            ) : null}
                          </span>
                        </div>
                      </td>
                      <td>{formatDate(transaction.createdAt)}</td>
                      <td>
                        <strong>{formatMoney(transaction.amount, transaction.currency)}</strong>
                      </td>
                      <td>
                        <StatusBadge status={transaction.status} />
                        {transaction.escrowStatus ? (
                          <small className={styles.statusSubtext}>
                            Escrow: {formatStatusLabel(transaction.escrowStatus)}
                          </small>
                        ) : null}
                      </td>
                      <td>{transaction.receiptNumber || 'Not issued'}</td>
                      <td>
                        <div className={styles.tableActions}>
                          <button
                            className={styles.outlineButton}
                            type="button"
                            onClick={() =>
                              setModal({ kind: 'transaction-view', transactionId: transaction.id })
                            }
                          >
                            <Eye aria-hidden="true" /> View Details
                          </button>
                          {transaction.receiptNumber ? (
                            <button
                              className={styles.outlineButton}
                              type="button"
                              onClick={() =>
                                setModal({ kind: 'receipt-view', transactionId: transaction.id })
                              }
                            >
                              <ArrowDownToLine aria-hidden="true" /> Receipt
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!filteredTransactions.length ? (
                    <tr>
                      <td colSpan={6} className={styles.tableEmpty}>
                        {transactions.length
                          ? 'No transaction records match these filters.'
                          : 'No verified payment transactions have been recorded yet.'}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <InfoBanner>
          Transactions and receipts appear only when confirmed by the payment backend. No sample
          payouts are invented here.
        </InfoBanner>
      </>
    );
  }

  function renderModal() {
    if (!modal) return null;

    if (modal.kind === 'product-form') {
      return (
        <Modal
          title={modal.listingId ? 'Edit product listing' : 'Create product listing'}
          onClose={() => setModal(null)}
          wide
        >
          <form className={styles.productForm} onSubmit={saveListing}>
            <div className={styles.formGrid}>
              <label>
                Product name
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={productForm.product}
                  onChange={(event) => updateProductForm('product', event.target.value)}
                  placeholder="e.g. Organic Carrots"
                />
              </label>
              <label>
                Category
                <select
                  value={productForm.category}
                  onChange={(event) => updateProductForm('category', event.target.value)}
                >
                  {MARKETPLACE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Variety (optional)
                <input
                  maxLength={80}
                  value={productForm.variety}
                  onChange={(event) => updateProductForm('variety', event.target.value)}
                  placeholder="e.g. Kandy Red"
                />
              </label>
              <label>
                Quality grade (optional)
                <input
                  maxLength={60}
                  value={productForm.quality}
                  onChange={(event) => updateProductForm('quality', event.target.value)}
                  placeholder="e.g. Grade A"
                />
              </label>
              <label>
                {productForm.saleType === 'bid'
                  ? 'Starting price per kg (LKR)'
                  : 'Price per kg (LKR)'}
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={productForm.pricePerKg}
                  onChange={(event) => updateProductForm('pricePerKg', event.target.value)}
                />
              </label>
              <label>
                Available stock (kg)
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  required
                  value={productForm.quantityKg}
                  onChange={(event) => updateProductForm('quantityKg', event.target.value)}
                />
              </label>
              <label>
                Minimum order (kg, optional)
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={productForm.minimumOrderKg}
                  onChange={(event) => updateProductForm('minimumOrderKg', event.target.value)}
                />
              </label>
              <label>
                Sale type
                <SaleTypeFilter
                  mode="listing"
                  ariaLabel="Sale type"
                  value={productForm.saleType}
                  onChange={(value) => updateProductForm('saleType', value)}
                />
              </label>
              <div style={{ gridColumn: '1 / -1' }}>
                <LocationPicker
                  required
                  value={{
                    locationName: productForm.pickupLocationName || '',
                    nearestTown: productForm.nearestTown || '',
                    address: productForm.pickupAddress || '',
                    district: productForm.pickupDistrict || '',
                    lat: productForm.pickupLat ?? null,
                    lng: productForm.pickupLng ?? null,
                  }}
                  onChange={(next) => {
                    const town = next.nearestTown.trim();
                    const placeName = (next.locationName || '').trim();
                    const district = (next.district || '').trim();
                    const primary = town || placeName;
                    const combinedLocation =
                      primary && district && !primary.toLowerCase().includes(district.toLowerCase())
                        ? `${primary}, ${district}`
                        : primary || district;
                    setProductForm((prev) => ({
                      ...prev,
                      pickupLocationName: next.locationName ?? prev.pickupLocationName ?? '',
                      pickupDistrict: district,
                      nearestTown: next.nearestTown,
                      pickupAddress: next.address,
                      pickupLat: next.lat,
                      pickupLng: next.lng,
                      location: (combinedLocation || next.address.trim()).slice(0, 140),
                    }));
                  }}
                  townLabel="Nearest Town"
                  townPlaceholder="Search your nearest town"
                  exactLabel="Pickup Location"
                  exactPlaceholder="Search for a location"
                  selectButtonLabel="Select Pickup Location"
                  confirmLabel="Confirm Pickup Location"
                />
              </div>
              <label>
                Listing status
                <select
                  value={productForm.status}
                  onChange={(event) =>
                    updateProductForm('status', event.target.value as ListingStatus)
                  }
                >
                  <option value="published">Published (visible in Marketplace)</option>
                  <option value="draft">Draft (private)</option>
                  <option value="inactive">Inactive (hidden)</option>
                  <option value="unavailable">Unavailable</option>
                </select>
              </label>
              <label>
                Harvest date (optional)
                <input
                  type="date"
                  value={productForm.harvestDate}
                  onChange={(event) => updateProductForm('harvestDate', event.target.value)}
                />
              </label>
              <label>
                Expiry date (optional)
                <input
                  type="date"
                  value={productForm.expiresAt}
                  onChange={(event) => updateProductForm('expiresAt', event.target.value)}
                />
              </label>
              <label>
                Produce image
                <select
                  value={productForm.imageUrl}
                  onChange={(event) => updateProductForm('imageUrl', event.target.value)}
                >
                  {PRODUCE_IMAGE_PRESETS.map((preset) => (
                    <option key={preset.url} value={preset.url}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.fullWidthField}>
                Description (optional)
                <textarea
                  maxLength={2000}
                  value={productForm.description}
                  onChange={(event) => updateProductForm('description', event.target.value)}
                  placeholder="Freshly harvested produce details, storage handling, packaging…"
                />
              </label>
            </div>
            {formError ? (
              <p className={styles.formError} role="alert">
                {formError}
              </p>
            ) : null}
            <div className={styles.modalActions}>
              <button className={styles.outlineButton} type="button" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button className={styles.primaryButton} type="submit" disabled={busy}>
                {busy
                  ? 'Saving…'
                  : modal.listingId
                    ? 'Save changes'
                    : productForm.status === 'published'
                      ? 'Create & Publish'
                      : 'Save Listing'}
              </button>
            </div>
          </form>
        </Modal>
      );
    }

    if (modal.kind === 'product-view' && modalListing) {
      return (
        <Modal title={modalListing.product} onClose={() => setModal(null)}>
          <div className={styles.productDetail}>
            <ProductThumbnail imageUrl={modalListing.imageUrl} large />
            <StatusBadge status={modalListing.status} />
            <dl className={styles.detailList}>
              <div>
                <dt>Category</dt>
                <dd>{modalListing.category || 'Produce'}</dd>
              </div>
              <div>
                <dt>
                  {modalListing.saleType === 'bid' ? 'Starting price per kg' : 'Price per kg'}
                </dt>
                <dd>{formatMoney(modalListing.pricePerKg)}</dd>
              </div>
              <div>
                <dt>Sale type</dt>
                <dd>{formatSaleTypeLabel(modalListing.saleType)}</dd>
              </div>
              <div>
                <dt>Available / Total stock</dt>
                <dd>
                  {modalListing.availableQuantityKg.toLocaleString()} /{' '}
                  {modalListing.quantityKg.toLocaleString()} kg
                </dd>
              </div>
              <div>
                <dt>Minimum order</dt>
                <dd>
                  {modalListing.minimumOrderKg ? `${modalListing.minimumOrderKg} kg` : 'None'}
                </dd>
              </div>
              <div>
                <dt>Harvest date</dt>
                <dd>{formatDate(modalListing.harvestDate)}</dd>
              </div>
              <div>
                <dt>Farm / pickup</dt>
                <dd>{formatListingLocation(modalListing) || '—'}</dd>
              </div>
              {typeof modalListing.pickupLat === 'number' &&
              typeof modalListing.pickupLng === 'number' ? (
                <div>
                  <dt>Pickup coordinates</dt>
                  <dd>
                    {modalListing.pickupLat.toFixed(6)}, {modalListing.pickupLng.toFixed(6)}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>Pending bids</dt>
                <dd>{modalListing.pendingBidCount}</dd>
              </div>
              <div>
                <dt>Active orders</dt>
                <dd>{modalListing.orderCount}</dd>
              </div>
            </dl>
            {modalListing.description ? (
              <p className={styles.dialogNote}>{modalListing.description}</p>
            ) : null}
          </div>
        </Modal>
      );
    }

    if (modal.kind === 'product-delete' && modalListing) {
      return (
        <Modal title="Remove this listing?" onClose={() => setModal(null)}>
          <div className={styles.confirmContent}>
            <span className={`${styles.sectionIcon} ${styles.dangerIcon}`}>
              <Trash2 aria-hidden="true" />
            </span>
            <p>
              Remove <strong>{modalListing.product}</strong> permanently from PostgreSQL? Listings
              with existing bids or orders cannot be deleted—mark them inactive instead.
            </p>
            <div className={styles.modalActions}>
              <button className={styles.outlineButton} type="button" onClick={() => setModal(null)}>
                Keep listing
              </button>
              <button
                className={styles.dangerButton}
                type="button"
                disabled={busy}
                onClick={() => void deleteListing(modalListing)}
              >
                {busy ? 'Removing…' : 'Remove product'}
              </button>
            </div>
          </div>
        </Modal>
      );
    }

    if (modal.kind === 'bid-decision' && modalBid) {
      const accepting = modal.decision === 'accept';
      return (
        <Modal
          title={accepting ? 'Accept this buyer offer?' : 'Decline this buyer offer?'}
          onClose={() => setModal(null)}
        >
          <div className={styles.confirmContent}>
            <span className={styles.sectionIcon}>
              {accepting ? <CheckCircle2 aria-hidden="true" /> : <X aria-hidden="true" />}
            </span>
            <p>
              <strong>{modalBid.buyerName}</strong> offered {formatMoney(modalBid.pricePerKg)} per
              kg for {modalBid.quantityKg.toLocaleString()} kg of {modalBid.product} (Total:{' '}
              <strong>{formatMoney(modalBid.total)}</strong>).
            </p>
            <p className={styles.dialogNote}>
              {accepting
                ? 'Accepting reserves this quantity on your listing and notifies the buyer to confirm delivery details.'
                : 'Declining closes this offer and leaves your available listing stock unchanged.'}
            </p>
            <div className={styles.modalActions}>
              <button className={styles.outlineButton} type="button" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button
                className={accepting ? styles.primaryButton : styles.dangerButton}
                type="button"
                disabled={busy}
                onClick={() => void decideBid(modalBid, modal.decision)}
              >
                {busy ? 'Updating…' : accepting ? 'Accept offer' : 'Decline offer'}
              </button>
            </div>
          </div>
        </Modal>
      );
    }

    if (modal.kind === 'order-view' && modalOrder) {
      return (
        <Modal title={`Order ${modalOrder.reference}`} onClose={() => setModal(null)}>
          <dl className={styles.detailList}>
            <div>
              <dt>Buyer</dt>
              <dd>{modalOrder.buyerName}</dd>
            </div>
            <div>
              <dt>Buyer contact</dt>
              <dd>{modalOrder.buyerContact || 'Not listed'}</dd>
            </div>
            <div>
              <dt>Produce</dt>
              <dd>
                {modalOrder.quantityKg.toLocaleString()} kg {modalOrder.product}
              </dd>
            </div>
            <div>
              <dt>Agreed price</dt>
              <dd>{formatMoney(modalOrder.pricePerKg)} / kg</dd>
            </div>
            <div>
              <dt>Order total</dt>
              <dd>{formatMoney(modalOrder.total)}</dd>
            </div>
            <div>
              <dt>Destination</dt>
              <dd>{modalOrder.deliveryAddress || modalOrder.deliveryNearestTown || '—'}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusBadge status={modalOrder.status} />
              </dd>
            </div>
            <div>
              <dt>Ordered on</dt>
              <dd>{formatDateTime(modalOrder.createdAt)}</dd>
            </div>
          </dl>
          {modalOrder.notes ? (
            <p className={styles.dialogNote}>Buyer notes: {modalOrder.notes}</p>
          ) : null}
        </Modal>
      );
    }

    if (modal.kind === 'transport-request' && modalOrder) {
      return (
        <Modal title={`Request transport · ${modalOrder.reference}`} onClose={() => setModal(null)}>
          <form
            className={styles.productForm}
            onSubmit={(event) => void requestTransport(event, modalOrder)}
          >
            <label>
              Vehicle type
              <select
                value={transportForm.vehicleType}
                onChange={(event) =>
                  setTransportForm((current) => ({ ...current, vehicleType: event.target.value }))
                }
              >
                <option value="Refrigerated Van">Refrigerated Van</option>
                <option value="Pickup Truck">Pickup Truck</option>
                <option value="Lorry">Lorry</option>
                <option value="Container Truck">Container Truck</option>
              </select>
            </label>
            <label>
              Requested pickup time (optional)
              <input
                type="datetime-local"
                value={transportForm.pickupTime}
                onChange={(event) =>
                  setTransportForm((current) => ({ ...current, pickupTime: event.target.value }))
                }
              />
            </label>
            <label>
              Pickup address
              <input
                maxLength={500}
                value={transportForm.pickupAddress}
                onChange={(event) =>
                  setTransportForm((current) => ({ ...current, pickupAddress: event.target.value }))
                }
                placeholder="Farm or collection center address"
              />
            </label>
            <label>
              Drop-off address
              <input
                maxLength={500}
                value={transportForm.dropAddress}
                onChange={(event) =>
                  setTransportForm((current) => ({ ...current, dropAddress: event.target.value }))
                }
                placeholder="Buyer warehouse or market address"
              />
            </label>
            <label>
              Transport notes (optional)
              <textarea
                maxLength={1000}
                value={transportForm.notes}
                onChange={(event) =>
                  setTransportForm((current) => ({ ...current, notes: event.target.value }))
                }
                placeholder="Cold chain or loading instructions…"
              />
            </label>
            {formError ? (
              <p className={styles.formError} role="alert">
                {formError}
              </p>
            ) : null}
            <div className={styles.modalActions}>
              <button type="button" className={styles.outlineButton} onClick={() => setModal(null)}>
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                <Truck aria-hidden="true" /> {busy ? 'Saving…' : 'Submit Transport Request'}
              </button>
            </div>
          </form>
        </Modal>
      );
    }

    if (modal.kind === 'shipment-view' && modalOrder && modalOrderDelivery) {
      const shipmentSteps = ['Transport requested', 'In transit', 'Delivered'];
      const activeStep =
        modalOrderDelivery.status === 'delivered'
          ? 2
          : modalOrderDelivery.status === 'in_transit'
            ? 1
            : 0;
      const nextLabel =
        activeStep === 0 ? 'Mark Picked Up & In Transit' : 'Confirm Delivery Completed';
      return (
        <Modal title={`Shipment · ${modalOrder.reference}`} onClose={() => setModal(null)}>
          <ol className={styles.shipmentTimeline}>
            {shipmentSteps.map((step, index) => (
              <li className={index <= activeStep ? styles.timelineDone : ''} key={step}>
                <span>{index < activeStep ? <Check aria-hidden="true" /> : index + 1}</span>
                <div>
                  <strong>{step}</strong>
                  <small>{index <= activeStep ? 'Recorded' : 'Pending'}</small>
                </div>
              </li>
            ))}
          </ol>
          {modalOrderDelivery.tracking.length > 0 ? (
            <div className={styles.trackingFeed}>
              {modalOrderDelivery.tracking.map((ev, idx) => (
                <div className={styles.trackingRow} key={`${ev.recordedAt}-${idx}`}>
                  <span>{ev.statusNote}</span>
                  <small>{formatDateTime(ev.recordedAt)}</small>
                </div>
              ))}
            </div>
          ) : null}
          {activeStep < 2 ? (
            <button
              className={styles.primaryButton}
              type="button"
              disabled={busy}
              onClick={() => void advanceDelivery(modalOrderDelivery)}
            >
              {busy ? 'Updating…' : nextLabel} <ArrowRight aria-hidden="true" />
            </button>
          ) : (
            <StatusBadge status="delivered" />
          )}
        </Modal>
      );
    }

    if ((modal.kind === 'transaction-view' || modal.kind === 'receipt-view') && modalTransaction) {
      if (modal.kind === 'receipt-view') {
        return (
          <Modal title="Payment Receipt" onClose={() => setModal(null)}>
            <div className={styles.receiptPreview}>
              <span className={styles.brandMark}>
                <Leaf aria-hidden="true" /> AgriTech
              </span>
              <p className={styles.overline}>Receipt #{modalTransaction.receiptNumber}</p>
              <h3>{modalTransaction.reference}</h3>
              {modalTransaction.buyerName ? <p>{modalTransaction.buyerName}</p> : null}
              <hr />
              <div>
                <span>
                  {modalTransaction.quantityKg ? `${modalTransaction.quantityKg} kg ` : ''}
                  {modalTransaction.product || 'Produce order'}
                </span>
                <strong>{formatMoney(modalTransaction.amount, modalTransaction.currency)}</strong>
              </div>
              <div>
                <span>Date</span>
                <span>{formatDate(modalTransaction.createdAt)}</span>
              </div>
              <StatusBadge status={modalTransaction.status} />
            </div>
            <div className={styles.modalActions}>
              <button className={styles.outlineButton} type="button" onClick={() => window.print()}>
                <FileText aria-hidden="true" /> Print
              </button>
            </div>
          </Modal>
        );
      }
      return (
        <Modal title={`Transaction ${modalTransaction.reference}`} onClose={() => setModal(null)}>
          <dl className={styles.detailList}>
            <div>
              <dt>Reference</dt>
              <dd>{modalTransaction.reference}</dd>
            </div>
            <div>
              <dt>Buyer</dt>
              <dd>{modalTransaction.buyerName || '—'}</dd>
            </div>
            <div>
              <dt>Produce</dt>
              <dd>
                {modalTransaction.quantityKg ? `${modalTransaction.quantityKg} kg ` : ''}
                {modalTransaction.product || '—'}
              </dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>{formatDate(modalTransaction.createdAt)}</dd>
            </div>
            <div>
              <dt>Amount</dt>
              <dd>{formatMoney(modalTransaction.amount, modalTransaction.currency)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusBadge status={modalTransaction.status} />
              </dd>
            </div>
            <div>
              <dt>Receipt</dt>
              <dd>{modalTransaction.receiptNumber || 'Not issued'}</dd>
            </div>
          </dl>
        </Modal>
      );
    }

    return null;
  }

  return (
    <div className={styles.sellerWorkspace}>
      {renderPage()}
      {toast ? (
        <p className={styles.toast} role="status">
          {toast}
        </p>
      ) : null}
      {renderModal()}
    </div>
  );
}
