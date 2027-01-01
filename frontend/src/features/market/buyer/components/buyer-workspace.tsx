'use client';

import {
  AlertTriangle,
  ChartNoAxesCombined,
  Check,
  Handshake,
  Info,
  PackageCheck,
  Pencil,
  ReceiptText,
  RefreshCw,
  Search,
  ShoppingBag,
  Star,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Dropdown, RefreshButton } from '@/components/ui';
import {
  GoogleAddressPicker,
  type SharedLocationValue,
} from '@/components/maps/google-address-picker';
import { api, isAbortError } from '@/lib/api';
import { EnsureQueryProvider } from '@/lib/query-client';
import { errorMessage } from '@/features/dashboard/lib/format';
import { marketKeys } from '@/features/market/api/queries';
import { SharedMarketplace } from '@/features/market/shared/components/shared-marketplace';
import {
  OrderTimeline,
  resolveOrderStageStatus,
} from '@/features/market/shared/components/order-timeline';
import {
  formatDate,
  formatMoney,
  formatQuantityInput,
  formatQuantityKg,
  formatStatusLabel,
  roundQuantityKg,
  statusTone,
} from '@/features/market/shared/format';
import { buyerPages, type BuyerBid, type BuyerOrder, type BuyerPage } from '../types';
import styles from './buyer-workspace.module.css';

type PageResult<T> = { items: T[] };
type Facility = {
  id: string;
  name: string;
  region: string;
  address?: string;
  availableCapacityKg: number;
  ratePerKgDay?: number;
  conditions?: string;
};
type StorageBooking = {
  id: string;
  warehouseId: string;
  warehouseName: string;
  bayId?: string;
  quantityKg: number;
  allocatedQuantityKg: number;
  fromDate?: string;
  toDate?: string;
  status: string;
};
type Movement = {
  id: string;
  bookingId: string;
  type: string;
  quantityKg: number;
  recordedAt: string;
};
type Threshold = { crop: string; region?: string; quantityKg: number; effectiveFrom: string };
type PriceRecord = { crop: string; region?: string; pricePerKg: number; effectiveAt: string };
type Transaction = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  createdAt?: string;
  reference?: string;
  receiptNumber?: string;
};
type Delivery = {
  id: string;
  orderId: string;
  status: string;
  offeredFee?: number;
  requestedAt: string;
  estimatedArrival?: string;
  tracking?: { statusNote: string; recordedAt: string }[];
};
type BuyerDispute = {
  id: string;
  subjectRef: string;
  disputeType: string;
  description: string;
  status: string;
  raisedAt: string;
};

type ConfirmDialog =
  | { kind: 'withdraw-bid'; id: string; label: string }
  | { kind: 'cancel-order'; id: string; label: string }
  | { kind: 'cancel-booking'; id: string; label: string };

function Status({ value }: { value: string }) {
  const tone = statusTone(value);
  const cls =
    tone === 'positive'
      ? styles.badgePositive
      : tone === 'pending'
        ? styles.badgePending
        : tone === 'info'
          ? styles.badgeInfo
          : tone === 'danger'
            ? styles.badgeDanger
            : styles.badgeNeutral;
  return <span className={`${styles.badge} ${cls}`}>{formatStatusLabel(value)}</span>;
}

export function BuyerWorkspace(props: {
  page: BuyerPage;
  currentUserId?: string;
  onNavigatePage?: (page: BuyerPage) => void;
}) {
  return (
    <EnsureQueryProvider>
      <BuyerWorkspaceContent {...props} />
    </EnsureQueryProvider>
  );
}

function BuyerWorkspaceContent({
  page,
  currentUserId,
  onNavigatePage,
}: {
  page: BuyerPage;
  currentUserId?: string;
  onNavigatePage?: (page: BuyerPage) => void;
}) {
  const [marketplaceCount, setMarketplaceCount] = useState(0);
  const [error, setError] = useState('');
  const [facilityQuery, setFacilityQuery] = useState('');
  const [checkoutBidId, setCheckoutBidId] = useState('');
  const [storageWarehouse, setStorageWarehouse] = useState('');
  const [storageQuantity, setStorageQuantity] = useState('');
  const [storageFrom, setStorageFrom] = useState('');
  const [storageTo, setStorageTo] = useState('');
  const [disputeModalOrder, setDisputeModalOrder] = useState<BuyerOrder | null>(null);
  const [disputeType, setDisputeType] = useState('quality');
  const [disputeDescription, setDisputeDescription] = useState('');
  const [disputeFormError, setDisputeFormError] = useState('');
  const [reviewModalOrder, setReviewModalOrder] = useState<BuyerOrder | null>(null);
  const [viewReviewOrder, setViewReviewOrder] = useState<BuyerOrder | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewFormError, setReviewFormError] = useState('');
  const [reviewedOrderIds, setReviewedOrderIds] = useState<string[]>([]);
  const [editingBid, setEditingBid] = useState('');
  const [bidDraft, setBidDraft] = useState({ quantity: '', price: '' });
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialog | null>(null);
  const [transportModalOpen, setTransportModalOpen] = useState(false);
  const [transportOrderId, setTransportOrderId] = useState('');
  const [transportVehicleType, setTransportVehicleType] = useState('Small Lorry');
  const [transportPickupTime, setTransportPickupTime] = useState('');
  const [transportPickup, setTransportPickup] = useState<SharedLocationValue>({ address: '' });
  const [transportDrop, setTransportDrop] = useState<SharedLocationValue>({ address: '' });
  const [transportNotes, setTransportNotes] = useState('');
  const [transportFee, setTransportFee] = useState('');
  const [transportError, setTransportError] = useState('');
  const [transportSubmitting, setTransportSubmitting] = useState(false);
  const [toast, setToast] = useState('');

  const pageDetail = buyerPages.find((item) => item.id === page)!;
  const queryClient = useQueryClient();
  const pageQuery = useQuery({
    queryKey: ['market', 'buyer', page],
    enabled: page !== 'marketplace',
    queryFn: async ({ signal }) => {
      const result = {
        bids: [] as BuyerBid[],
        orders: [] as BuyerOrder[],
        facilities: [] as Facility[],
        bookings: [] as StorageBooking[],
        movements: [] as Movement[],
        thresholds: [] as Threshold[],
        priceHistory: [] as PriceRecord[],
        transactions: [] as Transaction[],
        deliveries: [] as Delivery[],
        disputes: [] as BuyerDispute[],
        partialErrors: [] as string[],
      };
      const options = { signal };
      if (page === 'bids') {
        const response = await api.get<PageResult<BuyerBid>>('/api/market/bids', options);
        result.bids = response.items ?? [];
      } else if (page === 'orders' || page === 'transport') {
        const [orderRes, deliveryRes, disputeRes] = await Promise.allSettled([
          api.get<PageResult<BuyerOrder>>('/api/market/orders', options),
          api.get<PageResult<Delivery>>('/api/logistics/deliveries', options),
          api.get<PageResult<BuyerDispute>>('/api/governance/disputes', options),
        ]);
        if (orderRes.status === 'fulfilled') result.orders = orderRes.value.items ?? [];
        else if (!isAbortError(orderRes.reason))
          result.partialErrors.push(`Orders: ${errorMessage(orderRes.reason)}`);
        if (deliveryRes.status === 'fulfilled') result.deliveries = deliveryRes.value.items ?? [];
        else if (!isAbortError(deliveryRes.reason))
          result.partialErrors.push(`Deliveries: ${errorMessage(deliveryRes.reason)}`);
        if (disputeRes.status === 'fulfilled') result.disputes = disputeRes.value.items ?? [];
        else if (!isAbortError(disputeRes.reason))
          result.partialErrors.push(`Disputes: ${errorMessage(disputeRes.reason)}`);
        if (
          [orderRes, deliveryRes, disputeRes].some(
            (entry) => entry.status === 'rejected' && isAbortError(entry.reason),
          )
        ) {
          throw new DOMException('The request was cancelled.', 'AbortError');
        }
      } else if (page === 'storage') {
        const response = await api.get<PageResult<Facility>>('/api/inventory/warehouses', options);
        result.facilities = response.items ?? [];
      } else if (page === 'forecast') {
        const [thresholdRes, priceRes] = await Promise.allSettled([
          api.get<PageResult<Threshold>>('/api/governance/demand-thresholds', options),
          api.get<PageResult<PriceRecord>>('/api/market/price-history', options),
        ]);
        if (thresholdRes.status === 'fulfilled') result.thresholds = thresholdRes.value.items ?? [];
        else if (!isAbortError(thresholdRes.reason))
          result.partialErrors.push(`Thresholds: ${errorMessage(thresholdRes.reason)}`);
        if (priceRes.status === 'fulfilled') result.priceHistory = priceRes.value.items ?? [];
        else if (!isAbortError(priceRes.reason))
          result.partialErrors.push(`Price history: ${errorMessage(priceRes.reason)}`);
        if (
          [thresholdRes, priceRes].some(
            (entry) => entry.status === 'rejected' && isAbortError(entry.reason),
          )
        ) {
          throw new DOMException('The request was cancelled.', 'AbortError');
        }
      } else if (page === 'stored-goods') {
        const [bookingRes, movementRes] = await Promise.allSettled([
          api.get<PageResult<StorageBooking>>('/api/inventory/bookings', options),
          api.get<PageResult<Movement>>('/api/inventory/stock-movements', options),
        ]);
        if (bookingRes.status === 'fulfilled') result.bookings = bookingRes.value.items ?? [];
        else if (!isAbortError(bookingRes.reason))
          result.partialErrors.push(`Bookings: ${errorMessage(bookingRes.reason)}`);
        if (movementRes.status === 'fulfilled') result.movements = movementRes.value.items ?? [];
        else if (!isAbortError(movementRes.reason))
          result.partialErrors.push(`Stock movements: ${errorMessage(movementRes.reason)}`);
        if (
          [bookingRes, movementRes].some(
            (entry) => entry.status === 'rejected' && isAbortError(entry.reason),
          )
        ) {
          throw new DOMException('The request was cancelled.', 'AbortError');
        }
      } else if (page === 'transactions') {
        const response = await api.get<PageResult<Transaction>>(
          '/api/payment/transactions',
          options,
        );
        result.transactions = response.items ?? [];
      }
      return result;
    },
  });
  const pageData = pageQuery.data;
  const bids = useMemo(() => pageData?.bids ?? [], [pageData]);
  const orders = useMemo(() => pageData?.orders ?? [], [pageData]);
  const facilities = useMemo(() => pageData?.facilities ?? [], [pageData]);
  const bookings = useMemo(() => pageData?.bookings ?? [], [pageData]);
  const movements = useMemo(() => pageData?.movements ?? [], [pageData]);
  const thresholds = useMemo(() => pageData?.thresholds ?? [], [pageData]);
  const priceHistory = useMemo(() => pageData?.priceHistory ?? [], [pageData]);
  const transactions = useMemo(() => pageData?.transactions ?? [], [pageData]);
  const deliveries = useMemo(() => pageData?.deliveries ?? [], [pageData]);
  const disputes = useMemo(() => pageData?.disputes ?? [], [pageData]);
  const loading = page !== 'marketplace' && pageQuery.isPending;
  const refreshing = pageQuery.isFetching && !loading;
  const pageError = pageQuery.error
    ? errorMessage(pageQuery.error)
    : (pageData?.partialErrors.join(' · ') ?? '');
  const displayedError = error || pageError;
  const busyMutation = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: marketKeys.all }),
  });
  const busy = busyMutation.isPending;
  const reload = () => {
    setError('');
    void queryClient.invalidateQueries({ queryKey: marketKeys.all });
    if (page !== 'marketplace') {
      void pageQuery.refetch();
    }
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeOrders = useMemo(
    () =>
      orders.filter(
        (order) =>
          !['cancelled', 'rejected', 'delivered', 'completed'].includes(order.status.toLowerCase()),
      ),
    [orders],
  );

  const matchingFacilities = useMemo(() => {
    const term = facilityQuery.trim().toLowerCase();
    return facilities.filter(
      (facility) =>
        !term ||
        `${facility.name} ${facility.region} ${facility.address || ''}`
          .toLowerCase()
          .includes(term),
    );
  }, [facilities, facilityQuery]);

  async function submit(action: () => Promise<unknown>, successMessage?: string) {
    setError('');
    try {
      await busyMutation.mutateAsync(action);
      if (successMessage) setToast(successMessage);
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }

  function updateBid(event: FormEvent<HTMLFormElement>, bidId: string) {
    event.preventDefault();
    void submit(
      () =>
        api
          .patch(`/api/market/bids/${bidId}`, {
            quantityKg: roundQuantityKg(Number(bidDraft.quantity)),
            pricePerKg: Number(bidDraft.price),
          })
          .then(() => setEditingBid('')),
      'Bid offer updated.',
    );
  }

  function startBidCheckout(bidId: string) {
    setError('');
    setCheckoutBidId(bidId);
    onNavigatePage?.('marketplace');
  }

  function createStorageBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(
      () =>
        api
          .post('/api/inventory/bookings', {
            warehouseId: storageWarehouse,
            quantityKg: roundQuantityKg(Number(storageQuantity)),
            fromDate: storageFrom,
            toDate: storageTo,
          })
          .then(() => {
            setStorageQuantity('');
            setStorageFrom('');
            setStorageTo('');
          }),
      'Storage booking request submitted.',
    );
  }

  function openDisputeModal(order: BuyerOrder) {
    setDisputeModalOrder(order);
    setDisputeType('quality');
    setDisputeDescription('');
    setDisputeFormError('');
  }

  function openReviewModal(order: BuyerOrder) {
    setReviewModalOrder(order);
    setReviewRating(5);
    setReviewTitle('');
    setReviewComment('');
    setReviewFormError('');
  }

  async function createDispute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disputeModalOrder) return;
    const trimmed = disputeDescription.trim();
    if (trimmed.length < 10) {
      setDisputeFormError('Please enter at least 10 characters describing the issue.');
      return;
    }
    setDisputeFormError('');
    try {
      await busyMutation.mutateAsync(() =>
        api.post('/api/governance/disputes', {
          orderId: disputeModalOrder.id,
          disputeType,
          description: trimmed,
        }),
      );
      setDisputeModalOrder(null);
      setDisputeDescription('');
      setToast('Dispute submitted for review.');
    } catch (problem) {
      setDisputeFormError(errorMessage(problem));
    }
  }

  async function createReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewModalOrder) return;
    if (reviewRating < 1 || reviewRating > 5) {
      setReviewFormError('Select a star rating between 1 and 5.');
      return;
    }
    const combinedComment = [reviewTitle.trim(), reviewComment.trim()].filter(Boolean).join(' — ');
    if (combinedComment.length > 2000) {
      setReviewFormError('Review feedback must be 2,000 characters or fewer.');
      return;
    }
    setReviewFormError('');
    try {
      await busyMutation.mutateAsync(() =>
        api.post(`/api/market/orders/${reviewModalOrder.id}/reviews`, {
          rating: reviewRating,
          comment: combinedComment,
        }),
      );
      setReviewedOrderIds((prev) =>
        prev.includes(reviewModalOrder.id) ? prev : [...prev, reviewModalOrder.id],
      );
      setReviewModalOrder(null);
      setReviewTitle('');
      setReviewComment('');
      setToast('Seller review recorded. Thank you for your feedback.');
    } catch (problem) {
      const msg = errorMessage(problem);
      setReviewFormError(msg);
      if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('conflict')) {
        setReviewedOrderIds((prev) =>
          prev.includes(reviewModalOrder.id) ? prev : [...prev, reviewModalOrder.id],
        );
      }
    }
  }

  function runConfirmedAction() {
    if (!confirmDialog) return;
    const current = confirmDialog;
    setConfirmDialog(null);
    if (current.kind === 'withdraw-bid') {
      void submit(() => api.post(`/api/market/bids/${current.id}/withdraw`, {}), 'Bid withdrawn.');
    } else if (current.kind === 'cancel-order') {
      void submit(
        () => api.post(`/api/market/orders/${current.id}/cancel`, {}),
        'Order request cancelled.',
      );
    } else if (current.kind === 'cancel-booking') {
      void submit(
        () => api.post(`/api/inventory/bookings/${current.id}/cancel`, {}),
        'Storage booking request cancelled.',
      );
    }
  }

  const headerMetric = useMemo(() => {
    switch (page) {
      case 'marketplace':
        return { value: marketplaceCount, label: 'live listings' };
      case 'bids':
        return { value: bids.length, label: 'your bids' };
      case 'orders':
        return { value: activeOrders.length, label: 'active orders' };
      case 'storage':
        return { value: facilities.length, label: 'verified facilities' };
      case 'forecast':
        return { value: thresholds.length + priceHistory.length, label: 'market records' };
      case 'stored-goods':
        return { value: bookings.length, label: 'storage bookings' };
      case 'transactions':
        return { value: transactions.length, label: 'transaction records' };
    }
  }, [
    page,
    marketplaceCount,
    bids.length,
    activeOrders.length,
    facilities.length,
    thresholds.length,
    priceHistory.length,
    bookings.length,
    transactions.length,
  ]);

  const renderBids = () => (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div className={styles.sectionTitle}>
          <span className={styles.sectionIcon}>
            <Handshake aria-hidden="true" />
          </span>
          <div>
            <p className={styles.overline}>Offers</p>
            <h2>Your bids</h2>
            <p className={styles.muted}>Track sent offers and convert accepted bids into orders.</p>
          </div>
        </div>
        <RefreshButton isRefreshing={pageQuery.isFetching} onClick={reload} />
      </div>
      {loading ? (
        <p role="status" className={styles.muted}>
          Loading bids…
        </p>
      ) : null}
      {!loading && bids.length === 0 ? (
        <Empty title="No bids yet" message="Bids you send from the marketplace will appear here." />
      ) : null}
      {bids.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Produce</th>
                <th>Quantity</th>
                <th>Your offer</th>
                <th>Total</th>
                <th>Status</th>
                <th>Sent</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {bids.map((bid) => (
                <tr key={bid.id}>
                  <td>
                    <strong>{bid.product}</strong>
                    <small>{bid.reference.slice(0, 8).toUpperCase()}</small>
                  </td>
                  <td>{formatQuantityKg(bid.quantityKg)}</td>
                  <td>{formatMoney(bid.pricePerKg)} / kg</td>
                  <td>
                    <strong>{formatMoney(bid.total)}</strong>
                  </td>
                  <td>
                    <Status value={bid.status} />
                  </td>
                  <td>{formatDate(bid.createdAt)}</td>
                  <td>
                    <div className={styles.rowActions}>
                      {bid.status.toLowerCase() === 'pending' ? (
                        <>
                          <button
                            className={styles.secondary}
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setEditingBid(bid.id);
                              setBidDraft({
                                quantity: formatQuantityInput(bid.quantityKg),
                                price: String(bid.pricePerKg),
                              });
                            }}
                          >
                            <Pencil aria-hidden="true" /> Edit
                          </button>
                          <button
                            className={styles.danger}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setConfirmDialog({
                                kind: 'withdraw-bid',
                                id: bid.id,
                                label: `${formatQuantityKg(bid.quantityKg)} ${bid.product}`,
                              })
                            }
                          >
                            <X aria-hidden="true" /> Withdraw
                          </button>
                        </>
                      ) : null}
                      {bid.status.toLowerCase() === 'accepted' ? (
                        <button
                          className={styles.primary}
                          type="button"
                          disabled={busy}
                          onClick={() => startBidCheckout(bid.id)}
                        >
                          <ShoppingBag aria-hidden="true" /> Create order
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {editingBid ? (
        <div
          className={styles.modalScrim}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEditingBid('');
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="buyer-edit-bid-title"
          >
            <div className={styles.modalHeader}>
              <h2 id="buyer-edit-bid-title">Edit Bid</h2>
            </div>
            <form onSubmit={(event) => updateBid(event, editingBid)}>
              <div className={styles.fieldGrid}>
                <label className={styles.field}>
                  <span>Quantity (kg)</span>
                  <input
                    aria-label="Edit bid quantity in kg"
                    type="number"
                    min="0.1"
                    step="0.1"
                    required
                    value={bidDraft.quantity}
                    onChange={(event) =>
                      setBidDraft((draft) => ({ ...draft, quantity: event.target.value }))
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>Offer price per kg (LKR)</span>
                  <input
                    aria-label="Edit bid price per kg"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={bidDraft.price}
                    onChange={(event) =>
                      setBidDraft((draft) => ({ ...draft, price: event.target.value }))
                    }
                  />
                </label>
              </div>
              <div className={styles.modalActions}>
                <button
                  className={styles.secondary}
                  type="button"
                  onClick={() => setEditingBid('')}
                >
                  Cancel
                </button>
                <button className={styles.primary} type="submit" disabled={busy}>
                  <Check aria-hidden="true" /> Save Changes
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
      <aside className={styles.notice}>
        <Info aria-hidden="true" />
        <p>
          Once a seller accepts your bid, click Create order to review the agreed price and quantity
          on Checkout and confirm your delivery address before placing the order.
        </p>
      </aside>
    </section>
  );

  const renderOrders = () => (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <div className={styles.sectionTitle}>
          <span className={styles.sectionIcon}>
            <Truck aria-hidden="true" />
          </span>
          <div>
            <p className={styles.overline}>Fulfilment</p>
            <h2>Orders &amp; delivery</h2>
            <p className={styles.muted}>
              Follow live order statuses, dispatch progress, and delivery updates from sellers.
            </p>
          </div>
        </div>
        <div className={styles.rowActions}>
          <span className={styles.countPill}>{activeOrders.length} active</span>
          <RefreshButton isRefreshing={pageQuery.isFetching} onClick={reload} />
        </div>
      </div>
      {loading ? (
        <p role="status" className={styles.muted}>
          Loading order history…
        </p>
      ) : null}
      {!loading && orders.length === 0 ? (
        <Empty
          title="No orders yet"
          message="Create an order request from a marketplace listing or accepted bid to track it here."
        />
      ) : null}
      {orders.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Order</th>
                <th>Produce</th>
                <th>Seller</th>
                <th>Quantity</th>
                <th>Total</th>
                <th>Status</th>
                <th>Delivery</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const delivery = deliveries.find((item) => item.orderId === order.id);
                return (
                  <tr key={order.id}>
                    <td>
                      <strong>AGR-{order.reference.slice(0, 8).toUpperCase()}</strong>
                      <small>{formatDate(order.createdAt)}</small>
                    </td>
                    <td>
                      <strong>{order.product}</strong>
                      {order.deliveryAddress ? <small>{order.deliveryAddress}</small> : null}
                    </td>
                    <td>{order.sellerName}</td>
                    <td>{formatQuantityKg(order.quantityKg)}</td>
                    <td>
                      <strong>{formatMoney(order.total)}</strong>
                    </td>
                    <td>
                      <Status
                        value={resolveOrderStageStatus({
                          orderStatus: order.status,
                          transportStatus: delivery?.status,
                          isDirectOrder: !order.bidId,
                          hasReview: Boolean(order.review || reviewedOrderIds.includes(order.id)),
                        })}
                      />
                    </td>
                    <td>
                      {delivery ? (
                        <div>
                          <Status value={delivery.status} />
                          {delivery.estimatedArrival ? (
                            <small>ETA {formatDate(delivery.estimatedArrival)}</small>
                          ) : null}
                        </div>
                      ) : (
                        <span className={styles.muted}>Not arranged</span>
                      )}
                    </td>
                    <td>
                      <div className={styles.rowActions}>
                        {order.status.toLowerCase() === 'awaiting_payment' ? (
                          <button
                            className={styles.danger}
                            disabled={busy}
                            type="button"
                            onClick={() =>
                              setConfirmDialog({
                                kind: 'cancel-order',
                                id: order.id,
                                label: `${formatQuantityKg(order.quantityKg)} ${order.product}`,
                              })
                            }
                          >
                            Cancel
                          </button>
                        ) : null}
                        {(() => {
                          const normalizedStatus = order.status.toLowerCase();
                          const existingDispute = disputes.find(
                            (d) =>
                              d.subjectRef === `order:${order.id}` ||
                              d.subjectRef.replace(/^order:/, '') === order.id,
                          );
                          const canDispute = !['cancelled', 'rejected'].includes(normalizedStatus);
                          const canReview = normalizedStatus === 'delivered';
                          const savedReview = order.review;
                          const alreadyReviewed = Boolean(
                            savedReview || reviewedOrderIds.includes(order.id),
                          );
                          return (
                            <>
                              {existingDispute ? (
                                <span className={`${styles.badge} ${styles.badgePending}`}>
                                  Dispute: {formatStatusLabel(existingDispute.status)}
                                </span>
                              ) : canDispute ? (
                                <button
                                  className={styles.secondary}
                                  disabled={busy}
                                  type="button"
                                  onClick={() => openDisputeModal(order)}
                                >
                                  <AlertTriangle aria-hidden="true" /> Raise Dispute
                                </button>
                              ) : null}
                              {canReview ? (
                                alreadyReviewed ? (
                                  savedReview ? (
                                    <button
                                      className={styles.secondary}
                                      type="button"
                                      onClick={() => setViewReviewOrder(order)}
                                    >
                                      <Star aria-hidden="true" /> View Review
                                    </button>
                                  ) : (
                                    <span className={`${styles.badge} ${styles.badgePositive}`}>
                                      Reviewed
                                    </span>
                                  )
                                ) : (
                                  <button
                                    className={styles.primary}
                                    disabled={busy}
                                    type="button"
                                    onClick={() => openReviewModal(order)}
                                  >
                                    <Star aria-hidden="true" /> Review Order
                                  </button>
                                )
                              ) : null}
                            </>
                          );
                        })()}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {deliveries.some((d) => (d.tracking?.length ?? 0) > 0) ? (
        <div className={styles.trackingList}>
          <h3 className={styles.subHeading}>Recent delivery tracking events</h3>
          {deliveries
            .flatMap((delivery) => delivery.tracking || [])
            .slice(0, 5)
            .map((item, idx) => (
              <div className={styles.trackingItem} key={`${item.recordedAt}-${idx}`}>
                <span>{item.statusNote}</span>
                <span className={styles.muted}>{formatDate(item.recordedAt)}</span>
              </div>
            ))}
        </div>
      ) : null}
      {disputes.length ? (
        <>
          <h3 className={styles.subHeading}>Your disputes</h3>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Issue</th>
                  <th>Details</th>
                  <th>Raised</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {disputes.map((dispute) => (
                  <tr key={dispute.id}>
                    <td>
                      {dispute.subjectRef
                        .replace(/^order:/, '')
                        .slice(0, 8)
                        .toUpperCase()}
                    </td>
                    <td>{formatStatusLabel(dispute.disputeType)}</td>
                    <td>{dispute.description}</td>
                    <td>{formatDate(dispute.raisedAt)}</td>
                    <td>
                      <Status value={dispute.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      {disputeModalOrder ? (
        <div
          className={styles.modalScrim}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) setDisputeModalOrder(null);
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="raise-dispute-title"
          >
            <div className={styles.modalHeader}>
              <div>
                <h2 id="raise-dispute-title">Raise Dispute</h2>
                <p className={styles.muted}>Report an issue with this order for review.</p>
              </div>
              <button
                type="button"
                aria-label="Close dispute dialog"
                className={styles.secondary}
                disabled={busy}
                onClick={() => setDisputeModalOrder(null)}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <div className="grid gap-1 rounded-lg border border-[#e6e2d8] bg-[#faf8f2] p-3 text-xs text-[#3b4a3f]">
              <span>
                <strong>Order ID:</strong> AGR-
                {disputeModalOrder.reference.slice(0, 8).toUpperCase()}
              </span>
              <span>
                <strong>Product:</strong> {disputeModalOrder.product}
              </span>
              <span>
                <strong>Seller:</strong> {disputeModalOrder.sellerName}
              </span>
            </div>
            <form onSubmit={(event) => void createDispute(event)}>
              <div className={styles.field}>
                <span>Dispute reason</span>
                <Dropdown
                  fullWidth
                  aria-label="Dispute reason"
                  value={disputeType}
                  onChange={setDisputeType}
                  options={[
                    { value: 'quality', label: 'Product quality issue' },
                    { value: 'quantity', label: 'Incorrect quantity' },
                    { value: 'delivery', label: 'Delivery issue' },
                    { value: 'payment', label: 'Payment issue' },
                    { value: 'other', label: 'Other' },
                  ]}
                />
              </div>
              <label className={styles.field} style={{ marginTop: 12 }}>
                <span>Description / Additional details</span>
                <textarea
                  aria-label="Description"
                  required
                  minLength={10}
                  maxLength={2000}
                  placeholder="Describe the issue clearly for review (at least 10 characters)…"
                  value={disputeDescription}
                  onChange={(event) => setDisputeDescription(event.target.value)}
                />
              </label>
              {disputeFormError ? (
                <p className={styles.errorBanner} role="alert" style={{ marginTop: 10 }}>
                  {disputeFormError}
                </p>
              ) : null}
              <div className={styles.modalActions}>
                <button
                  className={styles.secondary}
                  type="button"
                  disabled={busy}
                  onClick={() => setDisputeModalOrder(null)}
                >
                  Cancel
                </button>
                <button className={styles.primary} type="submit" disabled={busy}>
                  <AlertTriangle aria-hidden="true" /> {busy ? 'Submitting…' : 'Submit Dispute'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {reviewModalOrder ? (
        <div
          className={styles.modalScrim}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) setReviewModalOrder(null);
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="write-review-title"
          >
            <div className={styles.modalHeader}>
              <div>
                <h2 id="write-review-title">Write Review</h2>
                <p className={styles.muted}>Share feedback about this delivered order.</p>
              </div>
              <button
                type="button"
                aria-label="Close review dialog"
                className={styles.secondary}
                disabled={busy}
                onClick={() => setReviewModalOrder(null)}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <div className="grid gap-1 rounded-lg border border-[#e6e2d8] bg-[#faf8f2] p-3 text-xs text-[#3b4a3f]">
              <span>
                <strong>Order ID:</strong> AGR-
                {reviewModalOrder.reference.slice(0, 8).toUpperCase()}
              </span>
              <span>
                <strong>Product:</strong> {reviewModalOrder.product}
              </span>
              <span>
                <strong>Seller:</strong> {reviewModalOrder.sellerName}
              </span>
            </div>
            <form onSubmit={(event) => void createReview(event)}>
              <div className={styles.field}>
                <span>Star rating</span>
                <div className="flex items-center gap-1" role="group" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`Rate ${star} out of 5 stars`}
                      aria-pressed={reviewRating === star}
                      onClick={() => setReviewRating(star)}
                      className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                        star <= reviewRating
                          ? 'border-[#d97706] bg-[#fef3c7] text-[#b45309]'
                          : 'border-[#d7dcd2] bg-white text-[#9ca3af] hover:bg-[#f3f4f6]'
                      }`}
                    >
                      <Star
                        className="h-5 w-5"
                        fill={star <= reviewRating ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-xs font-medium text-[#45544a]">
                    {reviewRating} / 5
                  </span>
                </div>
              </div>
              <label className={styles.field} style={{ marginTop: 12 }}>
                <span>Review title (optional)</span>
                <input
                  aria-label="Review title"
                  maxLength={120}
                  placeholder="Short summary of your experience"
                  value={reviewTitle}
                  onChange={(event) => setReviewTitle(event.target.value)}
                />
              </label>
              <label className={styles.field} style={{ marginTop: 12 }}>
                <span>Written feedback (optional)</span>
                <textarea
                  aria-label="Written feedback"
                  maxLength={1800}
                  placeholder="Share produce quality and delivery experience…"
                  value={reviewComment}
                  onChange={(event) => setReviewComment(event.target.value)}
                />
              </label>
              {reviewFormError ? (
                <p className={styles.errorBanner} role="alert" style={{ marginTop: 10 }}>
                  {reviewFormError}
                </p>
              ) : null}
              <div className={styles.modalActions}>
                <button
                  className={styles.secondary}
                  type="button"
                  disabled={busy}
                  onClick={() => setReviewModalOrder(null)}
                >
                  Cancel
                </button>
                <button className={styles.primary} type="submit" disabled={busy}>
                  <Star aria-hidden="true" /> {busy ? 'Submitting…' : 'Submit Review'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
      {viewReviewOrder && viewReviewOrder.review ? (
        <div
          className={styles.modalScrim}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setViewReviewOrder(null);
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="view-review-title"
          >
            <div className={styles.modalHeader}>
              <div>
                <h2 id="view-review-title">Submitted Review</h2>
                <p className={styles.muted}>Your recorded feedback for this delivered order.</p>
              </div>
              <button
                type="button"
                aria-label="Close submitted review dialog"
                className={styles.secondary}
                onClick={() => setViewReviewOrder(null)}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <div className="grid gap-1 rounded-lg border border-[#e6e2d8] bg-[#faf8f2] p-3 text-xs text-[#3b4a3f]">
              <span>
                <strong>Order ID:</strong> AGR-{viewReviewOrder.reference.slice(0, 8).toUpperCase()}
              </span>
              <span>
                <strong>Product:</strong> {viewReviewOrder.product}
              </span>
              <span>
                <strong>Seller:</strong> {viewReviewOrder.sellerName}
              </span>
              <span>
                <strong>Rating:</strong> ★ {viewReviewOrder.review.rating} / 5
              </span>
              <span>
                <strong>Submitted:</strong> {formatDate(viewReviewOrder.review.createdAt)}
              </span>
            </div>
            {viewReviewOrder.review.comment ? (
              <p className="rounded-lg border border-[#e6e2d8] bg-white p-3 text-sm text-[#3b4a3f]">
                {viewReviewOrder.review.comment}
              </p>
            ) : (
              <p className={styles.muted}>No written feedback was included with this rating.</p>
            )}
            <div className={styles.modalActions}>
              <button
                className={styles.secondary}
                type="button"
                onClick={() => setViewReviewOrder(null)}
              >
                Close
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );

  const renderStorage = () => (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <div className={styles.sectionTitle}>
          <span className={styles.sectionIcon}>
            <Warehouse aria-hidden="true" />
          </span>
          <div>
            <p className={styles.overline}>Cold Chain &amp; Warehouses</p>
            <h2>Available storage</h2>
            <p className={styles.muted}>Verified storage facilities with available capacity.</p>
          </div>
        </div>
      </div>
      <label className={styles.searchBar}>
        <Search aria-hidden="true" />
        <input
          aria-label="Search storage facilities"
          placeholder="Search by facility, region or address…"
          value={facilityQuery}
          onChange={(event) => setFacilityQuery(event.target.value)}
        />
      </label>
      {loading ? (
        <p role="status" className={styles.muted}>
          Loading verified facilities…
        </p>
      ) : null}
      {!loading && matchingFacilities.length === 0 ? (
        <Empty
          title={facilities.length ? 'No matching facilities' : 'No facilities available'}
          message={
            facilities.length
              ? 'Try another facility, region or address.'
              : 'No verified storage facilities with capacity were returned.'
          }
        />
      ) : null}
      {matchingFacilities.length ? (
        <div className={styles.cardGrid}>
          {matchingFacilities.map((facility) => (
            <article className={styles.facilityCard} key={facility.id}>
              <div style={{ display: 'grid', gap: 6 }}>
                <span className={styles.tag}>Verified facility</span>
                <h3>{facility.name}</h3>
                <p className={styles.muted}>
                  {facility.region}
                  {facility.address ? ` · ${facility.address}` : ''}
                </p>
                <div className={styles.metaList}>
                  <span>{formatQuantityKg(facility.availableCapacityKg)} available today</span>
                  {facility.ratePerKgDay !== undefined ? (
                    <span>{formatMoney(facility.ratePerKgDay)} / kg / day</span>
                  ) : null}
                  {facility.conditions ? <span>{facility.conditions}</span> : null}
                </div>
              </div>
              <div>
                <button
                  className={styles.secondary}
                  type="button"
                  onClick={() => setStorageWarehouse(facility.id)}
                >
                  Select facility
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}
      <form className={styles.subPanel} onSubmit={createStorageBooking}>
        <h3>Request storage</h3>
        <p className={styles.muted}>
          Requests are subject to operator confirmation. Capacity is confirmed once the warehouse
          operator allocates a bay.
        </p>
        <div className={styles.formRow}>
          <label className={styles.field}>
            <span>Facility</span>
            <Dropdown
              fullWidth
              searchable
              searchPlaceholder="Search facilities…"
              aria-label="Facility"
              placeholder="Select facility"
              value={storageWarehouse}
              onChange={setStorageWarehouse}
              options={[
                { value: '', label: 'Select facility' },
                ...facilities.map((facility) => ({
                  value: facility.id,
                  label: `${facility.name} — ${facility.region}`,
                })),
              ]}
            />
          </label>
          <label className={styles.field}>
            <span>Quantity (kg)</span>
            <input
              type="number"
              min="0.1"
              step="0.1"
              required
              value={storageQuantity}
              onChange={(event) => setStorageQuantity(event.target.value)}
            />
          </label>
          <label className={styles.field}>
            <span>From</span>
            <input
              type="date"
              required
              value={storageFrom}
              onChange={(event) => setStorageFrom(event.target.value)}
            />
          </label>
          <label className={styles.field}>
            <span>To</span>
            <input
              type="date"
              required
              value={storageTo}
              onChange={(event) => setStorageTo(event.target.value)}
            />
          </label>
        </div>
        <div>
          <button className={styles.primary} type="submit" disabled={busy || !facilities.length}>
            Submit storage request
          </button>
        </div>
      </form>
    </div>
  );

  const renderForecast = () => (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div className={styles.sectionTitle}>
          <span className={styles.sectionIcon}>
            <ChartNoAxesCombined aria-hidden="true" />
          </span>
          <div>
            <p className={styles.overline}>Market Reference</p>
            <h2>Published demand thresholds</h2>
            <p className={styles.muted}>
              Configured governance limits and historical fair-price entries.
            </p>
          </div>
        </div>
      </div>
      <aside className={styles.notice}>
        <Info aria-hidden="true" />
        <p>
          These records reflect configured governance demand thresholds and recorded fair-price
          entries from AgriTech—not AI predictions or future price estimates.
        </p>
      </aside>
      {loading ? (
        <p role="status" className={styles.muted}>
          Loading threshold records…
        </p>
      ) : null}
      {!loading && thresholds.length === 0 ? (
        <Empty
          title="No threshold data available"
          message="No configured demand thresholds were returned by the service."
        />
      ) : null}
      {thresholds.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Crop</th>
                <th>Region</th>
                <th>Configured threshold</th>
                <th>Effective</th>
              </tr>
            </thead>
            <tbody>
              {thresholds.map((item, index) => (
                <tr key={`${item.crop}-${item.region}-${item.effectiveFrom}-${index}`}>
                  <td>
                    <strong>{item.crop}</strong>
                  </td>
                  <td>{item.region || 'All regions'}</td>
                  <td>{formatQuantityKg(item.quantityKg)}</td>
                  <td>{formatDate(item.effectiveFrom)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <h3 className={styles.subHeading}>Recorded market reference prices</h3>
      {!loading && priceHistory.length === 0 ? (
        <Empty
          title="No historical price records"
          message="There are no recorded fair-price entries available for this workspace."
        />
      ) : null}
      {priceHistory.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Crop</th>
                <th>Region</th>
                <th>Recorded fair price</th>
                <th>Effective</th>
              </tr>
            </thead>
            <tbody>
              {priceHistory.map((item, index) => (
                <tr key={`${item.crop}-${item.region}-${item.effectiveAt}-${index}`}>
                  <td>
                    <strong>{item.crop}</strong>
                  </td>
                  <td>{item.region || 'All regions'}</td>
                  <td>{formatMoney(item.pricePerKg)} / kg</td>
                  <td>{formatDate(item.effectiveAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );

  const renderStoredGoods = () => (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <div className={styles.sectionTitle}>
          <span className={styles.sectionIcon}>
            <PackageCheck aria-hidden="true" />
          </span>
          <div>
            <p className={styles.overline}>Inventory</p>
            <h2>Storage bookings &amp; movements</h2>
            <p className={styles.muted}>
              Booking and stock movement records reported by facilities.
            </p>
          </div>
        </div>
      </div>
      {loading ? (
        <p role="status" className={styles.muted}>
          Loading storage records…
        </p>
      ) : null}
      {!loading && bookings.length === 0 ? (
        <Empty
          title="No stored goods"
          message="Your storage booking requests and accepted bookings will appear here."
        />
      ) : null}
      {bookings.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Facility</th>
                <th>Requested</th>
                <th>Allocated</th>
                <th>Storage period</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((booking) => (
                <tr key={booking.id}>
                  <td>
                    <strong>{booking.warehouseName}</strong>
                  </td>
                  <td>{formatQuantityKg(booking.quantityKg)}</td>
                  <td>{formatQuantityKg(booking.allocatedQuantityKg)}</td>
                  <td>
                    {formatDate(booking.fromDate)} – {formatDate(booking.toDate)}
                  </td>
                  <td>
                    <Status value={booking.status} />
                  </td>
                  <td>
                    {booking.status.toLowerCase() === 'requested' ? (
                      <button
                        className={styles.danger}
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setConfirmDialog({
                            kind: 'cancel-booking',
                            id: booking.id,
                            label: `${booking.warehouseName} (${formatQuantityKg(booking.quantityKg)})`,
                          })
                        }
                      >
                        Cancel request
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {movements.length ? (
        <>
          <h3 className={styles.subHeading}>Recorded stock movements</h3>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Movement</th>
                  <th>Quantity</th>
                  <th>Recorded</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Status value={item.type} />
                    </td>
                    <td>{formatQuantityKg(item.quantityKg)}</td>
                    <td>{formatDate(item.recordedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );

  const renderTransactions = () => (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div className={styles.sectionTitle}>
          <span className={styles.sectionIcon}>
            <ReceiptText aria-hidden="true" />
          </span>
          <div>
            <p className={styles.overline}>Payments</p>
            <h2>Transactions &amp; receipts</h2>
            <p className={styles.muted}>Confirmed provider transaction records only.</p>
          </div>
        </div>
      </div>
      <aside className={styles.notice}>
        <Info aria-hidden="true" />
        <p>
          No payments are simulated here. Receipts and transaction entries appear only when recorded
          by an integrated payment provider.
        </p>
      </aside>
      {loading ? (
        <p role="status" className={styles.muted}>
          Loading transactions…
        </p>
      ) : null}
      {!loading && transactions.length === 0 ? (
        <Empty
          title="No transaction records"
          message="Provider-confirmed payments and receipts will appear here when available."
        />
      ) : null}
      {transactions.length ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Amount</th>
                <th>Date</th>
                <th>Status</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((transaction) => (
                <tr key={transaction.id}>
                  <td>
                    <strong>
                      {transaction.reference || transaction.id.slice(0, 8).toUpperCase()}
                    </strong>
                  </td>
                  <td>{formatMoney(transaction.amount, transaction.currency)}</td>
                  <td>{formatDate(transaction.createdAt)}</td>
                  <td>
                    <Status value={transaction.status} />
                  </td>
                  <td>{transaction.receiptNumber || 'Not issued'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );

  return (
    <div className={styles.workspace}>
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>
            <span aria-hidden="true" /> Buyer workspace
          </p>
          <h1>{pageDetail.title}</h1>
          <p>
            Source produce, manage commitments and follow storage and order activity through
            AgriTech.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={styles.refreshCard}
            onClick={reload}
            disabled={loading || refreshing}
            aria-label="Refresh workspace"
          >
            <RefreshCw
              className={refreshing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
              aria-hidden="true"
            />
            Refresh
          </button>
          <div className={styles.count}>
            <strong>{headerMetric?.value ?? 0}</strong>
            <span>{headerMetric?.label ?? 'Orders'}</span>
          </div>
        </div>
      </div>
      {displayedError ? (
        <div className={styles.error} role="alert">
          <span>{displayedError}</span>
          <button className={styles.secondary} type="button" onClick={reload}>
            Retry
          </button>
        </div>
      ) : null}
      {page === 'marketplace' ? (
        <SharedMarketplace
          role="buyer"
          currentUserId={currentUserId}
          hideRefresh
          checkoutBidId={checkoutBidId || undefined}
          onCheckoutBidClose={() => setCheckoutBidId('')}
          onCountChange={setMarketplaceCount}
          onNavigateToBuyerBids={onNavigatePage ? () => onNavigatePage('bids') : undefined}
          onNavigateToBuyerOrders={onNavigatePage ? () => onNavigatePage('orders') : undefined}
        />
      ) : null}
      {page === 'bids' ? renderBids() : null}
      {page === 'orders' ? renderOrders() : null}
      {page === 'transport' ? (
        <section className={styles.subPanel}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Track the status of your requested transports and book new deliveries.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setTransportError('');
                  setTransportModalOpen(true);
                }}
              >
                <Truck aria-hidden="true" /> Request Transport
              </Button>
            </div>
          </div>

          {deliveries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
              <p className="text-sm font-medium text-slate-700">No transport requests yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Use the Request Transport button above to schedule a delivery or rent a vehicle.
              </p>
            </div>
          ) : (

                           <div className="space-y-6">
              {deliveries.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Order / Item</th>
                        <th className="px-4 py-3">Fee (LKR)</th>
                        <th className="px-4 py-3">Requested</th>
                        <th className="px-4 py-3">Pickup</th>
                        <th className="px-4 py-3">Drop-off</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {deliveries.map((delivery) => {
                        const matchedOrder = orders.find((o) => o.id === delivery.orderId);
                        return (
                          <tr key={delivery.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-medium text-slate-900">
                              {matchedOrder?.product || 'Transport Request'}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-slate-700">
                              {typeof delivery.offeredFee === 'number' && delivery.offeredFee > 0
                                ? formatMoney(delivery.offeredFee)
                                : '—'}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                              {formatDateTime(delivery.requestedAt)}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">
                              {matchedOrder?.pickupAddress ||
                                matchedOrder?.pickupNearestTown ||
                                'Pending confirmation'}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">
                              {matchedOrder?.deliveryAddress ||
                                matchedOrder?.deliveryNearestTown ||
                                'Pending confirmation'}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">
                              <Status value={delivery.status} />
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              {delivery.status === 'requested' || delivery.status === 'pending' ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    void api
                                      .patch(`/api/logistics/deliveries/${delivery.id}/cancel`, {})
                                      .then(() => {
                                        void queryClient.invalidateQueries({
                                          queryKey: marketKeys.all,
                                        });
                                      })
                                      .catch(() => {
                                        // Error toast/refresh handled by query
                                      });
                                  }}
                                >
                                  Cancel
                                </Button>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}
              <div className="grid gap-4 md:grid-cols-2">
                {orders.map((order) => {
                  const delivery = deliveries.find((d) => d.orderId === order.id);
                  return (
                    <article
                      key={order.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <div className="mb-3 flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-500">{order.reference}</p>
                          <h4 className="text-base font-semibold text-slate-900">
                            {order.product}
                          </h4>
                          <p className="text-xs text-slate-500">
                            Seller: {order.sellerName} · {formatQuantityKg(order.quantityKg)}
                          </p>
                        </div>
                        <Status
                          value={resolveOrderStageStatus({
                            orderStatus: order.status,
                            transportStatus: delivery?.status,
                            isDirectOrder: !order.bidId,
                            hasReview: Boolean(order.review),
                          })}
                        />
                      </div>
                      <div className="mb-3 space-y-1 text-xs text-slate-600">
                        <p>
                          <strong>Pickup:</strong>{' '}
                          {order.pickupAddress || order.pickupNearestTown || 'From seller listing'}
                        </p>
                        <p>
                          <strong>Delivery:</strong>{' '}
                          {order.deliveryAddress || order.deliveryNearestTown || 'Not specified'}
                        </p>
                      </div>
                      <OrderTimeline
                        orderStatus={order.status}
                        transportStatus={delivery?.status}
                        createdAt={order.createdAt}
                        isDirectOrder={!order.bidId}
                        review={order.review}
                      />
                      {order.review ? (
                        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <strong className="font-semibold">
                              Your Review · ★ {order.review.rating}/5
                            </strong>
                            <span className="text-emerald-800/80">
                              {formatDate(order.review.createdAt)}
                            </span>
                          </div>
                          {order.review.comment ? (
                            <p className="mt-1 text-emerald-900">{order.review.comment}</p>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
                 
            </div>
          )}
        </section>
      ) : null}
      {page === 'storage' ? renderStorage() : null}
      {page === 'forecast' ? renderForecast() : null}
      {page === 'stored-goods' ? renderStoredGoods() : null}
      {page === 'transactions' ? renderTransactions() : null}

      {transportModalOpen ? (
        <div
          className={styles.modalScrim}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !transportSubmitting) {
              setTransportModalOpen(false);
            }
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="buyer-transport-modal-title"
            style={{ maxWidth: 560, width: '100%' }}
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 id="buyer-transport-modal-title" className="text-lg font-semibold text-slate-900">
                Request Transport
              </h3>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={transportSubmitting}
                onClick={() => setTransportModalOpen(false)}
                aria-label="Close request transport dialog"
              >
                <X aria-hidden="true" />
              </button>
            </div>

            <form
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (!transportPickup.address.trim() || !transportDrop.address.trim()) {
                  setTransportError('Please enter both pickup and drop-off addresses.');
                  return;
                }
                setTransportError('');
                setTransportSubmitting(true);
                void api
                  .post('/api/logistics/deliveries', {
                    orderId: transportOrderId || undefined,
                    vehicleType: transportVehicleType,
                    pickupTime: transportPickupTime || undefined,
                    pickupAddress: transportPickup.address.trim(),
                    dropAddress: transportDrop.address.trim(),
                    offeredFee: transportFee ? Number(transportFee) : undefined,
                    notes: transportNotes.trim() || undefined,
                  })
                  .then(() => {
                    setTransportModalOpen(false);
                    setTransportOrderId('');
                    setTransportPickupTime('');
                    setTransportPickup({ address: '' });
                    setTransportDrop({ address: '' });
                    setTransportFee('');
                    setTransportNotes('');
                    void queryClient.invalidateQueries({ queryKey: marketKeys.all });
                  })
                  .catch((err) => {
                    setTransportError(errorMessage(err));
                  })
                  .finally(() => setTransportSubmitting(false));
              }}
            >
              {transportError ? (
                <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                  {transportError}
                </p>
              ) : null}

              <div>
                <label
                  htmlFor="buyer-transport-order"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Order (optional)
                </label>
                <select
                  id="buyer-transport-order"
                  value={transportOrderId}
                  onChange={(e) => setTransportOrderId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Standalone transport request</option>
                  {orders.map((order) => (
                    <option key={order.id} value={order.id}>
                      {order.reference} — {order.product} ({order.quantityKg} kg)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="buyer-transport-vehicle"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Vehicle Type *
                  </label>
                  <select
                    id="buyer-transport-vehicle"
                    value={transportVehicleType}
                    onChange={(e) => setTransportVehicleType(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Pickup Van">Pickup Van</option>
                    <option value="Small Lorry">Small Lorry</option>
                    <option value="Medium Lorry">Medium Lorry</option>
                    <option value="Refrigerated Truck">Refrigerated Truck</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="buyer-transport-pickup-time"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Pickup Date &amp; Time
                  </label>
                  <input
                    id="buyer-transport-pickup-time"
                    type="datetime-local"
                    value={transportPickupTime}
                    onChange={(e) => setTransportPickupTime(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <GoogleAddressPicker
                id="buyer-transport-pickup-address"
                label="Pickup Address *"
                value={transportPickup.address}
                placeholder="Search pickup location in Sri Lanka..."
                required
                showMapPin
                onChange={setTransportPickup}
              />

              <GoogleAddressPicker
                id="buyer-transport-drop-address"
                label="Drop-off Address *"
                value={transportDrop.address}
                placeholder="Search drop-off location in Sri Lanka..."
                required
                showMapPin
                onChange={setTransportDrop}
              />

              <div>
                <label
                  htmlFor="buyer-transport-fee"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Offered Fee (LKR) *
                </label>
                <input
                  id="buyer-transport-fee"
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={transportFee}
                  onChange={(e) => setTransportFee(e.target.value)}
                  placeholder="e.g. 4500"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="buyer-transport-notes"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Notes (optional)
                </label>
                <textarea
                  id="buyer-transport-notes"
                  rows={2}
                  value={transportNotes}
                  onChange={(e) => setTransportNotes(e.target.value)}
                  placeholder="Cargo handling notes, gate instructions, etc."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="mt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={transportSubmitting}
                  onClick={() => setTransportModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={transportSubmitting}>
                  {transportSubmitting ? 'Submitting...' : 'Submit Request'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {confirmDialog ? (
        <div
          className={styles.modalScrim}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmDialog(null);
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="buyer-confirm-title"
          >
            <div className={styles.modalHeader}>
              <h2 id="buyer-confirm-title">
                {confirmDialog.kind === 'withdraw-bid'
                  ? 'Withdraw this bid?'
                  : confirmDialog.kind === 'cancel-order'
                    ? 'Cancel this order request?'
                    : 'Cancel this storage request?'}
              </h2>
            </div>
            <p className={styles.muted}>
              This will cancel <strong>{confirmDialog.label}</strong> and release any reserved
              availability.
            </p>
            <div className={styles.modalActions}>
              <button
                className={styles.secondary}
                type="button"
                onClick={() => setConfirmDialog(null)}
              >
                Keep
              </button>
              <button
                className={styles.danger}
                type="button"
                disabled={busy}
                onClick={runConfirmedAction}
              >
                Confirm cancellation
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {toast ? (
        <p className={styles.toast} role="status">
          {toast}
        </p>
      ) : null}
    </div>
  );
}

function Empty({ title, message }: { title: string; message: string }) {
  return (
    <div className={styles.empty}>
      <div>
        <strong>{title}</strong>
        <p className={styles.muted}>{message}</p>
      </div>
    </div>
  );
}
