'use client';

import { MapPin } from 'lucide-react';
import { clsx } from 'clsx';
import { getErrorMessage } from '@/lib/format';
import { formatSnapshotTimestamp, formatTonnes } from '../constants';
import { useWarehouseCapacity } from '../api/hooks';

type WarehouseCapacityViewProps = {
  regionLabel: string;
};

export function WarehouseCapacityView({ regionLabel }: WarehouseCapacityViewProps) {
  const capacityQuery = useWarehouseCapacity();
  const cap = capacityQuery.data;
  const loading = capacityQuery.isPending;
  const error = capacityQuery.error
    ? getErrorMessage(capacityQuery.error, 'Unable to load warehouse capacity.')
    : '';

  const tempDisplay =
    cap?.currentTempCelsius !== null && cap?.currentTempCelsius !== undefined
      ? `${cap.currentTempCelsius.toFixed(1)} °C`
      : 'Not reported';
  const tempLabel =
    cap?.tempStatus === 'critical'
      ? 'Temperature alert'
      : cap?.tempStatus === 'warning'
        ? 'Temperature elevated'
        : 'Temperature normal';

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Capacity</h1>
          <p className="drv-page-sub">
            Check available cold and dry space using posted-stock balances only.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Storage Network'}</span>
        </div>
      </div>

      {error ? (
        <div className="drv-alert error" role="alert">
          {error}
        </div>
      ) : null}

      {loading && !cap ? (
        <div className="drv-card drv-empty" role="status">
          Loading posted-stock capacity snapshot...
        </div>
      ) : (
        <>
          {/* Top 3 Metric Cards */}
          <div className="drv-kpi-grid-3">
            <div className="drv-card">
              <div className="drv-kpi-label">Cold space available</div>
              <div className="drv-kpi-row">
                <span className="drv-kpi-value">{formatTonnes(cap?.coldAvailableTonnes ?? 0)}</span>
              </div>
              <div className="drv-kpi-sub">
                {formatTonnes(cap?.coldTotalTonnes ?? 0)} total cold capacity
              </div>
            </div>

            <div className="drv-card">
              <div className="drv-kpi-label">Dry space available</div>
              <div className="drv-kpi-row">
                <span className="drv-kpi-value">{formatTonnes(cap?.dryAvailableTonnes ?? 0)}</span>
              </div>
              <div className="drv-kpi-sub">
                {formatTonnes(cap?.dryTotalTonnes ?? 0)} total dry capacity
              </div>
            </div>

            <div className="drv-card">
              <div className="drv-kpi-label">Temperature</div>
              <div className="drv-kpi-row">
                <span className="drv-kpi-value">{tempDisplay}</span>
              </div>
              <div className="drv-kpi-sub">{tempLabel}</div>
            </div>
          </div>

          {/* Real-time Occupancy Card */}
          <section className="drv-card" aria-labelledby="wh-occupancy-heading">
            <h2 id="wh-occupancy-heading" className="drv-section-title">
              Real-time occupancy
            </h2>
            <p style={{ margin: '4px 0 18px', fontSize: 12.5, color: '#5f6f62' }}>
              Snapshot · {formatSnapshotTimestamp(cap?.snapshotAt)}
            </p>

            <div style={{ display: 'grid', gap: 18 }}>
              <div>
                <div className="drv-toolbar">
                  <strong style={{ fontSize: 13.5 }}>Cold storage</strong>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    {(cap?.coldUsedTonnes ?? 0).toFixed(1)} /{' '}
                    {formatTonnes(cap?.coldTotalTonnes ?? 0)} · {cap?.coldOccupancyPercent ?? 0}%
                  </span>
                </div>
                <div className="drv-progress-track" style={{ height: 10 }}>
                  <div
                    className="drv-progress-fill"
                    style={{ width: `${cap?.coldOccupancyPercent ?? 0}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="drv-toolbar">
                  <strong style={{ fontSize: 13.5 }}>Dry storage</strong>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    {(cap?.dryUsedTonnes ?? 0).toFixed(1)} /{' '}
                    {formatTonnes(cap?.dryTotalTonnes ?? 0)} · {cap?.dryOccupancyPercent ?? 0}%
                  </span>
                </div>
                <div className="drv-progress-track" style={{ height: 10 }}>
                  <div
                    className="drv-progress-fill"
                    style={{ width: `${cap?.dryOccupancyPercent ?? 0}%` }}
                  />
                </div>
              </div>
            </div>

            <div style={{ marginTop: 18 }}>
              <span
                className={clsx(
                  'drv-pill',
                  cap?.tempStatus === 'critical'
                    ? 'danger'
                    : cap?.tempStatus === 'warning'
                      ? 'amber'
                      : 'green',
                )}
              >
                <span className="drv-dot" aria-hidden="true" />
                <span>
                  {tempLabel}
                  {cap?.currentTempCelsius !== null && cap?.currentTempCelsius !== undefined
                    ? ` · ${tempDisplay}`
                    : ''}
                </span>
              </span>
            </div>
          </section>

          {/* Soft Green Availability Callout Banner */}
          <section
            className="drv-active-banner"
            style={{ marginTop: 18, marginBottom: 0 }}
            aria-label="Posted capacity availability summary"
          >
            <div>
              <strong style={{ display: 'block', fontSize: 15, color: '#144d2a' }}>
                Available · {formatTonnes(cap?.coldAvailableTonnes ?? 0)} cold /{' '}
                {formatTonnes(cap?.dryAvailableTonnes ?? 0)} dry
              </strong>
              <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
                Posted stock only. Pending inbound shipments and draft receipts are excluded.
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
