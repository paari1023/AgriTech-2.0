'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import { ApiError } from '@/lib/api';
import { getCurrentUser } from '@/features/identity/services/auth-api';
import {
  isInvitationEmailLink,
  verifyInvitationEmailLink,
} from '@/features/identity/services/firebase';
import type { UserProfile } from '@/types/auth';
import type { InvitationPreview } from '@/types/super-admin';
import { ADMIN_ROLE_LABELS, formatAdminDate } from '../constants';
import {
  beginInvitationOnboarding,
  previewInvitation,
  verifyInvitationEmail,
} from '../services/super-admin-api';

// Module-level caches keep the captured incoming Firebase Email Link URL and
// single-flight verification promise intact across React 19 StrictMode
// double-mount cycles so the single-use Firebase oobCode is neither lost when
// query parameters are scrubbed nor consumed twice.
const capturedEmailLinkByToken = new Map<string, string>();
const inFlightEmailVerificationByToken = new Map<string, Promise<void>>();

/** @internal Exposed only for test isolation between test cases. */
export function resetInviteAcceptClientCache() {
  capturedEmailLinkByToken.clear();
  inFlightEmailVerificationByToken.clear();
}

function logInviteStage(stage: string, details: Record<string, string | number | boolean>) {
  if (typeof console !== 'undefined' && typeof console.info === 'function') {
    console.info('[invite-accept]', stage, details);
  }
}

function captureAndScrubIncomingUrl(token: string): {
  href: string;
  isFirebaseLink: boolean;
  scrubbed: boolean;
} {
  if (typeof window === 'undefined') {
    return { href: '', isFirebaseLink: false, scrubbed: false };
  }
  let href = capturedEmailLinkByToken.get(token) ?? '';
  let scrubbed = false;
  if (!href) {
    href = window.location.href;
    capturedEmailLinkByToken.set(token, href);
    if (window.location.search) {
      window.history.replaceState(null, '', window.location.pathname);
      scrubbed = true;
    }
  }
  const isFirebaseLink = isInvitationEmailLink(href);
  return { href, isFirebaseLink, scrubbed };
}

export function InviteAcceptFlow({ token }: { token: string }) {
  const [invitation, setInvitation] = useState<InvitationPreview | null>(null);
  const [signedInUser, setSignedInUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [verifyingEmailLink, setVerifyingEmailLink] = useState(false);
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [hasEmailLink, setHasEmailLink] = useState(false);
  const [emailLinkExpiredOrInvalid, setEmailLinkExpiredOrInvalid] = useState(false);
  const emailLinkHrefRef = useRef('');
  const [error, setError] = useState<string | null>(
    token
      ? null
      : 'Invitation token is missing. Open the link directly from your invitation email.',
  );
  const [busy, setBusy] = useState(false);

  const runFirebaseEmailVerification = useCallback(
    async (
      targetEmail: string,
      linkHref: string,
      destination: '/register?invited=1' | '/login?invited=1',
    ) => {
      let pending = inFlightEmailVerificationByToken.get(token);
      if (!pending) {
        pending = (async () => {
          logInviteStage('firebase_verify_start', { hasHref: Boolean(linkHref) });
          const firebaseIdToken = await verifyInvitationEmailLink(targetEmail, linkHref);
          logInviteStage('firebase_verify_ok', { hasIdToken: Boolean(firebaseIdToken) });
          const verified = await verifyInvitationEmail({ token, firebaseIdToken });
          logInviteStage('backend_verify_ok', { hasProof: Boolean(verified.emailProof) });
          capturedEmailLinkByToken.delete(token);
          logInviteStage('redirecting', { target: destination });
          window.location.assign(destination);
        })();
        inFlightEmailVerificationByToken.set(token, pending);
      }

      try {
        await pending;
      } catch (problem) {
        inFlightEmailVerificationByToken.delete(token);
        throw problem;
      }
    },
    [token],
  );

  useEffect(() => {
    let cancelled = false;
    if (!token) return undefined;

    const { href, isFirebaseLink, scrubbed } = captureAndScrubIncomingUrl(token);
    emailLinkHrefRef.current = href;
    logInviteStage('url_captured', {
      hasToken: Boolean(token),
      isFirebaseEmailLink: isFirebaseLink,
      queryStripped: scrubbed,
    });

    Promise.allSettled([previewInvitation(token), getCurrentUser()]).then(([invRes, meRes]) => {
      if (cancelled) return;
      setHasEmailLink(isFirebaseLink);
      if (meRes.status === 'fulfilled') {
        setSignedInUser(meRes.value.user);
      }

      if (invRes.status !== 'fulfilled') {
        const err = invRes.reason;
        logInviteStage('preview_failed', {
          status: err instanceof ApiError ? err.status : 0,
        });
        setError(
          err instanceof ApiError
            ? err.message
            : 'This invitation link is invalid, expired, or has already been used.',
        );
        setLoading(false);
        return;
      }

      const preview = invRes.value.invitation;
      setInvitation(preview);
      setConfirmEmail(preview.email);
      const signedInMatchesInvite =
        meRes.status === 'fulfilled' &&
        Boolean(meRes.value.user.email) &&
        meRes.value.user.email?.toLowerCase() === preview.email.toLowerCase();
      const resolvedMode: 'new' | 'existing' =
        preview.existingAccount || signedInMatchesInvite ? 'existing' : 'new';
      setMode(resolvedMode);
      logInviteStage('preview_loaded', {
        status: preview.status,
        existingAccount: preview.existingAccount,
        emailVerificationRequired: Boolean(preview.emailVerificationRequired),
        resolvedMode,
      });
      setLoading(false);

      // Automatically complete Firebase Email Link verification as soon as a
      // pending invitation is opened from a valid Firebase sign-in email link,
      // then hand off directly to /register?invited=1 or /login?invited=1.
      if (preview.status === 'pending' && preview.emailVerificationRequired && isFirebaseLink) {
        const destination: '/register?invited=1' | '/login?invited=1' =
          resolvedMode === 'existing' ? '/login?invited=1' : '/register?invited=1';
        setVerifyingEmailLink(true);
        setError(null);
        void runFirebaseEmailVerification(preview.email, href, destination).catch(
          (problem: unknown) => {
            if (cancelled) return;
            const message =
              problem instanceof ApiError
                ? problem.message
                : problem instanceof Error
                  ? problem.message
                  : 'Could not verify your invitation email link.';
            logInviteStage('verification_failed', {
              status: problem instanceof ApiError ? problem.status : 0,
            });
            if (/expired|already been used|invalid/i.test(message)) {
              setEmailLinkExpiredOrInvalid(true);
            }
            setError(message);
            setVerifyingEmailLink(false);
          },
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [token, runFirebaseEmailVerification]);

  async function handleVerifyAndContinue() {
    if (!invitation) return;
    setError(null);
    const trimmedEmail = confirmEmail.trim();
    if (!trimmedEmail) {
      setError('Enter the exact work email address that received this invitation.');
      return;
    }

    setBusy(true);
    try {
      const destination: '/register?invited=1' | '/login?invited=1' =
        mode === 'existing' || invitation.existingAccount
          ? '/login?invited=1'
          : '/register?invited=1';
      if (invitation.emailVerificationRequired) {
        await runFirebaseEmailVerification(trimmedEmail, emailLinkHrefRef.current, destination);
      } else {
        await beginInvitationOnboarding({ token, email: trimmedEmail });
        capturedEmailLinkByToken.delete(token);
        logInviteStage('redirecting', { target: destination });
        window.location.assign(destination);
      }
    } catch (problem) {
      const message =
        problem instanceof ApiError
          ? problem.message
          : problem instanceof Error
            ? problem.message
            : 'Could not verify your invitation email.';
      if (
        invitation.emailVerificationRequired &&
        /expired|already been used|invalid/i.test(message)
      ) {
        setEmailLinkExpiredOrInvalid(true);
      }
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  const invitationUsable = invitation && invitation.status === 'pending';
  const emailLinkBlocked =
    Boolean(invitation?.emailVerificationRequired) && (!hasEmailLink || emailLinkExpiredOrInvalid);

  return (
    <main className="sa-login-shell">
      <aside className="sa-login-aside">
        <Link href="/" className="brand brand-on-dark" aria-label="AgriTech home">
          <BrandLogo />
        </Link>
        <div>
          <span
            className="sa-role-badge"
            style={{
              background: 'rgba(216,233,182,0.16)',
              color: '#d8e9b6',
              borderColor: 'rgba(216,233,182,0.32)',
            }}
          >
            <Mail size={13} aria-hidden="true" />
            Administrator Onboarding
          </span>
          <h1>Verify your AgriTech invitation</h1>
          <p>
            Invitations are verified server-side, bound to your work email address, and completed
            through the standard AgriTech registration and login flow.
          </p>
        </div>
        <span className="auth-story-footer">AGRITECH · VERIFIED STAFF ONBOARDING</span>
      </aside>

      <section className="sa-login-main">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link className="back-home" href="/">
            ← Back to AgriTech
          </Link>
          <Link className="back-home" href="/login">
            Normal Login →
          </Link>
        </div>

        <div className="sa-login-card" style={{ width: 'min(520px, 100%)' }}>
          {loading ? (
            <p className="sa-help">Verifying invitation token…</p>
          ) : !invitation ? (
            <div>
              <h2>Invitation unavailable</h2>
              <div className="sa-alert sa-alert-error" role="alert" style={{ marginTop: 14 }}>
                {error ?? 'This invitation link is invalid or expired.'}
              </div>
              <Link href="/login" className="sa-btn sa-btn-primary">
                Go to AgriTech Login
              </Link>
            </div>
          ) : !invitationUsable ? (
            <div>
              <h2>Invitation {invitation.status}</h2>
              <div className="sa-alert sa-alert-warn" role="alert" style={{ marginTop: 14 }}>
                This invitation for <strong>{invitation.email}</strong> is currently{' '}
                <strong>{invitation.status}</strong> and cannot be reused. Contact your Super Admin
                if you need a new link.
              </div>
              <Link href="/login" className="sa-btn sa-btn-primary">
                Go to AgriTech Login
              </Link>
            </div>
          ) : (
            <div>
              <p className="eyebrow" style={{ marginBottom: 6, fontSize: 11 }}>
                INVITATION VERIFIED
              </p>
              <h2>Accept Administrator Invitation</h2>

              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  border: '1px solid rgba(9,59,24,0.14)',
                  borderRadius: 8,
                  background: '#f8f5ec',
                  display: 'grid',
                  gap: 6,
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>Assigned Role:</strong>{' '}
                  {ADMIN_ROLE_LABELS[invitation.roleCode] ?? invitation.roleCode}
                </div>
                <div>
                  <strong>Sector:</strong> {invitation.sectorName}
                </div>
                {invitation.unitName ? (
                  <div>
                    <strong>Unit:</strong> {invitation.unitName} ({invitation.unitType})
                  </div>
                ) : null}
                <div>
                  <strong>Access Scope:</strong> {invitation.scopeLevel}-level
                </div>
                <div>
                  <strong>Expires:</strong> {formatAdminDate(invitation.expiresAt)}
                </div>
              </div>

              {error ? (
                <div className="sa-alert sa-alert-error" role="alert" style={{ marginTop: 14 }}>
                  {error}
                </div>
              ) : null}

              {verifyingEmailLink ? (
                <div className="sa-alert sa-alert-success" role="status" style={{ marginTop: 16 }}>
                  Verifying your Firebase email link and preparing your{' '}
                  {mode === 'existing' ? 'login' : 'registration'} session…
                </div>
              ) : emailLinkBlocked ? (
                <div className="sa-alert sa-alert-warn" role="alert" style={{ marginTop: 16 }}>
                  <strong>Verified email link required.</strong> Open the sign-in link directly from
                  your invitation email to verify inbox ownership. Firebase email links expire
                  sooner than your 48-hour AgriTech invitation — if your link has expired or was
                  already used, ask your Super Admin to click <strong>Resend</strong> on your
                  invitation for a fresh email link.
                </div>
              ) : (
                <div style={{ marginTop: 16 }}>
                  {!invitation.existingAccount ? (
                    <div className="sa-tabs">
                      <button
                        type="button"
                        className={clsx('sa-tab', mode === 'new' && 'active')}
                        onClick={() => {
                          setMode('new');
                          setError(null);
                        }}
                      >
                        New AgriTech account
                      </button>
                      <button
                        type="button"
                        className={clsx('sa-tab', mode === 'existing' && 'active')}
                        onClick={() => {
                          setMode('existing');
                          setError(null);
                        }}
                      >
                        Existing AgriTech account
                      </button>
                    </div>
                  ) : (
                    <div className="sa-alert sa-alert-success" style={{ marginBottom: 14 }}>
                      An AgriTech account already exists for this email. Verify your email below to
                      continue to login and activate your assigned role without creating a duplicate
                      account.
                    </div>
                  )}

                  {signedInUser && mode === 'existing' ? (
                    <p className="sa-help" style={{ marginBottom: 12 }}>
                      Currently signed in as <strong>{signedInUser.name}</strong> (
                      {signedInUser.mobile}). You can confirm or switch accounts on the next screen.
                    </p>
                  ) : null}

                  <div className="sa-field">
                    <label htmlFor="invite-email-verify">Confirm invited work email</label>
                    <input
                      id="invite-email-verify"
                      type="email"
                      className="sa-input"
                      placeholder={invitation.email}
                      value={confirmEmail}
                      onChange={(e) => setConfirmEmail(e.target.value)}
                      disabled={busy}
                    />
                    <span className="sa-help">
                      {invitation.emailVerificationRequired
                        ? 'Enter the exact work email address that received this link to complete Firebase Email Link verification.'
                        : 'Must match the exact work email address bound to this invitation.'}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="sa-btn sa-btn-primary"
                    style={{ width: '100%', height: 42, marginTop: 14 }}
                    disabled={busy}
                    onClick={() => void handleVerifyAndContinue()}
                  >
                    <span>
                      {busy
                        ? 'Verifying invitation…'
                        : mode === 'existing' || invitation.existingAccount
                          ? 'Verify email & continue to login'
                          : 'Verify email & continue to signup'}
                    </span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <p className="auth-footnote">AgriTech · Invitation-Based Administrator Onboarding</p>
      </section>
    </main>
  );
}
