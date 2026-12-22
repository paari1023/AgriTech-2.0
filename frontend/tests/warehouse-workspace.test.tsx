import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WarehouseWorkspace } from '@/features/inventory/components/warehouse-workspace';
import type { UserProfile } from '@/types/auth';

const operatorUser: UserProfile = {
  id: '44444444-4444-4444-4444-444444444444',
  name: 'D. Senanayake',
  mobile: '+94774567890',
  status: 'active',
  roles: ['warehouse_operator', 'driver'],
  permissions: [],
};

const settingsFixture = {
  operator: {
    userId: operatorUser.id,
    name: 'D. Senanayake',
    mobile: '+94774567890',
    email: 'senanayake@harvestlink.lk',
    district: 'Matale',
    city: 'Dambulla',
    verificationStatus: 'verified',
    documents: [],
  },
  warehouse: {
    id: 'wh-1',
    warehouseCode: 'WH-008',
    warehouseName: 'Dambulla Cold Store',
    operatorOrganization: 'Harvest Link Logistics (Pvt) Ltd',
    address: '12 Market Road, Dambulla',
    registrationNumber: 'WH-008 / MAT / 2026',
    coldCapacityTonnes: 10,
    dryCapacityTonnes: 20,
    coldTempRange: '2–8 °C',
    totalCapacityTonnes: 30,
    verificationStatus: 'verified',
    verifiedAt: '2026-10-15T00:00:00Z',
    verifiedAuthority: 'Consumer Affairs Authority',
    currentTempCelsius: 4.2,
    tempStatus: 'normal',
    availability: true,
  },
  capacity: {
    warehouseCode: 'WH-008',
    coldTotalTonnes: 10,
    coldUsedTonnes: 6,
    coldAvailableTonnes: 4,
    coldOccupancyPercent: 60,
    dryTotalTonnes: 20,
    dryUsedTonnes: 12,
    dryAvailableTonnes: 8,
    dryOccupancyPercent: 60,
    totalCapacityTonnes: 30,
    totalUsedTonnes: 18,
    totalOccupancyPercent: 60,
    currentTempCelsius: 4.2,
    tempStatus: 'normal',
    snapshotAt: '2026-10-22T10:30:00Z',
  },
  bays: [
    {
      id: 'bay-1',
      bayCode: 'C-01',
      type: 'Cold storage',
      storageKind: 'cold',
      capacityKg: 10000,
      currentStockKg: 6000,
      availability: true,
    },
  ],
  unreadNotifications: 2,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('WarehouseWorkspace', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/dashboard/inventory');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('navigates across all 5 Warehouse Operator screens and submits forms', async () => {
    const user = userEvent.setup();
    const onSwitchRole = vi.fn();
    const onLogout = vi.fn().mockResolvedValue(undefined);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/inventory/warehouse/settings' && method === 'GET') {
        return jsonResponse(settingsFixture);
      }
      if (url === '/api/inventory/warehouse/settings' && method === 'PUT') {
        return jsonResponse(settingsFixture);
      }
      if (url === '/api/inventory/warehouse/receiving' && method === 'GET') {
        return jsonResponse({
          warehouse: settingsFixture.warehouse,
          bays: settingsFixture.bays,
          draftReceipts: [],
          plannedBooking: {
            id: 'bkg-1',
            bookingCode: 'BKG-001',
            warehouseCode: 'WH-008',
            requestedQtyKg: 500,
            durationDays: 7,
            plannedFee: 6000,
            currency: 'LKR',
            status: 'requested',
            providerPaymentState: 'awaiting_booking',
            escrowStatus: 'terms_not_confirmed',
          },
        });
      }
      if (url === '/api/inventory/warehouse/receiving/goods' && method === 'POST') {
        return jsonResponse(
          {
            movement: {
              id: 'mov-new',
              movementCode: 'MOV-091',
              lotRef: 'LOT-035',
              commodity: 'okra',
              movementType: 'in',
              postingStatus: 'draft',
              quantityKg: 300,
              bayLabel: 'Dry bay D-03',
              storageKind: 'dry',
              recordedAt: '2026-10-22T09:00:00Z',
            },
          },
          201,
        );
      }
      if (url === '/api/inventory/warehouse/capacity' && method === 'GET') {
        return jsonResponse(settingsFixture.capacity);
      }
      if (url.startsWith('/api/inventory/warehouse/movements') && method === 'GET') {
        return jsonResponse({
          movements: [
            {
              id: 'mov-88',
              movementCode: 'MOV-088',
              lotRef: 'LOT-030',
              commodity: 'rice',
              movementType: 'in',
              postingStatus: 'posted',
              quantityKg: 1200,
              balanceAfterKg: 1200,
              bayLabel: 'D-01',
              storageKind: 'dry',
              recordedAt: '2026-10-20T08:00:00Z',
            },
          ],
        });
      }
      if (url.startsWith('/api/inventory/warehouse/transactions') && method === 'GET') {
        return jsonResponse({
          currency: 'LKR',
          entries: [],
          futureBookings: [
            {
              id: 'bkg-1',
              bookingCode: 'BKG-001',
              warehouseCode: 'WH-008',
              requestedQtyKg: 500,
              durationDays: 7,
              plannedFee: 6000,
              currency: 'LKR',
              status: 'requested',
              providerPaymentState: 'awaiting_booking',
              escrowStatus: 'terms_not_confirmed',
            },
          ],
        });
      }
      return jsonResponse({ error: `Unhandled ${method} ${url}` }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <WarehouseWorkspace
        user={operatorUser}
        roles={['warehouse_operator', 'driver']}
        activeRole="warehouse_operator"
        onSwitchRole={onSwitchRole}
        onLogout={onLogout}
      />,
    );

    // Screen 1: Warehouse Settings
    expect(await screen.findByRole('heading', { name: 'Warehouse Settings' })).toBeInTheDocument();
    expect(await screen.findByText('WH-008')).toBeInTheDocument();
    expect(screen.getByText('30.0 t')).toBeInTheDocument();
    expect(screen.getByText('60%')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save Warehouse & Capacity Settings' }));
    expect(await screen.findByText('Warehouse and capacity settings saved.')).toBeInTheDocument();

    // Screen 2: Receiving & Stock Movements
    await user.click(screen.getByRole('button', { name: /Receiving & Stock Movements/i }));
    expect(
      await screen.findByRole('heading', { name: 'Receiving & Stock Movements' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('LKR 6,000')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Received quantity (kg)'), '300');
    await user.type(screen.getByLabelText('Storage bay', { selector: '#gr-bay' }), 'Dry bay D-03');
    await user.click(screen.getByRole('button', { name: 'Record Goods Received' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/inventory/warehouse/receiving/goods',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Screen 3: Capacity
    await user.click(screen.getByRole('button', { name: 'Capacity' }));
    expect(await screen.findByRole('heading', { name: 'Capacity' })).toBeInTheDocument();
    expect(await screen.findByText('4.0 t')).toBeInTheDocument();
    expect(screen.getByText('8.0 t')).toBeInTheDocument();
    expect(screen.getByText('4.2 °C')).toBeInTheDocument();

    // Screen 4: Inventory & Reports
    await user.click(screen.getByRole('button', { name: /Inventory & Reports/i }));
    expect(await screen.findByRole('heading', { name: 'Inventory & Reports' })).toBeInTheDocument();
    expect(await screen.findByText('MOV-088 · LOT-030')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Generate Inventory Report/i })).toHaveAttribute(
      'href',
      '/api/inventory/warehouse/report',
    );

    // Screen 5: Transaction History
    await user.click(screen.getByRole('button', { name: 'Transaction History' }));
    expect(await screen.findByRole('heading', { name: 'Transaction History' })).toBeInTheDocument();
    expect(await screen.findByText('No verified storage fee receipts')).toBeInTheDocument();
    expect(screen.getByText('Future booking context—not revenue')).toBeInTheDocument();

    // Role switcher
    await user.click(screen.getByRole('button', { name: 'Switch workspace' }));
    await user.click(screen.getByRole('option', { name: /Driver/i }));
    expect(onSwitchRole).toHaveBeenCalledWith('driver');
  });

  it('shows clean empty unregistered state when operator has no warehouse yet', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          operator: { ...settingsFixture.operator, verificationStatus: 'pending' },
          warehouse: null,
          capacity: {
            warehouseCode: '',
            coldTotalTonnes: 0,
            coldUsedTonnes: 0,
            coldAvailableTonnes: 0,
            coldOccupancyPercent: 0,
            dryTotalTonnes: 0,
            dryUsedTonnes: 0,
            dryAvailableTonnes: 0,
            dryOccupancyPercent: 0,
            totalCapacityTonnes: 0,
            totalUsedTonnes: 0,
            totalOccupancyPercent: 0,
            tempStatus: 'normal',
            snapshotAt: '2026-10-22T10:30:00Z',
          },
          bays: [],
          unreadNotifications: 0,
        }),
      ),
    );

    render(
      <WarehouseWorkspace
        user={operatorUser}
        roles={['warehouse_operator']}
        activeRole="warehouse_operator"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(await screen.findByText('Unregistered')).toBeInTheDocument();
    expect(screen.getByText('0.0 t')).toBeInTheDocument();
  });
});
