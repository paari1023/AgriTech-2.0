import { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { scopedModulesForRole } from '@/features/dashboard/constants';
import { AdministratorsHubView } from '@/features/super-admin/components/administrators-hub-view';
import { AuthFlow } from '@/features/identity/components/auth-flow';
import {
  InviteAcceptFlow,
  resetInviteAcceptClientCache,
} from '@/features/super-admin/components/invite-accept-flow';
import { InvitationsView } from '@/features/super-admin/components/invitations-view';
import { SuperAdminLogin } from '@/features/super-admin/components/super-admin-login';
import { OverviewView } from '@/features/super-admin/components/overview-view';

const assignMock = vi.hoisted(() => vi.fn());
const replaceMock = vi.hoisted(() => vi.fn());
const searchParamsMock = vi.hoisted(() => ({ current: new URLSearchParams() }));

const identityApiMocks = vi.hoisted(() => ({
  getAuthConfig: vi.fn(),
  checkRegistrationAvailability: vi.fn(),
  verifyFirebaseToken: vi.fn(),
  registerAccount: vi.fn(),
  loginAccount: vi.fn(),
  completeRecovery: vi.fn(),
  getCurrentUser: vi.fn(),
  logout: vi.fn(),
}));

const superAdminApiMocks = vi.hoisted(() => ({
  superAdminLogin: vi.fn(),
  getSuperAdminOverview: vi.fn(),
  listAdministrators: vi.fn(),
  listSectors: vi.fn(),
  listUnits: vi.fn(),
  listInvitations: vi.fn(),
  createInvitation: vi.fn(),
  resendInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
  previewInvitation: vi.fn(),
  verifyInvitationEmail: vi.fn(),
  beginInvitationOnboarding: vi.fn(),
  getVerifiedInvitationContext: vi.fn(),
  acceptInvitationNewUser: vi.fn(),
  acceptInvitationExistingUser: vi.fn(),
  listRolesAndPermissions: vi.fn(),
  listAccessRequests: vi.fn(),
}));

const firebaseMocks = vi.hoisted(() => ({
  sendCode: vi.fn(),
  confirmCode: vi.fn(),
  clearPhoneSession: vi.fn(),
  isInvitationEmailLink: vi.fn(),
  verifyInvitationEmailLink: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => searchParamsMock.current,
}));

vi.mock('@/features/identity/services/auth-api', () => identityApiMocks);
vi.mock('@/features/identity/services/firebase', () => firebaseMocks);
vi.mock('@/features/super-admin/services/super-admin-api', () => superAdminApiMocks);

beforeEach(() => {
  vi.resetAllMocks();
  resetInviteAcceptClientCache();
  searchParamsMock.current = new URLSearchParams();
  firebaseMocks.isInvitationEmailLink.mockReturnValue(false);
  identityApiMocks.getAuthConfig.mockResolvedValue({
    authBackend: 'go',
    otpProvider: 'firebase',
    otpLength: 6,
    otpConfigured: true,
  });
  identityApiMocks.getCurrentUser.mockRejectedValue(new ApiError(401, 'Not signed in.'));
  superAdminApiMocks.listAdministrators.mockResolvedValue({ administrators: [] });
  superAdminApiMocks.listSectors.mockResolvedValue({ sectors: [] });
  superAdminApiMocks.listUnits.mockResolvedValue({ units: [] });
  superAdminApiMocks.listInvitations.mockResolvedValue({ invitations: [] });
  superAdminApiMocks.listRolesAndPermissions.mockResolvedValue({ roles: [], permissions: [] });
  superAdminApiMocks.listAccessRequests.mockResolvedValue({ requests: [] });
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: { ...window.location, assign: assignMock, replace: replaceMock },
  });
});

describe('SuperAdminLogin', () => {
  it('renders dedicated login without public registration and redirects super_admin', async () => {
    superAdminApiMocks.superAdminLogin.mockResolvedValue({
      user: {
        id: 'sa-1',
        name: 'Root Admin',
        email: 'root@agritech.example',
        mobile: '+94771234567',
        status: 'active',
        roles: ['super_admin'],
        permissions: ['admin.users.manage'],
      },
      redirect: '/super-admin/dashboard',
    });

    const user = userEvent.setup();
    render(<SuperAdminLogin />);

    expect(screen.getByRole('heading', { name: 'Sign in to Super Admin' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /register|create an account/i }),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/Work email or mobile number/i), 'root@agritech.example');
    await user.type(screen.getByLabelText(/^Password$/i), 'SuperSecretPass123!');
    await user.click(screen.getByRole('button', { name: /Sign in to Super Admin Portal/i }));

    await waitFor(() =>
      expect(superAdminApiMocks.superAdminLogin).toHaveBeenCalledWith({
        identifier: 'root@agritech.example',
        password: 'SuperSecretPass123!',
      }),
    );
    expect(assignMock).toHaveBeenCalledWith('/super-admin/dashboard');
  });

  it('displays server rejection when ordinary staff tries to sign in', async () => {
    superAdminApiMocks.superAdminLogin.mockRejectedValue(
      new ApiError(
        401,
        'Super Admin credentials are incorrect or this account does not have Super Admin access.',
      ),
    );

    const user = userEvent.setup();
    render(<SuperAdminLogin />);

    await user.type(screen.getByLabelText(/Work email or mobile number/i), 'staff@bank.example');
    await user.type(screen.getByLabelText(/^Password$/i), 'SomePassword123!');
    await user.click(screen.getByRole('button', { name: /Sign in to Super Admin Portal/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/does not have Super Admin access/i);
    expect(assignMock).not.toHaveBeenCalled();
  });
});

describe('scopedModulesForRole', () => {
  it('restricts a Banking Department Admin to banking/governance without agriculture or logistics', () => {
    const modules = scopedModulesForRole('department_admin', [
      {
        id: 'asg-1',
        roleCode: 'department_admin',
        sectorCode: 'banking',
        sectorName: 'Banking & Financial Services',
        scopeLevel: 'unit',
        permissions: ['records.read'],
        status: 'active',
      },
    ]);

    expect(modules).toContain('payment');
    expect(modules).toContain('governance');
    expect(modules).not.toContain('cropland');
    expect(modules).not.toContain('logistics');
  });
});

describe('OverviewView', () => {
  it('renders live metrics and audit events returned by the backend API', async () => {
    superAdminApiMocks.getSuperAdminOverview.mockResolvedValue({
      stats: {
        totalAdministrators: 7,
        activeAdministrators: 6,
        suspendedAdministrators: 1,
        pendingInvitations: 3,
        pendingAccessRequests: 2,
        activeSectors: 8,
        totalUnits: 12,
      },
      recentActivity: [
        {
          id: 'log-1',
          actorName: 'Root Admin',
          actorEmail: 'root@agritech.example',
          actionType: 'invitation.sent',
          entityReference: 'invitation:abc',
          actionTime: '2026-12-16T08:00:00Z',
        },
      ],
    });

    render(<OverviewView />);

    expect(await screen.findByText('Invitation sent')).toBeInTheDocument();
    expect(screen.getByText('6 active · 1 suspended')).toBeInTheDocument();
    expect(screen.getByText('Root Admin')).toBeInTheDocument();
  });
});

describe('AdministratorsHubView', () => {
  it('combines Directory, Invitations, and Access Requests into one tabbed page', async () => {
    const user = userEvent.setup();
    render(<AdministratorsHubView />);

    expect(screen.getByRole('heading', { name: 'Administrators' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Directory' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Invitations' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    expect(screen.getByRole('tab', { name: 'Access Requests' })).toHaveAttribute(
      'aria-selected',
      'false',
    );

    await user.click(screen.getByRole('tab', { name: 'Invitations' }));
    expect(replaceMock).toHaveBeenCalledWith('/super-admin/administrators?tab=invitations', {
      scroll: false,
    });

    await user.click(screen.getByRole('tab', { name: 'Access Requests' }));
    expect(replaceMock).toHaveBeenCalledWith('/super-admin/administrators?tab=access-requests', {
      scroll: false,
    });
  });
});

describe('Firebase Email Link Invitations', () => {
  it('displays clear Spark quota feedback in InvitationsView when quota is exceeded', async () => {
    superAdminApiMocks.listSectors.mockResolvedValue({
      sectors: [
        {
          id: 'sec-bank',
          code: 'banking',
          name: 'Banking',
          description: 'Banking sector',
          status: 'active',
          roleCodes: ['department_admin'],
          unitCount: 0,
          adminCount: 0,
          createdAt: '2026-12-16T00:00:00Z',
          updatedAt: '2026-12-16T00:00:00Z',
        },
      ],
    });
    superAdminApiMocks.createInvitation.mockResolvedValue({
      id: 'inv-quota',
      email: 'admin@bank.example',
      expiresAt: '2026-12-18T00:00:00Z',
      deliveryStatus: 'quota_exceeded',
      deliveryChannel: 'firebase_email_link',
      deliveryDetail:
        'Firebase Email Link daily quota was reached (Spark plan allows 5 sign-in emails/day). Retry after the quota resets, configure SMTP fallback, or upgrade Firebase to Blaze, then click Resend.',
    });

    const user = userEvent.setup();
    render(<InvitationsView />);

    await user.click(await screen.findByRole('button', { name: /Invite Administrator/i }));
    await user.type(screen.getByLabelText(/Administrator work email/i), 'admin@bank.example');
    await user.click(screen.getByLabelText(/^Sector$/i));
    await user.click(screen.getByRole('button', { name: 'Banking' }));
    await user.click(screen.getByRole('button', { name: /Review Invitation/i }));
    await user.click(screen.getByRole('button', { name: /Confirm & Send Invitation/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(/5 sign-in emails\/day/i);
  });

  it('verifies Firebase email link automatically under React StrictMode without losing URL params and redirects new users to /register?invited=1', async () => {
    const firebaseInviteHref =
      'http://localhost:3000/invite/accept?token=raw-invite-token&apiKey=AIzaTest&oobCode=sample-oob&mode=signIn&lang=en';
    const locationState = {
      href: firebaseInviteHref,
      pathname: '/invite/accept',
      search: '?token=raw-invite-token&apiKey=AIzaTest&oobCode=sample-oob&mode=signIn&lang=en',
      assign: assignMock,
      replace: replaceMock,
    };
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: locationState,
    });
    const replaceStateSpy = vi
      .spyOn(window.history, 'replaceState')
      .mockImplementation((_s, _t, url) => {
        const next = String(url ?? '/invite/accept');
        locationState.href = `http://localhost:3000${next}`;
        locationState.pathname = next.split('?')[0] ?? '/invite/accept';
        locationState.search = next.includes('?') ? `?${next.split('?')[1]}` : '';
      });

    // Check the actual URL passed in (reproducing real Firebase isSignInWithEmailLink behavior).
    firebaseMocks.isInvitationEmailLink.mockImplementation((href?: string) =>
      Boolean(href && href.includes('mode=signIn') && href.includes('oobCode=')),
    );
    firebaseMocks.verifyInvitationEmailLink.mockResolvedValue('firebase-email-jwt');
    superAdminApiMocks.previewInvitation.mockResolvedValue({
      invitation: {
        id: 'inv-1',
        email: 'admin@bank.example',
        roleCode: 'bank_officer',
        sectorName: 'Banking',
        scopeLevel: 'sector',
        permissions: ['records.read'],
        status: 'pending',
        expiresAt: '2026-12-18T00:00:00Z',
        existingAccount: false,
        emailVerificationRequired: true,
        deliveryChannel: 'firebase_email_link',
      },
    });
    superAdminApiMocks.verifyInvitationEmail.mockResolvedValue({
      emailProof: 'short-lived-proof-token',
      email: 'admin@bank.example',
      expiresAt: '2026-12-16T21:00:00Z',
    });

    render(
      <StrictMode>
        <InviteAcceptFlow token="raw-invite-token" />
      </StrictMode>,
    );

    await waitFor(() => expect(superAdminApiMocks.verifyInvitationEmail).toHaveBeenCalledTimes(1));
    expect(firebaseMocks.verifyInvitationEmailLink).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.verifyInvitationEmailLink).toHaveBeenCalledWith(
      'admin@bank.example',
      firebaseInviteHref,
    );
    expect(superAdminApiMocks.verifyInvitationEmail).toHaveBeenCalledWith({
      token: 'raw-invite-token',
      firebaseIdToken: 'firebase-email-jwt',
    });
    expect(locationState.search).toBe('');
    expect(assignMock).toHaveBeenCalledWith('/register?invited=1');
    replaceStateSpy.mockRestore();
  });

  it('redirects existing invited users to /login?invited=1 after automatic email-link verification', async () => {
    firebaseMocks.isInvitationEmailLink.mockReturnValue(true);
    firebaseMocks.verifyInvitationEmailLink.mockResolvedValue('firebase-email-jwt');
    superAdminApiMocks.previewInvitation.mockResolvedValue({
      invitation: {
        id: 'inv-existing',
        email: 'existing@bank.example',
        roleCode: 'department_admin',
        sectorName: 'Banking',
        scopeLevel: 'sector',
        permissions: ['records.read'],
        status: 'pending',
        expiresAt: '2026-12-18T00:00:00Z',
        existingAccount: true,
        emailVerificationRequired: true,
        deliveryChannel: 'firebase_email_link',
      },
    });
    superAdminApiMocks.verifyInvitationEmail.mockResolvedValue({
      emailProof: 'short-lived-proof-token',
      email: 'existing@bank.example',
      expiresAt: '2026-12-16T21:00:00Z',
    });

    render(
      <StrictMode>
        <InviteAcceptFlow token="raw-invite-token" />
      </StrictMode>,
    );

    await waitFor(() => expect(assignMock).toHaveBeenCalledWith('/login?invited=1'));
  });

  it('completes invited new-user registration on /register?invited=1 without RolePicker and redirects to /login?registered=1', async () => {
    superAdminApiMocks.getVerifiedInvitationContext.mockResolvedValue({
      invitation: {
        id: 'inv-new',
        email: 'officer@bank.example',
        roleCode: 'bank_officer',
        sectorName: 'Banking',
        scopeLevel: 'sector',
        permissions: ['records.read'],
        status: 'pending',
        expiresAt: '2026-12-18T00:00:00Z',
        existingAccount: false,
        emailVerificationRequired: true,
      },
    });
    identityApiMocks.checkRegistrationAvailability.mockResolvedValue({ available: true });
    firebaseMocks.sendCode.mockResolvedValue('+94771234567');
    firebaseMocks.confirmCode.mockResolvedValue('firebase-phone-jwt');
    firebaseMocks.clearPhoneSession.mockResolvedValue(undefined);
    identityApiMocks.verifyFirebaseToken.mockResolvedValue({
      challenge: 'phone-challenge-token',
      mobile: '+94771234567',
    });
    superAdminApiMocks.acceptInvitationNewUser.mockResolvedValue({
      registered: true,
      user: {
        id: 'u-new',
        name: 'Kasun Silva',
        email: 'officer@bank.example',
        mobile: '+94771234567',
        status: 'active',
        roles: ['bank_officer'],
        permissions: ['records.read'],
      },
      redirect: '/login?registered=1',
    });

    const user = userEvent.setup();
    render(<AuthFlow mode="register" invited />);

    const lockedEmail = (await screen.findByLabelText(/Verified work email/i)) as HTMLInputElement;
    expect(lockedEmail).toHaveValue('officer@bank.example');
    expect(lockedEmail).toHaveAttribute('readonly');

    const lockedRole = screen.getByLabelText(/Assigned role/i) as HTMLInputElement;
    expect(lockedRole.value).toMatch(/Bank Officer/i);
    expect(lockedRole).toHaveAttribute('readonly');
    expect(screen.queryByText(/^Roles$/i)).not.toBeInTheDocument();

    // Reject incomplete mobile number before calling Firebase.
    await user.type(screen.getByLabelText(/Mobile number/i), '77123');
    await user.click(screen.getByRole('button', { name: /Send verification code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid Sri Lankan mobile number/i);
    expect(firebaseMocks.sendCode).not.toHaveBeenCalled();

    // Enter valid mobile number and trigger OTP.
    await user.clear(screen.getByLabelText(/Mobile number/i));
    await user.type(screen.getByLabelText(/Mobile number/i), '771234567');
    await user.click(screen.getByRole('button', { name: /Send verification code/i }));

    // Reject invalid Firebase OTP before reaching account step.
    firebaseMocks.confirmCode.mockRejectedValueOnce({ code: 'auth/invalid-verification-code' });
    await waitFor(() =>
      expect(
        screen.getAllByRole('textbox').filter((el) => !el.hasAttribute('readonly')),
      ).toHaveLength(6),
    );
    const otpInputs = screen.getAllByRole('textbox').filter((el) => !el.hasAttribute('readonly'));
    for (const [idx, digit] of ['9', '9', '9', '9', '9', '9'].entries()) {
      await user.type(otpInputs[idx]!, digit);
    }
    await user.click(screen.getByRole('button', { name: /Verify & Continue/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/verification code is incorrect/i);
    expect(superAdminApiMocks.acceptInvitationNewUser).not.toHaveBeenCalled();

    // Complete valid OTP verification.
    firebaseMocks.confirmCode.mockResolvedValueOnce('firebase-phone-jwt');
    await user.click(screen.getByRole('button', { name: /Verify & Continue/i }));

    const verifiedMobileInput = (await screen.findByLabelText(
      /Verified mobile number/i,
    )) as HTMLInputElement;
    expect(verifiedMobileInput).toHaveValue('+94771234567');
    expect(verifiedMobileInput).toHaveAttribute('readonly');

    // Reject mismatched passwords before calling backend.
    await user.type(screen.getByLabelText(/Full name/i), 'Kasun Silva');
    await user.type(screen.getByLabelText(/^Password$/i), 'SecurePassphrase123!');
    await user.type(screen.getByLabelText(/^Confirm password$/i), 'DifferentPassphrase123!');
    await user.click(screen.getByRole('button', { name: /Complete Invited Registration/i }));
    expect(await screen.findByText(/Passwords do not match/i)).toBeInTheDocument();
    expect(superAdminApiMocks.acceptInvitationNewUser).not.toHaveBeenCalled();

    // Submit matching password and redirect to /login?registered=1.
    await user.clear(screen.getByLabelText(/^Confirm password$/i));
    await user.type(screen.getByLabelText(/^Confirm password$/i), 'SecurePassphrase123!');
    await user.click(screen.getByRole('button', { name: /Complete Invited Registration/i }));

    await waitFor(() =>
      expect(superAdminApiMocks.acceptInvitationNewUser).toHaveBeenCalledWith({
        challenge: 'phone-challenge-token',
        name: 'Kasun Silva',
        password: 'SecurePassphrase123!',
        confirmPassword: 'SecurePassphrase123!',
      }),
    );
    expect(assignMock).toHaveBeenCalledWith('/login?registered=1');
  });

  it('blocks duplicate registration on /register?invited=1 when an account already exists and links to login', async () => {
    superAdminApiMocks.getVerifiedInvitationContext.mockResolvedValue({
      invitation: {
        id: 'inv-dup-signup',
        email: 'existing@bank.example',
        roleCode: 'bank_officer',
        sectorName: 'Banking',
        scopeLevel: 'sector',
        permissions: ['records.read'],
        status: 'pending',
        expiresAt: '2026-12-18T00:00:00Z',
        existingAccount: true,
        emailVerificationRequired: true,
      },
    });

    render(<AuthFlow mode="register" invited />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /An AgriTech account already exists for existing@bank\.example/i,
    );
    expect(screen.queryByLabelText(/Mobile number/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Continue to login/i })).toHaveAttribute(
      'href',
      '/login?invited=1',
    );
  });

  it('keeps new-account onboarding mode on InviteAcceptFlow when a different user is signed in', async () => {
    firebaseMocks.isInvitationEmailLink.mockReturnValue(true);
    firebaseMocks.verifyInvitationEmailLink.mockResolvedValue('firebase-email-jwt');
    identityApiMocks.getCurrentUser.mockResolvedValue({
      user: {
        id: 'sa-1',
        name: 'Platform Super Admin',
        email: 'root@agritech.example',
        mobile: '+94770000000',
        status: 'active',
        roles: ['super_admin'],
        permissions: ['admin.users.manage'],
      },
    });
    superAdminApiMocks.previewInvitation.mockResolvedValue({
      invitation: {
        id: 'inv-brand-new',
        email: 'brandnew@bank.example',
        roleCode: 'bank_officer',
        sectorName: 'Banking',
        scopeLevel: 'sector',
        permissions: ['records.read'],
        status: 'pending',
        expiresAt: '2026-12-18T00:00:00Z',
        existingAccount: false,
        emailVerificationRequired: true,
        deliveryChannel: 'firebase_email_link',
      },
    });
    superAdminApiMocks.verifyInvitationEmail.mockResolvedValue({
      emailProof: 'short-lived-proof-token',
      email: 'brandnew@bank.example',
      expiresAt: '2026-12-16T23:30:00Z',
    });

    render(
      <StrictMode>
        <InviteAcceptFlow token="raw-invite-token" />
      </StrictMode>,
    );

    await waitFor(() => expect(assignMock).toHaveBeenCalledWith('/register?invited=1'));
  });

  it('logs in an existing user on /login?invited=1, accepts invitation, and redirects to role dashboard', async () => {
    superAdminApiMocks.getVerifiedInvitationContext.mockResolvedValue({
      invitation: {
        id: 'inv-ext',
        email: 'officer@bank.example',
        roleCode: 'bank_officer',
        sectorName: 'Banking',
        scopeLevel: 'sector',
        permissions: ['records.read'],
        status: 'pending',
        expiresAt: '2026-12-18T00:00:00Z',
        existingAccount: true,
        emailVerificationRequired: true,
      },
    });
    identityApiMocks.loginAccount.mockResolvedValue({
      user: {
        id: 'u-ext',
        name: 'Existing User',
        email: 'officer@bank.example',
        mobile: '+94771234567',
        status: 'active',
        roles: ['farmer'],
        permissions: [],
      },
      redirect: '/dashboard',
    });
    superAdminApiMocks.acceptInvitationExistingUser.mockResolvedValue({
      user: {
        id: 'u-ext',
        name: 'Existing User',
        email: 'officer@bank.example',
        mobile: '+94771234567',
        status: 'active',
        roles: ['farmer', 'bank_officer'],
        permissions: ['records.read'],
      },
      redirect: '/dashboard/payment',
    });

    const user = userEvent.setup();
    render(<AuthFlow mode="login" invited />);

    expect(await screen.findByDisplayValue('officer@bank.example')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Mobile number/i), '771234567');
    await user.type(screen.getByLabelText(/^Password$/i), 'ExistingPassword123!');
    await user.click(screen.getByRole('button', { name: /Log In/i }));

    await waitFor(() =>
      expect(superAdminApiMocks.acceptInvitationExistingUser).toHaveBeenCalledWith({}),
    );
    expect(assignMock).toHaveBeenCalledWith('/dashboard/payment');
  });

  it('shows post-registration success message on /login?registered=1', async () => {
    render(<AuthFlow mode="login" registered />);
    expect(await screen.findByRole('status')).toHaveTextContent(
      /Registration complete\. Log in with your mobile number and password/i,
    );
  });

  it('guides the recipient to request a Super Admin resend when no Firebase email link is present', async () => {
    firebaseMocks.isInvitationEmailLink.mockReturnValue(false);
    superAdminApiMocks.previewInvitation.mockResolvedValue({
      invitation: {
        id: 'inv-2',
        email: 'admin@bank.example',
        roleCode: 'bank_officer',
        sectorName: 'Banking',
        scopeLevel: 'sector',
        permissions: ['records.read'],
        status: 'pending',
        expiresAt: '2026-12-18T00:00:00Z',
        existingAccount: false,
        emailVerificationRequired: true,
        deliveryChannel: 'firebase_email_link',
      },
    });

    render(<InviteAcceptFlow token="raw-invite-token" />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/Verified email link required/i);
    expect(screen.getByRole('alert')).toHaveTextContent(/Resend/i);
  });

  it('refreshes the invitation ledger automatically when createInvitation fails with 504 or 409', async () => {
    superAdminApiMocks.listSectors.mockResolvedValue({
      sectors: [
        {
          id: 'sec-bank',
          code: 'banking',
          name: 'Banking',
          description: 'Banking sector',
          status: 'active',
          roleCodes: ['bank_officer'],
          unitCount: 0,
          adminCount: 0,
          createdAt: '2026-12-16T00:00:00Z',
          updatedAt: '2026-12-16T00:00:00Z',
        },
      ],
    });
    superAdminApiMocks.createInvitation.mockRejectedValue(
      new ApiError(
        504,
        'The database took too long to respond. Refresh the list to check whether the record was created before retrying.',
      ),
    );

    const user = userEvent.setup();
    render(<InvitationsView />);

    await user.click(await screen.findByRole('button', { name: /Invite Administrator/i }));
    const initialCalls = superAdminApiMocks.listInvitations.mock.calls.length;

    await user.type(screen.getByLabelText(/Administrator work email/i), 'timeout@bank.example');
    await user.click(screen.getByLabelText(/^Sector$/i));
    await user.click(screen.getByRole('button', { name: 'Banking' }));
    await user.click(screen.getByRole('button', { name: /Review Invitation/i }));
    await user.click(screen.getByRole('button', { name: /Confirm & Send Invitation/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/took too long to respond/i);
    await waitFor(() =>
      expect(superAdminApiMocks.listInvitations.mock.calls.length).toBeGreaterThan(initialCalls),
    );
  });
});
