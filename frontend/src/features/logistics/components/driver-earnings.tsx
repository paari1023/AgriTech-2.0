'use client';

import { useMemo, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { DataTable, type DataTableColumnDef } from '@/components/data-table/data-table';
import { Alert, Badge } from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import type { EarningsEntry } from '@/types/driver';
import {
  deliveryStatusLabel,
  formatCurrency,
  formatDistanceKm,
  formatQuantityKg,
  formatShortDate,
} from '../constants';
import { useDriverEarnings } from '../api/hooks';

type DriverEarningsProps = {
  regionLabel: string;
  refreshKey: number;
};

export function DriverEarnings({ regionLabel }: DriverEarningsProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const earningsQuery = useDriverEarnings({ q: query, status: statusFilter });
  const earnings = earningsQuery.data ?? null;
  const loading = earningsQuery.isPending;
  const error = earningsQuery.error
    ? getErrorMessage(earningsQuery.error, 'Unable to load earnings ledger.')
    : '';

  const currency = earnings?.currency || 'LKR';
  const columns = useMemo<DataTableColumnDef<EarningsEntry>[]>(
    () => [
      {
        accessorKey: 'shipmentCode',
        header: 'Reference / Route',
        cell: ({ row }) => (
          <>
            <strong style={{ fontWeight: 600 }}>{row.original.shipmentCode}</strong> ·{' '}
            {row.original.routeLabel}
          </>
        ),
      },
      {
        accessorKey: 'date',
        header: 'Date',
        cell: ({ row }) => formatShortDate(row.original.date),
      },
      {
        accessorKey: 'produceSummary',
        header: 'Produce',
        cell: ({ row }) =>
          `${row.original.produceSummary} · ${formatQuantityKg(row.original.cargoQty)}`,
      },
      {
        accessorKey: 'distanceKm',
        header: 'Distance',
        cell: ({ row }) => formatDistanceKm(row.original.distanceKm),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => (
          <Badge
            variant={
              row.original.status === 'completed'
                ? 'success'
                : row.original.status === 'paid_out'
                  ? 'default'
                  : 'warning'
            }
          >
            {deliveryStatusLabel(row.original.status)}
          </Badge>
        ),
      },
      {
        accessorKey: 'amount',
        header: 'Amount',
        cell: ({ row }) => (
          <span style={{ fontWeight: 600 }}>
            {formatCurrency(row.original.amount, row.original.currency)}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Earnings &amp; Transactions</h1>
          <p className="drv-page-sub">
            Track completed transport earnings, pending payouts, and transaction history.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Logistics Network'}</span>
        </div>
      </div>

      {error ? (
        <Alert variant="error" className="mb-4">
          {error}
        </Alert>
      ) : null}

      <div className="drv-kpi-grid-3">
        <div className="drv-card">
          <div className="drv-kpi-label">Total Earnings</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {formatCurrency(earnings?.totalEarnings ?? 0, currency)}
            </span>
          </div>
          <div className="drv-kpi-sub">
            {earnings?.completedJobsCount ?? 0} completed transport{' '}
            {(earnings?.completedJobsCount ?? 0) === 1 ? 'job' : 'jobs'}
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Pending Verification</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {formatCurrency(earnings?.pendingVerification ?? 0, currency)}
            </span>
          </div>
          <div className="drv-kpi-sub">
            {earnings?.activeJobsCount ?? 0} active{' '}
            {(earnings?.activeJobsCount ?? 0) === 1 ? 'job' : 'jobs'} in progress
          </div>
        </div>

        <div className="drv-card">
          <div className="drv-kpi-label">Last Payout</div>
          <div className="drv-kpi-row">
            <span className="drv-kpi-value">
              {formatCurrency(earnings?.lastPayoutAmount ?? 0, currency)}
            </span>
          </div>
          <div className="drv-kpi-sub">
            {earnings?.lastPayoutDate
              ? `Paid on ${formatShortDate(earnings.lastPayoutDate)}${
                  earnings.lastPayoutMethod ? ` · ${earnings.lastPayoutMethod}` : ''
                }`
              : 'No payout settled yet'}
          </div>
        </div>
      </div>

      <section className="drv-card" aria-labelledby="drv-ledger-heading">
        <div className="drv-toolbar">
          <h2 id="drv-ledger-heading" className="drv-section-title">
            Payout &amp; Earnings Ledger
          </h2>
          <div className="drv-filter-group">
            <div style={{ position: 'relative', minWidth: 220 }}>
              <Search
                size={15}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 11,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#5f6f62',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="search"
                className="drv-input"
                style={{ paddingLeft: 34 }}
                aria-label="Search by route or job ID"
                placeholder="Search by route / job ID..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <select
              className="drv-select"
              style={{ width: 'auto', minWidth: 148 }}
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="paid_out">Paid Out</option>
              <option value="pending">Pending</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={earnings?.entries ?? []}
          isLoading={loading && !earnings}
          emptyTitle="No ledger entries found"
          emptyDescription={
            query || statusFilter !== 'all'
              ? 'Try clearing your search or status filter.'
              : 'Completed delivery earnings and payout settlements will appear here.'
          }
        />
      </section>
    </div>
  );
}
