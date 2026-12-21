import { useQuery } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DataTable, type DataTableColumnDef } from '@/components/data-table/data-table';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui';
import { formatCurrency, formatWeightKg, initialsOf } from '@/lib/format';
import { QueryProvider } from '@/lib/query-client';
import { isRoleCode } from '@/lib/roles';
import { buildQueryString } from '@/types/api';

interface SampleListing {
  id: string;
  crop: string;
  price: number;
}

const sampleColumns: DataTableColumnDef<SampleListing>[] = [
  { accessorKey: 'crop', header: 'Crop' },
  {
    accessorKey: 'price',
    header: 'Price',
    cell: ({ row }) => formatCurrency(row.original.price),
  },
];

function SampleQueryConsumer() {
  const { data, isLoading } = useQuery({
    queryKey: ['sample-check'],
    queryFn: async () => ({ status: 'ready' }),
  });
  if (isLoading) return <p>Loading query...</p>;
  return <p>Query status: {data?.status}</p>;
}

describe('Shared frontend foundation (UI primitives, DataTable, TanStack Query, utilities)', () => {
  it('renders QueryProvider and resolves TanStack Query hooks', async () => {
    render(
      <QueryProvider>
        <SampleQueryConsumer />
      </QueryProvider>,
    );
    expect(await screen.findByText('Query status: ready')).toBeInTheDocument();
  });

  it('renders accessible Radix Dialog with trigger and Escape close', async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger asChild>
          <Button>Open Modal</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Action</DialogTitle>
            <DialogDescription>Dialog body content.</DialogDescription>
          </DialogHeader>
          <Badge variant="success">Verified</Badge>
          <Alert variant="info">Ready to save.</Alert>
        </DialogContent>
      </Dialog>,
    );

    await user.click(screen.getByRole('button', { name: 'Open Modal' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Confirm Action')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('supports sorting, empty state, and server pagination in DataTable', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    const rows: SampleListing[] = [
      { id: '1', crop: 'Tomatoes', price: 320 },
      { id: '2', crop: 'Carrots', price: 450 },
    ];

    render(
      <DataTable
        columns={sampleColumns}
        data={rows}
        pageMeta={{
          page: 1,
          limit: 2,
          totalItems: 4,
          totalPages: 2,
          hasNext: true,
          hasPrev: false,
        }}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText('Tomatoes')).toBeInTheDocument();
    expect(screen.getByText('Carrots')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    await user.click(screen.getByRole('button', { name: /Crop/i }));
    const bodyRows = screen.getAllByRole('row').slice(1);
    expect(bodyRows[0]).toHaveTextContent('Carrots');
  });

  it('formats shared utilities and builds query strings cleanly', () => {
    expect(initialsOf('Paramee Ekanayake')).toBe('PE');
    expect(initialsOf('')).toBe('AG');
    expect(formatWeightKg(1250)).toContain('1,250');
    expect(isRoleCode('farmer')).toBe(true);
    expect(isRoleCode('unknown_role')).toBe(false);
    expect(buildQueryString({ page: 2, limit: 20, q: 'rice', empty: '' })).toBe(
      '?page=2&limit=20&q=rice',
    );
  });
});
