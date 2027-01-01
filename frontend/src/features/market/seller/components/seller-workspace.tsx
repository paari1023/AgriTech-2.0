'use client';

import Image from 'next/image';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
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
  RotateCcw,
  Search,
  Star,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Dropdown, RefreshButton } from '@/components/ui';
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
import {
  OrderTimeline,
  resolveOrderStageStatus,
} from '@/features/market/shared/components/order-timeline';
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatQuantityInput,
  formatQuantityKg,
  formatQuantityValue,
  formatStatusLabel,
  isValidQuantityIncrement,
  roundQuantityKg,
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
  | { kind: 'product-form'; listingId?: string; returnToView?: boolean }
  | { kind: 'product-view'; listingId: string }
  | { kind: 'product-delete'; listingId: string }
  | { kind: 'bid-decision'; bidId: string; decision: 'accept' | 'decline' }
  | { kind: 'order-status-update'; orderId: string; mode: 'advance' | 'undo-ready' }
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

const ORDER_STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'placed', label: 'Order Placed' },
  { value: 'confirmed', label: 'Order Confirmed' },
  { value: 'processing', label: 'Processing' },
  { value: 'ready_for_pickup', label: 'Ready for Pickup' },
  { value: 'dispatched', label: 'Dispatched' },
  { value: 'in_transit', label: 'In Transit' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'reviewed', label: 'Reviewed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const SELLER_STATUS_DESCRIPTIONS: Record<string, string> = {
  confirmed: 'Accepts and confirms the buyer bid order so you can begin preparing the produce.',
  processing: 'Marks the order as actively being sorted, weighed, and packed.',
  ready_for_dispatch:
    'Confirms the produce is packed and ready for driver pickup. The driver updates Dispatched, In Transit, and Delivered.',
};

function normalizeDisplayOrderStatus(status: string): string {
  const normalized = status.toLowerCase().trim();
  return normalized === 'expired' ? 'awaiting_payment' : normalized;
}

function mapSellerStatusToTimelineStageKey(status: string | null): string | undefined {
  if (!status) return undefined;
  const normalized = status.toLowerCase().trim();
  if (normalized === 'confirmed') return 'confirmed';
  if (normalized === 'processing') return 'processing';
  if (normalized === 'ready_for_dispatch' || normalized === 'ready_for_pickup') {
    return 'ready_for_pickup';
  }
  return undefined;
}

function resolveSellerOrderTransition(
  order: SellerOrder,
  delivery?: SellerDelivery,
): {
  nextStatus: string | null;
  canUndoReadyForPickup: boolean;
  description?: string;
  lockReason?: string;
} {
  const current = normalizeDisplayOrderStatus(order.status);
  const deliveryStatus = (delivery?.status ?? order.deliveryStatus ?? '').toLowerCase().trim();
  const isBidOrder = Boolean(order.bidId);
  const isDriverAssigned = [
    'assigned',
    'picked_up',
    'dispatched',
    'in_transit',
    'arrived',
    'delivered',
    'completed',
  ].includes(deliveryStatus);
  const isReadyForPickup = current === 'ready_for_dispatch' || current === 'ready_for_pickup';
  const canUndoReadyForPickup =
    !order.review && !isDriverAssigned && isReadyForPickup && order.canUndoReadyForPickup !== false;

  if (['cancelled', 'rejected', 'refunded'].includes(current)) {
    return {
      nextStatus: null,
      canUndoReadyForPickup: false,
      lockReason: `Orders in "${formatStatusLabel(current)}" status can no longer be updated.`,
    };
  }

  if (order.review) {
    return {
      nextStatus: null,
      canUndoReadyForPickup: false,
      lockReason: 'Customer has reviewed this order.',
    };
  }

  if (current === 'delivered' || ['delivered', 'completed'].includes(deliveryStatus)) {
    return {
      nextStatus: null,
      canUndoReadyForPickup: false,
      lockReason: 'Delivered — waiting for customer review.',
    };
  }

  if (
    ['ready_for_dispatch', 'ready_for_pickup', 'dispatched', 'in_transit'].includes(current) ||
    isDriverAssigned
  ) {
    return {
      nextStatus: null,
      canUndoReadyForPickup,
      lockReason: 'Driver updates Dispatched, In Transit, and Delivered stages.',
    };
  }

  const allowedSellerTargets = new Set(['confirmed', 'processing', 'ready_for_dispatch']);
  let nextStatus: string | null = null;
  if (
    typeof order.nextAllowedStatus === 'string' &&
    allowedSellerTargets.has(order.nextAllowedStatus.trim().toLowerCase())
  ) {
    nextStatus = order.nextAllowedStatus.trim().toLowerCase();
  } else if (isBidOrder) {
    if (['awaiting_payment', 'pending'].includes(current)) {
      nextStatus = 'confirmed';
    } else if (['confirmed', 'accepted', 'paid'].includes(current)) {
      nextStatus = 'processing';
    } else if (['processing', 'preparing'].includes(current)) {
      nextStatus = 'ready_for_dispatch';
    }
  } else if (['awaiting_payment', 'pending', 'confirmed', 'accepted', 'paid'].includes(current)) {
    nextStatus = 'processing';
  } else if (['processing', 'preparing'].includes(current)) {
    nextStatus = 'ready_for_dispatch';
  }

  if (!nextStatus) {
    return {
      nextStatus: null,
      canUndoReadyForPickup: false,
      lockReason: 'Driver updates Dispatched, In Transit, and Delivered stages.',
    };
  }

  return {
    nextStatus,
    canUndoReadyForPickup: false,
    description:
      SELLER_STATUS_DESCRIPTIONS[nextStatus] ??
      `Advances this order to ${formatStatusLabel(nextStatus)}.`,
  };
}

function isInteractiveRowChild(target: EventTarget | null, row: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const interactive = target.closest(
    'button, a, input, select, textarea, [role="button"], [role="link"], [data-row-ignore-click="true"]',
  );
  return Boolean(interactive && interactive !== row);
}

function resolveOrderPaymentStatus(order: SellerOrder, tx?: SellerTransaction): string {
  if (tx?.status?.trim()) return tx.status;
  const orderStatus = order.status.toLowerCase().trim();
  if (orderStatus === 'paid' || orderStatus === 'completed') return 'paid';
  if (orderStatus === 'refunded') return 'refunded';
  if (orderStatus === 'cancelled') return 'cancelled';
  return 'awaiting_payment';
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
  dialogClassName,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  dialogClassName?: string;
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
        className={`${styles.modal} ${wide ? styles.modalWide : ''} ${dialogClassName ?? ''}`.trim()}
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
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [orderStatusNote, setOrderStatusNote] = useState('');
  const [statusUpdateError, setStatusUpdateError] = useState('');
  const [productForm, setProductForm] = useState<ProductFormValues>(blankProduct);
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low_stock'>('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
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
    setStockFilter('all');
    setMinPrice('');
    setMaxPrice('');
    setDateFilter('all');
    setSelectedOrderId(null);
    setError('');
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const deliveryByOrderId = useMemo(() => {
    const map = new Map<string, SellerDelivery>();
    for (const delivery of deliveries) {
      map.set(delivery.orderId, delivery);
    }
    return map;
  }, [deliveries]);

  const transactionByOrderId = useMemo(() => {
    const map = new Map<string, SellerTransaction>();
    for (const transaction of transactions) {
      if (transaction.orderId) {
        map.set(transaction.orderId, transaction);
      }
    }
    return map;
  }, [transactions]);

  const activeListingId = modal && 'listingId' in modal ? modal.listingId : undefined;
  const modalListing = listings.find((item) => item.id === activeListingId);
  const modalOrderId = modal && 'orderId' in modal ? modal.orderId : undefined;
  const modalOrder = orders.find((item) => item.id === modalOrderId);
  const modalOrderDelivery = modalOrder ? deliveryByOrderId.get(modalOrder.id) : undefined;
  const selectedOrder = selectedOrderId
    ? orders.find((item) => item.id === selectedOrderId)
    : undefined;
  const selectedOrderDelivery = selectedOrder ? deliveryByOrderId.get(selectedOrder.id) : undefined;
  const selectedOrderTx = selectedOrder ? transactionByOrderId.get(selectedOrder.id) : undefined;
  const modalBid =
    modal?.kind === 'bid-decision' ? bids.find((item) => item.id === modal.bidId) : undefined;
  const modalTransactionId = modal && 'transactionId' in modal ? modal.transactionId : undefined;
  const modalTransaction = transactions.find((item) => item.id === modalTransactionId);

  const openProductForm = useCallback(
    (listing?: SellerListing, options?: { returnToView?: boolean }) => {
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
              quantityKg: formatQuantityInput(listing.quantityKg),
              minimumOrderKg:
                listing.minimumOrderKg !== undefined && listing.minimumOrderKg > 0
                  ? formatQuantityInput(listing.minimumOrderKg)
                  : '',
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
      setModal({
        kind: 'product-form',
        listingId: listing?.id,
        returnToView: options?.returnToView,
      });
    },
    [],
  );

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
    if (!isValidQuantityIncrement(quantity)) {
      setFormError('Available stock must use 0.1 kg increments.');
      return;
    }
    const roundedQuantity = roundQuantityKg(quantity);
    if (
      minOrder !== undefined &&
      (!Number.isFinite(minOrder) ||
        minOrder < 0 ||
        minOrder > roundedQuantity ||
        (minOrder > 0 && !isValidQuantityIncrement(minOrder)))
    ) {
      setFormError('Minimum order must be between 0 and total stock in 0.1 kg increments.');
      return;
    }
    const roundedMinOrder = minOrder !== undefined ? roundQuantityKg(minOrder) : undefined;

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
      quantityKg: roundedQuantity,
      minimumOrderKg: roundedMinOrder,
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
        const returnToView = Boolean(modal.returnToView);
        await sellerMutation.mutateAsync(() =>
          api.patch(`/api/seller/listings/${listingId}`, payload),
        );
        await refetchPage();
        setToast(
          payload.status === 'published'
            ? 'Listing updated and live in the Marketplace.'
            : 'Listing updated.',
        );
        setModal(returnToView ? { kind: 'product-view', listingId } : null);
      } else {
        await sellerMutation.mutateAsync(() => api.post('/api/seller/listings', payload));
        setToast(
          payload.status === 'published'
            ? 'Listing created and published to the shared Marketplace.'
            : 'Draft listing saved.',
        );
        setModal(null);
      }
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

  async function updateOrderStatus(
    order: SellerOrder,
    targetStatus: string,
    note: string,
    isUndo = false,
  ) {
    setError('');
    setStatusUpdateError('');
    const trimmedNote = note.trim();
    if (trimmedNote.length > 300) {
      setStatusUpdateError('Status note must be 300 characters or fewer.');
      return;
    }
    try {
      const payload = trimmedNote
        ? { status: targetStatus, note: trimmedNote }
        : { status: targetStatus };
      await sellerMutation.mutateAsync(() =>
        api.patch<SellerOrder>(`/api/seller/orders/${order.id}/status`, payload),
      );
      setModal(null);
      setOrderStatusNote('');
      setStatusUpdateError('');
      setToast(
        isUndo
          ? `Order ${order.reference} reverted to Processing.`
          : `Order ${order.reference} updated to ${formatStatusLabel(targetStatus)}.`,
      );
    } catch (problem) {
      setStatusUpdateError(errorMessage(problem));
    }
  }

  function openOrderStatusModal(orderId: string, mode: 'advance' | 'undo-ready' = 'advance') {
    setOrderStatusNote('');
    setStatusUpdateError('');
    setModal({ kind: 'order-status-update', orderId, mode });
  }

  function closeOrderStatusModal() {
    setOrderStatusNote('');
    setStatusUpdateError('');
    setModal(null);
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

  const hasListingFilters = Boolean(
    query.trim() ||
    statusFilter !== 'all' ||
    stockFilter !== 'all' ||
    minPrice.trim() ||
    maxPrice.trim(),
  );

  const filteredListings = useMemo(() => {
    const minVal = minPrice.trim() !== '' ? Number(minPrice) : null;
    const maxVal = maxPrice.trim() !== '' ? Number(maxPrice) : null;
    return listings.filter((item) => {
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
      const matchesStock =
        stockFilter === 'all' ||
        (stockFilter === 'in_stock' && item.availableQuantityKg > 0) ||
        (stockFilter === 'low_stock' &&
          item.availableQuantityKg > 0 &&
          item.availableQuantityKg <= 100);
      const matchesMinPrice =
        minVal === null || !Number.isFinite(minVal) || item.pricePerKg >= minVal;
      const matchesMaxPrice =
        maxVal === null || !Number.isFinite(maxVal) || item.pricePerKg <= maxVal;
      return matchesQuery && matchesStatus && matchesStock && matchesMinPrice && matchesMaxPrice;
    });
  }, [listings, maxPrice, minPrice, query, statusFilter, stockFilter]);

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

  const filteredOrders = useMemo(() => {
    const term = query.trim().toLowerCase();
    return orders.filter((order) => {
      const matchesQuery =
        !term ||
        [
          order.reference,
          order.product,
          order.buyerName,
          order.deliveryAddress || '',
          order.deliveryNearestTown || '',
          order.pickupNearestTown || '',
          order.location || '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      const orderStageStatus = resolveOrderStageStatus({
        orderStatus: order.status,
        transportStatus: deliveryByOrderId.get(order.id)?.status ?? order.deliveryStatus,
        isDirectOrder: !order.bidId,
        hasReview: Boolean(order.review),
      });
      const matchesStatus = statusFilter === 'all' || orderStageStatus === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [deliveryByOrderId, orders, query, statusFilter]);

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
          <SellerPageHeading page={page} onRefresh={reload} refreshing={loading || refreshing} />
          {displayedError ? (
            <div className={styles.errorBanner} role="alert">
              <span>{displayedError}</span>
              <button className={styles.outlineButton} type="button" onClick={reload}>
                Retry
              </button>
            </div>
          ) : null}
          <section className={styles.toolbarCard} aria-label="Product listing tools">
            <div className={styles.toolbarMainRow}>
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
              <Dropdown
                fullWidth
                aria-label="Filter by listing status"
                leadingIcon={<CheckCircle2 size={15} />}
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'published', label: 'Published' },
                  { value: 'draft', label: 'Draft' },
                  { value: 'inactive', label: 'Inactive' },
                  { value: 'unavailable', label: 'Unavailable' },
                ]}
                className="sm:w-[190px] sm:min-w-[180px]"
              />
            </div>
            <div className={styles.listingFilterRow}>
              <Dropdown
                fullWidth
                aria-label="Filter by stock availability"
                value={stockFilter}
                onChange={(value) => setStockFilter(value as 'all' | 'in_stock' | 'low_stock')}
                options={[
                  { value: 'all', label: 'All stock' },
                  { value: 'in_stock', label: 'In stock only' },
                  { value: 'low_stock', label: 'Low stock (≤ 100.0 kg)' },
                ]}
              />
              <label className={styles.priceFilterField}>
                <span className={styles.visuallyHidden}>Minimum price per kg</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={minPrice}
                  onChange={(event) => setMinPrice(event.target.value)}
                  placeholder="Min LKR / kg"
                />
              </label>
              <label className={styles.priceFilterField}>
                <span className={styles.visuallyHidden}>Maximum price per kg</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={maxPrice}
                  onChange={(event) => setMaxPrice(event.target.value)}
                  placeholder="Max LKR / kg"
                />
              </label>
              {hasListingFilters ? (
                <button
                  type="button"
                  className={styles.outlineButton}
                  onClick={() => {
                    setQuery('');
                    setStatusFilter('all');
                    setStockFilter('all');
                    setMinPrice('');
                    setMaxPrice('');
                  }}
                >
                  Clear filters
                </button>
              ) : null}
            </div>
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
              <div className={styles.productGrid}>
                {filteredListings.map((listing) => {
                  const isPublished = listing.status.toLowerCase() === 'published';
                  const pickupDisplay = formatListingLocation(listing);
                  const saleType = normalizeSaleType(listing.saleType);
                  const isLowStock =
                    listing.availableQuantityKg > 0 && listing.availableQuantityKg <= 100;
                  const isSoldOut = listing.availableQuantityKg <= 0;
                  return (
                    <article
                      className={`${styles.productCard} ${styles.productCardClickable}`}
                      key={listing.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`View details for ${listing.product}`}
                      onClick={() => setModal({ kind: 'product-view', listingId: listing.id })}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setModal({ kind: 'product-view', listingId: listing.id });
                        }
                      }}
                    >
                      <div className={styles.listingCardBody}>
                        <div className={styles.listingCardTop}>
                          <ProductThumbnail imageUrl={listing.imageUrl} />
                          <div className={styles.listingCardHeading}>
                            <div className={styles.badgesRow}>
                              <Badge variant="default">{listing.category || 'Produce'}</Badge>
                              {isSoldOut ? (
                                <Badge variant="danger">Sold out</Badge>
                              ) : isLowStock ? (
                                <Badge variant="warning">Low stock</Badge>
                              ) : null}
                              <Badge variant={saleType === 'bid' ? 'warning' : 'success'}>
                                {saleType === 'bid' ? 'Bidding' : 'Direct Buy'}
                              </Badge>
                              <StatusBadge status={listing.status} />
                            </div>
                            <h3>
                              {listing.product}
                              {listing.variety ? ` · ${listing.variety}` : ''}
                            </h3>
                            {pickupDisplay ? (
                              <p className={styles.listingLocationLine}>
                                <MapPin aria-hidden="true" />
                                <span>{pickupDisplay}</span>
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className={styles.listingMetaGrid}>
                          <span>
                            <Package aria-hidden="true" />
                            {formatQuantityValue(listing.availableQuantityKg)} /{' '}
                            {formatQuantityKg(listing.quantityKg)} available
                          </span>
                          {listing.quality ? <span>Grade {listing.quality}</span> : null}
                          {listing.minimumOrderKg ? (
                            <span>Min {formatQuantityKg(listing.minimumOrderKg)}</span>
                          ) : null}
                          {listing.pendingBidCount > 0 ? (
                            <span>
                              <Gavel aria-hidden="true" /> {listing.pendingBidCount} pending bids
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className={styles.listingCardFooter}>
                        <div className={styles.listingPriceRow}>
                          <strong className={styles.listingPrice}>
                            {formatMoney(listing.pricePerKg)}
                            <small> / kg</small>
                          </strong>
                          <span className={styles.listingDate}>
                            Listed {formatDate(listing.listedAt)}
                          </span>
                        </div>
                        <div className={styles.listingCardActions}>
                          <button
                            type="button"
                            className={`${isPublished ? styles.outlineButton : styles.primaryButton} ${styles.smallButton}`}
                            disabled={busy}
                            onClick={(event) => {
                              event.stopPropagation();
                              void quickToggleListingStatus(
                                listing,
                                isPublished ? 'inactive' : 'published',
                              );
                            }}
                          >
                            <Globe aria-hidden="true" />
                            {isPublished ? 'Unpublish' : 'Publish'}
                          </button>
                          <div className={styles.listingIconActions}>
                            <button
                              type="button"
                              className={`${styles.roundAction} ${styles.deleteAction}`}
                              aria-label={`Delete ${listing.product}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setModal({ kind: 'product-delete', listingId: listing.id });
                              }}
                            >
                              <Trash2 aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <Package aria-hidden="true" />
                <h3>{hasListingFilters ? 'No matching products' : 'No products listed yet.'}</h3>
                <p>
                  {hasListingFilters
                    ? 'Try clearing your search or filters.'
                    : 'Create your first listing and publish it so buyers can discover it in the shared Marketplace.'}
                </p>
                {hasListingFilters ? (
                  <button
                    className={styles.textButton}
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setStatusFilter('all');
                      setStockFilter('all');
                      setMinPrice('');
                      setMaxPrice('');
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
              <Dropdown
                fullWidth
                aria-label="Date range"
                leadingIcon={<CalendarDays size={15} />}
                value={dateFilter}
                onChange={(value) => setDateFilter(value as DateFilter)}
                options={[
                  { value: 'all', label: 'All dates' },
                  { value: '7', label: 'Last 7 days' },
                  { value: '30', label: 'Last 30 days' },
                  { value: '90', label: 'Last 90 days' },
                ]}
                className="sm:w-[170px] sm:min-w-[160px]"
              />
              <Dropdown
                fullWidth
                aria-label="Bid status"
                leadingIcon={<CheckCircle2 size={15} />}
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'accepted', label: 'Accepted' },
                  { value: 'declined', label: 'Declined' },
                  { value: 'withdrawn', label: 'Withdrawn' },
                ]}
                className="sm:w-[170px] sm:min-w-[160px]"
              />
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
                            {formatQuantityKg(bid.quantityKg)} {bid.product}
                          </small>
                        </td>
                        <td>{formatQuantityKg(bid.quantityKg)}</td>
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
      if (selectedOrder) {
        const paymentStatus = resolveOrderPaymentStatus(selectedOrder, selectedOrderTx);
        const orderTransition = resolveSellerOrderTransition(selectedOrder, selectedOrderDelivery);
        const selectedOrderStageStatus = resolveOrderStageStatus({
          orderStatus: selectedOrder.status,
          transportStatus: selectedOrderDelivery?.status ?? selectedOrder.deliveryStatus,
          isDirectOrder: !selectedOrder.bidId,
          hasReview: Boolean(selectedOrder.review),
        });
        const pickupLocation =
          selectedOrderDelivery?.pickupAddress ||
          selectedOrder.pickupAddress ||
          selectedOrder.pickupNearestTown ||
          selectedOrder.location ||
          'Seller location';
        const destination =
          selectedOrderDelivery?.dropAddress ||
          selectedOrder.deliveryAddress ||
          selectedOrder.deliveryNearestTown ||
          'Buyer delivery address pending';

        return (
          <>
            <div className={styles.orderDetailHeader}>
              <button
                className={styles.outlineButton}
                type="button"
                onClick={() => setSelectedOrderId(null)}
              >
                <ArrowLeft aria-hidden="true" />
                Back to My Orders
              </button>
              <Button
                variant="outline"
                size="sm"
                onClick={reload}
                disabled={loading || refreshing}
                aria-label="Refresh workspace"
              >
                <RefreshCw
                  className={loading || refreshing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
                  aria-hidden="true"
                />
                Refresh
              </Button>
            </div>

            {displayedError ? (
              <div className={styles.errorBanner} role="alert">
                <span>{displayedError}</span>
                <button className={styles.outlineButton} type="button" onClick={reload}>
                  Retry
                </button>
              </div>
            ) : null}

            <section
              className={`${styles.tableCard} ${styles.orderDetailCard}`}
              aria-labelledby="seller-order-detail-title"
            >
              <div className={styles.orderDetailHeading}>
                <div>
                  <p className={styles.eyebrow}>
                    <span aria-hidden="true" /> Seller workspace · My Orders
                  </p>
                  <h1 id="seller-order-detail-title">Order {selectedOrder.reference}</h1>
                </div>
              </div>

              <div className={styles.detailHero}>
                <div className={styles.detailHeroMain}>
                  <div className={styles.detailHeroThumb}>
                    <ProductThumbnail />
                  </div>
                  <div className={styles.detailHeroMeta}>
                    <div className={styles.badgesRow}>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#687368]">
                        Order: <StatusBadge status={selectedOrderStageStatus} />
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#687368]">
                        Payment: <StatusBadge status={paymentStatus} />
                      </span>
                    </div>
                    <strong className="text-base font-semibold text-[#144528]">
                      {selectedOrder.product} · {formatQuantityKg(selectedOrder.quantityKg)}
                    </strong>
                    <p className={styles.listingLocationLine}>
                      <Clock3 aria-hidden="true" />
                      <span>Ordered {formatDateTime(selectedOrder.createdAt)}</span>
                    </p>
                  </div>
                </div>
                <div className={styles.detailHeroPrice}>
                  <span className={styles.detailHeroPriceLabel}>Order total</span>
                  <strong className={styles.detailHeroPriceValue}>
                    {formatMoney(selectedOrder.total)}
                  </strong>
                  <small className="text-[11px] text-[#687368]">
                    {formatMoney(selectedOrder.pricePerKg)} / kg
                  </small>
                </div>
              </div>

              <OrderTimeline
                orientation="horizontal"
                orderStatus={normalizeDisplayOrderStatus(selectedOrder.status)}
                transportStatus={selectedOrderDelivery?.status}
                createdAt={selectedOrder.createdAt}
                history={selectedOrder.statusHistory}
                isDirectOrder={!selectedOrder.bidId}
                review={
                  selectedOrder.review
                    ? { ...selectedOrder.review, reviewerName: selectedOrder.buyerName }
                    : undefined
                }
                nextStageKey={mapSellerStatusToTimelineStageKey(orderTransition.nextStatus)}
                onAdvanceStage={
                  orderTransition.nextStatus
                    ? () => openOrderStatusModal(selectedOrder.id)
                    : undefined
                }
                headerAction={
                  <div className="flex flex-wrap items-center gap-2">
                    {orderTransition.canUndoReadyForPickup ? (
                      <button
                        className={`${styles.outlineButton} ${styles.smallButton}`}
                        type="button"
                        disabled={busy}
                        onClick={() => openOrderStatusModal(selectedOrder.id, 'undo-ready')}
                      >
                        <RotateCcw aria-hidden="true" />
                        Undo Ready for Pickup
                      </button>
                    ) : null}
                    <button
                      className={`${styles.primaryButton} ${styles.smallButton}`}
                      type="button"
                      disabled={busy || !orderTransition.nextStatus}
                      title={orderTransition.lockReason}
                      onClick={() => openOrderStatusModal(selectedOrder.id, 'advance')}
                    >
                      <Pencil aria-hidden="true" />
                      Update Order Status
                    </button>
                  </div>
                }
              />

              <div className={styles.detailBoxesGrid}>
                <section className={styles.detailBox}>
                  <h3 className={styles.detailBoxTitle}>Order &amp; Buyer</h3>
                  <dl className={styles.detailBoxList}>
                    <div className={styles.detailRow}>
                      <dt>Order ID</dt>
                      <dd>{selectedOrder.reference}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Product</dt>
                      <dd>{selectedOrder.product}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Buyer</dt>
                      <dd>{selectedOrder.buyerName}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Contact</dt>
                      <dd>{selectedOrder.buyerContact || 'Not listed'}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Quantity</dt>
                      <dd>{formatQuantityKg(selectedOrder.quantityKg)}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Unit price</dt>
                      <dd>{formatMoney(selectedOrder.pricePerKg)} / kg</dd>
                    </div>
                  </dl>
                </section>

                <section className={styles.detailBox}>
                  <h3 className={styles.detailBoxTitle}>Dispatch &amp; Transport</h3>
                  <dl className={styles.detailBoxList}>
                    <div className={styles.detailRow}>
                      <dt>Order status</dt>
                      <dd>
                        <StatusBadge status={selectedOrderStageStatus} />
                      </dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Transport status</dt>
                      <dd>
                        <StatusBadge status={selectedOrderDelivery?.status ?? 'Not Requested'} />
                      </dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Pickup</dt>
                      <dd>{pickupLocation}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Destination</dt>
                      <dd>{destination}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Vehicle</dt>
                      <dd>{selectedOrderDelivery?.vehicleType || 'Not requested yet'}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Pickup schedule</dt>
                      <dd>
                        {selectedOrderDelivery?.pickupTime
                          ? formatDateTime(selectedOrderDelivery.pickupTime)
                          : 'Not scheduled yet'}
                      </dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Cargo weight</dt>
                      <dd>
                        {formatQuantityKg(
                          selectedOrderDelivery?.cargoQuantityKg ?? selectedOrder.quantityKg,
                        )}
                      </dd>
                    </div>
                  </dl>
                </section>

                <section className={styles.detailBox}>
                  <h3 className={styles.detailBoxTitle}>Payment Summary</h3>
                  <dl className={styles.detailBoxList}>
                    <div className={styles.detailRow}>
                      <dt>Order total</dt>
                      <dd>{formatMoney(selectedOrder.total)}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Payment status</dt>
                      <dd>
                        <StatusBadge status={paymentStatus} />
                      </dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Reference</dt>
                      <dd>{selectedOrderTx?.reference || 'Not recorded yet'}</dd>
                    </div>
                    {selectedOrderTx?.escrowStatus ? (
                      <div className={styles.detailRow}>
                        <dt>Escrow</dt>
                        <dd>{formatStatusLabel(selectedOrderTx.escrowStatus)}</dd>
                      </div>
                    ) : null}
                  </dl>
                </section>
              </div>

              {selectedOrder.review ? (
                <section className={styles.detailDescriptionBox}>
                  <h3 className={styles.detailBoxTitle}>Customer Review</h3>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#283a2c]">
                    <strong className="font-semibold text-[#144528]">
                      {selectedOrder.buyerName} · ★ {selectedOrder.review.rating}/5
                    </strong>
                    <span className="text-[#687368]">
                      {formatDateTime(selectedOrder.review.createdAt)}
                    </span>
                  </div>
                  <p className={styles.detailDescriptionText} style={{ marginTop: 6 }}>
                    {selectedOrder.review.comment || 'Customer submitted a verified rating.'}
                  </p>
                </section>
              ) : null}

              {selectedOrder.notes ? (
                <section className={styles.detailDescriptionBox}>
                  <h3 className={styles.detailBoxTitle}>Buyer Notes</h3>
                  <p className={styles.detailDescriptionText}>{selectedOrder.notes}</p>
                </section>
              ) : null}

              {selectedOrderDelivery?.tracking?.length ? (
                <section className={styles.detailDescriptionBox}>
                  <h3 className={styles.detailBoxTitle}>Recent Tracking Updates</h3>
                  <div className={styles.trackingFeed}>
                    {selectedOrderDelivery.tracking.slice(0, 3).map((ev, idx) => (
                      <div className={styles.trackingRow} key={`${ev.recordedAt}-${idx}`}>
                        <span>{ev.statusNote}</span>
                        <small>{formatDateTime(ev.recordedAt)}</small>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <div className={styles.orderDetailActions}>
                <button
                  className={styles.outlineButton}
                  type="button"
                  onClick={() => setSelectedOrderId(null)}
                >
                  <ArrowLeft aria-hidden="true" />
                  Back to My Orders
                </button>
                <div className={styles.orderDetailPrimaryActions}>
                  {selectedOrderDelivery ? (
                    <button
                      className={styles.outlineButton}
                      type="button"
                      onClick={() => setModal({ kind: 'shipment-view', orderId: selectedOrder.id })}
                    >
                      <Truck aria-hidden="true" /> Manage Shipment
                    </button>
                  ) : null}
                  {orderTransition.lockReason ? (
                    <span className="text-xs text-[#687368]">{orderTransition.lockReason}</span>
                  ) : null}
                </div>
              </div>
            </section>
          </>
        );
      }

      const hasOrderFilters = query.trim() !== '' || statusFilter !== 'all';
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
          ) : orders.length > 0 ? (
            <section className={styles.tableCard} id="seller-dispatch">
              <div className={styles.sectionTitle}>
                <div>
                  <span className={styles.sectionIcon}>
                    <PackageCheck aria-hidden="true" />
                  </span>
                  <div>
                    <p className={styles.overline}>Orders</p>
                    <h2>Received Orders</h2>
                    <p className={styles.sectionDescription}>
                      Click any order row to inspect full details, payment status, and dispatch
                      progress.
                    </p>
                  </div>
                </div>
                <span className={styles.countPill}>
                  {hasOrderFilters
                    ? `${filteredOrders.length} of ${orders.length} orders`
                    : `${orders.length} ${orders.length === 1 ? 'order' : 'orders'}`}
                </span>
              </div>

              <div className={styles.filterBar}>
                <label className={`${styles.searchField} ${styles.filterSearch}`}>
                  <Search aria-hidden="true" />
                  <span className={styles.visuallyHidden}>
                    Search orders by ID, product or buyer
                  </span>
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search by order ID, product or buyer..."
                  />
                  {query ? (
                    <button
                      type="button"
                      aria-label="Clear order search"
                      onClick={() => setQuery('')}
                    >
                      <X aria-hidden="true" />
                    </button>
                  ) : null}
                </label>
                <Dropdown
                  fullWidth
                  aria-label="Filter by order status"
                  leadingIcon={<CheckCircle2 size={15} />}
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={ORDER_STATUS_FILTER_OPTIONS}
                  className="sm:w-[190px] sm:min-w-[175px]"
                />
                {hasOrderFilters ? (
                  <button
                    className={`${styles.outlineButton} ${styles.smallButton}`}
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setStatusFilter('all');
                    }}
                  >
                    Clear filters
                  </button>
                ) : null}
              </div>

              <div className={styles.tableScroll}>
                <table className={`${styles.dataTable} ${styles.ordersTable}`}>
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Product</th>
                      <th>Buyer</th>
                      <th>Order Date</th>
                      <th className={styles.numericCol}>Quantity (kg)</th>
                      <th className={styles.numericCol}>Total Amount (LKR)</th>
                      <th>Payment Status</th>
                      <th>Order Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map((order) => {
                      const orderTx = transactionByOrderId.get(order.id);
                      const paymentStatus = resolveOrderPaymentStatus(order, orderTx);
                      const orderStageStatus = resolveOrderStageStatus({
                        orderStatus: order.status,
                        transportStatus:
                          deliveryByOrderId.get(order.id)?.status ?? order.deliveryStatus,
                        isDirectOrder: !order.bidId,
                        hasReview: Boolean(order.review),
                      });
                      const locationHint = order.pickupNearestTown || order.location;
                      return (
                        <tr
                          key={order.id}
                          className={styles.clickableOrderRow}
                          tabIndex={0}
                          aria-label={`View details for order ${order.reference}`}
                          onClick={(event) => {
                            if (isInteractiveRowChild(event.target, event.currentTarget)) return;
                            setSelectedOrderId(order.id);
                          }}
                          onKeyDown={(event) => {
                            if (isInteractiveRowChild(event.target, event.currentTarget)) return;
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              setSelectedOrderId(order.id);
                            }
                          }}
                        >
                          <td>
                            <strong className={styles.orderRef}>{order.reference}</strong>
                          </td>
                          <td>
                            <strong>{order.product}</strong>
                            {locationHint ? <small>{locationHint}</small> : null}
                          </td>
                          <td>
                            <strong>{order.buyerName}</strong>
                            {order.buyerContact ? <small>{order.buyerContact}</small> : null}
                          </td>
                          <td className={styles.nowrapCell}>{formatDate(order.createdAt)}</td>
                          <td className={styles.numericCell}>
                            {formatQuantityKg(order.quantityKg)}
                          </td>
                          <td className={styles.numericCell}>
                            <strong>{formatMoney(order.total)}</strong>
                          </td>
                          <td>
                            <StatusBadge status={paymentStatus} />
                          </td>
                          <td>
                            <StatusBadge status={orderStageStatus} />
                          </td>
                        </tr>
                      );
                    })}
                    {!filteredOrders.length ? (
                      <tr>
                        <td className={styles.tableEmpty} colSpan={8}>
                          No orders match these filters.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </section>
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
            <Dropdown
              fullWidth
              aria-label="Transaction date range"
              leadingIcon={<CalendarDays size={15} />}
              value={dateFilter}
              onChange={(value) => setDateFilter(value as DateFilter)}
              options={[
                { value: 'all', label: 'All dates' },
                { value: '7', label: 'Last 7 days' },
                { value: '30', label: 'Last 30 days' },
                { value: '90', label: 'Last 90 days' },
              ]}
              className="sm:w-[170px] sm:min-w-[160px]"
            />
            <Dropdown
              fullWidth
              aria-label="Payment status"
              leadingIcon={<CheckCircle2 size={15} />}
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'pending', label: 'Pending' },
                { value: 'held', label: 'Held' },
                { value: 'released', label: 'Released' },
                { value: 'completed', label: 'Completed' },
                { value: 'paid', label: 'Paid' },
              ]}
              className="sm:w-[170px] sm:min-w-[160px]"
            />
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
                                {transaction.quantityKg
                                  ? `${formatQuantityKg(transaction.quantityKg)} `
                                  : ''}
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
      const closeProductForm = () => {
        if (modal.returnToView && modal.listingId) {
          setModal({ kind: 'product-view', listingId: modal.listingId });
        } else {
          setModal(null);
        }
      };
      return (
        <Modal
          title={modal.listingId ? 'Edit product listing' : 'Create product listing'}
          onClose={closeProductForm}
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
                <Dropdown
                  fullWidth
                  searchable
                  searchPlaceholder="Search categories…"
                  aria-label="Category"
                  value={productForm.category}
                  onChange={(value) => updateProductForm('category', value)}
                  options={MARKETPLACE_CATEGORIES.map((category) => ({
                    value: category,
                    label: category,
                  }))}
                />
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
                <Dropdown
                  fullWidth
                  aria-label="Listing status"
                  value={productForm.status}
                  onChange={(value) => updateProductForm('status', value as ListingStatus)}
                  options={[
                    { value: 'published', label: 'Published (visible in Marketplace)' },
                    { value: 'draft', label: 'Draft (private)' },
                    { value: 'inactive', label: 'Inactive (hidden)' },
                    { value: 'unavailable', label: 'Unavailable' },
                  ]}
                />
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
                <Dropdown
                  fullWidth
                  aria-label="Produce image"
                  value={productForm.imageUrl}
                  onChange={(value) => updateProductForm('imageUrl', value)}
                  options={PRODUCE_IMAGE_PRESETS.map((preset) => ({
                    value: preset.url,
                    label: preset.label,
                  }))}
                />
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
              <button className={styles.outlineButton} type="button" onClick={closeProductForm}>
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
      const saleType = normalizeSaleType(modalListing.saleType);
      const locationLabel = formatListingLocation(modalListing);
      const priceLabel = saleType === 'bid' ? 'Starting price' : 'Price per kg';
      return (
        <Modal
          title={
            modalListing.variety
              ? `${modalListing.product} · ${modalListing.variety}`
              : modalListing.product
          }
          onClose={() => setModal(null)}
          wide
          dialogClassName={styles.modalDetail}
        >
          <div className={styles.productDetailCompact}>
            <div className={styles.productDetailBody}>
              <div className={styles.detailHero}>
                <div className={styles.detailHeroMain}>
                  <div className={styles.detailHeroThumb}>
                    <ProductThumbnail imageUrl={modalListing.imageUrl} />
                  </div>
                  <div className={styles.detailHeroMeta}>
                    <div className={styles.badgesRow}>
                      <Badge variant="default">{modalListing.category || 'Produce'}</Badge>
                      <Badge variant={saleType === 'bid' ? 'warning' : 'success'}>
                        {formatSaleTypeLabel(modalListing.saleType)}
                      </Badge>
                      <StatusBadge status={modalListing.status} />
                    </div>
                    {locationLabel ? (
                      <p className={styles.listingLocationLine}>
                        <MapPin aria-hidden="true" />
                        <span>{locationLabel}</span>
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className={styles.detailHeroPrice}>
                  <span className={styles.detailHeroPriceLabel}>{priceLabel}</span>
                  <strong className={styles.detailHeroPriceValue}>
                    {formatMoney(modalListing.pricePerKg)}
                    <small> / kg</small>
                  </strong>
                </div>
              </div>

              <div className={styles.detailBoxesGrid}>
                <section className={styles.detailBox}>
                  <h3 className={styles.detailBoxTitle}>Inventory &amp; Quality</h3>
                  <dl className={styles.detailBoxList}>
                    <div className={styles.detailRow}>
                      <dt>Available / Total</dt>
                      <dd>
                        {formatQuantityValue(modalListing.availableQuantityKg)} /{' '}
                        {formatQuantityKg(modalListing.quantityKg)}
                      </dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Minimum order</dt>
                      <dd>
                        {modalListing.minimumOrderKg
                          ? formatQuantityKg(modalListing.minimumOrderKg)
                          : 'None'}
                      </dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Quality grade</dt>
                      <dd>{modalListing.quality || 'Standard'}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Category</dt>
                      <dd>{modalListing.category || 'Produce'}</dd>
                    </div>
                  </dl>
                </section>

                <section className={styles.detailBox}>
                  <h3 className={styles.detailBoxTitle}>Schedule &amp; Pickup</h3>
                  <dl className={styles.detailBoxList}>
                    <div className={styles.detailRow}>
                      <dt>Farm / pickup</dt>
                      <dd>{locationLabel || '—'}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Harvest date</dt>
                      <dd>{formatDate(modalListing.harvestDate)}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Listed date</dt>
                      <dd>{formatDate(modalListing.listedAt)}</dd>
                    </div>
                    {modalListing.expiresAt ? (
                      <div className={styles.detailRow}>
                        <dt>Expiry date</dt>
                        <dd>{formatDate(modalListing.expiresAt)}</dd>
                      </div>
                    ) : null}
                    {typeof modalListing.pickupLat === 'number' &&
                    typeof modalListing.pickupLng === 'number' ? (
                      <div className={styles.detailRow}>
                        <dt>Coordinates</dt>
                        <dd>
                          {modalListing.pickupLat.toFixed(6)}, {modalListing.pickupLng.toFixed(6)}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </section>

                <section className={styles.detailBox}>
                  <h3 className={styles.detailBoxTitle}>Pricing &amp; Activity</h3>
                  <dl className={styles.detailBoxList}>
                    <div className={styles.detailRow}>
                      <dt>{priceLabel}</dt>
                      <dd>{formatMoney(modalListing.pricePerKg)}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Sale type</dt>
                      <dd>{formatSaleTypeLabel(modalListing.saleType)}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Pending bids</dt>
                      <dd>{modalListing.pendingBidCount}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Active orders</dt>
                      <dd>{modalListing.orderCount}</dd>
                    </div>
                  </dl>
                </section>
              </div>

              {modalListing.description ? (
                <section className={styles.detailDescriptionBox}>
                  <h3 className={styles.detailBoxTitle}>Description</h3>
                  <p className={styles.detailDescriptionText}>{modalListing.description}</p>
                </section>
              ) : null}
            </div>

            <div className={styles.detailModalActions}>
              <button className={styles.outlineButton} type="button" onClick={() => setModal(null)}>
                Close
              </button>
              <button
                className={styles.primaryButton}
                type="button"
                onClick={() => openProductForm(modalListing, { returnToView: true })}
              >
                <Pencil aria-hidden="true" />
                Edit Listing
              </button>
            </div>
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
              kg for {formatQuantityKg(modalBid.quantityKg)} of {modalBid.product} (Total:{' '}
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

    if (modal.kind === 'order-status-update' && modalOrder) {
      const transition = resolveSellerOrderTransition(modalOrder, modalOrderDelivery);
      const isUndo = modal.mode === 'undo-ready';
      const targetStatus = isUndo ? 'processing' : transition.nextStatus;
      const canSubmit = isUndo ? transition.canUndoReadyForPickup : Boolean(transition.nextStatus);
      return (
        <Modal
          title={isUndo ? 'Undo Ready for Pickup' : 'Update Order Status'}
          onClose={closeOrderStatusModal}
        >
          <form
            className={styles.productForm}
            onSubmit={(event) => {
              event.preventDefault();
              if (!canSubmit || !targetStatus) return;
              void updateOrderStatus(modalOrder, targetStatus, orderStatusNote, isUndo);
            }}
          >
            <p className={styles.dialogNote} style={{ marginTop: 0 }}>
              Order <strong>{modalOrder.reference}</strong> · {modalOrder.product} (
              {formatQuantityKg(modalOrder.quantityKg)})
            </p>

            {canSubmit && targetStatus ? (
              <>
                <div className={styles.statusTransitionCard}>
                  <div className={styles.statusTransitionStep}>
                    <span>Current Status</span>
                    <StatusBadge
                      status={resolveOrderStageStatus({
                        orderStatus: modalOrder.status,
                        transportStatus: modalOrderDelivery?.status ?? modalOrder.deliveryStatus,
                        isDirectOrder: !modalOrder.bidId,
                        hasReview: Boolean(modalOrder.review),
                      })}
                    />
                  </div>
                  <ArrowRight className={styles.statusTransitionArrow} aria-hidden="true" />
                  <div className={styles.statusTransitionStep}>
                    <span>{isUndo ? 'Revert To Status' : 'Next Permitted Status'}</span>
                    <StatusBadge status={targetStatus} />
                  </div>
                </div>
                {isUndo ? (
                  <p className={styles.dialogNote} style={{ marginTop: 0 }}>
                    Moves this order back to Processing before a driver accepts pickup. Only Ready
                    for Pickup can be undone.
                  </p>
                ) : transition.description ? (
                  <p className={styles.dialogNote} style={{ marginTop: 0 }}>
                    {transition.description}
                  </p>
                ) : null}
                <label className={styles.statusNoteField}>
                  {isUndo ? 'Reason for undoing (optional)' : 'Status note (optional)'}
                  <textarea
                    rows={3}
                    maxLength={300}
                    value={orderStatusNote}
                    onChange={(event) => setOrderStatusNote(event.target.value)}
                    placeholder={
                      isUndo
                        ? 'Explain why this order is returning to Processing...'
                        : 'Add packing, dispatch, or handover details for the timeline...'
                    }
                  />
                  <small>{orderStatusNote.length} / 300 characters</small>
                </label>
              </>
            ) : (
              <div className={styles.formError} role="alert">
                {isUndo
                  ? 'Undo is no longer available because a driver has accepted pickup or the order has moved past Ready for Pickup.'
                  : transition.lockReason || 'This order status cannot be updated right now.'}
              </div>
            )}

            {statusUpdateError ? (
              <div className={styles.formError} role="alert">
                {statusUpdateError}
              </div>
            ) : null}

            <div className={styles.modalActions}>
              <button
                className={styles.outlineButton}
                type="button"
                disabled={busy}
                onClick={closeOrderStatusModal}
              >
                Cancel
              </button>
              <button className={styles.primaryButton} type="submit" disabled={busy || !canSubmit}>
                {isUndo ? <RotateCcw aria-hidden="true" /> : <Check aria-hidden="true" />}
                {busy
                  ? isUndo
                    ? 'Undoing…'
                    : 'Updating…'
                  : isUndo
                    ? 'Confirm Undo'
                    : 'Confirm Status Update'}
              </button>
            </div>
          </form>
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
              <Dropdown
                fullWidth
                aria-label="Vehicle type"
                value={transportForm.vehicleType}
                onChange={(value) =>
                  setTransportForm((current) => ({ ...current, vehicleType: value }))
                }
                options={[
                  { value: 'Refrigerated Van', label: 'Refrigerated Van' },
                  { value: 'Pickup Truck', label: 'Pickup Truck' },
                  { value: 'Lorry', label: 'Lorry' },
                  { value: 'Container Truck', label: 'Container Truck' },
                ]}
              />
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
                  {modalTransaction.quantityKg
                    ? `${formatQuantityKg(modalTransaction.quantityKg)} `
                    : ''}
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
                {modalTransaction.quantityKg
                  ? `${formatQuantityKg(modalTransaction.quantityKg)} `
                  : ''}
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
