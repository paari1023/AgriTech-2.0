'use client';

import { CheckCircle2, Circle, Clock } from 'lucide-react';
import { formatDateTime } from '@/features/market/shared/format';

export type OrderTimelineEvent = {
  status: string;
  note?: string;
  recordedAt: string;
};

type TimelineStage = {
  key: string;
  label: string;
  description: string;
};

const ORDER_STAGES: TimelineStage[] = [
  {
    key: 'placed',
    label: 'Order Placed',
    description: 'Buyer submitted the order.',
  },
  {
    key: 'confirmed',
    label: 'Order Confirmed',
    description: 'Order was confirmed and stock reserved.',
  },
  {
    key: 'processing',
    label: 'Processing',
    description: 'Seller is preparing and packing the produce.',
  },
  {
    key: 'ready_for_pickup',
    label: 'Ready for Pickup',
    description: 'Produce is packed and ready for transport pickup.',
  },
  {
    key: 'dispatched',
    label: 'Dispatched',
    description: 'Produce has been handed over to the transporter.',
  },
  {
    key: 'in_transit',
    label: 'In Transit',
    description: 'Shipment is on the way to the delivery address.',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    description: 'Produce arrived at the buyer delivery location.',
  },
  {
    key: 'completed',
    label: 'Completed',
    description: 'Order fulfilled and closed.',
  },
];

function resolveCurrentStageIndex(orderStatus: string, transportStatus?: string): number {
  const s = orderStatus.toLowerCase().trim();
  const t = (transportStatus ?? '').toLowerCase().trim();

  if (s === 'completed' || s === 'closed') return 7;
  if (s === 'delivered' || t === 'delivered') return 6;
  if (s === 'in_transit' || t === 'in_transit') return 5;
  if (s === 'dispatched' || t === 'assigned' || t === 'picked_up') return 4;
  if (s === 'ready_for_dispatch' || s === 'ready_for_pickup') return 3;
  if (s === 'processing' || s === 'preparing') return 2;
  if (s === 'confirmed' || s === 'accepted' || s === 'paid') return 1;
  return 0;
}

export function OrderTimeline({
  orderStatus,
  transportStatus,
  createdAt,
  history = [],
}: {
  orderStatus: string;
  transportStatus?: string;
  createdAt?: string;
  history?: OrderTimelineEvent[];
}) {
  const currentIndex = resolveCurrentStageIndex(orderStatus, transportStatus);

  const eventByStage = new Map<string, OrderTimelineEvent>();
  for (const event of history) {
    eventByStage.set(event.status.toLowerCase().trim(), event);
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
            index < currentIndex
              ? 'completed'
              : index === currentIndex
                ? 'current'
                : 'upcoming';

          const event =
            eventByStage.get(stage.key) ||
            (stage.key === 'ready_for_pickup' ? eventByStage.get('ready_for_dispatch') : undefined);

          const timestamp =
            event?.recordedAt || (index === 0 && createdAt ? createdAt : undefined);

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

                <p className="mt-0.5 text-xs text-slate-500">
                  {event?.note || stage.description}
                </p>

                {timestamp && (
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
