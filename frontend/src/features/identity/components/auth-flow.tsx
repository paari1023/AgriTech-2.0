'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError } from '@/lib/api';
import { EnsureQueryProvider } from '@/lib/query-client';
import { useAuthConfig } from '@/features/identity/api/hooks';
import {
  accountSchema,
  loginSchema,
  mobileFormSchema,
  normalizeMobileInput,
  recoveryPasswordSchema,
  rolesSchema,
  type AccountValues,
  type LoginValues,
  type MobileValues,
  type RecoveryPasswordValues,
} from '@/features/identity/schemas';
import {
  checkRegistrationAvailability,
  completeRecovery,
  getCurrentUser,
  loginAccount,
  logout as logoutAccount,
  registerAccount,
  verifyFirebaseToken,
} from '@/features/identity/services/auth-api';
import {
  acceptInvitationExistingUser,
  acceptInvitationNewUser,
  getVerifiedInvitationContext,
} from '@/features/super-admin/services/super-admin-api';
import {
  clearPhoneSession,
  confirmCode,
  RESEND_COOLDOWN_SECONDS,
  sendCode,
} from '@/features/identity/services/firebase';
import {
  CONSENT_TEXT,
  roleLabels,
  sanitizePublicRegistrationRoles,
} from '@/features/identity/constants';
import { OtpInput } from '@/features/identity/components/otp-input';
import { PasswordField } from '@/features/identity/components/password-field';
import { RolePicker } from '@/features/identity/components/role-picker';
import { scopedModulesForRole } from '@/features/dashboard/constants';
import { DASHBOARD_MODULES, type DashboardModule } from '@/features/dashboard/types';
import { ROLE_CODES, type RoleCode, type UserProfile } from '@/types/auth';
import type { InvitationPreview } from '@/types/super-admin';

type AuthMode = 'login' | 'register';
type RegisterStep = 0 | 1 | 2 | 3;
type RecoveryStep = 0 | 1 | 2 | 3;

type AuthFlowProps = {
  mode: AuthMode;
  initialForgot?: boolean;
  recovered?: boolean;
  expired?: boolean;
  registered?: boolean;
  invited?: boolean;
  nextPath?: string;
  initialRoles?: string[];
};

function canUserAccessPath(path: string | undefined, user: UserProfile): boolean {
  if (!path) return false;
  if (path.startsWith('/super-admin')) {
    return user.roles.includes('super_admin');
  }
  if (path.startsWith('/dashboard/')) {
    const mod = path.split('/')[2]?.split('?')[0];
    if (!mod || !DASHBOARD_MODULES.some((entry) => entry === mod)) return false;
    const validRoles = user.roles.filter((r): r is RoleCode =>
      ROLE_CODES.some((code) => code === r),
    );
    return validRoles.some((role) =>
      scopedModulesForRole(role, user.assignments).includes(mod as DashboardModule),
    );
  }
  return true;
}

function defaultRedirectForUser(user: UserProfile | undefined): string {
  if (!user) return '/dashboard';
  if (user.roles.includes('super_admin')) return '/super-admin/dashboard';
  if (user.roles.includes('department_admin')) return '/dashboard/governance';
  if (
    user.roles.includes('agriculture_officer') ||
    user.roles.includes('land_registry_officer') ||
    user.roles.includes('environmental_officer')
  ) {
    return '/dashboard/cropland';
  }
  if (user.roles.includes('consumer_affairs_officer')) return '/dashboard/market';
  if (user.roles.includes('bank_officer') || user.roles.includes('financial_institution')) {
    return '/dashboard/payment';
  }
  if (user.roles.includes('auditor') || user.roles.includes('regulatory_authority')) {
    return '/dashboard/governance';
  }
  if (
    user.roles.includes('driver') ||
    user.roles.includes('vehicle_owner') ||
    user.roles.includes('transport_requester')
  ) {
    return '/dashboard/logistics';
  }
  if (user.roles.includes('warehouse_operator')) return '/dashboard/inventory';
  return '/dashboard';
}

const FIREBASE_ERROR_MESSAGES: Record<string, string> = {
  'auth/invalid-verification-code': 'The verification code is incorrect. Please try again.',
  'auth/code-expired': 'Your code expired. Request a new one.',
  'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
  'auth/unauthorized-domain':
    'Phone verification is not enabled for this domain. Please contact the platform administrator.',
  'auth/operation-not-allowed': 'Phone sign-in is not enabled in Firebase yet.',
  'auth/billing-not-enabled': 'SMS verification is unavailable until Firebase billing is enabled.',
  'auth/captcha-check-failed': 'Please complete the verification challenge and try again.',
  'auth/network-request-failed': 'Check your internet connection and try again.',
  'auth/invalid-app-credential':
    'Phone verification could not start. Check the Firebase authorized domain and reCAPTCHA configuration.',
};

class MobileExistsError extends Error {
  readonly code = 'registration/mobile-exists';

  constructor() {
    super('An account already exists with this mobile number.');
  }
}

class ChallengeExpiredError extends Error {}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code: unknown }).code);
    if (FIREBASE_ERROR_MESSAGES[code]) return FIREBASE_ERROR_MESSAGES[code];
  }
  if (error instanceof Error) return error.message;
  return 'Please try again.';
}

function RegistrationConflict({ invited }: { invited?: boolean }) {
  if (invited) {
    return (
      <>
        An AgriTech account already exists with this mobile number.{' '}
        <Link href="/login?invited=1">Log in with your existing account</Link> to accept this
        invitation without creating a duplicate account.
      </>
    );
  }
  return (
    <>
      An account already exists with this mobile number. <Link href="/login">Login</Link> or{' '}
      <Link href="/login?forgot=1">Forgot Password</Link>.
    </>
  );
}

function AuthFlowContent({
  mode,
  initialForgot = false,
  recovered = false,
  expired = false,
  registered = false,
  invited = false,
  nextPath,
  initialRoles = [],
}: AuthFlowProps) {
  const registration = mode === 'register';
  const router = useRouter();
  const { data: authConfig, error: authConfigError } = useAuthConfig();
  const [step, setStep] = useState<RegisterStep>(0);
  const [recoveryStep, setRecoveryStep] = useState<RecoveryStep>(initialForgot ? 1 : 0);
  const [challenge, setChallenge] = useState('');
  const [mobile, setMobile] = useState('');
  const [account, setAccount] = useState<AccountValues | null>(null);
  const otpLength =
    authConfig &&
    authConfig.otpProvider === 'firebase' &&
    authConfig.authBackend === 'go' &&
    Number.isInteger(authConfig.otpLength) &&
    authConfig.otpLength > 0
      ? authConfig.otpLength
      : 6;
  const otpConfigured =
    authConfig && authConfig.otpProvider === 'firebase' && authConfig.authBackend === 'go'
      ? authConfig.otpConfigured
      : null;
  const configError = authConfigError
    ? authConfigError instanceof ApiError
      ? authConfigError.message
      : 'Signup settings are unavailable. Start the configured authentication backend, then refresh this page.'
    : authConfig && (authConfig.otpProvider !== 'firebase' || authConfig.authBackend !== 'go')
      ? 'Signup settings are unavailable. Start the configured authentication backend, then refresh this page.'
      : null;
  const [inviteContext, setInviteContext] = useState<InvitationPreview | null>(null);
  const [inviteLoading, setInviteLoading] = useState(invited);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [signedInUser, setSignedInUser] = useState<UserProfile | null>(null);
  const [error, setError] = useState<ReactNode | null>(null);
  const [status, setStatus] = useState(
    registered
      ? 'Registration complete. Log in with your mobile number and password to open your AgriTech workspace.'
      : expired
        ? 'Your session expired. Log in again to continue.'
        : recovered
          ? 'Your password was updated. Log in with your new password.'
          : '',
  );
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [otp, setOtp] = useState('');
  const [roles, setRoles] = useState<string[]>(() => sanitizePublicRegistrationRoles(initialRoles));
  const [rolesError, setRolesError] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    let cancelled = false;

    if (invited) {
      getVerifiedInvitationContext()
        .then((res) => {
          if (cancelled) return;
          if (typeof console !== 'undefined' && typeof console.info === 'function') {
            console.info('[auth-flow]', 'invite_context_loaded', {
              mode,
              existingAccount: res.invitation.existingAccount,
              roleCode: res.invitation.roleCode,
              status: res.invitation.status,
            });
          }
          setInviteContext(res.invitation);
          setInviteError(null);
        })
        .catch((problem: unknown) => {
          if (cancelled) return;
          if (typeof console !== 'undefined' && typeof console.info === 'function') {
            console.info('[auth-flow]', 'invite_context_failed', {
              mode,
              status: problem instanceof ApiError ? problem.status : 0,
            });
          }
          setInviteError(
            problem instanceof ApiError
              ? problem.message
              : 'Your verified invitation session has expired. Open your invitation email link again or ask your Super Admin to resend.',
          );
        })
        .finally(() => {
          if (!cancelled) setInviteLoading(false);
        });
    }

    getCurrentUser()
      .then((res) => {
        if (cancelled) return;
        if (invited) {
          setSignedInUser(res.user);
          return;
        }
        const fallback = defaultRedirectForUser(res?.user);
        const safeDest =
          res?.user && canUserAccessPath(nextPath, res.user) && nextPath ? nextPath : fallback;
        router.replace(safeDest);
      })
      .catch(() => {
        // Not signed in: the auth form is the correct destination.
      });

    return () => {
      cancelled = true;
    };
  }, [router, nextPath, invited, mode]);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus('');
    try {
      await work();
    } catch (problem) {
      const isConflict =
        registration &&
        ((problem instanceof ApiError && problem.status === 409) ||
          problem instanceof MobileExistsError);
      setError(isConflict ? <RegistrationConflict invited={invited} /> : errorMessage(problem));
    } finally {
      setBusy(false);
    }
  }

  async function resetPhoneFlow(target: 'register' | 'login') {
    try {
      await clearPhoneSession();
    } catch {
      // A missing Firebase session must not block a reset.
    }
    setChallenge('');
    setAccount(null);
    setError(null);
    setStatus('');
    setOtp('');
    setRoles(target === 'register' ? sanitizePublicRegistrationRoles(initialRoles) : []);
    setRolesError('');
    setCooldown(0);
    if (target === 'register') {
      setStep(0);
    } else {
      setRecoveryStep(0);
    }
  }

  async function sendRegistrationCode(values: MobileValues) {
    await run(async () => {
      const normalized = normalizeMobileInput(values.mobile);
      if (!normalized) {
        throw new Error('Enter a valid Sri Lankan mobile number, such as 77 123 4567.');
      }
      const availability = await checkRegistrationAvailability(normalized);
      if (!availability.available) throw new MobileExistsError();
      const sent = await sendCode(normalized);
      setMobile(sent);
      setStep(1);
      setOtp('');
      setCooldown(RESEND_COOLDOWN_SECONDS);
    });
  }

  async function verifyRegistrationCode(code: string) {
    await run(async () => {
      if (!new RegExp(`^\\d{${otpLength}}$`).test(code)) {
        throw new Error(`Enter the ${otpLength}-digit verification code.`);
      }
      const idToken = await confirmCode(code);
      const result = await verifyFirebaseToken(idToken, 'registration');
      await clearPhoneSession();
      setChallenge(result.challenge);
      setMobile(result.mobile);
      setStep(2);
    });
  }

  async function submitAccount(values: AccountValues) {
    if (invited) {
      await run(async () => {
        if (!challenge) throw new ChallengeExpiredError('Request a new verification code.');
        const result = await acceptInvitationNewUser({
          challenge,
          name: values.name,
          password: values.password,
          confirmPassword: values.confirmPassword,
        });
        window.location.assign(result.redirect || '/login?registered=1');
      });
      return;
    }
    setAccount(values);
    setStep(3);
    setError(null);
    setStatus('');
  }

  async function submitRoles() {
    const parsed = rolesSchema.safeParse({ roles });
    if (!parsed.success) {
      setRolesError(parsed.error.issues[0]?.message ?? 'Select at least one stakeholder role.');
      return;
    }
    setRolesError('');
    await run(async () => {
      if (!account) {
        setStep(2);
        throw new Error('Enter your account details again.');
      }
      if (!challenge) throw new ChallengeExpiredError('Request a new verification code.');
      const result = await registerAccount({ challenge, ...account, roles });
      window.location.assign(result.redirect);
    });
  }

  async function submitLogin(values: LoginValues) {
    await run(async () => {
      const normalized = normalizeMobileInput(values.mobile);
      if (!normalized) {
        throw new Error('Enter a valid Sri Lankan mobile number, such as 77 123 4567.');
      }
      const result = await loginAccount({ mobile: normalized, password: values.password });
      if (invited && inviteContext) {
        const accepted = await acceptInvitationExistingUser({});
        window.location.assign(accepted.redirect || defaultRedirectForUser(accepted.user));
        return;
      }
      const canUseNext = Boolean(nextPath) && canUserAccessPath(nextPath, result.user);
      window.location.assign(canUseNext && nextPath ? nextPath : result.redirect);
    });
  }

  async function acceptWithSignedInAccount() {
    await run(async () => {
      const accepted = await acceptInvitationExistingUser({});
      window.location.assign(accepted.redirect || defaultRedirectForUser(accepted.user));
    });
  }

  async function switchSignedInAccount() {
    await run(async () => {
      await logoutAccount();
      setSignedInUser(null);
      setStatus('Signed out. Log in with the AgriTech account matching your invitation email.');
    });
  }

  async function sendRecoveryCode(values: MobileValues) {
    await run(async () => {
      const normalized = normalizeMobileInput(values.mobile);
      if (!normalized) {
        throw new Error('Enter a valid Sri Lankan mobile number, such as 77 123 4567.');
      }
      const sent = await sendCode(normalized);
      setMobile(sent);
      setRecoveryStep(2);
      setOtp('');
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setStatus('If an account exists, a recovery code has been sent.');
    });
  }

  async function verifyRecoveryCode(code: string) {
    await run(async () => {
      if (!new RegExp(`^\\d{${otpLength}}$`).test(code)) {
        throw new Error(`Enter the ${otpLength}-digit verification code.`);
      }
      const idToken = await confirmCode(code);
      const result = await verifyFirebaseToken(idToken, 'recovery');
      await clearPhoneSession();
      setChallenge(result.challenge);
      setRecoveryStep(3);
    });
  }

  async function submitRecoveryPassword(values: RecoveryPasswordValues) {
    await run(async () => {
      if (!challenge) throw new ChallengeExpiredError('Request a new recovery code.');
      await completeRecovery({ challenge, ...values });
      router.replace('/login?recovered=1');
    });
  }

  async function resendCode() {
    await run(async () => {
      await clearPhoneSession();
      if (!mobile) throw new Error('Enter your mobile number again.');
      const sent = await sendCode(mobile);
      setMobile(sent);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setOtp('');
      setStatus('A new verification code has been sent.');
    });
  }

  const registrationTitles = invited
    ? ['Complete your invited signup.', 'Verify your mobile.', 'Set up your account.']
    : ['Let’s grow together.', 'Verify your mobile.', 'Make it yours.', 'Find your place.'];
  const registrationDescriptions = invited
    ? [
        'Start with your mobile number to create your verified AgriTech administrator account.',
        `Enter the SMS code sent to ${mobile}.`,
        'Add your full name and choose a secure password. Your assigned role is pre-configured from your invitation.',
      ]
    : [
        'Start with your mobile number. We’ll send you a verification code.',
        `Enter the SMS code sent to ${mobile}.`,
        'Add your name and choose a secure password.',
        'Choose one or more roles. Complete your profile later from your dashboard.',
      ];
  const recoveryTitles = [
    invited ? 'Log in to accept your invitation.' : 'Log in to AgriTech.',
    'Reset your password.',
    'Verify your mobile.',
    'Choose a new password.',
  ];
  const recoveryDescriptions = [
    invited
      ? 'Sign in with your existing AgriTech account to activate your assigned role without creating a duplicate account.'
      : 'Your agricultural ecosystem, all in one place.',
    'Enter your mobile number. If an account exists, we’ll continue with phone verification.',
    `Enter the SMS code sent to ${mobile}.`,
    'Choose a new password for your account.',
  ];

  const title = registration
    ? (registrationTitles[step] ?? registrationTitles[0])
    : (recoveryTitles[recoveryStep] ?? recoveryTitles[0]);
  const description = registration
    ? (registrationDescriptions[step] ?? registrationDescriptions[0])
    : (recoveryDescriptions[recoveryStep] ?? recoveryDescriptions[0]);
  const showCaptcha = registration ? step === 0 : recoveryStep === 1;
  const inviteUnavailable = invited && (inviteLoading || Boolean(inviteError) || !inviteContext);
  const existingAccountBlockedOnSignup =
    registration && invited && Boolean(inviteContext?.existingAccount);
  const blocked =
    inviteUnavailable ||
    existingAccountBlockedOnSignup ||
    (registration && (Boolean(configError) || otpConfigured === false));
  const formBlocked = busy || blocked;

  function renderForm() {
    if (blocked) return null;

    if (!registration) {
      if (recoveryStep === 0 && invited && signedInUser) {
        return (
          <div>
            <p className="field-help" style={{ marginBottom: 14 }}>
              Signed in as <strong>{signedInUser.name}</strong> ({signedInUser.mobile}).
            </p>
            <button
              type="button"
              className="button form-submit"
              disabled={busy}
              onClick={() => void acceptWithSignedInAccount()}
            >
              Activate assigned role <span aria-hidden="true">↗</span>
            </button>
            <button
              type="button"
              className="back-step"
              disabled={busy}
              onClick={() => void switchSignedInAccount()}
            >
              Log out and use a different account
            </button>
          </div>
        );
      }
      if (recoveryStep === 0) {
        return (
          <LoginForm
            busy={formBlocked}
            onSubmit={submitLogin}
            onForgot={() => {
              setRecoveryStep(1);
              setError(null);
              setStatus('');
            }}
          />
        );
      }
      if (recoveryStep === 1) {
        return (
          <MobileForm
            submitLabel="Send recovery code"
            busy={formBlocked}
            onSubmit={sendRecoveryCode}
            secondaryLabel="← Back to login"
            onSecondary={() => void resetPhoneFlow('login')}
          />
        );
      }
      if (recoveryStep === 2) {
        return (
          <OtpForm
            value={otp}
            length={otpLength}
            busy={formBlocked}
            onChange={setOtp}
            onSubmit={() => verifyRecoveryCode(otp)}
            cooldown={cooldown}
            onResend={resendCode}
            onCancel={() => void resetPhoneFlow('login')}
            cancelLabel="Cancel"
          />
        );
      }
      return (
        <RecoveryPasswordForm
          busy={formBlocked}
          onSubmit={submitRecoveryPassword}
          onCancel={() => void resetPhoneFlow('login')}
        />
      );
    }

    if (step === 0) {
      return (
        <MobileForm
          submitLabel="Send verification code"
          busy={formBlocked}
          onSubmit={sendRegistrationCode}
          secondaryLabel={null}
        />
      );
    }
    if (step === 1) {
      return (
        <OtpForm
          value={otp}
          length={otpLength}
          busy={formBlocked}
          onChange={setOtp}
          onSubmit={() => verifyRegistrationCode(otp)}
          cooldown={cooldown}
          onResend={resendCode}
          onCancel={() => void resetPhoneFlow('register')}
          cancelLabel="Change number"
        />
      );
    }
    if (step === 2) {
      return (
        <AccountForm
          busy={formBlocked}
          defaultName={account?.name ?? ''}
          verifiedMobile={invited ? mobile : undefined}
          submitLabel={invited ? 'Complete Invited Registration' : 'Continue to roles'}
          onSubmit={submitAccount}
        />
      );
    }
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submitRoles();
        }}
      >
        <RolePicker selected={roles} onChange={setRoles} disabled={formBlocked} />
        {rolesError ? (
          <p className="field-help" role="alert">
            {rolesError}
          </p>
        ) : null}
        <button type="submit" className="button form-submit" disabled={formBlocked}>
          Create Account <span aria-hidden="true">↗</span>
        </button>
        <button
          className="back-step"
          type="button"
          disabled={formBlocked}
          onClick={() => {
            setStep(2);
            setRolesError('');
          }}
        >
          ← Back to account details
        </button>
      </form>
    );
  }

  return (
    <div className="auth-form-content">
      <p className="eyebrow" id="form-eyebrow">
        {registration ? 'YOUR NEXT CHAPTER' : 'WELCOME BACK'}
      </p>
      <h2 id="form-title">{title}</h2>
      <p id="form-description">{description}</p>
      <ol
        className="signup-progress"
        id="progress"
        aria-label="Registration progress"
        hidden={!registration}
      >
        {(invited ? ['Mobile', 'Verify', 'Account'] : ['Mobile', 'Verify', 'Account', 'Roles']).map(
          (label, index) => (
            <li
              key={label}
              className={index <= step ? 'active' : undefined}
              aria-current={index === step ? 'step' : undefined}
            >
              {label}
            </li>
          ),
        )}
      </ol>
      {invited && inviteLoading ? (
        <p className="form-status" role="status">
          Loading verified invitation…
        </p>
      ) : null}
      {invited && inviteContext ? (
        <div role="region" aria-label="Verified invitation details" style={{ marginBottom: 16 }}>
          <label className="field" htmlFor="invited-email">
            Verified work email
            <input
              id="invited-email"
              name="invitedEmail"
              type="email"
              value={inviteContext.email}
              readOnly
              aria-readonly="true"
            />
          </label>
          <span className="field-help">
            Pre-filled from your verified invitation email and locked to this account.
          </span>
          <label className="field" htmlFor="invited-role">
            Assigned role
            <input
              id="invited-role"
              name="invitedRole"
              type="text"
              value={`${roleLabels[inviteContext.roleCode as RoleCode] ?? inviteContext.roleCode} · ${inviteContext.sectorName}${inviteContext.unitName ? ` · ${inviteContext.unitName}` : ''} (${inviteContext.scopeLevel}-level)`}
              readOnly
              aria-readonly="true"
            />
          </label>
          <span className="field-help">
            Assigned by your Super Admin invitation and cannot be changed during signup.
          </span>
        </div>
      ) : null}
      {existingAccountBlockedOnSignup ? (
        <div className="form-status" role="alert" style={{ marginBottom: 16 }}>
          An AgriTech account already exists for <strong>{inviteContext?.email}</strong>. Sign in
          with your existing account to activate your assigned role without creating a duplicate
          account.{' '}
          <Link href="/login?invited=1" style={{ fontWeight: 700, textDecoration: 'underline' }}>
            Continue to login →
          </Link>
        </div>
      ) : null}
      {invited && inviteError ? (
        <p className="form-error" role="alert">
          {inviteError}
        </p>
      ) : null}
      {error ? (
        <p className="form-error" id="error" role="alert">
          {error}
        </p>
      ) : null}
      {blocked && !error && !inviteUnavailable && !existingAccountBlockedOnSignup ? (
        <p className="form-error" role="alert">
          {configError ?? 'Phone verification is not configured on the backend.'}
        </p>
      ) : null}
      <p className="form-status" id="status" role="status">
        {status}
      </p>
      {renderForm()}
      <div
        id="recaptcha-container"
        hidden={!showCaptcha || inviteUnavailable || existingAccountBlockedOnSignup}
      />
      <p
        className="field-help"
        hidden={!showCaptcha || inviteUnavailable || existingAccountBlockedOnSignup}
      >
        {CONSENT_TEXT}
      </p>
      <p className="auth-switch" id="auth-switch">
        {registration ? (
          invited ? (
            <>
              Already have an AgriTech account?{' '}
              <Link href="/login?invited=1">Log in to accept this invitation</Link>
            </>
          ) : (
            <>
              Already part of AgriTech? <Link href="/login">Log in</Link>
            </>
          )
        ) : invited ? (
          <>
            Need a new AgriTech account for this invitation?{' '}
            <Link href="/register?invited=1">Complete invited signup</Link>
          </>
        ) : (
          <>
            New to AgriTech? <Link href="/register">Create an account</Link>
          </>
        )}
      </p>
    </div>
  );
}

export function AuthFlow(props: AuthFlowProps) {
  return (
    <EnsureQueryProvider>
      <AuthFlowContent {...props} />
    </EnsureQueryProvider>
  );
}

type MobileFormProps = {
  submitLabel: string;
  busy: boolean;
  onSubmit: (values: MobileValues) => Promise<void>;
  secondaryLabel: string | null;
  onSecondary?: () => void;
};

function MobileForm({ submitLabel, busy, onSubmit, secondaryLabel, onSecondary }: MobileFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<MobileValues>({
    resolver: zodResolver(mobileFormSchema),
    defaultValues: { mobile: '' },
  });

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(onSubmit)(event);
      }}
    >
      <label className="field" htmlFor="mobile">
        Mobile number
        <div className="phone-input">
          <span>+94</span>
          <input
            {...register('mobile')}
            id="mobile"
            name="mobile"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            maxLength={20}
            placeholder="77 123 4567"
            aria-invalid={errors.mobile ? true : undefined}
            aria-describedby={errors.mobile ? 'mobile-error' : 'mobile-help'}
          />
        </div>
      </label>
      {errors.mobile ? (
        <p className="field-help" id="mobile-error" role="alert">
          {errors.mobile.message}
        </p>
      ) : (
        <p className="field-help" id="mobile-help">
          Use your Sri Lankan mobile number.
        </p>
      )}
      <button type="submit" className="button form-submit" disabled={busy}>
        {submitLabel} <span aria-hidden="true">↗</span>
      </button>
      {secondaryLabel ? (
        <button type="button" className="back-step" onClick={onSecondary} disabled={busy}>
          {secondaryLabel}
        </button>
      ) : null}
    </form>
  );
}

type LoginFormProps = {
  busy: boolean;
  onSubmit: (values: LoginValues) => Promise<void>;
  onForgot: () => void;
};

function LoginForm({ busy, onSubmit, onForgot }: LoginFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { mobile: '', password: '' },
  });

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(onSubmit)(event);
      }}
    >
      <label className="field" htmlFor="login-mobile">
        Mobile number
        <div className="phone-input">
          <span>+94</span>
          <input
            {...register('mobile')}
            id="login-mobile"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            maxLength={20}
            placeholder="77 123 4567"
            aria-invalid={errors.mobile ? true : undefined}
            aria-describedby={errors.mobile ? 'login-mobile-error' : undefined}
          />
        </div>
      </label>
      {errors.mobile ? (
        <p className="field-help" id="login-mobile-error" role="alert">
          {errors.mobile.message}
        </p>
      ) : null}
      <PasswordField
        label="Password"
        registration={register('password')}
        autoComplete="current-password"
        error={errors.password?.message}
      />
      <button type="submit" className="button form-submit" disabled={busy}>
        Log In <span aria-hidden="true">↗</span>
      </button>
      <button type="button" className="back-step" id="forgot-password" onClick={onForgot}>
        Forgot password?
      </button>
    </form>
  );
}

type AccountFormProps = {
  busy: boolean;
  defaultName: string;
  verifiedMobile?: string;
  submitLabel?: string;
  onSubmit: (values: AccountValues) => Promise<void>;
};

function AccountForm({
  busy,
  defaultName,
  verifiedMobile,
  submitLabel = 'Continue to roles',
  onSubmit,
}: AccountFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<AccountValues>({
    resolver: zodResolver(accountSchema),
    defaultValues: { name: defaultName, password: '', confirmPassword: '' },
  });

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(onSubmit)(event);
      }}
    >
      {verifiedMobile ? (
        <label className="field" htmlFor="verified-mobile">
          Verified mobile number
          <input
            id="verified-mobile"
            type="tel"
            value={verifiedMobile}
            readOnly
            aria-readonly="true"
          />
        </label>
      ) : null}
      <label className="field" htmlFor="account-name">
        Full name
        <input
          {...register('name')}
          id="account-name"
          type="text"
          autoComplete="name"
          minLength={2}
          maxLength={100}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? 'account-name-error' : undefined}
        />
      </label>
      {errors.name ? (
        <p className="field-help" id="account-name-error" role="alert">
          {errors.name.message}
        </p>
      ) : null}
      <PasswordField
        label="Password"
        registration={register('password')}
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        error={errors.password?.message}
      />
      <p className="field-help">Use 12–128 characters. A longer, unique passphrase works well.</p>
      <PasswordField
        label="Confirm password"
        registration={register('confirmPassword')}
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        error={errors.confirmPassword?.message}
      />
      <button type="submit" className="button form-submit" disabled={busy}>
        {submitLabel} <span aria-hidden="true">↗</span>
      </button>
    </form>
  );
}

type RecoveryPasswordFormProps = {
  busy: boolean;
  onSubmit: (values: RecoveryPasswordValues) => Promise<void>;
  onCancel: () => void;
};

function RecoveryPasswordForm({ busy, onSubmit, onCancel }: RecoveryPasswordFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RecoveryPasswordValues>({
    resolver: zodResolver(recoveryPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(onSubmit)(event);
      }}
    >
      <PasswordField
        label="New password"
        registration={register('password')}
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        error={errors.password?.message}
      />
      <PasswordField
        label="Confirm password"
        registration={register('confirmPassword')}
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        error={errors.confirmPassword?.message}
      />
      <button type="submit" className="button form-submit" disabled={busy}>
        Reset password <span aria-hidden="true">↗</span>
      </button>
      <button type="button" className="back-step" onClick={onCancel} disabled={busy}>
        ← Back to login
      </button>
    </form>
  );
}

type OtpFormProps = {
  value: string;
  length: number;
  busy: boolean;
  onChange: (value: string) => void;
  onSubmit: () => Promise<void>;
  cooldown: number;
  onResend: () => Promise<void>;
  onCancel: () => void;
  cancelLabel: string;
};

function OtpForm({
  value,
  length,
  busy,
  onChange,
  onSubmit,
  cooldown,
  onResend,
  onCancel,
  cancelLabel,
}: OtpFormProps) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit();
      }}
    >
      <label className="field">Verification code</label>
      <OtpInput length={length} value={value} onChange={onChange} disabled={busy} />
      <button type="submit" className="button form-submit" disabled={busy}>
        Verify &amp; Continue <span aria-hidden="true">↗</span>
      </button>
      <div className="verification-actions">
        <button type="button" onClick={() => void onResend()} disabled={busy || cooldown > 0}>
          {cooldown > 0 ? `Resend code (${cooldown}s)` : 'Resend code'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
      </div>
    </form>
  );
}
