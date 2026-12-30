import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VehicleOwnerWorkspace } from '@/features/logistics/components/vehicle-owner-workspace';
import type { UserProfile } from '@/types/auth';

const ownerUser: UserProfile = {
  id: '33333333-3333-3333-3333-333333333333',
  name: 'Kasun Perera',
  mobile: '+94779876543',
  status: 'active',
  roles: ['vehicle_owner', 'driver'],
  permissions: [],
};

const overviewFixture = {
  owner: {
    userId: ownerUser.id,
    name: 'Kasun Perera',
    mobile: '+94779876543',
    email: 'kasun@agritech.lk',
    district: 'Colombo',
    city: 'Colombo',
    verificationStatus: 'verified',
    verifiedVehiclesCount: 2,
    totalVehiclesCount: 3,
    alsoActAsDriver: false,
    hasDriverRole: true,
    documents: [],
  },
  activeRental: {
    id: 'rnt-active-1',
    rentalCode: 'RNT-304',
    vehicleId: 'veh-2',
    vehicleName: 'Mahindra Bolero Maxi Truck',
    vehicleNo: 'NW LB-9104',
    renterId: 'drv-1',
    renterName: 'Sunil Bandara',
    renterVerified: true,
    startAt: '2026-10-22T08:00:00Z',
    endAt: '2026-10-25T18:00:00Z',
    purpose: 'Dambulla route',
    dailyRate: 5200,
    totalAmount: 15000,
    currency: 'LKR',
    status: 'active',
    paymentStatus: 'held',
    handoverAt: '2026-10-22T08:00:00Z',
    createdAt: '2026-10-21T10:00:00Z',
  },
  totalVehicles: 3,
  availableVehicles: 2,
  rentedOutVehicles: 1,
  pendingVehicles: 0,
  pendingRequestsCount: 1,
  latestPendingRequest: {
    id: 'rnt-pending-1',
    rentalCode: 'RNT-308',
    vehicleId: 'veh-1',
    vehicleName: 'Mitsubishi Canter',
    vehicleNo: 'WP LF-4821',
    renterId: 'drv-2',
    renterName: 'Nimal Jayawardena',
    renterVerified: true,
    renterRating: 4.9,
    startAt: '2026-10-24T07:00:00Z',
    endAt: '2026-10-26T18:00:00Z',
    purpose: 'Dambulla → Peliyagoda produce run',
    dailyRate: 6500,
    totalAmount: 13000,
    currency: 'LKR',
    status: 'pending',
    paymentStatus: 'unpaid',
    createdAt: '2026-10-23T09:00:00Z',
  },
  recordedRentalIncome: 34500,
  heldAmount: 15000,
  currency: 'LKR',
  unreadNotifications: 2,
  recentRentals: [
    {
      id: 'rnt-active-1',
      rentalCode: 'RNT-304',
      vehicleId: 'veh-2',
      vehicleName: 'Mahindra Bolero',
      vehicleNo: 'NW LB-9104',
      renterId: 'drv-1',
      renterName: 'Sunil Bandara',
      renterVerified: true,
      startAt: '2026-10-22T08:00:00Z',
      endAt: '2026-10-25T18:00:00Z',
      purpose: '',
      dailyRate: 5200,
      totalAmount: 15000,
      currency: 'LKR',
      status: 'active',
      paymentStatus: 'held',
      createdAt: '2026-10-21T10:00:00Z',
    },
  ],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('VehicleOwnerWorkspace', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/dashboard/logistics');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders overview, vehicles, rentals, transactions, and also-act-as-driver toggle', async () => {
    const user = userEvent.setup();
    const onSwitchRole = vi.fn();
    const onRefreshUser = vi.fn().mockResolvedValue(undefined);
    const onLogout = vi.fn().mockResolvedValue(undefined);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/logistics/vehicle-owner/overview' && method === 'GET') {
        return jsonResponse(overviewFixture);
      }
      if (url === '/api/logistics/vehicle-owner/vehicles' && method === 'GET') {
        return jsonResponse({
          vehicles: [
            {
              id: 'veh-1',
              vehicleNo: 'WP LF-4821',
              vehicleName: 'Mitsubishi Canter',
              vehicleType: 'Covered Lorry',
              capacityKg: 1500,
              operatingRegion: 'Colombo',
              dailyRate: 6500,
              currency: 'LKR',
              availability: true,
              verificationStatus: 'verified',
              rentalState: 'available',
            },
          ],
        });
      }
      if (url === '/api/logistics/vehicle-owner/vehicles/veh-1/availability' && method === 'PUT') {
        return jsonResponse({
          vehicle: {
            id: 'veh-1',
            vehicleNo: 'WP LF-4821',
            vehicleName: 'Mitsubishi Canter',
            vehicleType: 'Covered Lorry',
            capacityKg: 1500,
            operatingRegion: 'Colombo',
            dailyRate: 6500,
            currency: 'LKR',
            availability: false,
            verificationStatus: 'verified',
            rentalState: 'unavailable',
          },
        });
      }
      if (url === '/api/logistics/vehicle-owner/rentals' && method === 'GET') {
        return jsonResponse({
          all: [overviewFixture.latestPendingRequest, overviewFixture.activeRental],
          pending: [overviewFixture.latestPendingRequest],
          active: [overviewFixture.activeRental],
          completed: [],
          counts: { all: 2, pending: 1, active: 1, completed: 0 },
        });
      }
      if (
        url === '/api/logistics/vehicle-owner/rentals/rnt-pending-1/approve' &&
        method === 'POST'
      ) {
        return jsonResponse({ ok: true, rentalId: 'rnt-pending-1', status: 'active' });
      }
      if (url.startsWith('/api/logistics/vehicle-owner/transactions') && method === 'GET') {
        return jsonResponse({
          currency: 'LKR',
          recordedIncome: 29900,
          heldAmount: 15000,
          releasedAmount: 10400,
          paidOutAmount: 19500,
          entries: [overviewFixture.activeRental],
          pendingOffers: [overviewFixture.latestPendingRequest],
        });
      }
      if (url === '/api/v1/notifications/unread-count' && method === 'GET') {
        return jsonResponse({ unreadCount: 3 });
      }
      if (url === '/api/logistics/vehicle-owner/act-as-driver' && method === 'PUT') {
        return jsonResponse({ ok: true, alsoActAsDriver: true });
      }
      return jsonResponse({ error: `Unhandled ${method} ${url}` }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <VehicleOwnerWorkspace
        user={ownerUser}
        roles={['vehicle_owner', 'driver']}
        activeRole="vehicle_owner"
        onSwitchRole={onSwitchRole}
        onRefreshUser={onRefreshUser}
        onLogout={onLogout}
      />,
    );

    // Overview
    expect(
      await screen.findByRole('heading', { name: /Welcome back, Kasun!/i }),
    ).toBeInTheDocument();
    expect(await screen.findByText('3 Vehicles')).toBeInTheDocument();
    expect(screen.getByText('LKR 34,500')).toBeInTheDocument();
    expect(screen.getAllByText(/RNT-304/).length).toBeGreaterThan(0);

    // My Vehicles & toggle Listed for Rent
    await user.click(screen.getByRole('button', { name: 'My Vehicles' }));
    expect(await screen.findByRole('heading', { name: 'My Vehicles' })).toBeInTheDocument();
    expect(await screen.findByText(/Mitsubishi Canter · WP LF-4821/)).toBeInTheDocument();
    const listSwitch = screen.getByRole('switch', { name: /List Mitsubishi Canter for rent/i });
    await user.click(listSwitch);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/logistics/vehicle-owner/vehicles/veh-1/availability',
        expect.objectContaining({ method: 'PUT' }),
      );
    });

    // Rentals & Approve incoming request
    await user.click(screen.getByRole('button', { name: 'Rentals' }));
    expect(await screen.findByRole('heading', { name: 'Rentals' })).toBeInTheDocument();
    expect(await screen.findByText(/Incoming Rental Request · RNT-308/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve Rental' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm Approve' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/logistics/vehicle-owner/rentals/rnt-pending-1/approve',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Transactions & pending offers section
    await user.click(screen.getByRole('button', { name: 'Transactions' }));
    expect(await screen.findByRole('heading', { name: 'Transactions' })).toBeInTheDocument();
    expect(await screen.findByText('Pending Rental Offers (Not Yet Earned)')).toBeInTheDocument();
    expect(screen.getByText(/RNT-308 · WP LF-4821/)).toBeInTheDocument();

    // Also act as Driver toggle
    const driverToggle = screen.getByRole('switch', { name: 'Driver Access' });
    await user.click(driverToggle);
    await waitFor(() => {
      expect(onRefreshUser).toHaveBeenCalled();
    });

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
      '/dashboard/notifications?workspace=vehicle_owner',
    );
    expect(
      await screen.findByRole('button', { name: /Notifications \(3 unread\)/i }),
    ).toBeInTheDocument();

    // Shared Profile opens personal info only (no registered vehicle details or Driver Information)
    await user.click(within(accountNav).getByRole('button', { name: 'Profile' }));
    expect(await screen.findByRole('button', { name: 'Edit Profile' })).toBeInTheDocument();
    expect(screen.queryByText('Driver Information')).not.toBeInTheDocument();
    expect(screen.queryByText('WP LF-4821')).not.toBeInTheDocument();

    // Workspace role switcher
    await user.click(screen.getByRole('button', { name: 'Switch workspace' }));
    await user.click(screen.getByRole('option', { name: /Driver/i }));
    expect(onSwitchRole).toHaveBeenCalledWith('driver');
  });

  it('shows real empty states without fabricated rows when owner has no vehicles or rentals', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          owner: {
            ...overviewFixture.owner,
            verificationStatus: 'pending',
            verifiedVehiclesCount: 0,
            totalVehiclesCount: 0,
          },
          activeRental: null,
          totalVehicles: 0,
          availableVehicles: 0,
          rentedOutVehicles: 0,
          pendingVehicles: 0,
          pendingRequestsCount: 0,
          latestPendingRequest: null,
          recordedRentalIncome: 0,
          heldAmount: 0,
          currency: 'LKR',
          unreadNotifications: 0,
          recentRentals: [],
        }),
      ),
    );

    render(
      <VehicleOwnerWorkspace
        user={ownerUser}
        roles={['vehicle_owner']}
        activeRole="vehicle_owner"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(
      await screen.findByText('Register your first vehicle to start receiving rentals'),
    ).toBeInTheDocument();
    expect(screen.getByText('No rental activity yet')).toBeInTheDocument();
    expect(screen.getByText('0 Vehicles')).toBeInTheDocument();
  });
});
