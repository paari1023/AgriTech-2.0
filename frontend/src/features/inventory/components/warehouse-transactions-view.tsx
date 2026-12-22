'use client';

import { useMemo, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { clsx } from 'clsx';
import { DataTable, type DataTableColumnDef } from '@/components/data-table/data-table';
import { Alert, Badge } from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import type { StorageFeeTransaction } from '@/types/warehouse';
import { formatFullDate, formatKg, formatLkr } from '../constants';
import { useWarehouseTransactions } from '../api/hooks';

type WarehouseTransactionsViewProps = {
  regionLabel: string;
};

export function WarehouseTransactionsView({ regionLabel }: WarehouseTransactionsViewProps) {
  const [query, setQuery] = useState('');
  const [dateRange, setDateRange] = useState('all');
  const [feeType, setFeeType] = useState('storage_booking_fees');
  const [statusFilter, setStatusFilter] = useState('all');
  const transactionsQuery = useWarehouseTransactions({
    q: query,
    range: dateRange,
    type: feeType,
    status: statusFilter,
  });
  const data = transactionsQuery.data;
  const loading = transactionsQuery.isPending;
  const error = transactionsQuery.error
    ? getErrorMessage(transactionsQuery.error, 'Unable to load storage fee ledger.')
    : '';
  const columns = useMemo<DataTableColumnDef<StorageFeeTransaction>[]>(
    () => [
      {
        accessorKey: 'reference',
        header: 'Transaction / booking',
        cell: ({ row }) => (
          <span style={{ fontWeight: 600 }}>
            {row.original.reference} · {row.original.bookingCode}
          </span>
        ),
      },
      {
        accessorKey: 'date',
        header: 'Date',
        cell: ({ row }) => formatFullDate(row.original.date),
      },
      {
        accessorKey: 'amount',
        header: 'Amount / direction',
        cell: ({ row }) => (
          <span style={{ fontWeight: 600 }}>
            + {formatLkr(row.original.amount, row.original.currency)} ({row.original.direction})
          </span>
        ),
      },
      {
        accessorKey: 'paymentStatus',
        header: 'Payment status',
        cell: ({ row }) => (
          <Badge variant={row.original.paymentStatus === 'pending' ? 'warning' : 'success'}>
            {row.original.paymentStatus}
          </Badge>
        ),
      },
      {
        accessorKey: 'paymentMethod',
        header: 'Actions',
        cell: ({ row }) => (
          <span style={{ fontSize: 12.5, color: '#5f6f62' }}>
            {row.original.paymentMethod || 'Recorded'}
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
          <h1 className="drv-page-title">Transaction History</h1>
          <p className="drv-page-sub">
            Track recorded storage fee payments and verified booking transaction records.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Storage Network'}</span>
        </div>
      </div>

      {error ? (
        <Alert variant="error" className="mb-4">
          {error}
        </Alert>
      ) : null}

      {/* Card 1 — Storage Fee Ledger */}
      <section className="drv-card" aria-labelledby="wh-ledger-heading">
        <h2 id="wh-ledger-heading" className="drv-section-title">
          Storage fee ledger
        </h2>

        <div className="drv-toolbar" style={{ marginTop: 14 }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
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
              aria-label="Search booking or reference"
              placeholder="Search booking or reference"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="drv-filter-group">
            <select
              className="drv-select"
              style={{ width: 'auto', minWidth: 120 }}
              aria-label="Date range"
              value={dateRange}
              onChange={(event) => setDateRange(event.target.value)}
            >
              <option value="all">All dates</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </select>

            <select
              className="drv-select"
              style={{ width: 'auto', minWidth: 168 }}
              aria-label="Fee type"
              value={feeType}
              onChange={(event) => setFeeType(event.target.value)}
            >
              <option value="storage_booking_fees">Storage booking fees</option>
              <option value="all">All fee types</option>
            </select>

            <select
              className="drv-select"
              style={{ width: 'auto', minWidth: 128 }}
              aria-label="Payment status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="incoming">Incoming</option>
              <option value="pending">Pending</option>
              <option value="verified">Verified</option>
            </select>
          </div>
        </div>

        <div className="drv-filter-pills" role="group" aria-label="Quick payment filters">
          {[
            { value: 'all', label: 'All payments' },
            { value: 'incoming', label: 'Incoming' },
            { value: 'pending', label: 'Pending' },
            { value: 'verified', label: 'Verified' },
          ].map((chip) => (
            <button
              key={chip.value}
              type="button"
              className={clsx('drv-filter-pill', statusFilter === chip.value && 'active')}
              onClick={() => setStatusFilter(chip.value)}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <DataTable
          columns={columns}
          data={data?.entries ?? []}
          isLoading={loading && !data}
          emptyTitle="No verified storage fee receipts"
          emptyDescription="Verified transaction records will appear once storage bookings are confirmed and paid."
        />
      </section>

      {/* Card 2 — Future Booking Context */}
      <section className="drv-card" style={{ marginTop: 18 }} aria-label="Future booking context">
        <div className="drv-toolbar">
          <h2 className="drv-section-title">Future booking context—not revenue</h2>
          <span className="drv-pill amber">Not Yet Transferred</span>
        </div>

        {data && data.futureBookings.length > 0 ? (
          <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
            {data.futureBookings.map((bk) => (
              <p key={bk.id} style={{ margin: 0, fontSize: 13.5, color: '#1b281e' }}>
                <strong>{bk.warehouseCode}</strong> · planned {formatKg(bk.requestedQtyKg)} /{' '}
                {bk.durationDays} days · {formatLkr(bk.plannedFee, bk.currency)} · booking
                unconfirmed, not paid
              </p>
            ))}
          </div>
        ) : (
          <p style={{ margin: '10px 0 0', fontSize: 13, color: '#5f6f62' }}>
            No unconfirmed future storage bookings queued right now.
          </p>
        )}
        <p style={{ margin: '6px 0 0', fontSize: 12, color: '#5f6f62' }}>
          Estimated fees shown for planned buyer inquiries only. No payment has been processed.
        </p>
      </section>
    </div>
  );
}
