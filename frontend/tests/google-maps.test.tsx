import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriverMap } from '@/features/logistics/components/driver-map';
import type { RouteStop } from '@/types/driver';

const TEST_STOP: RouteStop = {
  deliveryId: 'TEST-del-1',
  stopOrder: 1,
  shipmentCode: 'TEST-SHP-001',
  locationLabel: 'TEST Colombo Market',
  pickupLabel: 'TEST Dambulla Farm',
  dropLabel: 'TEST Colombo Market',
  produceSummary: 'TEST Carrots',
  cargoQty: 100,
  status: 'in_transit',
  pickupPoint: { lat: 7.8731, lng: 80.6517 },
  dropPoint: { lat: 6.9271, lng: 79.8612 },
} as RouteStop;

describe('DriverMap Google Maps integration', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('shows addresses and Navigate link when browser key is missing', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ error: 'Maps unavailable.' }),
    }) as typeof fetch;

    render(<DriverMap stops={[TEST_STOP]} ariaLabel="TEST route map" />);

    await waitFor(() => {
      expect(screen.getByText('Map unavailable')).toBeInTheDocument();
    });
    expect(screen.getByText(/TEST Dambulla Farm/)).toBeInTheDocument();
    expect(screen.getByText(/TEST Colombo Market/)).toBeInTheDocument();
    const navLink = screen.getByRole('link', { name: /Navigate/i });
    expect(navLink).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=6.9271,79.8612',
    );
  });

  it('makes only ONE route request across multiple refreshes of the same delivery', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ encodedPolyline: 'TEST_POLYLINE' }),
    });
    global.fetch = fetchMock as typeof fetch;

    const { rerender } = render(
      <DriverMap stops={[TEST_STOP]} currentPosition={{ lat: 7.5, lng: 80.2 }} ariaLabel="TEST" />,
    );

    // Simulate 30-second refreshes updating currentPosition
    rerender(
      <DriverMap stops={[TEST_STOP]} currentPosition={{ lat: 7.4, lng: 80.1 }} ariaLabel="TEST" />,
    );
    rerender(
      <DriverMap stops={[TEST_STOP]} currentPosition={{ lat: 7.3, lng: 80.0 }} ariaLabel="TEST" />,
    );
    rerender(
      <DriverMap stops={[TEST_STOP]} currentPosition={{ lat: 7.2, lng: 79.9 }} ariaLabel="TEST" />,
    );

    await waitFor(() => {
      const routeCalls = fetchMock.mock.calls.filter((call) => call[0] === '/api/maps/route');
      expect(routeCalls).toHaveLength(1);
    });
  });
});
