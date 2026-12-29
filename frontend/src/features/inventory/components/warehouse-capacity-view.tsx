'use client';

import { useState } from 'react';
import { Package } from 'lucide-react';
import { clsx } from 'clsx';
import { Alert, Badge, Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import {
  formatFullDate,
  formatKg,
  formatSnapshotTimestamp,
  formatTonnes,
} from '../constants';
import { useApproveDeallocation, useWarehouseCapacity } from '../api/hooks';

type WarehouseCapacityViewProps = {
  warehouseId?: string;
};

export function WarehouseCapacityView({ warehouseId }: WarehouseCapacityViewProps) {
  const capacityQuery = useWarehouseCapacity(warehouseId);
  const approveDeallocMutation = useApproveDeallocation();
  const cap = capacityQuery.data;
  const loading = capacityQuery.isPending;
  const [actionError, setActionError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const loadError = capacityQuery.error
    ? getErrorMessage(capacityQuery.error, 'Unable to load warehouse capacity.')
    : '';

  const allocatedUnits = cap?.allocatedUnits ?? [];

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

  async function handleApproveDeallocate(bookingId: string) {
    setActionError('');
    setFeedback('');
    setApprovingId(bookingId);
    try {
      await approveDeallocMutation.mutateAsync(bookingId);
      setFeedback('Storage unit deallocation approved.');
    } catch (problem) {
      setActionError(getErrorMessage(problem, 'Unable to approve storage deallocation.'));
    } finally {
      setApprovingId(null);
    }
  }

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Capacity</h1>
          <p className="drv-page-sub">
            Check available cold and dry space and manage allocated storage unit areas.
          </p>
        </div>
      </div>

      {loadError || actionError ? (
        <Alert variant="error" className="mb-4">
          {actionError || loadError}
        </Alert>
      ) : null}
      {feedback ? (
        <Alert variant="success" className="mb-4">
          {feedback}
        </Alert>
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

          {/* Allocated Storage Unit Areas */}
          <section
            className="drv-card"
            style={{ marginTop: 18 }}
            aria-labelledby="wh-allocated-units-heading"
          >
            <div className="drv-toolbar">
              <div>
                <h2 id="wh-allocated-units-heading" className="drv-section-title">
                  Allocated storage unit areas
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#5f6f62' }}>
                  Active storage unit allocations and buyer deallocation requests.
                </p>
              </div>
              <Badge variant="neutral">{allocatedUnits.length} allocated</Badge>
            </div>

            {allocatedUnits.length === 0 ? (
              <div className="drv-empty" style={{ padding: '24px 12px' }}>
                <Package size={24} aria-hidden="true" />
                <h3>No allocated storage unit areas</h3>
                <p style={{ margin: 0, fontSize: 12.5 }}>
                  Allocated storage bays and buyer deallocation requests will appear here as cards.
                </p>
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                  gap: 14,
                  marginTop: 14,
                }}
              >
                {allocatedUnits.map((unit) => {
                  const needsDeallocApproval =
                    Boolean(unit.deallocationRequested) ||
                    unit.status.toLowerCase() === 'deallocation_requested';
                  const isApproving = approvingId === unit.id;

                  return (
                    <div
                      key={unit.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 12,
                        padding: 16,
                        borderRadius: 10,
                        border: needsDeallocApproval
                          ? '1px solid #d99b26'
                          : '1px solid #d6e0d7',
                        background: '#fffdf8',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <strong style={{ fontSize: 15, color: '#1b281e' }}>
                            {unit.bayCode}
                          </strong>
                          <Badge variant={needsDeallocApproval ? 'warning' : 'success'}>
                            {needsDeallocApproval ? 'Deallocation Requested' : unit.status}
                          </Badge>
                        </div>

                        <div style={{ fontSize: 12.5, color: '#5f6f62' }}>
                          {unit.bookingCode} ·{' '}
                          {unit.storageKind === 'cold' ? 'Cold storage' : 'Dry storage'}
                        </div>

                        <div style={{ fontSize: 13.5, fontWeight: 600, color: '#1b281e' }}>
                          Allocated: {formatKg(unit.allocatedQtyKg || unit.requestedQtyKg)}
                        </div>

                        {unit.fromDate || unit.toDate ? (
                          <div style={{ fontSize: 12, color: '#5f6f62' }}>
                            {formatFullDate(unit.fromDate)} — {formatFullDate(unit.toDate)}
                          </div>
                        ) : null}

                        {unit.notes ? (
                          <div style={{ fontSize: 12, color: '#5f6f62' }}>{unit.notes}</div>
                        ) : null}
                      </div>

                      {needsDeallocApproval ? (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={isApproving}
                          onClick={() => void handleApproveDeallocate(unit.id)}
                        >
                          {isApproving ? 'Approving...' : 'Approve Deallocate'}
                        </Button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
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
