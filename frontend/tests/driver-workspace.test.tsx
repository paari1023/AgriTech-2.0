import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriverWorkspace } from '@/features/logistics/components/driver-workspace';
import type { UserProfile } from '@/types/auth';

vi.mock('next/dynamic', () => ({
  default: () => {
    return function MockDriverMap({ ariaLabel }: { ariaLabel: string }) {
      return <div role="region" aria-label={ariaLabel} data-testid="mock-leaflet-map" />;
    };
  },
}));

const driverUser: UserProfile = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Sunil Bandara',
  mobile: '+94771234567',
  status: 'active',
  roles: ['driver', 'farmer'],
  permissions: [],
};

const overviewFixture = {
  driver: {
    userId: driverUser.id,
    name: 'Sunil Bandara',
    mobile: '+94771234567',
    email: 'sunil.bandara@agritech.lk',
    district: 'Colombo',
    city: 'Colombo',
    licenceNo: 'B12345678',
    issuingAuthority: 'Department of Motor Traffic, Sri Lanka',
    vehicleClass: 'Class B, C1',
    licenceExpiry: '2028-11-24',
    verificationStatus: 'verified',
    verifiedAt: '2024-11-14T00:00:00Z',
    isAvailable: true,
    locationSharingEnabled: true,
    documents: [
      {
        id: 'doc-1',
        documentType: 'Front Side',
        fileName: 'Driver_License_Front.jpg',
        status: 'verified',
      },
    ],
  },
  activeRoute: {
    id: 'route-1',
    batchCode: 'BATCH RT-018',
    title: 'Colombo to Dambulla',
    status: 'in_transit',
    produceSummary: 'Carrots & Potatoes',
    totalCargoKg: 1500,
    totalDistanceKm: 82,
    estimatedMinutes: 135,
    stopCount: 3,
    completedStops: 2,
    activeStop: {
      deliveryId: 'del-2',
      shipmentCode: '#SHP-2050',
      stopOrder: 2,
      locationLabel: 'Matale Collection Point',
      pickupLabel: 'Nuwara Eliya Collection Point',
      dropLabel: 'Matale Collection Point',
      produceSummary: 'Carrots',
      cargoQty: 500,
      status: 'in_transit',
    },
    nextStop: {
      deliveryId: 'del-3',
      shipmentCode: '#SHP-2051',
      stopOrder: 3,
      locationLabel: 'Dambulla Warehouse',
      pickupLabel: 'Matale Collection Point',
      dropLabel: 'Dambulla Warehouse',
      produceSummary: 'Potatoes',
      cargoQty: 500,
      status: 'assigned',
    },
    stops: [
      {
        deliveryId: 'del-1',
        shipmentCode: '#SHP-2049',
        stopOrder: 1,
        locationLabel: 'Nuwara Eliya Collection Point',
        pickupLabel: 'Nuwara Eliya Collection Point',
        dropLabel: 'Colombo',
        produceSummary: 'Carrots',
        cargoQty: 500,
        status: 'completed',
      },
      {
        deliveryId: 'del-2',
        shipmentCode: '#SHP-2050',
        stopOrder: 2,
        locationLabel: 'Matale Collection Point',
        pickupLabel: 'Nuwara Eliya Collection Point',
        dropLabel: 'Matale Collection Point',
        produceSummary: 'Carrots',
        cargoQty: 500,
        status: 'in_transit',
      },
    ],
  },
  routeCount: 2,
  availableOffersCount: 1,
  todayEarnings: 12400,
  pendingEarnings: 4200,
  currency: 'LKR',
  unreadNotifications: 2,
  recentDeliveries: [
    {
      id: 'tx-1',
      deliveryId: 'del-1',
      shipmentCode: '#SHP-2049',
      routeLabel: 'Nuwara Eliya → Colombo',
      date: '2024-12-15T10:00:00Z',
      produceSummary: 'Potatoes',
      cargoQty: 500,
      distanceKm: 82,
      status: 'completed',
      amount: 9800,
      currency: 'LKR',
    },
  ],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('DriverWorkspace', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/dashboard/logistics');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders overview data, switches roles, and navigates across Driver views', async () => {
    const user = userEvent.setup();
    const onSwitchRole = vi.fn();
    const onLogout = vi.fn().mockResolvedValue(undefined);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url === '/api/logistics/driver/overview' && method === 'GET') {
        return jsonResponse(overviewFixture);
      }
      if (url === '/api/logistics/driver/jobs' && method === 'GET') {
        return jsonResponse({
          available: [
            {
              id: 'del-offer-1',
              shipmentCode: '#SHP-2055',
              produceSummary: 'Fresh Mangoes & Papayas',
              cargoQty: 600,
              crateCount: 24,
              pickupLabel: 'Kurunegala Farm',
              dropLabel: 'Colombo Central Market',
              distanceKm: 94,
              offeredFee: 6800,
              currency: 'LKR',
              status: 'requested',
            },
          ],
          active: [],
          completed: [],
          counts: { available: 1, active: 0, completed: 0 },
        });
      }
      if (url === '/api/logistics/driver/jobs/del-offer-1/accept' && method === 'POST') {
        return jsonResponse({ ok: true, deliveryId: 'del-offer-1', status: 'assigned' });
      }
      if (url === '/api/logistics/driver/routes' && method === 'GET') {
        return jsonResponse({ routes: [overviewFixture.activeRoute] });
      }
      if (url === '/api/logistics/driver/tracking' && method === 'GET') {
        return jsonResponse({
          sharingEnabled: true,
          onDuty: true,
          statusLabel: 'Tracking Active · On Duty',
          activeRoute: overviewFixture.activeRoute,
          activeDeliveryId: 'del-2',
          currentPosition: { lat: 7.4675, lng: 80.6234 },
          accuracyMeters: 4,
          speedKmh: 52,
          headingDeg: 45,
          batteryPercent: 88,
          signalLabel: 'GPS Signal Strong (4G LTE)',
          authorizedRecipients: ['AgriTech Logistics Dispatch', 'Dambulla Warehouse'],
        });
      }
      if (url === '/api/logistics/driver/tracking/sharing' && method === 'PUT') {
        return jsonResponse({ ok: true, sharingEnabled: false });
      }
      if (url.startsWith('/api/logistics/driver/earnings') && method === 'GET') {
        return jsonResponse({
          currency: 'LKR',
          totalEarnings: 78600,
          completedJobsCount: 14,
          pendingVerification: 4200,
          activeJobsCount: 1,
          todayEarnings: 12400,
          lastPayoutAmount: 28400,
          lastPayoutDate: '2024-12-12T00:00:00Z',
          lastPayoutMethod: 'Direct Deposit',
          entries: overviewFixture.recentDeliveries,
        });
      }
      if (url === '/api/v1/notifications/unread-count' && method === 'GET') {
        return jsonResponse({ unreadCount: 2 });
      }
      if (url === '/api/v1/identity/profile' && method === 'PUT') {
        return jsonResponse({ user: driverUser });
      }
      if (url === '/api/logistics/driver/profile' && method === 'GET') {
        return jsonResponse({ profile: overviewFixture.driver });
      }
      if (url === '/api/logistics/driver/profile' && method === 'PUT') {
        return jsonResponse({
          profile: { ...overviewFixture.driver, licenceNo: 'B99988877' },
        });
      }
      return jsonResponse({ error: `Unhandled ${method} ${url}` }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <DriverWorkspace
        user={driverUser}
        roles={['driver', 'farmer']}
        activeRole="driver"
        onSwitchRole={onSwitchRole}
        onLogout={onLogout}
      />,
    );

    // Overview screen renders real driver identity, active batch banner, KPIs, and table
    expect(
      await screen.findByRole('heading', { name: /Welcome back, Sunil!/i }),
    ).toBeInTheDocument();
    expect((await screen.findAllByText(/BATCH RT-018/)).length).toBeGreaterThan(0);
    expect(screen.getByText('LKR 12,400')).toBeInTheDocument();
    expect(screen.getByText('#SHP-2049')).toBeInTheDocument();

    // My Jobs screen & accept offer
    await user.click(screen.getByRole('button', { name: /My Jobs/i }));
    expect(await screen.findByRole('heading', { name: 'My Jobs' })).toBeInTheDocument();
    expect(await screen.findByText('#SHP-2055')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Accept Job' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/logistics/driver/jobs/del-offer-1/accept',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // My Routes screen & Leaflet map
    await user.click(screen.getByRole('button', { name: /My Routes/i }));
    expect(await screen.findByRole('heading', { name: 'My Routes' })).toBeInTheDocument();
    expect(await screen.findByText('Matale Collection Point')).toBeInTheDocument();
    expect(screen.getByTestId('mock-leaflet-map')).toBeInTheDocument();

    // Location & Tracking screen & live sharing switch
    await user.click(screen.getByRole('button', { name: /Location & Tracking/i }));
    expect(await screen.findByRole('heading', { name: 'Location & Tracking' })).toBeInTheDocument();
    const sharingSwitch = await screen.findByRole('switch', { name: 'Share Live Location' });
    expect(sharingSwitch).toHaveAttribute('aria-checked', 'true');
    await user.click(sharingSwitch);
    await waitFor(() => {
      expect(sharingSwitch).toHaveAttribute('aria-checked', 'false');
    });

    // Earnings & Transactions screen
    await user.click(screen.getByRole('button', { name: /Earnings & Transactions/i }));
    expect(
      await screen.findByRole('heading', { name: 'Earnings & Transactions' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('LKR 78,600')).toBeInTheDocument();

    // Profile screen opens shared UserProfileView with Driver Information & documents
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
      '/dashboard/notifications?workspace=driver',
    );
    expect(screen.getByRole('button', { name: /Notifications \(2 unread\)/i })).toBeInTheDocument();
    await user.click(within(accountNav).getByRole('button', { name: 'Profile' }));
    expect(await screen.findByText('Driver Information')).toBeInTheDocument();
    expect(await screen.findByText('License — Front Side')).toBeInTheDocument();
    expect(await screen.findByText('License — Back Side')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const licenceInput = await screen.findByLabelText(/Driving license number/i);
    await user.clear(licenceInput);
    await user.type(licenceInput, 'B99988877');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Your profile changes have been saved.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/logistics/driver/profile',
      expect.objectContaining({ method: 'PUT' }),
    );

    // Role switcher allows jumping to another assigned role
    await user.click(screen.getByRole('button', { name: 'Switch workspace' }));
    const switcherMenu = screen.getByRole('listbox', { name: 'Switch workspace' });
    await user.click(within(switcherMenu).getByRole('option', { name: /Farmer/i }));
    expect(onSwitchRole).toHaveBeenCalledWith('farmer');
  });

  it('shows real empty states without fabricated rows when driver has no jobs or routes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          driver: {
            ...overviewFixture.driver,
            verificationStatus: 'pending',
            licenceExpiry: null,
            isAvailable: false,
            documents: [],
          },
          activeRoute: null,
          routeCount: 0,
          availableOffersCount: 0,
          todayEarnings: 0,
          pendingEarnings: 0,
          currency: 'LKR',
          unreadNotifications: 0,
          recentDeliveries: [],
        }),
      ),
    );

    render(
      <DriverWorkspace
        user={driverUser}
        roles={['driver']}
        activeRole="driver"
        onSwitchRole={vi.fn()}
        onLogout={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(await screen.findByText('No active route in transit right now')).toBeInTheDocument();
    expect(screen.getByText('No delivery history yet')).toBeInTheDocument();
    expect(screen.getByText('0 New Offers')).toBeInTheDocument();
  });
});
