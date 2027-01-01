'use client';

import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Circle, Clock } from 'lucide-react';
import { formatDateTime, formatStatusLabel } from '@/features/market/shared/format';

export type OrderTimelineEvent = {
  id?: string;
  status: string;
  note?: string;
  actorId?: string;
  actorName?: string;
  recordedAt: string;
};

export type OrderTimelineReview = {
  rating: number;
  comment?: string;
  reviewerName?: string;
  createdAt?: string;
};

type TimelineStage = {
  key: string;
  label: string;
  description: string;
};

const TERMINAL_ORDER_STATUSES = new Set(['cancelled', 'rejected', 'refunded']);

const ORDER_STAGES: TimelineStage[] = [
  {
    key: 'placed',
    label: 'Order Placed',
    description: 'Buyer submitted the order.',
  },
  {
    key: 'confirmed',
    label: 'Order Confirmed',
    description: 'Confirmed automatically for direct orders, or by the seller for bid orders.',
  },
  {
    key: 'processing',
    label: 'Processing',
    description: 'Seller is sorting, weighing, and packing the produce.',
  },
  {
    key: 'ready_for_pickup',
    label: 'Ready for Pickup',
    description: 'Seller marked the produce packed and ready for pickup.',
  },
  {
    key: 'dispatched',
    label: 'Dispatched',
    description: 'Driver accepted the job and picked up the order.',
  },
  {
    key: 'in_transit',
    label: 'In Transit',
    description: 'Driver marked the shipment on the way to the delivery address.',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    description: 'Driver confirmed delivery at the buyer location.',
  },
  {
    key: 'reviewed',
    label: 'Reviewed',
    description: 'Customer submitted a verified review for this order.',
  },
];

function resolveCurrentStageIndex(
  orderStatus: string,
  transportStatus?: string,
  isDirectOrder?: boolean,
  hasReview?: boolean,
): number {
  const s = orderStatus.toLowerCase().trim();
  const t = (transportStatus ?? '').toLowerCase().trim();

  if (hasReview || s === 'reviewed') return 7;
  if (s === 'delivered' || t === 'delivered' || t === 'completed') return 6;
  if (s === 'in_transit' || t === 'in_transit' || t === 'arrived') return 5;
  if (s === 'dispatched' || t === 'assigned' || t === 'picked_up' || t === 'dispatched') return 4;
  if (s === 'ready_for_dispatch' || s === 'ready_for_pickup') return 3;
  if (s === 'processing' || s === 'preparing') return 2;
  if (s === 'confirmed' || s === 'accepted' || s === 'paid') return 1;
  if (
    isDirectOrder &&
    (s === 'awaiting_payment' || s === 'pending' || s === 'expired' || s === '')
  ) {
    return 1;
  }
  return 0;
}

function normalizeHistoryStageKey(status: string): string {
  const s = status.toLowerCase().trim();
  if (s === 'awaiting_payment' || s === 'pending' || s === 'placed') return 'placed';
  if (s === 'paid' || s === 'accepted' || s === 'confirmed') return 'confirmed';
  if (s === 'processing' || s === 'preparing') return 'processing';
  if (s === 'ready_for_dispatch' || s === 'ready_for_pickup') return 'ready_for_pickup';
  if (s === 'dispatched') return 'dispatched';
  if (s === 'in_transit') return 'in_transit';
  if (s === 'delivered') return 'delivered';
  if (s === 'reviewed' || s === 'completed' || s === 'closed') return 'reviewed';
  return s;
}

export function resolveOrderStageStatus({
  orderStatus,
  transportStatus,
  isDirectOrder = false,
  hasReview = false,
}: {
  orderStatus: string;
  transportStatus?: string;
  isDirectOrder?: boolean;
  hasReview?: boolean;
}): string {
  const normalized = orderStatus.toLowerCase().trim();
  if (TERMINAL_ORDER_STATUSES.has(normalized)) {
    return normalized;
  }
  const index = resolveCurrentStageIndex(orderStatus, transportStatus, isDirectOrder, hasReview);
  return ORDER_STAGES[index]?.key ?? 'placed';
}

export function OrderTimeline({
  orderStatus,
  transportStatus,
  createdAt,
  history = [],
  orientation = 'vertical',
  headerAction,
  nextStageKey,
  onAdvanceStage,
  isDirectOrder = false,
  review,
}: {
  orderStatus: string;
  transportStatus?: string;
  createdAt?: string;
  history?: OrderTimelineEvent[];
  orientation?: 'vertical' | 'horizontal';
  headerAction?: ReactNode;
  nextStageKey?: string;
  onAdvanceStage?: () => void;
  isDirectOrder?: boolean;
  review?: OrderTimelineReview | null;
}) {
  const normalizedStatus = orderStatus.toLowerCase().trim();
  const isTerminal = TERMINAL_ORDER_STATUSES.has(normalizedStatus);
  const currentIndex = resolveCurrentStageIndex(
    orderStatus,
    transportStatus,
    isDirectOrder,
    Boolean(review),
  );

  const eventByStage = new Map<string, OrderTimelineEvent>();
  for (const event of history) {
    eventByStage.set(normalizeHistoryStageKey(event.status), event);
  }

  const stageTimestamp = (stageKey: string, index: number): string | undefined => {
    const event = eventByStage.get(stageKey);
    if (event?.recordedAt) return event.recordedAt;
    if (index === 0 && createdAt) return createdAt;
    if (stageKey === 'confirmed' && isDirectOrder && createdAt) return createdAt;
    if (stageKey === 'reviewed' && review?.createdAt) return review.createdAt;
    return undefined;
  };

  if (orientation === 'horizontal') {
    const activeStage = ORDER_STAGES[currentIndex] ?? ORDER_STAGES[0]!;
    const activeEvent = eventByStage.get(activeStage.key);
    const activeTimestamp = stageTimestamp(activeStage.key, currentIndex);

    return (
      <div
        className="rounded-xl border border-[#e6e2d8] bg-white p-4 sm:p-5"
        data-orientation="horizontal"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[#144528]">Order Progress Timeline</h3>
            {isTerminal ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700 ring-1 ring-red-200">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {formatStatusLabel(normalizedStatus)}
              </span>
            ) : (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                Stage {currentIndex + 1} of {ORDER_STAGES.length}
              </span>
            )}
          </div>
          {headerAction ? <div className="shrink-0">{headerAction}</div> : null}
        </div>

        <div className="overflow-x-auto pb-1">
          <ol className="grid min-w-[680px] grid-cols-8 gap-2" aria-label="Order progress steps">
            {ORDER_STAGES.map((stage, index) => {
              const state = isTerminal
                ? index === 0
                  ? 'completed'
                  : 'upcoming'
                : index < currentIndex
                  ? 'completed'
                  : index === currentIndex
                    ? 'current'
                    : 'upcoming';

              const isClickableNext = Boolean(
                onAdvanceStage && nextStageKey && stage.key === nextStageKey,
              );

              const timestamp = stageTimestamp(stage.key, index);

              const stageNode = (
                <>
                  <div
                    className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full bg-white transition ${
                      state === 'current'
                        ? 'ring-4 ring-amber-100'
                        : isClickableNext
                          ? 'ring-4 ring-emerald-100 group-hover:ring-emerald-200'
                          : ''
                    }`}
                  >
                    {state === 'completed' ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                    ) : state === 'current' ? (
                      <Clock className="h-5 w-5 text-amber-500" aria-hidden="true" />
                    ) : (
                      <Circle
                        className={`h-5 w-5 ${
                          isClickableNext ? 'text-emerald-600' : 'text-slate-300'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  <p
                    className={`mt-2 text-[11px] font-semibold leading-tight ${
                      state === 'completed'
                        ? 'text-slate-900'
                        : state === 'current' || isClickableNext
                          ? 'text-[#144528] group-hover:text-emerald-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {stage.label}
                  </p>
                </>
              );

              return (
                <li
                  key={stage.key}
                  aria-current={state === 'current' ? 'step' : undefined}
                  className="relative flex flex-col items-center text-center"
                >
                  {index < ORDER_STAGES.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className={`absolute left-1/2 top-[11px] h-0.5 w-full ${
                        !isTerminal && index < currentIndex ? 'bg-emerald-600' : 'bg-slate-200'
                      }`}
                    />
                  ) : null}

                  {isClickableNext ? (
                    <button
                      type="button"
                      onClick={onAdvanceStage}
                      aria-label={`Update status to ${stage.label}`}
                      title={`Click to tick "${stage.label}"`}
                      className="group relative z-10 flex cursor-pointer appearance-none flex-col items-center rounded-lg border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
                    >
                      {stageNode}
                    </button>
                  ) : (
                    stageNode
                  )}

                  <span
                    className={`mt-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                      state === 'completed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : state === 'current'
                          ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                          : isClickableNext
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {state === 'completed'
                      ? 'Completed'
                      : state === 'current'
                        ? 'Current'
                        : isClickableNext
                          ? 'Next step'
                          : 'Upcoming'}
                  </span>

                  {state !== 'upcoming' && timestamp ? (
                    <p className="mt-1 text-[10px] leading-tight text-slate-400">
                      {formatDateTime(timestamp)}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>

        <div
          className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
            isTerminal
              ? 'border-red-200 bg-red-50/70 text-red-800'
              : 'border-[#e4ebe1] bg-[#f6f9f4] text-[#2d4534]'
          }`}
        >
          {isTerminal ? (
            <span>
              <strong>{formatStatusLabel(normalizedStatus)}:</strong> This order is no longer active
              in the fulfillment timeline.
            </span>
          ) : (
            <>
              <span>
                <strong className="text-[#144528]">
                  {review && activeStage.key === 'reviewed'
                    ? `Reviewed (★ ${review.rating}/5):`
                    : `${activeStage.label}:`}
                </strong>{' '}
                {review && activeStage.key === 'reviewed'
                  ? review.comment || 'Customer submitted a verified review.'
                  : activeEvent?.note || activeStage.description}
              </span>
              {activeTimestamp ? (
                <span className="font-medium text-slate-500">
                  {activeEvent?.actorName ? `Updated by ${activeEvent.actorName} · ` : ''}
                  {formatDateTime(activeTimestamp)}
                </span>
              ) : null}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Order Progress Timeline</h3>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
          Stage {currentIndex + 1} of {ORDER_STAGES.length}
        </span>
      </div>

      <ol className="relative space-y-4">
        {ORDER_STAGES.map((stage, index) => {
          const state =
            index < currentIndex ? 'completed' : index === currentIndex ? 'current' : 'upcoming';

          const event = eventByStage.get(stage.key);

          const timestamp = stageTimestamp(stage.key, index);

          return (
            <li key={stage.key} className="relative flex gap-3.5">
              {/* Vertical connector line */}
              {index < ORDER_STAGES.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`absolute left-[11px] top-6 h-[calc(100%+4px)] w-0.5 ${
                    index < currentIndex ? 'bg-emerald-600' : 'bg-slate-200'
                  }`}
                />
              )}

              {/* Stage indicator icon */}
              <div className="relative z-10 mt-0.5 shrink-0 bg-white">
                {state === 'completed' ? (
                  <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                ) : state === 'current' ? (
                  <Clock className="h-6 w-6 text-amber-500" />
                ) : (
                  <Circle className="h-6 w-6 text-slate-300" />
                )}
              </div>

              {/* Stage content */}
              <div className="min-w-0 flex-1 pb-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className={`text-sm font-semibold ${
                      state === 'completed'
                        ? 'text-slate-900'
                        : state === 'current'
                          ? 'text-emerald-800'
                          : 'text-slate-400'
                    }`}
                  >
                    {stage.label}
                  </p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      state === 'completed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : state === 'current'
                          ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {state === 'completed'
                      ? 'Completed'
                      : state === 'current'
                        ? 'Current'
                        : 'Upcoming'}
                  </span>
                </div>

                <p className="mt-0.5 text-xs text-slate-500">{event?.note || stage.description}</p>

                {state !== 'upcoming' && timestamp && (
                  <p className="mt-1 text-[11px] font-medium text-slate-400">
                    {formatDateTime(timestamp)}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
