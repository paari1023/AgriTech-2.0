'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { ArrowRight, Check, MapPin, Route as RouteIcon } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import type { DriverSection } from '@/types/driver';
import {
  deliveryStatusLabel,
  formatColomboDateTime,
  formatDistanceKm,
  formatDurationMinutes,
  formatQuantityKg,
} from '../constants';
import { useDriverRoutes } from '../api/hooks';

const DynamicDriverMap = dynamic(() => import('./driver-map').then((mod) => mod.DriverMap), {
  ssr: false,
  loading: () => (
    <div className="drv-map-wrap drv-empty" role="status">
      Loading interactive route map...
    </div>
  ),
});

type DriverRoutesProps = {
  regionLabel: string;
  refreshKey: number;
  onNavigate: (section: DriverSection) => void;
  onOpenStatusUpdate: (delivery: {
    deliveryId: string;
    shipmentCode: string;
    status: string;
    cargoQty?: number;
  }) => void;
};

export function DriverRoutes({ regionLabel, onNavigate, onOpenStatusUpdate }: DriverRoutesProps) {
  const routesQuery = useDriverRoutes();
  const routes = routesQuery.data?.routes ?? [];
  const [selectedId, setSelectedId] = useState<string>('');
  const [expandedStopId, setExpandedStopId] = useState<string | null>(null);
  const loading = routesQuery.isPending;
  const error = routesQuery.error
    ? getErrorMessage(routesQuery.error, 'Unable to load assigned routes.')
    : '';

  const activeRoute = routes.find((rt) => rt.id === selectedId) ?? routes[0] ?? null;

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">My Routes</h1>
          <p className="drv-page-sub">
            View assigned batch routes, stop sequences, and navigation details.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Logistics Network'}</span>
        </div>
      </div>

      {error ? (
        <div className="drv-alert error" role="alert">
          {error}
        </div>
      ) : null}

      {routes.length > 1 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {routes.map((rt) => (
            <button
              key={rt.id}
              type="button"
              className={clsx(rt.id === activeRoute?.id ? 'drv-btn-primary' : 'drv-btn-outline')}
              onClick={() => {
                setSelectedId(rt.id);
                setExpandedStopId(null);
              }}
            >
              {rt.batchCode} ({rt.stopCount} stops)
            </button>
          ))}
        </div>
      ) : null}

      <div className="drv-split-route">
        {/* Left Route & Stop Timeline Card */}
        <section className="drv-card" aria-label="Assigned route stops">
          {loading ? (
            <div className="drv-empty" role="status">
              Loading route details...
            </div>
          ) : !activeRoute ? (
            <div className="drv-empty">
              <RouteIcon size={28} aria-hidden="true" />
              <h3>No assigned routes yet</h3>
              <p style={{ margin: '0 0 14px' }}>
                Accept a transport job to see your batched route and stop sequence here.
              </p>
              <button type="button" className="drv-btn-primary" onClick={() => onNavigate('jobs')}>
                View Available Offers
              </button>
            </div>
          ) : (
            <>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 10,
                }}
              >
                <div>
                  <h2 className="drv-section-title" style={{ fontSize: 15 }}>
                    {activeRoute.batchCode} · {activeRoute.stopCount}{' '}
                    {activeRoute.stopCount === 1 ? 'STOP' : 'STOPS'}
                    {activeRoute.totalDistanceKm > 0
                      ? ` · ${formatDistanceKm(activeRoute.totalDistanceKm).toUpperCase()}`
                      : ''}
                  </h2>
                  <p style={{ margin: '6px 0 2px', fontSize: 12.5, color: '#5f6f62' }}>
                    Produce: {activeRoute.produceSummary || 'Assigned cargo'}
                    {activeRoute.totalCargoKg > 0
                      ? ` · ${formatQuantityKg(activeRoute.totalCargoKg)}`
                      : ''}
                  </p>
                  <p style={{ margin: 0, fontSize: 12.5, color: '#5f6f62' }}>
                    Est. Duration: {formatDurationMinutes(activeRoute.estimatedMinutes)}
                  </p>
                </div>
                <span className="drv-pill green">{deliveryStatusLabel(activeRoute.status)}</span>
              </div>

              <div className="drv-timeline">
                {activeRoute.stops.map((stop) => {
                  const isActive = activeRoute.activeStop?.deliveryId === stop.deliveryId;
                  const isCompleted = stop.status === 'completed';
                  const isExpanded = expandedStopId === stop.deliveryId;
                  return (
                    <div
                      key={stop.deliveryId}
                      className={clsx('drv-stop-item', isActive && 'active')}
                    >
                      <div
                        className={clsx(
                          'drv-stop-num',
                          isCompleted && 'completed',
                          isActive && !isCompleted && 'active',
                        )}
                      >
                        {isCompleted ? <Check size={14} aria-hidden="true" /> : stop.stopOrder}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: 'block', fontSize: 14 }}>
                          {stop.locationLabel}
                        </strong>
                        <span
                          style={{
                            display: 'block',
                            fontSize: 12,
                            color: '#5f6f62',
                            marginBottom: 6,
                          }}
                        >
                          {stop.shipmentCode}
                        </span>
                        <span
                          className={clsx(
                            'drv-pill',
                            isCompleted ? 'green' : isActive ? 'green' : 'neutral',
                          )}
                        >
                          {deliveryStatusLabel(stop.status)}
                        </span>
                        {stop.estimatedArrivalTime ? (
                          <div style={{ marginTop: 4, fontSize: 11.5, color: '#4d6552' }}>
                            {activeRoute.totalDistanceKm > 0 || activeRoute.estimatedMinutes > 0
                              ? `Est. Arrival: ${formatColomboDateTime(stop.estimatedArrivalTime)} (Sri Lanka time)`
                              : 'Est. Arrival: Pending'}
                          </div>
                        ) : null}
                        {isActive ? (
                          <div style={{ marginTop: 6, fontSize: 11.5, color: '#4d6552' }}>
                            Active Stop · Ready for update
                          </div>
                        ) : null}

                        {isExpanded ? (
                          <div
                            style={{
                              marginTop: 10,
                              paddingTop: 10,
                              borderTop: '1px solid rgb(20 77 42 / 10%)',
                              fontSize: 12.5,
                              color: '#46584b',
                              display: 'grid',
                              gap: 4,
                            }}
                          >
                            <div>
                              <strong>Pickup:</strong> {stop.pickupLabel}
                            </div>
                            <div>
                              <strong>Drop-off:</strong> {stop.dropLabel}
                            </div>
                            <div>
                              <strong>Cargo:</strong> {stop.produceSummary} ·{' '}
                              {formatQuantityKg(stop.cargoQty)}
                              {stop.crateCount ? ` (${stop.crateCount} crates)` : ''}
                            </div>
                            <div
                              style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}
                            >
                              {stop.dropPoint ? (
                                <a
                                  href={`https://www.google.com/maps/dir/?api=1&destination=${stop.dropPoint.lat},${stop.dropPoint.lng}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="drv-btn-outline"
                                  style={{
                                    padding: '6px 12px',
                                    fontSize: 12,
                                    textDecoration: 'none',
                                  }}
                                >
                                  Navigate
                                </a>
                              ) : (
                                <span style={{ fontSize: 12, color: '#6b776e' }}>
                                  Exact location not provided
                                </span>
                              )}
                            </div>
                            {!isCompleted ? (
                              <div style={{ marginTop: 6 }}>
                                <button
                                  type="button"
                                  className="drv-btn-outline"
                                  style={{ padding: '6px 12px', fontSize: 12 }}
                                  onClick={() =>
                                    onOpenStatusUpdate({
                                      deliveryId: stop.deliveryId,
                                      shipmentCode: stop.shipmentCode,
                                      status: stop.status,
                                      cargoQty: stop.cargoQty,
                                    })
                                  }
                                >
                                  Update Delivery Status
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {activeRoute.activeStop ? (
                <button
                  type="button"
                  className="drv-btn-primary"
                  style={{ width: '100%' }}
                  onClick={() =>
                    setExpandedStopId((current) =>
                      current === activeRoute.activeStop!.deliveryId
                        ? null
                        : activeRoute.activeStop!.deliveryId,
                    )
                  }
                >
                  <span>
                    {expandedStopId === activeRoute.activeStop.deliveryId
                      ? 'Hide Stop Details'
                      : 'View Stop Details'}
                  </span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              ) : null}
            </>
          )}
        </section>

        {/* Right Route Map Card */}
        <section className="drv-card" aria-label="Route map">
          <div className="drv-map-header">
            <h2 className="drv-section-title">Route Map</h2>
            <span className="drv-pill neutral">
              <span className={clsx('drv-dot', !activeRoute?.currentPosition && 'off')} />
              {activeRoute?.currentPosition
                ? 'Route Preview · GPS Active'
                : 'OpenStreetMap Route View'}
            </span>
          </div>

          <DynamicDriverMap
            stops={activeRoute?.stops ?? []}
            currentPosition={activeRoute?.currentPosition}
            currentLabel={activeRoute?.lastLocationLabel || 'Current Location'}
            overlayTitle={
              activeRoute && activeRoute.totalDistanceKm > 0
                ? `${formatDistanceKm(activeRoute.totalDistanceKm)} route`
                : 'Sri Lanka Dispatch Map'
            }
            overlaySubtitle={
              activeRoute
                ? `${activeRoute.completedStops}/${activeRoute.stopCount} stops completed`
                : 'Stops appear automatically when a route is assigned'
            }
            ariaLabel="Interactive OpenStreetMap route map"
          />
        </section>
      </div>
    </div>
  );
}
