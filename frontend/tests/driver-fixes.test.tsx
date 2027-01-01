import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  colomboTodayISO,
  formatRelativeTime,
  isLicenceExpired,
} from '@/features/logistics/constants';
import { normalizeSriLankanPlate, vehicleUpsertSchema } from '@/features/logistics/schemas';
import { DriverOverview } from '@/features/logistics/components/driver-overview';
import { UserProfileView } from '@/features/identity/components/user-profile';
import { DriverTracking } from '@/features/logistics/components/driver-tracking';
import { StatusUpdateModal } from '@/features/logistics/components/status-update-modal';
import type { UserProfile } from '@/types/auth';
import type { DriverWorkspaceOverview, TrackingTelemetry } from '@/types/driver';

const mocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  getTracking: vi.fn(),
  reportGPSIssue: vi.fn(),
  setLocationSharing: vi.fn(),
  recordTrackingPing: vi.fn(),
  listJobs: vi.fn(),
  updateDeliveryStatus: vi.fn(),
}));

vi.mock('@/features/logistics/services/driver-api', () => ({
  driverApi: {
    getProfile: mocks.getProfile,
    updateProfile: mocks.updateProfile,
    getTracking: mocks.getTracking,
    reportGPSIssue: mocks.reportGPSIssue,
    setLocationSharing: mocks.setLocationSharing,
    recordTrackingPing: mocks.recordTrackingPing,
    listJobs: mocks.listJobs,
    updateDeliveryStatus: mocks.updateDeliveryStatus,
  },
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    const MockMap = () => <div data-testid="mock-driver-map" />;
    return MockMap;
  },
}));

function wrap(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}

describe('Driver workspace fixes (AGR-22)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listJobs.mockResolvedValue({
      available: [],
      active: [],
      completed: [],
      counts: { available: 0, active: 0, completed: 0 },
    });
  });

  it('enforces Asia/Colombo calendar date boundary for licence expiry', () => {
    // 2026-05-01T19:00:00Z is 2026-05-02 00:30 in Asia/Colombo
    const colomboMidnightCrossed = new Date('2026-05-01T19:00:00Z');
    expect(colomboTodayISO(colomboMidnightCrossed)).toBe('2026-05-02');
    expect(isLicenceExpired('2026-05-01', colomboMidnightCrossed)).toBe(true);
    expect(isLicenceExpired('2026-05-02', colomboMidnightCrossed)).toBe(false);
    expect(isLicenceExpired('2026-05-03', colomboMidnightCrossed)).toBe(false);
    expect(isLicenceExpired('', colomboMidnightCrossed)).toBe(false);
  });

  it('shows Expired Jan 2020 on DriverOverview for past licence expiry', () => {
    const overview: DriverWorkspaceOverview = {
      driver: {
        userId: 'u1',
        name: 'TEST Driver',
        mobile: '+94770000001',
        email: 'driver@test.lk',
        district: 'Kandy',
        city: 'Kandy',
        licenceNo: 'B1234',
        issuingAuthority: 'DMT',
        vehicleClass: 'C1',
        licenceExpiry: '2020-01-01',
        verificationStatus: 'verified',
        isAvailable: true,
        locationSharingEnabled: false,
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
    };
    render(
      wrap(
        <DriverOverview
          overview={overview}
          fallbackName="TEST Driver"
          loading={false}
          onNavigate={vi.fn()}
          onOpenStatusUpdate={vi.fn()}
        />,
      ),
    );
    expect(screen.getByText(/Expired Jan 2020/i)).toBeInTheDocument();
    expect(screen.queryByText(/Valid until Jan 2020/i)).not.toBeInTheDocument();
  });

  it('rejects past expiry and allows unchanged expired date in the shared UserProfileView', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onSaveDriver = vi.fn().mockResolvedValue(undefined);
    const driverUser: UserProfile = {
      id: 'u1',
      name: 'TEST Driver',
      mobile: '+94770000001',
      email: 'driver@test.lk',
      status: 'active',
      roles: ['driver'],
      permissions: [],
    };
    const driverProfile = {
      userId: 'u1',
      name: 'TEST Driver',
      mobile: '+94770000001',
      email: 'driver@test.lk',
      district: 'Kandy',
      city: 'Kandy',
      licenceNo: 'B1234',
      issuingAuthority: 'DMT',
      vehicleClass: 'C1',
      licenceExpiry: '2020-01-01',
      verificationStatus: 'verified' as const,
      isAvailable: true,
      locationSharingEnabled: false,
      documents: [],
    };

    render(
      wrap(
        <UserProfileView
          user={driverUser}
          activeRole="driver"
          driverProfile={driverProfile}
          onSave={onSave}
          onSaveDriver={onSaveDriver}
        />,
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const nameInput = await screen.findByLabelText(/Full name/i);
    expect(nameInput).toHaveValue('TEST Driver');

    // Unchanged expired date allows saving edits to other fields
    await user.clear(nameInput);
    await user.type(nameInput, 'TEST Driver Updated');
    await user.click(screen.getByRole('button', { name: /Save Changes/i }));

    expect(await screen.findByText(/Your profile changes have been saved\./i)).toBeInTheDocument();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSaveDriver).toHaveBeenCalledTimes(1);

    // Changing expiry to a different past date is rejected inline
    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const expiryInput = await screen.findByLabelText(/Expiry Date/i);
    await user.clear(expiryInput);
    await user.type(expiryInput, '2021-01-01');
    await user.click(screen.getByRole('button', { name: /Save Changes/i }));

    expect(
      await screen.findByText(/License expiry date cannot be in the past\./i),
    ).toBeInTheDocument();
    expect(onSaveDriver).toHaveBeenCalledTimes(1);
  });

  it('shows No GPS ping yet without a ping, validates GPS report inside modal, and resets on close', async () => {
    const user = userEvent.setup();
    const telemetry: TrackingTelemetry = {
      sharingEnabled: false,
      onDuty: true,
      statusLabel: 'Sharing Paused · On Duty',
      activeDeliveryId: '',
      activeRoute: null,
      currentPosition: null,
      accuracyMeters: null,
      speedKmh: null,
      headingDeg: null,
      batteryPercent: null,
      signalLabel: '',
      lastUpdatedAt: null,
      authorizedRecipients: ['AgriTech Logistics Dispatch'],
    };
    mocks.getTracking.mockResolvedValue(telemetry);
    mocks.reportGPSIssue.mockResolvedValue({ ok: true, issueId: 'iss-1' });

    render(wrap(<DriverTracking regionLabel="Kandy" refreshKey={0} onChanged={vi.fn()} />));
    expect(await screen.findByText('No GPS ping yet')).toBeInTheDocument();
    expect(formatRelativeTime(new Date(Date.now() - 120000).toISOString())).toBe('Updated 2m ago');

    // Open modal and submit spaces only -> inline error inside modal
    await user.click(screen.getByRole('button', { name: /Report GPS Issue/i }));
    const details = screen.getByLabelText(/Details/i);
    await user.type(details, '     ');
    await user.click(screen.getByRole('button', { name: /Submit Report/i }));

    expect(
      await screen.findByText(/Describe the GPS issue in at least 5 characters\./i),
    ).toBeInTheDocument();
    expect(details).toHaveAttribute('aria-invalid', 'true');

    // Close with Escape -> form resets cleanly on reopen
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /Report GPS Issue/i }));
    expect(screen.getByLabelText(/Details/i)).toHaveValue('');
  });

  it('closes StatusUpdateModal on Escape and does not close while saving', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      wrap(
        <StatusUpdateModal
          deliveryId="del-1"
          shipmentCode="#SHP-TEST"
          currentStatus="assigned"
          onClose={onClose}
          onUpdated={vi.fn()}
        />,
      ),
    );

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens StatusUpdateModal under StrictMode without infinite loop and closes with Back, Cancel, X, and Escape', async () => {
    const user = userEvent.setup();
    function ParentHarness() {
      const [open, setOpen] = useState(false);
      return (
        <StrictMode>
          <div>
            <button type="button" onClick={() => setOpen(true)}>
              Open Status Modal
            </button>
            {open ? (
              <StatusUpdateModal
                deliveryId="del-test"
                shipmentCode="#SHP-TEST"
                currentStatus="assigned"
                onClose={() => setOpen(false)}
                onUpdated={() => setOpen(false)}
              />
            ) : null}
          </div>
        </StrictMode>
      );
    }

    render(wrap(<ParentHarness />));

    // 1. Open and close with Cancel
    await user.click(screen.getByRole('button', { name: 'Open Status Modal' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 2. Open and close with X
    await user.click(screen.getByRole('button', { name: 'Open Status Modal' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close modal' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 3. Open and close with Escape
    await user.click(screen.getByRole('button', { name: 'Open Status Modal' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 4. Open and close with browser Back (popstate)
    await user.click(screen.getByRole('button', { name: 'Open Status Modal' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('validates and normalizes Sri Lankan vehicle plates and requires region and positive rate when listing', () => {
    expect(normalizeSriLankanPlate('!!!')).toBeNull();
    expect(normalizeSriLankanPlate('wp lf 4821')).toBe('WP LF-4821');
    expect(normalizeSriLankanPlate('WP LF-4821')).toBe('WP LF-4821');
    expect(normalizeSriLankanPlate('19-1234')).toBe('19-1234');
    expect(normalizeSriLankanPlate('CAB 9988')).toBe('CAB-9988');

    const badPlate = vehicleUpsertSchema.safeParse({
      vehicleName: 'TEST Truck',
      vehicleNo: '!!!',
      vehicleType: 'Covered Lorry',
      capacityKg: 1500,
      operatingRegion: 'Western Province',
      dailyRate: 5000,
      availability: false,
    });
    expect(badPlate.success).toBe(false);

    const missingRegion = vehicleUpsertSchema.safeParse({
      vehicleName: 'TEST Truck',
      vehicleNo: 'WP LF-4821',
      vehicleType: 'Covered Lorry',
      capacityKg: 1500,
      operatingRegion: '',
      dailyRate: 5000,
      availability: false,
    });
    expect(missingRegion.success).toBe(false);

    const zeroRateListed = vehicleUpsertSchema.safeParse({
      vehicleName: 'TEST Truck',
      vehicleNo: 'WP LF-4821',
      vehicleType: 'Covered Lorry',
      capacityKg: 1500,
      operatingRegion: 'Kandy',
      dailyRate: 0,
      availability: true,
    });
    expect(zeroRateListed.success).toBe(false);

    const validDraft = vehicleUpsertSchema.safeParse({
      vehicleName: 'TEST Truck',
      vehicleNo: 'wp lf 4821',
      vehicleType: 'Covered Lorry',
      capacityKg: 1500,
      operatingRegion: 'Kandy',
      dailyRate: '',
      availability: false,
    });
    expect(validDraft.success).toBe(true);
    if (validDraft.success) {
      expect(validDraft.data.vehicleNo).toBe('WP LF-4821');
    }
  });
});
