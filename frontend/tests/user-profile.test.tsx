import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserProfileView } from '@/features/identity/components/user-profile';
import {
  formatAccountStatus,
  getProfileStorageKey,
  getUserInitials,
  isActiveDriverProfile,
  resolveActiveRole,
  validateAvatarFile,
} from '@/features/identity/profile-schema';
import { DashboardSessionProvider } from '@/lib/dashboard-session';
import type { UserProfile } from '@/types/auth';
import type { DriverProfile } from '@/types/driver';

const buyerUser: UserProfile = {
  id: 'usr-buyer-01',
  name: 'Nadeesha Perera',
  email: 'nadeesha@agritech.lk',
  mobile: '+94771234567',
  nicNo: '199512345678',
  dateOfBirth: '1995-05-14',
  gender: 'female',
  accountType: 'person',
  registeredAt: '2026-01-15T08:00:00Z',
  status: 'active',
  roles: ['buyer', 'seller'],
  permissions: [],
};

const sellerUser: UserProfile = {
  id: 'usr-seller-02',
  name: 'Kamal Silva',
  email: '',
  mobile: '+94719876543',
  status: 'pending',
  roles: ['seller'],
  permissions: [],
};

const driverUser: UserProfile = {
  id: 'usr-driver-03',
  name: 'Ruwan Bandara',
  email: 'ruwan@agritech.lk',
  mobile: '+94761234567',
  nicNo: '901234567V',
  addressLine: '12 Depot Road',
  district: 'Kandy',
  city: 'Kandy',
  accountType: 'person',
  status: 'active',
  roles: ['driver'],
  permissions: [],
};

const driverDetails: DriverProfile = {
  userId: 'usr-driver-03',
  name: 'Ruwan Bandara',
  mobile: '+94761234567',
  email: 'ruwan@agritech.lk',
  district: 'Kandy',
  city: 'Kandy',
  licenceNo: 'B1234567',
  issuingAuthority: 'Department of Motor Traffic, Sri Lanka',
  vehicleClass: 'C1',
  licenceExpiry: '2029-10-15',
  verificationStatus: 'verified',
  isAvailable: true,
  locationSharingEnabled: false,
  documents: [],
};

describe('UserProfile helpers', () => {
  it('derives uppercase initials from user name', () => {
    expect(getUserInitials('Nadeesha Perera')).toBe('NP');
    expect(getUserInitials('Kamal')).toBe('K');
    expect(getUserInitials('   ')).toBe('U');
    expect(getUserInitials(undefined)).toBe('U');
  });

  it('maps account statuses to badge labels and variants', () => {
    expect(formatAccountStatus('active')).toEqual({ label: 'Active', variant: 'success' });
    expect(formatAccountStatus('pending')).toEqual({ label: 'Pending', variant: 'warning' });
    expect(formatAccountStatus('suspended')).toEqual({ label: 'Suspended', variant: 'danger' });
    expect(formatAccountStatus('')).toEqual({ label: 'Unknown', variant: 'neutral' });
  });

  it('validates avatar image type and size', () => {
    const validPng = new File(['ok'], 'avatar.png', { type: 'image/png' });
    expect(validateAvatarFile(validPng)).toBeNull();

    const invalidPdf = new File(['nope'], 'doc.pdf', { type: 'application/pdf' });
    expect(validateAvatarFile(invalidPdf)).toBe('Upload a JPG, PNG, or WebP image.');

    const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'huge.jpg', {
      type: 'image/jpeg',
    });
    expect(validateAvatarFile(oversized)).toBe('Image size must be 2 MB or smaller.');
  });

  it('resolves strict active driver profile eligibility', () => {
    const multiRole: UserProfile = {
      ...buyerUser,
      roles: ['buyer', 'seller', 'driver'],
    };
    expect(isActiveDriverProfile(multiRole, 'buyer')).toBe(false);
    expect(isActiveDriverProfile(multiRole, 'seller')).toBe(false);
    expect(isActiveDriverProfile(multiRole, 'driver')).toBe(true);
    expect(isActiveDriverProfile(buyerUser, 'driver')).toBe(false);
    expect(isActiveDriverProfile(driverUser, undefined)).toBe(true);
    expect(isActiveDriverProfile(null, 'driver')).toBe(false);

    // resolveActiveRole never guesses roles[0] for multi-role accounts
    expect(resolveActiveRole(['buyer', 'seller', 'driver'], 'seller')).toBe('seller');
    expect(resolveActiveRole(['buyer', 'seller', 'driver'], undefined)).toBe('');
    expect(resolveActiveRole(['buyer', 'seller'], 'driver')).toBe('');
    expect(resolveActiveRole(['driver'], undefined)).toBe('driver');
  });
});

describe('UserProfileView', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders buyer common profile without Driver Information', () => {
    render(
      <UserProfileView
        user={buyerUser}
        activeRole="buyer"
        initialDetails={{
          addressLine: '42 Lake Road',
          district: 'Kandy',
          city: 'Peradeniya',
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Nadeesha Perera' })).toBeInTheDocument();
    expect(screen.getAllByText('Active').length).toBeGreaterThanOrEqual(1);
    const personalSection = screen.getByRole('region', { name: 'Personal Information' });
    const contactSection = screen.getByRole('region', { name: 'Contact Information' });
    const accountSection = screen.getByRole('region', { name: 'Account Information' });

    expect(within(personalSection).getByText('199512345678')).toBeInTheDocument();
    expect(within(personalSection).getByText('Date of Birth')).toBeInTheDocument();
    expect(within(personalSection).getByText('Gender')).toBeInTheDocument();
    expect(within(personalSection).getByText('Female')).toBeInTheDocument();

    expect(within(contactSection).getByText('+94771234567')).toBeInTheDocument();
    expect(within(contactSection).getByText('nadeesha@agritech.lk')).toBeInTheDocument();
    expect(within(contactSection).getByText('42 Lake Road, Peradeniya, Kandy')).toBeInTheDocument();
    expect(screen.getAllByText(/42 Lake Road/)).toHaveLength(1);

    expect(within(accountSection).getByText('Account Created Date')).toBeInTheDocument();
    expect(screen.queryByText('Account Type')).not.toBeInTheDocument();
    expect(screen.queryByText('Person')).not.toBeInTheDocument();
    expect(screen.queryByText('Account ID')).not.toBeInTheDocument();
    expect(screen.queryByText('usr-buyer-01')).not.toBeInTheDocument();
    expect(screen.queryByText('Driver Information')).not.toBeInTheDocument();
    expect(screen.queryByText('Driving License Number')).not.toBeInTheDocument();
  });

  it('renders seller common profile cleanly via DashboardSessionProvider without Driver Information', () => {
    render(
      <DashboardSessionProvider
        value={{ user: sellerUser, activeRole: 'seller', roles: ['seller'] }}
      >
        <UserProfileView />
      </DashboardSessionProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Kamal Silva' })).toBeInTheDocument();
    expect(screen.getAllByText('Pending').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('KS')).toHaveLength(2);
    expect(screen.queryByText('Date of Birth')).not.toBeInTheDocument();
    expect(screen.queryByText('Gender')).not.toBeInTheDocument();
    expect(screen.queryByText('No email added yet')).not.toBeInTheDocument();
    expect(screen.queryByText('Driver Information')).not.toBeInTheDocument();
  });

  it('renders both common profile and Driver Information for drivers', () => {
    render(<UserProfileView user={driverUser} activeRole="driver" driverProfile={driverDetails} />);

    expect(screen.getByRole('heading', { name: 'Ruwan Bandara' })).toBeInTheDocument();
    expect(screen.getByText('901234567V')).toBeInTheDocument();
    expect(screen.getByText('Driver Information')).toBeInTheDocument();
    expect(screen.getByText('B1234567')).toBeInTheDocument();
    expect(screen.getByText('C1')).toBeInTheDocument();
    expect(screen.getByText('Department of Motor Traffic, Sri Lanka')).toBeInTheDocument();
    expect(screen.getByText('Available (On Duty)')).toBeInTheDocument();
    expect(screen.getByText('Verified License')).toBeInTheDocument();
  });

  it('does not render a Current role selector or internal Account ID on the profile page', () => {
    render(<UserProfileView user={buyerUser} activeRole="buyer" />);

    expect(screen.queryByLabelText('Current role')).not.toBeInTheDocument();
    expect(screen.queryByText(/Current role/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Account ID/i)).not.toBeInTheDocument();
    expect(screen.queryByText(buyerUser.id)).not.toBeInTheDocument();
    expect(screen.getAllByText('Buyer').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Seller').length).toBeGreaterThanOrEqual(1);
  });

  it('displays a single dynamic active role badge in the header and updates when activeRole changes', () => {
    const multiRoleUser: UserProfile = {
      ...buyerUser,
      roles: ['buyer', 'seller', 'driver'],
    };

    const { rerender } = render(<UserProfileView user={multiRoleUser} activeRole="buyer" />);
    expect(screen.getByLabelText('Active role: Buyer')).toHaveTextContent('Buyer');
    expect(screen.queryByLabelText('Active role: Seller')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Active role: Driver')).not.toBeInTheDocument();

    rerender(<UserProfileView user={multiRoleUser} activeRole="seller" />);
    expect(screen.getByLabelText('Active role: Seller')).toHaveTextContent('Seller');
    expect(screen.queryByLabelText('Active role: Buyer')).not.toBeInTheDocument();

    rerender(<UserProfileView user={multiRoleUser} activeRole="driver" />);
    expect(screen.getByLabelText('Active role: Driver')).toHaveTextContent('Driver');
    expect(screen.queryByLabelText('Active role: Seller')).not.toBeInTheDocument();
  });

  it('highlights all assigned roles with only the active role marked Active and hides Account Type', () => {
    const multiRoleUser: UserProfile = {
      ...buyerUser,
      accountType: 'person',
      roles: ['buyer', 'seller', 'driver'],
    };

    const { rerender } = render(<UserProfileView user={multiRoleUser} activeRole="seller" />);

    expect(screen.queryByText('Account Type')).not.toBeInTheDocument();
    expect(screen.queryByText('Person')).not.toBeInTheDocument();

    const assignedSection = screen.getByRole('region', { name: 'Assigned Roles' });
    expect(within(assignedSection).getByText('3 roles')).toBeInTheDocument();
    const sellerChip = within(assignedSection).getByText('Seller').closest('[data-active]');
    const buyerChip = within(assignedSection).getByText('Buyer').closest('[data-active]');
    const driverChip = within(assignedSection).getByText('Driver').closest('[data-active]');
    expect(sellerChip).toHaveAttribute('data-active', 'true');
    expect(within(sellerChip as HTMLElement).getByText('Active')).toBeInTheDocument();
    expect(buyerChip).toHaveAttribute('data-active', 'false');
    expect(driverChip).toHaveAttribute('data-active', 'false');
    expect(within(assignedSection).getAllByText('Active')).toHaveLength(1);

    rerender(<UserProfileView user={multiRoleUser} activeRole="driver" />);
    const updatedSection = screen.getByRole('region', { name: 'Assigned Roles' });
    const updatedDriverChip = within(updatedSection).getByText('Driver').closest('[data-active]');
    expect(updatedDriverChip).toHaveAttribute('data-active', 'true');
    expect(within(updatedSection).getAllByText('Active')).toHaveLength(1);
  });

  it('automatically highlights the active workspace role inside Edit Profile without defaulting to roles[0]', async () => {
    const user = userEvent.setup();
    const multiRoleUser: UserProfile = {
      ...buyerUser,
      roles: ['buyer', 'seller', 'driver', 'vehicle_owner', 'warehouse_operator'],
    };

    const cases: Array<{ role: string; label: string }> = [
      { role: 'buyer', label: 'Buyer' },
      { role: 'seller', label: 'Seller' },
      { role: 'driver', label: 'Driver' },
      { role: 'vehicle_owner', label: 'Vehicle Owner' },
      { role: 'warehouse_operator', label: 'Storage Facility Provider' },
    ];

    for (const tc of cases) {
      const { unmount } = render(<UserProfileView user={multiRoleUser} activeRole={tc.role} />);

      expect(screen.getByLabelText(`Active role: ${tc.label}`)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
      const dialog = await screen.findByRole('dialog');
      const rolesRegion = within(dialog).getByRole('region', { name: 'Profile Roles' });

      const activeChips = Array.from(rolesRegion.querySelectorAll('[data-active="true"]'));
      expect(activeChips).toHaveLength(1);
      expect(activeChips[0]).toHaveTextContent(tc.label);
      expect(activeChips[0]).toHaveTextContent('Active');

      const inactiveChips = Array.from(rolesRegion.querySelectorAll('[data-active="false"]'));
      expect(inactiveChips).toHaveLength(4);

      unmount();
    }
  });

  it('opens Edit Profile popup, hides driver fields for buyers, validates, and saves', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(<UserProfileView user={buyerUser} activeRole="buyer" onSave={onSave} />);

    // Not in edit mode on the main page initially
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText('Driver Information')).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Driving license number/i)).not.toBeInTheDocument();

    const nameInput = within(dialog).getByLabelText(/Full name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'N');

    const nicInput = within(dialog).getByLabelText(/NIC number/i);
    await user.clear(nicInput);
    await user.type(nicInput, '12345');

    const emailInput = within(dialog).getByLabelText(/Email address/i);
    await user.clear(emailInput);
    await user.type(emailInput, 'not-an-email');

    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    expect(
      await within(dialog).findByText('Enter your full name (at least 2 characters).'),
    ).toBeInTheDocument();
    expect(
      await within(dialog).findByText(
        'Enter a valid Sri Lankan NIC number (9 digits + V/X or 12 digits).',
      ),
    ).toBeInTheDocument();
    expect(await within(dialog).findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    await user.clear(nameInput);
    await user.type(nameInput, 'Nadeesha K. Perera');
    await user.clear(nicInput);
    await user.type(nicInput, '199512345679');
    await user.clear(emailInput);
    await user.type(emailInput, 'nadeesha.k@agritech.lk');
    await user.type(within(dialog).getByLabelText(/^Address$/i), '18 Flower Road');
    await user.selectOptions(within(dialog).getByLabelText(/District/i), 'Colombo');
    await user.type(within(dialog).getByLabelText(/City or nearest town/i), 'Colombo 07');

    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        name: 'Nadeesha K. Perera',
        nicNo: '199512345679',
        dateOfBirth: '1995-05-14',
        email: 'nadeesha.k@agritech.lk',
        mobile: '+94771234567',
        addressLine: '18 Flower Road',
        district: 'Colombo',
        city: 'Colombo 07',
      });
    });

    expect(await screen.findByText('Your profile changes have been saved.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Nadeesha K. Perera' })).toBeInTheDocument();
  });

  it('shows Driver Information in Edit Profile modal, validates expiry date, and saves driver changes', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onSaveDriver = vi.fn().mockResolvedValue(undefined);

    render(
      <UserProfileView
        user={driverUser}
        activeRole="driver"
        driverProfile={driverDetails}
        onSave={onSave}
        onSaveDriver={onSaveDriver}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Driver Information')).toBeInTheDocument();

    const expiryInput = within(dialog).getByLabelText(/License expiry date/i);
    await user.clear(expiryInput);
    await user.type(expiryInput, '2020-01-01');
    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    expect(
      await within(dialog).findByText('License expiry date cannot be in the past.'),
    ).toBeInTheDocument();
    expect(onSaveDriver).not.toHaveBeenCalled();

    await user.clear(expiryInput);
    await user.type(expiryInput, '2030-05-20');
    const licenceInput = within(dialog).getByLabelText(/Driving license number/i);
    await user.clear(licenceInput);
    await user.type(licenceInput, 'B7654321');
    await user.selectOptions(within(dialog).getByLabelText(/Driving license type/i), 'C');
    await user.selectOptions(within(dialog).getByLabelText(/Driver availability/i), 'unavailable');

    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => {
      expect(onSaveDriver).toHaveBeenCalledWith({
        licenceNo: 'B7654321',
        vehicleClass: 'C',
        issuingAuthority: 'Department of Motor Traffic, Sri Lanka',
        licenceExpiry: '2030-05-20',
        isAvailable: false,
      });
    });

    expect(await screen.findByText('B7654321')).toBeInTheDocument();
    expect(screen.getByText('Unavailable (Off Duty)')).toBeInTheDocument();
  });

  it('guards against accidental close with unsaved changes', async () => {
    const user = userEvent.setup();

    render(<UserProfileView user={buyerUser} activeRole="buyer" />);

    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText(/City or nearest town/i), 'Galle');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(within(dialog).getByText('You have unsaved changes.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keep Editing' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(within(dialog).getByRole('button', { name: 'Discard Changes' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('persists edits locally per user id when no onSave callback is provided', async () => {
    const user = userEvent.setup();

    render(<UserProfileView user={buyerUser} activeRole="buyer" />);

    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Address$/i), '10 Station Road');
    await user.selectOptions(within(dialog).getByLabelText(/District/i), 'Galle');
    await user.type(within(dialog).getByLabelText(/City or nearest town/i), 'Hikkaduwa');
    await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    expect(
      await screen.findByText('Your profile changes were saved in this browser.'),
    ).toBeInTheDocument();
    expect(screen.getByText('10 Station Road, Hikkaduwa, Galle')).toBeInTheDocument();

    const raw = window.localStorage.getItem(getProfileStorageKey(buyerUser.id));
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw!)).toMatchObject({
      addressLine: '10 Station Road',
      district: 'Galle',
      city: 'Hikkaduwa',
    });
  });

  it('enforces strict role-based visibility for multi-role and spoofed activeRole users', async () => {
    const user = userEvent.setup();
    const multiRoleUser: UserProfile = {
      ...driverUser,
      roles: ['buyer', 'seller', 'driver'],
    };

    // Multi-role user viewing as Buyer -> Common profile only
    const { unmount } = render(
      <UserProfileView user={multiRoleUser} activeRole="buyer" driverProfile={driverDetails} />,
    );
    expect(screen.queryByText('Driver Information')).not.toBeInTheDocument();
    expect(screen.queryByText('B1234567')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText('Driver Information')).not.toBeInTheDocument();
    unmount();

    // Multi-role user viewing as Seller -> Common profile only
    const sellerRender = render(
      <UserProfileView user={multiRoleUser} activeRole="seller" driverProfile={driverDetails} />,
    );
    expect(screen.queryByText('Driver Information')).not.toBeInTheDocument();
    sellerRender.unmount();

    // Multi-role user viewing as Driver -> Common profile + Driver Information
    const driverRender = render(
      <UserProfileView user={multiRoleUser} activeRole="driver" driverProfile={driverDetails} />,
    );
    expect(screen.getByText('Driver Information')).toBeInTheDocument();
    expect(screen.getByText('B1234567')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Driver Information')).toBeInTheDocument();
    driverRender.unmount();

    // Non-driver with spoofed activeRole="driver" -> fail-closed
    render(<UserProfileView user={buyerUser} activeRole="driver" driverProfile={driverDetails} />);
    expect(screen.queryByText('Driver Information')).not.toBeInTheDocument();
    expect(screen.queryByText('B1234567')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit Profile' }));
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText('Driver Information')).not.toBeInTheDocument();
  });

  it('hides editing controls when readOnly is true', () => {
    render(<UserProfileView user={buyerUser} readOnly />);

    expect(screen.queryByRole('button', { name: 'Edit Profile' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /profile picture/i })).not.toBeInTheDocument();
  });

  it('renders an unavailable alert when no user or session is available', () => {
    render(<UserProfileView />);

    expect(screen.getByRole('alert')).toHaveTextContent(/Profile unavailable/i);
  });
});
