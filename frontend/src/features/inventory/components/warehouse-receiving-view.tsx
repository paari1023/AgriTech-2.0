'use client';

import { useState, type FormEvent } from 'react';
import { MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import { formatDayMonth, formatKg, formatLkr, paymentStateLabel } from '../constants';
import { goodsReceivedSchema, stockMovementSchema } from '../schemas';
import {
  useRecordGoodsReceived,
  useRecordStockMovement,
  useWarehouseReceiving,
} from '../api/hooks';

type WarehouseReceivingViewProps = {
  operatorName: string;
  regionLabel: string;
  onChanged: () => void;
};

export function WarehouseReceivingView({
  operatorName,
  regionLabel,
  onChanged,
}: WarehouseReceivingViewProps) {
  const receivingQuery = useWarehouseReceiving();
  const recordGoodsMutation = useRecordGoodsReceived();
  const recordMovementMutation = useRecordStockMovement();
  const data = receivingQuery.data ?? null;
  const loading = receivingQuery.isPending;
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Card 1 — Record Goods Received
  const [grQuantity, setGrQuantity] = useState('');
  const [grCommodity, setGrCommodity] = useState('');
  const [grLotRef, setGrLotRef] = useState('');
  const [grBayLabel, setGrBayLabel] = useState('');
  const [grStorageKind, setGrStorageKind] = useState<'cold' | 'dry'>('dry');
  const [grCondition, setGrCondition] = useState('');

  // Card 2 — Stock-in / Stock-out Console
  const [mode, setMode] = useState<'in' | 'out'>('in');
  const [mvLotRef, setMvLotRef] = useState('');
  const [mvCommodity, setMvCommodity] = useState('');
  const [mvOwnerOrder, setMvOwnerOrder] = useState('');
  const [mvQuantity, setMvQuantity] = useState('');
  const [mvBayLabel, setMvBayLabel] = useState('');
  const [mvStorageKind, setMvStorageKind] = useState<'cold' | 'dry'>('cold');
  const loadError = receivingQuery.error
    ? getErrorMessage(receivingQuery.error, 'Unable to load receiving console.')
    : '';

  const whCode = data?.warehouse?.warehouseCode || 'WH';
  const receivedByDefault = `${operatorName} · ${whCode}`;

  async function handleRecordGoods(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFeedback('');

    const parsed = goodsReceivedSchema.safeParse({
      quantityKg: grQuantity,
      lotRef: grLotRef,
      commodity: grCommodity,
      bayLabel: grBayLabel,
      storageKind: grStorageKind,
      conditionNote: grCondition,
      receivedByLabel: receivedByDefault,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the goods received details.');
      return;
    }

    try {
      const res = await recordGoodsMutation.mutateAsync({
        ...parsed.data,
        postingStatus: 'draft',
      });
      setFeedback(
        `Draft goods receipt ${res.movement.movementCode} recorded (${formatKg(res.movement.quantityKg)}). Drafts are excluded from posted stock until posted.`,
      );
      setGrQuantity('');
      setGrCommodity('');
      setGrLotRef('');
      setGrCondition('');
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to record goods received.'));
    }
  }

  async function handleRecordMovement(movementType: 'in' | 'out') {
    setError('');
    setFeedback('');
    setMode(movementType);

    const parsed = stockMovementSchema.safeParse({
      movementType,
      postingStatus: 'posted',
      quantityKg: mvQuantity,
      lotRef: mvLotRef,
      commodity: mvCommodity,
      ownerOrderRef: mvOwnerOrder,
      bayLabel: mvBayLabel,
      storageKind: mvStorageKind,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the stock movement fields.');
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
      setMvOwnerOrder('');
      onChanged();
    } catch (problem) {
      setError(getErrorMessage(problem, 'Unable to record stock movement.'));
    }
  }

  const latestDraft = data?.draftReceipts[0] ?? null;
  const booking = data?.plannedBooking ?? null;

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Receiving &amp; Stock Movements</h1>
          <p className="drv-page-sub">
            Record inbound produce shipments, manage bay stock movements, and verify buyer bookings.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Storage Network'}</span>
        </div>
      </div>

      {error || loadError ? (
        <div className="drv-alert error" role="alert">
          {error || loadError}
        </div>
      ) : null}
      {feedback ? (
        <div className="drv-alert success" role="status">
          {feedback}
        </div>
      ) : null}

      <div
        className="drv-split-profile"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}
      >
        {/* Card 1 — Record Goods Received */}
        <section className="drv-card" aria-labelledby="wh-goods-heading">
          <h2 id="wh-goods-heading" className="drv-section-title">
            Warehouse operator · record goods received
          </h2>
          <form onSubmit={(event) => void handleRecordGoods(event)} noValidate>
            <div className="drv-form-grid">
              <div className="drv-field">
                <label htmlFor="gr-qty">Received quantity (kg)</label>
                <input
                  id="gr-qty"
                  type="number"
                  min="0.1"
                  step="0.1"
                  className="drv-input"
                  value={grQuantity}
                  onChange={(event) => setGrQuantity(event.target.value)}
                  placeholder="e.g. 300"
                />
              </div>

              <div className="drv-field">
                <label htmlFor="gr-bay">Storage bay</label>
                <input
                  id="gr-bay"
                  className="drv-input"
                  value={grBayLabel}
                  onChange={(event) => setGrBayLabel(event.target.value)}
                  placeholder="e.g. Dry bay D-03"
                />
              </div>

              <div className="drv-field">
                <label htmlFor="gr-lot">Lot reference</label>
                <input
                  id="gr-lot"
                  className="drv-input"
                  value={grLotRef}
                  onChange={(event) => setGrLotRef(event.target.value)}
                  placeholder="e.g. LOT-035"
                />
              </div>

              <div className="drv-field">
                <label htmlFor="gr-commodity">Commodity &amp; storage type</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="gr-commodity"
                    className="drv-input"
                    value={grCommodity}
                    onChange={(event) => setGrCommodity(event.target.value)}
                    placeholder="e.g. okra"
                  />
                  <select
                    aria-label="Goods received storage kind"
                    className="drv-select"
                    style={{ width: 92 }}
                    value={grStorageKind}
                    onChange={(event) => setGrStorageKind(event.target.value as 'cold' | 'dry')}
                  >
                    <option value="dry">Dry</option>
                    <option value="cold">Cold</option>
                  </select>
                </div>
              </div>

              <div className="drv-field">
                <label htmlFor="gr-condition">Condition</label>
                <input
                  id="gr-condition"
                  className="drv-input"
                  value={grCondition}
                  onChange={(event) => setGrCondition(event.target.value)}
                  placeholder="Good · no visible damage"
                />
              </div>

              <div className="drv-field">
                <label htmlFor="gr-received-by">Received by</label>
                <input
                  id="gr-received-by"
                  className="drv-input"
                  value={receivedByDefault}
                  readOnly
                />
              </div>
            </div>

            <div style={{ marginTop: 18 }}>
              <button
                type="submit"
                className="drv-btn-primary"
                disabled={loading || recordGoodsMutation.isPending}
              >
                {recordGoodsMutation.isPending ? 'Recording...' : 'Record Goods Received'}
              </button>
            </div>
          </form>
        </section>

        {/* Card 2 — Stock-in / Stock-out Console */}
        <section className="drv-card" aria-labelledby="wh-console-heading">
          <div className="drv-toolbar">
            <h2 id="wh-console-heading" className="drv-section-title">
              Stock-in / stock-out console
            </h2>
            <div className="drv-segmented" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className={clsx('drv-seg-btn', mode === 'in' && 'active')}
                onClick={() => setMode('in')}
              >
                Stock-in
              </button>
              <button
                type="button"
                className={clsx('drv-seg-btn', mode === 'out' && 'active')}
                onClick={() => setMode('out')}
              >
                Stock-out
              </button>
            </div>
          </div>

          <div className="drv-form-grid">
            <div className="drv-field">
              <label htmlFor="mv-lot">Lot reference</label>
              <input
                id="mv-lot"
                className="drv-input"
                value={mvLotRef}
                onChange={(event) => setMvLotRef(event.target.value)}
                placeholder="e.g. LOT-036"
              />
            </div>

            <div className="drv-field">
              <label htmlFor="mv-owner">Owner / order</label>
              <input
                id="mv-owner"
                className="drv-input"
                value={mvOwnerOrder}
                onChange={(event) => setMvOwnerOrder(event.target.value)}
                placeholder="e.g. Green Basket · AGR-2036"
              />
            </div>

            <div className="drv-field">
              <label htmlFor="mv-qty">Quantity (kg) &amp; produce</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  id="mv-qty"
                  type="number"
                  min="0.1"
                  step="0.1"
                  className="drv-input"
                  value={mvQuantity}
                  onChange={(event) => setMvQuantity(event.target.value)}
                  placeholder="400"
                />
                <input
                  aria-label="Movement commodity"
                  className="drv-input"
                  value={mvCommodity}
                  onChange={(event) => setMvCommodity(event.target.value)}
                  placeholder="carrots"
                />
              </div>
            </div>

            <div className="drv-field">
              <label htmlFor="mv-bay">Storage bay</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  id="mv-bay"
                  className="drv-input"
                  value={mvBayLabel}
                  onChange={(event) => setMvBayLabel(event.target.value)}
                  placeholder="C-01 · cold storage"
                />
                <select
                  aria-label="Movement storage kind"
                  className="drv-select"
                  style={{ width: 92 }}
                  value={mvStorageKind}
                  onChange={(event) => setMvStorageKind(event.target.value as 'cold' | 'dry')}
                >
                  <option value="cold">Cold</option>
                  <option value="dry">Dry</option>
                </select>
              </div>
            </div>
          </div>

          <p style={{ margin: '12px 0 16px', fontSize: 12, color: '#5f6f62' }}>
            {latestDraft
              ? `Received ${formatDayMonth(latestDraft.recordedAt)} · inventory receipt draft (${latestDraft.lotRef || latestDraft.movementCode}) · not included in posted stock yet`
              : 'Draft goods receipts are excluded from posted stock until posted via Stock-in.'}
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className="drv-btn-primary"
              disabled={loading || recordMovementMutation.isPending}
              onClick={() => void handleRecordMovement('in')}
            >
              {recordMovementMutation.isPending && mode === 'in'
                ? 'Recording...'
                : 'Record Stock-in'}
            </button>
            <button
              type="button"
              className="drv-btn-outline"
              disabled={loading || recordMovementMutation.isPending}
              onClick={() => void handleRecordMovement('out')}
            >
              {recordMovementMutation.isPending && mode === 'out'
                ? 'Recording...'
                : 'Record Stock-out'}
            </button>
          </div>
        </section>
      </div>

      {/* Card 3 — Booking & Payment Status */}
      <section className="drv-card" style={{ marginTop: 20 }} aria-labelledby="wh-booking-heading">
        <div className="drv-vehicle-top">
          <div>
            <h2 id="wh-booking-heading" className="drv-section-title">
              Booking &amp; payment status
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
              {booking
                ? `${booking.warehouseCode} · planned buyer booking · ${formatKg(booking.requestedQtyKg)} · ${booking.durationDays} days`
                : 'No unconfirmed buyer bookings queued for this warehouse right now.'}
            </p>
          </div>
          <span className="drv-pill neutral">Read-only · unconfirmed</span>
        </div>

        <div className="drv-kpi-grid-3" style={{ marginTop: 16, marginBottom: 14 }}>
          <div className="drv-notice-box" style={{ padding: '14px 16px' }}>
            <span style={{ display: 'block', fontSize: 12 }}>Planned fee</span>
            <strong style={{ display: 'block', fontSize: 17, color: '#1b281e', marginTop: 4 }}>
              {booking ? formatLkr(booking.plannedFee, booking.currency) : '—'}
            </strong>
          </div>
          <div className="drv-notice-box" style={{ padding: '14px 16px' }}>
            <span style={{ display: 'block', fontSize: 12 }}>Provider payment state</span>
            <strong style={{ display: 'block', fontSize: 15, color: '#1b281e', marginTop: 4 }}>
              {paymentStateLabel(booking?.providerPaymentState ?? 'awaiting_booking')}
            </strong>
          </div>
          <div className="drv-notice-box" style={{ padding: '14px 16px' }}>
            <span style={{ display: 'block', fontSize: 12 }}>Protected / released status</span>
            <strong style={{ display: 'block', fontSize: 15, color: '#1b281e', marginTop: 4 }}>
              {paymentStateLabel(booking?.escrowStatus ?? 'terms_not_confirmed')}
            </strong>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: 12, color: '#5f6f62' }}>
          Booking is not confirmed; payment has not been taken. After confirmation, the fee and
          provider payment state appear here. Protected / released status is shown only when agreed
          terms apply.
        </p>
      </section>
    </div>
  );
}
