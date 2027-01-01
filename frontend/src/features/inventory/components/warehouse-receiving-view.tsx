'use client';

import { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Package, Truck, XCircle } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Dropdown,
  Input,
  Textarea,
  type DropdownOption,
} from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import { formatDayMonth, formatFullDate, formatKg } from '../constants';
import { stockMovementSchema } from '../schemas';
import {
  useApproveStorageBooking,
  useConfirmWarehouseHandover,
  useDeclineStorageBooking,
  useRecordStockMovement,
  useWarehouseReceiving,
} from '../api/hooks';

const STORAGE_KIND_OPTIONS: DropdownOption[] = [
  { value: 'dry', label: 'Dry' },
  { value: 'cold', label: 'Cold' },
];

type WarehouseReceivingViewProps = {
  operatorName: string;
  warehouseId?: string;
  onChanged: () => void;
};

function deliveryStatusMeta(
  status: string,
  handoverConfirmed: boolean,
): {
  label: string;
  variant: 'success' | 'warning' | 'neutral';
} {
  if (handoverConfirmed) {
    return { label: 'Handover Confirmed', variant: 'success' };
  }
  switch (status.toLowerCase()) {
    case 'completed':
      return { label: 'Delivered · Ready for Handover', variant: 'success' };
    case 'arrived':
      return { label: 'Driver Arrived', variant: 'warning' };
    case 'in_transit':
      return { label: 'In Transit', variant: 'warning' };
    case 'assigned':
    default:
      return { label: 'Driver Accepted', variant: 'neutral' };
  }
}

const BOOKING_FILTER_OPTIONS: DropdownOption[] = [
  { value: 'all', label: 'All requests' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'declined', label: 'Declined' },
];

function bookingStatusMeta(status: string): {
  label: string;
  variant: 'success' | 'warning' | 'danger' | 'neutral';
} {
  switch (status.toLowerCase()) {
    case 'allocated':
    case 'confirmed':
    case 'active':
      return { label: 'Approved & Allocated', variant: 'success' };
    case 'rejected':
    case 'declined':
      return { label: 'Declined', variant: 'danger' };
    case 'deallocation_requested':
      return { label: 'Deallocation Requested', variant: 'warning' };
    case 'deallocated':
      return { label: 'Deallocated', variant: 'neutral' };
    case 'cancelled':
      return { label: 'Cancelled', variant: 'neutral' };
    case 'requested':
    case 'pending':
    case 'planned':
    default:
      return { label: 'Pending Review', variant: 'warning' };
  }
}

export function WarehouseReceivingView({ warehouseId, onChanged }: WarehouseReceivingViewProps) {
  const receivingQuery = useWarehouseReceiving(warehouseId);
  const recordMovementMutation = useRecordStockMovement();
  const confirmHandoverMutation = useConfirmWarehouseHandover();
  const approveBookingMutation = useApproveStorageBooking();
  const declineBookingMutation = useDeclineStorageBooking();
  const data = receivingQuery.data ?? null;
  const loading = receivingQuery.isPending;
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [confirmingDeliveryId, setConfirmingDeliveryId] = useState<string | null>(null);
  const [approvingBookingId, setApprovingBookingId] = useState<string | null>(null);
  const [decliningBookingId, setDecliningBookingId] = useState<string | null>(null);
  const [bookingFilter, setBookingFilter] = useState('all');
  const [consoleOpen, setConsoleOpen] = useState(false);

  // Stock-in / Stock-out Console Dialog state
  const [pendingMovementType, setPendingMovementType] = useState<'in' | 'out' | null>(null);
  const [mvLotRef, setMvLotRef] = useState('');
  const [mvCommodity, setMvCommodity] = useState('');
  const [mvOwner, setMvOwner] = useState('');
  const [mvDescription, setMvDescription] = useState('');
  const [mvQuantity, setMvQuantity] = useState('');
  const [mvBayLabel, setMvBayLabel] = useState('');
  const [mvStorageKind, setMvStorageKind] = useState<'cold' | 'dry'>('cold');

  const loadError = receivingQuery.error
    ? getErrorMessage(receivingQuery.error, 'Unable to load incoming stock console.')
    : '';

  const incomingDeliveries = useMemo(() => data?.incomingDeliveries ?? [], [data]);
  const incomingBookings = useMemo(() => data?.incomingBookings ?? [], [data]);
  const filteredBookings = useMemo(() => {
    if (bookingFilter === 'all') return incomingBookings;
    return incomingBookings.filter((booking) => {
      const s = booking.status.toLowerCase();
      if (bookingFilter === 'pending') {
        return s === 'requested' || s === 'pending' || s === 'planned';
      }
      if (bookingFilter === 'approved') {
        return (
          s === 'allocated' || s === 'confirmed' || s === 'active' || s === 'deallocation_requested'
        );
      }
      if (bookingFilter === 'declined') {
        return s === 'rejected' || s === 'declined';
      }
      return true;
    });
  }, [incomingBookings, bookingFilter]);
  const draftReceipts = useMemo(() => data?.draftReceipts ?? [], [data]);

  const incomingLotOptions = useMemo<DropdownOption[]>(() => {
    const seen = new Set<string>();
    const options: DropdownOption[] = [];

    for (const delivery of incomingDeliveries) {
      const code = delivery.deliveryCode;
      if (!code || seen.has(code)) continue;
      seen.add(code);
      options.push({
        value: code,
        label: `${code}${delivery.commodity ? ` · ${delivery.commodity}` : ''} (${formatKg(delivery.quantityKg)})`,
      });
    }

    for (const draft of draftReceipts) {
      const code = draft.lotRef || draft.movementCode;
      if (!code || seen.has(code)) continue;
      seen.add(code);
      options.push({
        value: code,
        label: `${code}${draft.commodity ? ` · ${draft.commodity}` : ''} (${formatKg(draft.quantityKg)})`,
      });
    }

    return options;
  }, [incomingDeliveries, draftReceipts]);

  function handleSelectIncomingLot(lotCode: string) {
    setMvLotRef(lotCode);
    const matchedDelivery = incomingDeliveries.find((d) => d.deliveryCode === lotCode);
    if (matchedDelivery) {
      if (matchedDelivery.commodity) setMvCommodity(matchedDelivery.commodity);
      if (matchedDelivery.quantityKg > 0) setMvQuantity(String(matchedDelivery.quantityKg));
      return;
    }
    const matchedDraft = draftReceipts.find((d) => (d.lotRef || d.movementCode) === lotCode);
    if (matchedDraft) {
      if (matchedDraft.commodity) setMvCommodity(matchedDraft.commodity);
      if (matchedDraft.quantityKg > 0) setMvQuantity(String(matchedDraft.quantityKg));
      if (matchedDraft.bayLabel) setMvBayLabel(matchedDraft.bayLabel);
    }
  }

  async function handleApproveBooking(bookingId: string) {
    setError('');
    setFeedback('');
    setApprovingBookingId(bookingId);
    try {
      await approveBookingMutation.mutateAsync(bookingId);
      setFeedback('Buyer storage request approved and allocated.');
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to approve and allocate storage booking.'));
    } finally {
      setApprovingBookingId(null);
    }
  }

  async function handleDeclineBooking(bookingId: string) {
    setError('');
    setFeedback('');
    setDecliningBookingId(bookingId);
    try {
      await declineBookingMutation.mutateAsync(bookingId);
      setFeedback('Buyer storage request declined.');
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to decline storage booking.'));
    } finally {
      setDecliningBookingId(null);
    }
  }

  async function handleConfirmHandover(deliveryId: string) {
    setError('');
    setFeedback('');
    setConfirmingDeliveryId(deliveryId);
    try {
      await confirmHandoverMutation.mutateAsync(deliveryId);
      setFeedback('Warehouse handover confirmed for incoming delivery.');
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to confirm delivery handover.'));
    } finally {
      setConfirmingDeliveryId(null);
    }
  }

  async function handleRecordMovement(movementType: 'in' | 'out') {
    setError('');
    setFeedback('');
    setPendingMovementType(movementType);

    const parsed = stockMovementSchema.safeParse({
      movementType,
      postingStatus: 'posted',
      quantityKg: mvQuantity,
      lotRef: mvLotRef,
      commodity: mvCommodity,
      ownerOrderRef: mvOwner,
      conditionNote: mvDescription,
      bayLabel: mvBayLabel,
      storageKind: mvStorageKind,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the stock movement fields.');
      setPendingMovementType(null);
      return;
    }

    try {
      const res = await recordMovementMutation.mutateAsync(parsed.data);
      setFeedback(
        `Posted ${movementType === 'in' ? 'Stock-in' : 'Stock-out'} ${res.movement.movementCode} (${formatKg(res.movement.quantityKg)} · ${res.movement.bayLabel}).`,
      );
      setMvQuantity('');
      setMvLotRef('');
      setMvCommodity('');
      setMvOwner('');
      setMvDescription('');
      setMvBayLabel('');
      setConsoleOpen(false);
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to record stock movement.'));
    } finally {
      setPendingMovementType(null);
    }
  }

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Incoming Stock</h1>
          <p className="drv-page-sub">
            Track incoming driver deliveries, confirm handovers, and record bay stock movements.
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          onClick={() => {
            setError('');
            setFeedback('');
            setConsoleOpen(true);
          }}
        >
          <ArrowLeftRight size={15} aria-hidden="true" />
          <span>Stock-in / Stock-out Console</span>
        </Button>
      </div>

      {error || loadError ? (
        <Alert variant="error" className="mb-4">
          {error || loadError}
        </Alert>
      ) : null}
      {feedback ? (
        <Alert variant="success" className="mb-4">
          {feedback}
        </Alert>
      ) : null}

      {/* Buyer Storage Requests from Storage Finder (rows in a column) */}
      <section
        className="drv-card"
        style={{ marginBottom: 20 }}
        aria-labelledby="wh-buyer-bookings-heading"
      >
        <div className="drv-toolbar">
          <div>
            <h2 id="wh-buyer-bookings-heading" className="drv-section-title">
              Buyer storage requests
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
              Review storage requests submitted by buyers via Storage Finder and approve storage
              allocation for them.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Dropdown
              aria-label="Filter buyer storage requests"
              value={bookingFilter}
              onChange={setBookingFilter}
              options={BOOKING_FILTER_OPTIONS}
            />
            <Badge variant="neutral">{filteredBookings.length} requests</Badge>
          </div>
        </div>

        {filteredBookings.length === 0 ? (
          <div className="drv-empty" style={{ padding: '24px 12px' }}>
            <Package size={24} aria-hidden="true" />
            <h3>
              {incomingBookings.length === 0
                ? 'No buyer storage requests right now'
                : 'No requests match this filter'}
            </h3>
            <p style={{ margin: 0, fontSize: 12.5 }}>
              {incomingBookings.length === 0
                ? 'When a buyer requests storage at this warehouse, it will appear here automatically.'
                : 'Switch the filter above to review pending, approved, or declined requests.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
            {filteredBookings.map((booking) => {
              const meta = bookingStatusMeta(booking.status);
              const normalizedStatus = booking.status.toLowerCase();
              const isAwaitingApproval =
                normalizedStatus === 'requested' ||
                normalizedStatus === 'pending' ||
                normalizedStatus === 'planned';
              const isAllocated =
                normalizedStatus === 'allocated' ||
                normalizedStatus === 'confirmed' ||
                normalizedStatus === 'active' ||
                normalizedStatus === 'deallocation_requested';
              const isDeclined = normalizedStatus === 'rejected' || normalizedStatus === 'declined';
              const isApproving = approvingBookingId === booking.id;
              const isDeclining = decliningBookingId === booking.id;
              const isBusy = isApproving || isDeclining;

              return (
                <div
                  key={booking.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid #d6e0d7',
                    background: '#fffdf8',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                    <strong style={{ fontSize: 14, color: '#1b281e' }}>
                      {booking.bookingCode}
                    </strong>
                    <span style={{ fontSize: 12.5, color: '#5f6f62' }}>
                      Buyer: {booking.buyerName || 'Buyer'} · {formatKg(booking.requestedQtyKg)} ·{' '}
                      {booking.bayCode} ({booking.storageKind === 'cold' ? 'Cold' : 'Dry'})
                      {booking.fromDate && booking.toDate
                        ? ` · ${formatFullDate(booking.fromDate)} — ${formatFullDate(booking.toDate)}`
                        : ` · ${booking.durationDays} days`}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isAwaitingApproval ? (
                      <>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleApproveBooking(booking.id)}
                        >
                          {isApproving ? 'Approving...' : 'Approve'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleDeclineBooking(booking.id)}
                        >
                          {isDeclining ? 'Declining...' : 'Decline'}
                        </Button>
                      </>
                    ) : isAllocated ? (
                      <>
                        <Badge variant="success" style={{ gap: 5 }}>
                          <CheckCircle2 size={13} aria-hidden="true" />
                          <span>Approved</span>
                        </Badge>
                        {normalizedStatus !== 'deallocation_requested' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleDeclineBooking(booking.id)}
                          >
                            {isDeclining ? 'Declining...' : 'Decline'}
                          </Button>
                        ) : null}
                      </>
                    ) : isDeclined ? (
                      <>
                        <Badge variant="danger" style={{ gap: 5 }}>
                          <XCircle size={13} aria-hidden="true" />
                          <span>Declined</span>
                        </Badge>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleApproveBooking(booking.id)}
                        >
                          {isApproving ? 'Approving...' : 'Approve'}
                        </Button>
                      </>
                    ) : (
                      <Badge variant="neutral">{meta.label}</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Incoming Deliveries from Drivers (rows in a column) */}
      <section className="drv-card" aria-labelledby="wh-incoming-heading">
        <div className="drv-toolbar">
          <div>
            <h2 id="wh-incoming-heading" className="drv-section-title">
              Incoming deliveries
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
              Deliveries appear here once a driver accepts a warehouse trip. Confirm Handover
              activates after the driver completes delivery.
            </p>
          </div>
          <Badge variant="neutral">{incomingDeliveries.length} incoming</Badge>
        </div>

        {incomingDeliveries.length === 0 ? (
          <div className="drv-empty" style={{ padding: '24px 12px' }}>
            <Truck size={24} aria-hidden="true" />
            <h3>No incoming deliveries right now</h3>
            <p style={{ margin: 0, fontSize: 12.5 }}>
              When a driver accepts a delivery to this warehouse, it will appear here as a row ready
              for handover confirmation.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
            {incomingDeliveries.map((delivery) => {
              const meta = deliveryStatusMeta(delivery.deliveryStatus, delivery.handoverConfirmed);
              const canConfirm =
                delivery.deliveryStatus.toLowerCase() === 'completed' &&
                !delivery.handoverConfirmed;
              const isConfirming = confirmingDeliveryId === delivery.id;

              return (
                <div
                  key={delivery.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid #d6e0d7',
                    background: '#fffdf8',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                    >
                      <strong style={{ fontSize: 14, color: '#1b281e' }}>
                        {delivery.deliveryCode}
                      </strong>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </div>
                    <span style={{ fontSize: 12.5, color: '#5f6f62' }}>
                      Driver: {delivery.driverName || 'Assigned driver'} ·{' '}
                      {formatKg(delivery.quantityKg)}
                      {delivery.commodity ? ` ${delivery.commodity}` : ''}
                      {delivery.assignedAt
                        ? ` · Accepted ${formatDayMonth(delivery.assignedAt)}`
                        : ''}
                    </span>
                  </div>

                  <div>
                    {delivery.handoverConfirmed ? (
                      <Badge variant="success" style={{ gap: 5 }}>
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>Confirmed</span>
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={!canConfirm || isConfirming}
                        onClick={() => void handleConfirmHandover(delivery.id)}
                      >
                        {isConfirming ? 'Confirming...' : 'Confirm Handover'}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Stock-in / Stock-out Console Dialog */}
      <Dialog open={consoleOpen} onOpenChange={setConsoleOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Stock-in / Stock-out Console</DialogTitle>
            <DialogDescription>
              Select an incoming stock lot and record posted Stock-in or Stock-out movements.
            </DialogDescription>
          </DialogHeader>

          <div className="drv-form-grid" style={{ marginTop: 12 }}>
            <div className="drv-field">
              <label htmlFor="mv-lot">Lot number (incoming stocks)</label>
              <Dropdown
                id="mv-lot"
                aria-label="Lot number"
                fullWidth
                value={mvLotRef}
                onChange={handleSelectIncomingLot}
                options={incomingLotOptions}
                placeholder={
                  incomingLotOptions.length > 0
                    ? 'Select an incoming stock lot'
                    : 'No incoming stock lots available'
                }
                disabled={loading || incomingLotOptions.length === 0}
              />
            </div>

            <div className="drv-field">
              <label htmlFor="mv-owner">Owner</label>
              <Input
                id="mv-owner"
                value={mvOwner}
                onChange={(event) => setMvOwner(event.target.value)}
                placeholder="e.g. Green Basket"
              />
            </div>

            <div className="drv-field">
              <label htmlFor="mv-qty">Quantity (kg) &amp; produce</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <Input
                  id="mv-qty"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={mvQuantity}
                  onChange={(event) => setMvQuantity(event.target.value)}
                  placeholder="400"
                />
                <Input
                  aria-label="Movement commodity"
                  value={mvCommodity}
                  onChange={(event) => setMvCommodity(event.target.value)}
                  placeholder="carrots"
                />
              </div>
            </div>

            <div className="drv-field">
              <label htmlFor="mv-bay">Storage bay</label>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <Input
                  id="mv-bay"
                  value={mvBayLabel}
                  onChange={(event) => setMvBayLabel(event.target.value)}
                  placeholder="C-01 · cold storage"
                />
                <Dropdown
                  aria-label="Movement storage kind"
                  className="w-[100px] shrink-0 sm:min-w-[100px]"
                  value={mvStorageKind}
                  onChange={(val) => setMvStorageKind(val as 'cold' | 'dry')}
                  options={STORAGE_KIND_OPTIONS}
                />
              </div>
            </div>

            <div className="drv-field full">
              <label htmlFor="mv-description">Description</label>
              <Textarea
                id="mv-description"
                rows={3}
                value={mvDescription}
                onChange={(event) => setMvDescription(event.target.value)}
                placeholder="Add notes or description for this stock movement..."
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
            <Button
              type="button"
              variant="primary"
              disabled={loading || recordMovementMutation.isPending}
              onClick={() => void handleRecordMovement('in')}
            >
              {recordMovementMutation.isPending && pendingMovementType === 'in'
                ? 'Recording...'
                : 'Record Stock-in'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={loading || recordMovementMutation.isPending}
              onClick={() => void handleRecordMovement('out')}
            >
              {recordMovementMutation.isPending && pendingMovementType === 'out'
                ? 'Recording...'
                : 'Record Stock-out'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
