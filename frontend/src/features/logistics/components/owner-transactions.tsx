'use client';

import { useMemo, useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import { clsx } from 'clsx';
import { DataTable, type DataTableColumnDef } from '@/components/data-table/data-table';
import { Alert, Badge } from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import type { VehicleRental } from '@/types/vehicle-owner';
import { formatCurrency, formatDateTime, formatShortDate } from '../constants';
import { useOwnerTransactions } from '../api/hooks';

type OwnerTransactionsProps = {
  regionLabel: string;
  refreshKey: number;
};

function paymentStatusLabel(status: string): string {
  switch (status) {
    case 'paid_out':
      return 'Paid Out';
    case 'released':
      return 'Released';
    case 'held':
      return 'Held';
    default:
      return status;
  }
}

function actionLabelForPayment(status: string): string {
  switch (status) {
    case 'paid_out':
      return 'View Receipt';
    case 'released':
      return 'Details';
    default:
      return 'Policy Info';
  }
}

export function OwnerTransactions({ regionLabel }: OwnerTransactionsProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateRange, setDateRange] = useState('all');
  const transactionsQuery = useOwnerTransactions({
    q: query,
    status: statusFilter,
    range: dateRange,
  });
  const data = transactionsQuery.data ?? null;
  const [selectedEntry, setSelectedEntry] = useState<VehicleRental | null>(null);
  const loading = transactionsQuery.isPending;
  const error = transactionsQuery.error
    ? getErrorMessage(transactionsQuery.error, 'Unable to load transactions.')
    : '';

  const columns = useMemo<DataTableColumnDef<VehicleRental>[]>(
    () => [
      {
        accessorKey: 'rentalCode',
        header: 'Rental / Vehicle',
        cell: ({ row }) => (
          <span style={{ fontWeight: 600 }}>
            {row.original.rentalCode} · {row.original.vehicleNo}
          </span>
        ),
      },
      { accessorKey: 'renterName', header: 'Renter' },
      {
        id: 'date',
        accessorFn: (entry) => entry.paidOutAt ?? entry.handoverAt ?? entry.startAt,
        header: 'Date',
        cell: ({ row }) =>
          formatShortDate(
            row.original.paidOutAt ?? row.original.handoverAt ?? row.original.startAt,
          ),
      },
      {
        accessorKey: 'totalAmount',
        header: 'Amount',
        cell: ({ row }) => (
          <span style={{ fontWeight: 600 }}>
            + {formatCurrency(row.original.totalAmount, row.original.currency)}
          </span>
        ),
      },
      {
        accessorKey: 'paymentStatus',
        header: 'Payment Status',
        cell: ({ row }) => (
          <Badge
            variant={
              row.original.paymentStatus === 'paid_out'
                ? 'success'
                : row.original.paymentStatus === 'released'
                  ? 'default'
                  : 'warning'
            }
          >
            {paymentStatusLabel(row.original.paymentStatus)}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: 'Actions',
        enableSorting: false,
        cell: ({ row }) => (
          <button
            type="button"
            className="drv-btn-link"
            onClick={() => setSelectedEntry(row.original)}
          >
            {actionLabelForPayment(row.original.paymentStatus)}
          </button>
        ),
      },
    ],
    [],
  );

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Transactions</h1>
          <p className="drv-page-sub">
            Track recorded vehicle rental earnings, held escrow funds, and completed payouts in LKR.
          </p>
        </div>
        <div className="drv-region-pill">
          <MapPin size={14} aria-hidden="true" />
          <span>{regionLabel || 'Sri Lanka Fleet Network'}</span>
        </div>
      </div>

      {error ? (
        <Alert variant="error" className="mb-4">
          {error}
        </Alert>
      ) : null}

      <section className="drv-card" aria-labelledby="owner-ledger-heading">
        <h2 id="owner-ledger-heading" className="drv-section-title">
          Rental Earnings &amp; Payout Ledger
        </h2>

        <div className="drv-toolbar" style={{ marginTop: 14 }}>
          <div style={{ position: 'relative', flex: '1 1 280px' }}>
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
              aria-label="Search rental ID or vehicle plate"
              placeholder="Search rental ID or vehicle plate..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="drv-filter-group">
            <select
              className="drv-select"
              style={{ width: 'auto', minWidth: 132 }}
              aria-label="Filter by date range"
              value={dateRange}
              onChange={(event) => setDateRange(event.target.value)}
            >
              <option value="all">All Dates</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
            </select>
            <select
              className="drv-select"
              style={{ width: 'auto', minWidth: 140 }}
              aria-label="Filter by payment status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="held">Held</option>
              <option value="released">Released</option>
              <option value="paid_out">Paid Out</option>
            </select>
          </div>
        </div>

        <div className="drv-filter-pills" role="group" aria-label="Quick status filters">
          {[
            { value: 'all', label: 'All Records' },
            { value: 'held', label: 'Held' },
            { value: 'released', label: 'Released' },
            { value: 'paid_out', label: 'Paid Out' },
          ].map((pill) => (
            <button
              key={pill.value}
              type="button"
              className={clsx('drv-filter-pill', statusFilter === pill.value && 'active')}
              onClick={() => setStatusFilter(pill.value)}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <DataTable
          columns={columns}
          data={data?.entries ?? []}
          isLoading={loading && !data}
          emptyTitle="No recorded rental transactions yet"
          emptyDescription={
            query || statusFilter !== 'all' || dateRange !== 'all'
              ? 'Try clearing your search or filters.'
              : 'Approved and completed vehicle rental payouts will appear here.'
          }
        />
      </section>

      {/* Pending Rental Offers (Not Yet Earned) */}
      <section className="drv-card" style={{ marginTop: 18 }} aria-label="Pending rental offers">
        <div className="drv-toolbar">
          <h2 className="drv-section-title">Pending Rental Offers (Not Yet Earned)</h2>
          <span className="drv-pill amber">Awaiting Approval</span>
        </div>

        {data && data.pendingOffers.length > 0 ? (
          <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
            {data.pendingOffers.map((offer) => (
              <p key={offer.id} style={{ margin: 0, fontSize: 13.5, color: '#5f6f62' }}>
                <strong style={{ color: '#1b281e' }}>
                  {offer.rentalCode} · {offer.vehicleNo}
                </strong>{' '}
                · {formatCurrency(offer.totalAmount, offer.currency)} offered · awaiting owner
                approval, not earned, not paid
              </p>
            ))}
          </div>
        ) : (
          <p style={{ margin: '10px 0 0', fontSize: 13, color: '#5f6f62' }}>
            No pending rental offers awaiting owner approval.
          </p>
        )}
      </section>

      {selectedEntry ? (
        <div
          className="drv-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-tx-detail-title"
        >
          <div className="drv-modal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 id="owner-tx-detail-title" className="drv-section-title">
                {selectedEntry.rentalCode} · {paymentStatusLabel(selectedEntry.paymentStatus)}
              </h2>
              <button
                type="button"
                className="drv-notif-btn"
                aria-label="Close modal"
                onClick={() => setSelectedEntry(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="drv-telemetry-list" style={{ marginTop: 14 }}>
              <div className="drv-telemetry-item">
                <small>Vehicle</small>
                <strong>
                  {selectedEntry.vehicleName} ({selectedEntry.vehicleNo})
                </strong>
              </div>
              <div className="drv-telemetry-item">
                <small>Renter</small>
                <strong>{selectedEntry.renterName}</strong>
              </div>
              <div className="drv-telemetry-item">
                <small>Rental Amount</small>
                <strong>{formatCurrency(selectedEntry.totalAmount, selectedEntry.currency)}</strong>
              </div>
              <div className="drv-telemetry-item">
                <small>Rental Window</small>
                <strong>
                  {formatDateTime(selectedEntry.startAt)} → {formatDateTime(selectedEntry.endAt)}
                </strong>
              </div>
              {selectedEntry.receiptReference ? (
                <div className="drv-telemetry-item">
                  <small>Receipt Reference</small>
                  <strong>{selectedEntry.receiptReference}</strong>
                </div>
              ) : null}
              <div className="drv-notice-box">
                {selectedEntry.paymentStatus === 'held'
                  ? 'Rental funds are held in escrow until the vehicle return inspection is confirmed.'
                  : selectedEntry.paymentStatus === 'released'
                    ? 'Escrow funds have been released following vehicle return and are queued for payout settlement.'
                    : 'Payout settlement has been completed and recorded in your AgriTech ledger.'}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="drv-btn-outline"
                onClick={() => setSelectedEntry(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
