import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { AuthFlow } from '@/features/identity/components/auth-flow';

const { replaceMock, assignMock } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  assignMock: vi.fn(),
}));

const apiMocks = vi.hoisted(() => ({
  getAuthConfig: vi.fn(),
  getCurrentUser: vi.fn(),
  checkRegistrationAvailability: vi.fn(),
  verifyFirebaseToken: vi.fn(),
  registerAccount: vi.fn(),
  loginAccount: vi.fn(),
  completeRecovery: vi.fn(),
}));

const firebaseMocks = vi.hoisted(() => ({
  sendCode: vi.fn(),
  confirmCode: vi.fn(),
  clearPhoneSession: vi.fn(),
  RESEND_COOLDOWN_SECONDS: 60,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock('@/features/identity/services/auth-api', () => apiMocks);
vi.mock('@/features/identity/services/firebase', () => firebaseMocks);

const userProfile = {
  id: 'user-1',
  name: 'Kumari Silva',
  mobile: '+94771234567',
  status: 'active',
  roles: ['farmer'],
  permissions: [],
};

function setHappyPath() {
  apiMocks.getAuthConfig.mockResolvedValue({
    authBackend: 'go',
    otpProvider: 'firebase',
    otpLength: 6,
    otpConfigured: true,
  });
  apiMocks.getCurrentUser.mockRejectedValue(new ApiError(401, 'Not signed in.'));
  apiMocks.checkRegistrationAvailability.mockResolvedValue({ available: true });
  firebaseMocks.sendCode.mockResolvedValue('+94771234567');
  firebaseMocks.confirmCode.mockResolvedValue('firebase-id-token');
  apiMocks.verifyFirebaseToken.mockResolvedValue({
    challenge: 'challenge-1',
    mobile: '+94771234567',
    developmentRoleAssignmentAllowed: false,
  });
  apiMocks.registerAccount.mockResolvedValue({ user: userProfile, redirect: '/dashboard' });
  apiMocks.loginAccount.mockResolvedValue({ user: userProfile, redirect: '/dashboard' });
  apiMocks.completeRecovery.mockResolvedValue({ ok: true });
  firebaseMocks.clearPhoneSession.mockResolvedValue(undefined);
}

beforeEach(() => {
  vi.resetAllMocks();
  setHappyPath();
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: { ...window.location, assign: assignMock },
  });
});

describe('AuthFlow login', () => {
  it('renders the login form and blocks invalid mobile numbers client-side', async () => {
    const user = userEvent.setup();
    render(<AuthFlow mode="login" />);

    expect(await screen.findByRole('heading', { name: 'Log in to AgriTech.' })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Mobile number/), '123');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: /Log In/ }));

    expect(await screen.findByText(/Enter a valid Sri Lankan mobile number/)).toBeInTheDocument();
    expect(apiMocks.loginAccount).not.toHaveBeenCalled();
  });

  it('normalizes the mobile number and redirects after a successful login', async () => {
    const user = userEvent.setup();
    render(<AuthFlow mode="login" />);

    await user.type(await screen.findByLabelText(/Mobile number/), '077 123 4567');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: /Log In/ }));

    await waitFor(() =>
      expect(apiMocks.loginAccount).toHaveBeenCalledWith({
        mobile: '+94771234567',
        password: 'secret',
      }),
    );
    expect(assignMock).toHaveBeenCalledWith('/dashboard');
  });

  it('honours a sanitized next path after login', async () => {
    const user = userEvent.setup();
    render(<AuthFlow mode="login" nextPath="/dashboard" />);

    await user.type(await screen.findByLabelText(/Mobile number/), '771234567');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: /Log In/ }));

    await waitFor(() => expect(apiMocks.loginAccount).toHaveBeenCalled());
    expect(assignMock).toHaveBeenCalledWith('/dashboard');
  });

  it('opens password recovery and returns to login', async () => {
    const user = userEvent.setup();
    render(<AuthFlow mode="login" />);

    await user.click(await screen.findByRole('button', { name: 'Forgot password?' }));
    expect(
      await screen.findByRole('heading', { name: 'Reset your password.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send recovery code/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Back to login/ }));
    expect(await screen.findByRole('heading', { name: 'Log in to AgriTech.' })).toBeInTheDocument();
  });

  it('starts directly in recovery when linked with ?forgot=1', async () => {
    render(<AuthFlow mode="login" initialForgot />);
    expect(
      await screen.findByRole('heading', { name: 'Reset your password.' }),
    ).toBeInTheDocument();
  });

  it('shows the server error without redirecting when login fails', async () => {
    apiMocks.loginAccount.mockRejectedValue(
      new ApiError(429, 'Too many attempts. Please wait a minute.', { retryAfterSeconds: 60 }),
    );
    const user = userEvent.setup();
    render(<AuthFlow mode="login" />);

    await user.type(await screen.findByLabelText(/Mobile number/), '0771234567');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: /Log In/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Please wait a minute.',
    );
    expect(assignMock).not.toHaveBeenCalled();
  });
});

describe('AuthFlow registration', () => {
  it('walks from mobile verification to the OTP step', async () => {
    const user = userEvent.setup();
    render(<AuthFlow mode="register" />);

    expect(await screen.findByRole('heading', { name: /grow together/ })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Registration progress' })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Mobile number/), '077 123 4567');
    await user.click(screen.getByRole('button', { name: /Send verification code/ }));

    await waitFor(() =>
      expect(apiMocks.checkRegistrationAvailability).toHaveBeenCalledWith('+94771234567'),
    );
    expect(firebaseMocks.sendCode).toHaveBeenCalledWith('+94771234567');
    expect(await screen.findByRole('heading', { name: 'Verify your mobile.' })).toBeInTheDocument();
    expect(screen.getAllByLabelText(/Verification code digit/)).toHaveLength(6);
    expect(screen.getByRole('button', { name: /Resend code/ })).toBeDisabled();
  });

  it('reports an existing account as a conflict and does not send a code', async () => {
    apiMocks.checkRegistrationAvailability.mockResolvedValue({ available: false });
    const user = userEvent.setup();
    render(<AuthFlow mode="register" />);

    await user.type(await screen.findByLabelText(/Mobile number/), '0771234567');
    await user.click(screen.getByRole('button', { name: /Send verification code/ }));

    expect(await screen.findByText(/An account already exists/)).toBeInTheDocument();
    expect(firebaseMocks.sendCode).not.toHaveBeenCalled();
  });

  it('blocks registration when the backend auth configuration is unavailable', async () => {
    apiMocks.getAuthConfig.mockRejectedValue(
      new ApiError(503, 'Signup settings are unavailable. Start the Go backend.'),
    );
    render(<AuthFlow mode="register" />);

    expect(
      await screen.findByText('Signup settings are unavailable. Start the Go backend.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Send verification code/ }),
    ).not.toBeInTheDocument();
  });

  it('never offers privileged roles when the backend enables development role assignment', async () => {
    apiMocks.verifyFirebaseToken.mockResolvedValue({
      challenge: 'challenge-1',
      mobile: '+94771234567',
      developmentRoleAssignmentAllowed: true,
    });
    const user = userEvent.setup();
    render(<AuthFlow mode="register" />);
    await completeRegistration(user);
    expect(screen.queryByLabelText('Super Admin')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Farmer')).toBeEnabled();
  });

  it('preselects only allowlisted roles and lets the user change the selection', async () => {
    const user = userEvent.setup();
    render(<AuthFlow mode="register" initialRoles={['buyer', 'super_admin']} />);
    await completeRegistration(user);

    expect(screen.getByLabelText('Buyer')).toBeChecked();
    expect(screen.queryByLabelText('Super Admin')).not.toBeInTheDocument();
    await user.click(screen.getByLabelText('Farmer'));
    await user.click(screen.getByLabelText('Buyer'));
    expect(screen.getByLabelText('Farmer')).toBeChecked();
    expect(screen.getByLabelText('Buyer')).not.toBeChecked();
  });

  it('requires at least one role before creating the account', async () => {
    const user = userEvent.setup();
    render(<AuthFlow mode="register" />);
    await completeRegistration(user);

    await user.click(screen.getByRole('button', { name: /Create Account/ }));
    expect(await screen.findByText('Select at least one stakeholder role.')).toBeInTheDocument();
    expect(apiMocks.registerAccount).not.toHaveBeenCalled();

    await user.click(screen.getByLabelText('Farmer'));
    await user.click(screen.getByRole('button', { name: /Create Account/ }));
    await waitFor(() =>
      expect(apiMocks.registerAccount).toHaveBeenCalledWith(
        expect.objectContaining({ challenge: 'challenge-1', roles: ['farmer'] }),
      ),
    );
  });
});

async function completeRegistration(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText(/Mobile number/), '0771234567');
  await user.click(screen.getByRole('button', { name: /Send verification code/ }));
  await screen.findByRole('heading', { name: 'Verify your mobile.' });

  for (let index = 0; index < 6; index += 1) {
    fireEvent.change(screen.getByLabelText(`Verification code digit ${index + 1}`), {
      target: { value: String(index + 1) },
    });
  }
  await user.click(screen.getByRole('button', { name: /Verify & Continue/ }));
  await screen.findByRole('heading', { name: 'Make it yours.' });

  await user.type(screen.getByLabelText('Full name'), 'Kumari Silva');
  await user.type(screen.getByLabelText('Password'), 'a-very-long-password');
  await user.type(screen.getByLabelText('Confirm password'), 'a-very-long-password');
  await user.click(screen.getByRole('button', { name: /Continue to roles/ }));
  await screen.findByRole('heading', { name: 'Find your place.' });
}
