'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import { ApiError } from '@/lib/api';
import { getCurrentUser, logout } from '@/features/identity/services/auth-api';
import { superAdminLoginSchema, type SuperAdminLoginValues } from '../schemas';
import { superAdminLogin } from '../services/super-admin-api';

type SuperAdminLoginProps = {
  expired?: boolean;
  denied?: boolean;
  nextPath?: string;
};

export function SuperAdminLogin({
  expired = false,
  denied = false,
  nextPath,
}: SuperAdminLoginProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(
    denied ? 'Super Admin authority is required to access that portal.' : null,
  );
  const [status, setStatus] = useState(
    expired ? 'Your Super Admin session expired. Sign in again to continue.' : '',
  );
  const [busy, setBusy] = useState(false);
  const [existingStaffSession, setExistingStaffSession] = useState(false);

  const form = useForm<SuperAdminLoginValues>({
    resolver: zodResolver(superAdminLoginSchema),
    defaultValues: { identifier: '', password: '' },
  });

  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((res) => {
        if (cancelled) return;
        if (res.user.roles.includes('super_admin')) {
          const dest =
            nextPath && nextPath.startsWith('/super-admin') ? nextPath : '/super-admin/dashboard';
          window.location.replace(dest);
        } else {
          setExistingStaffSession(true);
          setError(
            'You are currently signed in with a standard AgriTech account. Use the normal staff workspace or sign out before accessing Super Admin.',
          );
        }
      })
      .catch(() => {
        // Expected when unauthenticated.
      });
    return () => {
      cancelled = true;
    };
  }, [nextPath]);

  async function onSubmit(values: SuperAdminLoginValues) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus('');
    try {
      const result = await superAdminLogin(values);
      if (!result.user.roles.includes('super_admin')) {
        setError('This account does not hold Super Admin authority.');
        return;
      }
      const dest =
        nextPath && nextPath.startsWith('/super-admin') && nextPath !== '/super-admin/login'
          ? nextPath
          : result.redirect || '/super-admin/dashboard';
      window.location.assign(dest);
    } catch (problem) {
      setError(
        problem instanceof ApiError
          ? problem.message
          : 'Unable to authenticate Super Admin credentials.',
      );
    } finally {
      setBusy(false);
    }
  }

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
            <ShieldCheck size={13} aria-hidden="true" />
            Platform Governance
          </span>
          <h1>Super Admin Control Centre</h1>
          <p>
            Central administrative authority for AgriTech sectors, institutional units, role
            governance, administrator invitations, and security accountability.
          </p>
          <div className="sa-login-notice">
            <strong>Restricted entry point.</strong> Super Admin accounts are provisioned through
            controlled institutional onboarding only. Ordinary staff and department administrators
            must sign in through the standard AgriTech login.
          </div>
        </div>
        <span className="auth-story-footer">AGRITECH · INSTITUTIONAL GOVERNANCE PORTAL</span>
      </aside>

      <section className="sa-login-main" aria-labelledby="sa-login-title">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <Link className="back-home" href="/">
            ← Back to AgriTech
          </Link>
          <Link className="back-home" href="/login">
            Standard staff login →
          </Link>
        </div>

        <div className="sa-login-card">
          <p className="eyebrow" style={{ marginBottom: 8, fontSize: 11 }}>
            SUPER ADMIN AUTHENTICATION
          </p>
          <h2 id="sa-login-title">Sign in to Super Admin</h2>
          <p className="sa-help" style={{ marginTop: 6 }}>
            Enter your provisioned work email or registered mobile number and passphrase.
          </p>

          {status ? (
            <div className="sa-alert sa-alert-warn" role="status" style={{ marginTop: 16 }}>
              {status}
            </div>
          ) : null}
          {error ? (
            <div className="sa-alert sa-alert-error" role="alert" style={{ marginTop: 16 }}>
              <div>{error}</div>
              {existingStaffSession ? (
                <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Link href="/dashboard" className="sa-btn sa-btn-sm">
                    Go to Staff Dashboard
                  </Link>
                  <button
                    type="button"
                    className="sa-btn sa-btn-sm"
                    onClick={() => {
                      void logout().finally(() => {
                        setExistingStaffSession(false);
                        setError(null);
                        setStatus(
                          'Signed out of the previous account. You can now sign in as Super Admin.',
                        );
                      });
                    }}
                  >
                    Sign out current session
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
            <div className="sa-field">
              <label htmlFor="sa-identifier">Work email or mobile number</label>
              <input
                id="sa-identifier"
                type="text"
                autoComplete="username"
                placeholder="superadmin@agritech.lk or 077 123 4567"
                className="sa-input"
                disabled={busy}
                {...form.register('identifier')}
              />
              {form.formState.errors.identifier ? (
                <span className="sa-help" style={{ color: '#9c3822' }}>
                  {form.formState.errors.identifier.message}
                </span>
              ) : null}
            </div>

            <div className="sa-field">
              <label htmlFor="sa-password">Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="sa-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="sa-input"
                  style={{ width: '100%', paddingRight: 42 }}
                  disabled={busy}
                  {...form.register('password')}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 0,
                    background: 'transparent',
                    color: '#093b18',
                    padding: 4,
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {form.formState.errors.password ? (
                <span className="sa-help" style={{ color: '#9c3822' }}>
                  {form.formState.errors.password.message}
                </span>
              ) : null}
            </div>

            <button
              type="submit"
              className="sa-btn sa-btn-primary"
              disabled={busy}
              style={{ width: '100%', height: 44, marginTop: 22 }}
            >
              <Lock size={15} aria-hidden="true" />
              {busy ? 'Verifying authority…' : 'Sign in to Super Admin Portal'}
            </button>
          </form>

          <p
            className="sa-help"
            style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(9,59,24,0.1)' }}
          >
            Public Super Admin registration is disabled. All sign-ins are verified by the Go
            security boundary and recorded in the immutable governance audit log.
          </p>
        </div>

        <p className="auth-footnote">AgriTech Platform Authority · Protected Session Boundary</p>
      </section>
    </main>
  );
}
