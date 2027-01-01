import { render, screen, waitFor, within } from '@testing-library/react';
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

const warehouseOne = {
  id: 'wh-1',
  warehouseCode: 'WH-008',
  warehouseName: 'Dambulla Cold Store',
  operatorOrganization: 'Harvest Link Logistics (Pvt) Ltd',
  address: '12 Market Road, Dambulla',
  registrationNumber: '',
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
};

const warehouseTwo = {
  ...warehouseOne,
  id: 'wh-2',
  warehouseCode: 'WH-009',
  warehouseName: 'Kurunegala Dry Hub',
  address: '45 Main Street, Kurunegala',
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
  warehouse: warehouseOne,
  warehouses: [warehouseOne],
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
    allocatedUnits: [
      {
        id: 'alloc-1',
        bookingCode: 'BKG-101',
        bayId: 'bay-1',
        bayCode: 'C-01',
        storageKind: 'cold',
        requestedQtyKg: 1500,
        allocatedQtyKg: 1500,
        fromDate: '2026-10-20T00:00:00Z',
        toDate: '2026-10-28T00:00:00Z',
        status: 'allocated',
        deallocationRequested: false,
      },
      {
        id: 'alloc-2',
        bookingCode: 'BKG-102',
        bayId: 'bay-2',
        bayCode: 'D-01',
        storageKind: 'dry',
        requestedQtyKg: 800,
        allocatedQtyKg: 800,
        fromDate: '2026-10-18T00:00:00Z',
        toDate: '2026-10-25T00:00:00Z',
        status: 'deallocation_requested',
        deallocationRequested: true,
      },
    ],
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

  it('navigates across all 5 Warehouse Operator screens and verifies updated workflows', async () => {
    const user = userEvent.setup();
    const onSwitchRole = vi.fn();
    const onLogout = vi.fn().mockResolvedValue(undefined);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.startsWith('/api/inventory/warehouse/settings') && method === 'GET') {
        return jsonResponse(settingsFixture);
      }
      if (url === '/api/inventory/warehouse/settings' && method === 'PUT') {
        return jsonResponse(settingsFixture);
      }
      if (url === '/api/inventory/warehouse/warehouses' && method === 'POST') {
        return jsonResponse(settingsFixture, 201);
      }
      if (url === '/api/inventory/warehouse/documents' && method === 'POST') {
        return jsonResponse(
          {
            document: {
              id: 'doc-1',
              documentType: 'warehouse_registration',
              fileName: 'permit.pdf',
              status: 'pending',
            },
          },
          201,
        );
      }
      if (url.startsWith('/api/inventory/warehouse/receiving') && method === 'GET') {
        return jsonResponse({
          warehouse: settingsFixture.warehouse,
          bays: settingsFixture.bays,
          draftReceipts: [],
          incomingBookings: [
            {
              id: 'bkg-501',
              bookingCode: 'BKG-501',
              buyerName: 'Lanka Fresh Buyers',
              bayCode: 'C-01',
              storageKind: 'cold',
              requestedQtyKg: 600,
              allocatedQtyKg: 0,
              fromDate: '2026-10-22T00:00:00Z',
              toDate: '2026-10-29T00:00:00Z',
              durationDays: 7,
              status: 'requested',
            },
            {
              id: 'bkg-502',
              bookingCode: 'BKG-502',
              buyerName: 'Kandy Agro Mart',
              bayCode: 'D-01',
              storageKind: 'dry',
              requestedQtyKg: 400,
              allocatedQtyKg: 0,
              fromDate: '2026-10-20T00:00:00Z',
              toDate: '2026-10-24T00:00:00Z',
              durationDays: 4,
              status: 'rejected',
            },
          ],
          incomingDeliveries: [
            {
              id: 'del-1',
              deliveryCode: 'DEL-101',
              driverName: 'K. Perera',
              commodity: 'carrots',
              quantityKg: 450,
              deliveryStatus: 'in_transit',
              handoverConfirmed: false,
            },
            {
              id: 'del-2',
              deliveryCode: 'DEL-102',
              driverName: 'S. Silva',
              commodity: 'okra',
              quantityKg: 300,
              deliveryStatus: 'completed',
              handoverConfirmed: false,
            },
          ],
          plannedBooking: null,
        });
      }
      if (url === '/api/inventory/warehouse/bookings/bkg-501/approve' && method === 'POST') {
        return jsonResponse({ ok: true });
      }
      if (url === '/api/inventory/warehouse/bookings/bkg-501/decline' && method === 'POST') {
        return jsonResponse({ ok: true });
      }
      if (url === '/api/inventory/warehouse/incoming/del-2/confirm-handover' && method === 'POST') {
        return jsonResponse({ ok: true });
      }
      if (url === '/api/inventory/warehouse/movements' && method === 'POST') {
        return jsonResponse(
          {
            movement: {
              id: 'mov-new',
              movementCode: 'MOV-092',
              lotRef: 'DEL-102',
              commodity: 'okra',
              movementType: 'in',
              postingStatus: 'posted',
              quantityKg: 300,
              bayLabel: 'C-01',
              storageKind: 'cold',
              recordedAt: '2026-10-22T09:00:00Z',
            },
          },
          201,
        );
      }
      if (url.startsWith('/api/inventory/warehouse/capacity') && method === 'GET') {
        return jsonResponse(settingsFixture.capacity);
      }
      if (
        url === '/api/inventory/warehouse/allocations/alloc-2/approve-deallocate' &&
        method === 'POST'
      ) {
        return jsonResponse({ ok: true });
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
      if (url === '/api/v1/notifications/unread-count' && method === 'GET') {
        return jsonResponse({ unreadCount: 2 });
      }
      if (url.startsWith('/api/inventory/warehouse/transactions') && method === 'GET') {
        return jsonResponse({
          currency: 'LKR',
          entries: [],
          futureBookings: [],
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

    // Screen 1: Warehouse Settings — shows warehouse name (not WH-008 code), no Sri Lanka Storage Network tag
    expect(await screen.findByRole('heading', { name: 'Warehouse Settings' })).toBeInTheDocument();
    expect((await screen.findAllByText('Dambulla Cold Store')).length).toBeGreaterThan(0);
    expect(screen.queryByText('WH-008')).not.toBeInTheDocument();
    expect(screen.queryByText('Sri Lanka Storage Network')).not.toBeInTheDocument();
    expect(screen.getByText('30.0 t')).toBeInTheDocument();
    expect(screen.getByText('60%')).toBeInTheDocument();

    // Edit Warehouse dialog works and pre-populates existing values + shows all 4 document slots + 1 °C temp steps
    await user.click(screen.getByRole('button', { name: /Edit Warehouse/i }));
    expect(screen.getByDisplayValue('Dambulla Cold Store')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Operator organization/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Registration number/i)).not.toBeInTheDocument();
    expect(screen.getByText('Warehouse Registration Certificate')).toBeInTheDocument();
    expect(screen.getByText('Cold-Chain Compliance Permit')).toBeInTheDocument();
    expect(screen.getByText('Consumer Affairs Approval')).toBeInTheDocument();
    expect(screen.getByText('Business License')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cold storage lowest temperature' }));
    expect(screen.getByRole('button', { name: '3 °C' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '3 °C' }));

    await user.click(screen.getByRole('button', { name: 'Save Warehouse Changes' }));
    expect(await screen.findByText('Warehouse details updated.')).toBeInTheDocument();

    // Register Warehouse dialog via button
    await user.click(screen.getByRole('button', { name: /Register Warehouse/i }));
    expect(screen.queryByLabelText(/Operator organization/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Registration number/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Cold capacity (tonnes)')).toBeInTheDocument();
    expect(screen.getByLabelText('Cold storage lowest temperature')).toBeInTheDocument();
    expect(screen.getByLabelText('Cold storage highest temperature')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Warehouse name'), 'Matale Storage');
    await user.type(screen.getByLabelText('Cold capacity (tonnes)'), '10');
    await user.type(screen.getByLabelText('Dry capacity (tonnes · ambient)'), '15');
    await user.click(screen.getByRole('button', { name: 'Save Warehouse & Capacity Settings' }));
    expect(await screen.findByText('Warehouse and capacity settings saved.')).toBeInTheDocument();

    // Screen 2: Incoming Stock — no Record Goods Received, no Booking & Payment Status, Stock-in/out button in top right
    await user.click(screen.getByRole('button', { name: /Incoming Stock/i }));
    expect(await screen.findByRole('heading', { name: 'Incoming Stock' })).toBeInTheDocument();
    expect(screen.queryByText(/record goods received/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Booking & payment status/i)).not.toBeInTheDocument();
    expect(await screen.findByText('BKG-501')).toBeInTheDocument();
    expect(screen.getByText('BKG-502')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record Stock' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument();
    const [approvePendingBtn] = screen.getAllByRole('button', { name: 'Approve' });
    await user.click(approvePendingBtn!);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/inventory/warehouse/bookings/bkg-501/approve',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    expect(await screen.findByText('DEL-101')).toBeInTheDocument();
    expect(screen.getByText('DEL-102')).toBeInTheDocument();

    const [firstHandoverBtn, secondHandoverBtn] = screen.getAllByRole('button', {
      name: 'Confirm Handover',
    });
    expect(firstHandoverBtn).toBeDisabled();
    expect(secondHandoverBtn).toBeEnabled();

    await user.click(secondHandoverBtn!);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/inventory/warehouse/incoming/del-2/confirm-handover',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Open Stock-in / Stock-out Console dialog from top-right button
    await user.click(screen.getByRole('button', { name: /Stock-in \/ Stock-out Console/i }));
    expect(screen.queryByRole('button', { name: /^Stock-in$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Stock-out$/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Owner')).toBeInTheDocument();
    expect(screen.queryByLabelText('Owner / order')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toBeInTheDocument();

    // Select an incoming stock lot from dropdown
    await user.click(screen.getByRole('button', { name: 'Lot number' }));
    await user.click(screen.getByRole('button', { name: /DEL-102/i }));
    await user.type(screen.getByLabelText('Owner'), 'Green Basket');
    await user.type(screen.getByLabelText('Storage bay'), 'C-01');
    await user.type(screen.getByLabelText('Description'), 'Fresh crate inspected on arrival');
    await user.click(screen.getByRole('button', { name: 'Record Stock-in' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/inventory/warehouse/movements',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Screen 3: Capacity — Allocated storage unit area cards + Approve Deallocate button
    await user.click(screen.getByRole('button', { name: 'Capacity' }));
    expect(await screen.findByRole('heading', { name: 'Capacity' })).toBeInTheDocument();
    expect(await screen.findByText('4.0 t')).toBeInTheDocument();
    expect(screen.getByText('8.0 t')).toBeInTheDocument();
    expect(screen.getByText('4.2 °C')).toBeInTheDocument();
    expect(screen.getByText('C-01')).toBeInTheDocument();
    expect(screen.getByText('D-01')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Approve Deallocate' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/inventory/warehouse/allocations/alloc-2/approve-deallocate',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Screen 4: Inventory & Reports
    await user.click(screen.getByRole('button', { name: /Inventory & Reports/i }));
    expect(await screen.findByRole('heading', { name: 'Inventory & Reports' })).toBeInTheDocument();
    expect(await screen.findByText('MOV-088 · LOT-030')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Generate Inventory Report/i })).toHaveAttribute(
      'href',
      '/api/inventory/warehouse/report?warehouseId=wh-1',
    );

    // Screen 5: Transaction History
    await user.click(screen.getByRole('button', { name: 'Transaction History' }));
    expect(await screen.findByRole('heading', { name: 'Transaction History' })).toBeInTheDocument();
    expect(await screen.findByText('No verified storage fee receipts')).toBeInTheDocument();

    // Shared Account nav (exact 4 items in order) & unread bell badge
    const accountNav = screen.getByRole('navigation', { name: 'Account navigation' });
    const accountControls = Array.from(accountNav.querySelectorAll('a, button'));
    expect(accountControls.map((el) => el.textContent?.replace(/\d+$/, '').trim())).toEqual([
      'Profile',
      'Notifications',
      'Settings',
      'Log Out',
    ]);
    expect(within(accountNav).getByRole('link', { name: /Notifications/i })).toHaveAttribute(
      'href',
      '/dashboard/notifications?workspace=warehouse_operator',
    );
    expect(
      await screen.findByRole('button', { name: /Notifications \(2 unread\)/i }),
    ).toBeInTheDocument();

    // Shared Profile opens personal info only (no warehouse cards or Driver Information)
    await user.click(within(accountNav).getByRole('button', { name: 'Profile' }));
    expect(await screen.findByRole('button', { name: 'Edit Profile' })).toBeInTheDocument();
    expect(screen.queryByText('Driver Information')).not.toBeInTheDocument();
    expect(screen.queryByText('Dambulla Cold Store')).not.toBeInTheDocument();

    // Role switcher
    await user.click(screen.getByRole('button', { name: 'Switch workspace' }));
    await user.click(screen.getByRole('option', { name: /Driver/i }));
    expect(onSwitchRole).toHaveBeenCalledWith('driver');
  });

  it('shows selectable warehouse card and Upload Documents prompt when unverified with no docs', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          ...settingsFixture,
          operator: { ...settingsFixture.operator, verificationStatus: 'pending', documents: [] },
          warehouse: { ...warehouseOne, verificationStatus: 'pending' },
          warehouses: [
            { ...warehouseOne, verificationStatus: 'pending' },
            { ...warehouseTwo, verificationStatus: 'pending' },
          ],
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

    const selector = await screen.findByRole('button', { name: 'Select warehouse' });
    expect(selector).toHaveTextContent('Dambulla Cold Store');
    expect(screen.getAllByText('Upload Documents').length).toBeGreaterThan(0);
    expect(screen.queryByText('Verification Pending')).not.toBeInTheDocument();

    await user.click(selector);
    expect(screen.getByRole('option', { name: 'Kurunegala Dry Hub' })).toBeInTheDocument();
  });

  it('shows inline register warehouse section without Verification Pending before first warehouse is added', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          operator: { ...settingsFixture.operator, verificationStatus: 'pending', documents: [] },
          warehouse: null,
          warehouses: [],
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
            bays: [],
            allocatedUnits: [],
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
    expect(screen.getByRole('heading', { name: 'Register warehouse' })).toBeInTheDocument();
    expect(screen.queryByText('Verification Pending')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Register Warehouse/i })).not.toBeInTheDocument();
    expect(screen.getByText('0.0 t')).toBeInTheDocument();
  });
});
