'use client';

import { useMemo, useState } from 'react';
import { FileSpreadsheet, MapPin, Search } from 'lucide-react';
import { DataTable, type DataTableColumnDef } from '@/components/data-table/data-table';
import { Alert, Badge } from '@/components/ui';
import { getErrorMessage } from '@/lib/format';
import type { StockMovement } from '@/types/warehouse';
import { formatDayMonth, formatKg } from '../constants';
import { warehouseApi } from '../services/warehouse-api';
import { usePostedMovements } from '../api/hooks';

type WarehouseInventoryReportsViewProps = {
  regionLabel: string;
};

export function WarehouseInventoryReportsView({ regionLabel }: WarehouseInventoryReportsViewProps) {
  const [query, setQuery] = useState('');
  const [movementType, setMovementType] = useState('all');
  const movementsQuery = usePostedMovements({ q: query, type: movementType });
  const movements = movementsQuery.data?.movements ?? [];
  const loading = movementsQuery.isPending;
  const error = movementsQuery.error
    ? getErrorMessage(movementsQuery.error, 'Unable to load posted inventory movements.')
    : '';
  const columns = useMemo<DataTableColumnDef<StockMovement>[]>(
    () => [
      {
        accessorKey: 'movementCode',
        header: 'Movement / lot',
        cell: ({ row }) => (
          <span style={{ fontWeight: 600 }}>
            {row.original.movementCode}
            {row.original.lotRef ? ` · ${row.original.lotRef}` : ''}
          </span>
        ),
      },
      {
        accessorKey: 'movementType',
        header: 'Type',
        cell: ({ row }) => (
          <Badge variant={row.original.movementType === 'in' ? 'success' : 'warning'}>
            {row.original.movementType === 'in' ? 'Stock-in' : 'Stock-out'} ·{' '}
            {formatDayMonth(row.original.recordedAt)}
          </Badge>
        ),
      },
      {
        accessorKey: 'quantityKg',
        header: 'Quantity',
        cell: ({ row }) =>
          `${formatKg(row.original.quantityKg)}${row.original.commodity ? ` ${row.original.commodity}` : ''}`,
      },
      {
        accessorKey: 'balanceAfterKg',
        header: 'Balance / bay',
        cell: ({ row }) =>
          `${row.original.balanceAfterKg !== null && row.original.balanceAfterKg !== undefined ? formatKg(row.original.balanceAfterKg) : '—'}${row.original.bayLabel ? ` · ${row.original.bayLabel}` : ''}`,
      },
    ],
    [],
  );

  return (
    <div>
      <div className="drv-page-header">
        <div>
          <h1 className="drv-page-title">Inventory &amp; Reports</h1>
          <p className="drv-page-sub">
            Review posted inventory movements, lot tracking, and generate stock reports.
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

      <section className="drv-card" aria-labelledby="wh-movements-heading">
        <div className="drv-toolbar">
          <h2 id="wh-movements-heading" className="drv-section-title">
            Posted inventory movements
          </h2>
          <div className="drv-filter-group">
            <div style={{ position: 'relative', minWidth: 210 }}>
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
                aria-label="Search lots or bays"
                placeholder="Search lots or bays..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <select
              className="drv-select"
              style={{ width: 'auto', minWidth: 132 }}
              aria-label="Filter movement type"
              value={movementType}
              onChange={(event) => setMovementType(event.target.value)}
            >
              <option value="all">Filter: All</option>
              <option value="in">Stock-in</option>
              <option value="out">Stock-out</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={movements}
          isLoading={loading && movements.length === 0}
          emptyTitle="No posted inventory movements yet"
          emptyDescription="Record posted Stock-in or Stock-out transactions in Receiving & Stock Movements to populate this ledger."
        />

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
          <a
            href={warehouseApi.reportUrl({ q: query, type: movementType })}
            download="agritech-inventory-movements.csv"
            className="drv-btn-primary"
          >
            <FileSpreadsheet size={15} aria-hidden="true" />
            <span>Generate Inventory Report</span>
          </a>
        </div>
      </section>
    </div>
  );
}
