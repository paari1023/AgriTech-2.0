'use client';

import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  isSignInWithEmailLink,
  RecaptchaVerifier,
  signInWithEmailLink,
  signInWithPhoneNumber,
  signOut,
  type Auth,
  type ConfirmationResult,
} from 'firebase/auth';
import { firebaseConfig, isFirebaseConfigured } from '@/lib/env';

let auth: Auth | undefined;
let verifier: RecaptchaVerifier | undefined;
let confirmation: ConfirmationResult | undefined;
let lastSend = 0;

export const RESEND_COOLDOWN_SECONDS = 60;

export function normalizeMobile(value: string): string {
  let mobile = String(value).replace(/[\s()-]/g, '');
  if (mobile.startsWith('07')) mobile = `+94${mobile.slice(1)}`;
  if (!/^\+947\d{8}$/.test(mobile)) throw new Error('Enter a valid Sri Lankan mobile number.');
  return mobile;
}

export function secondsUntilResend(): number {
  return Math.max(0, Math.ceil((lastSend + RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000));
}

function getPhoneAuth(): Auth {
  if (!isFirebaseConfigured) {
    throw new Error(
      'Phone verification is not configured in this browser build. Set the public NEXT_PUBLIC_FIREBASE_* variables.',
    );
  }
  if (!auth) {
    const app = getApps()[0] ?? initializeApp(firebaseConfig);
    try {
      auth = initializeAuth(app, { persistence: inMemoryPersistence });
    } catch {
      // Fast Refresh / HMR resets module variables while Firebase's default app
      // keeps its initialized Auth instance. Fall back cleanly instead of failing.
      auth = getAuth(app);
    }
  }
  return auth;
}

export async function sendCode(value: string): Promise<string> {
  if (typeof window === 'undefined') throw new Error('Phone verification is browser-only.');
  const mobile = normalizeMobile(value);
  if (Date.now() - lastSend < RESEND_COOLDOWN_SECONDS * 1000) {
    throw new Error('Please wait one minute before requesting another code.');
  }

  const instance = getPhoneAuth();
  confirmation = undefined;
  if (verifier) verifier.clear();

  const container = document.getElementById('recaptcha-container');
  if (!container) throw new Error('Verification could not start. Refresh the page and try again.');

  verifier = new RecaptchaVerifier(instance, container, {
    size: window.matchMedia('(max-width: 400px)').matches ? 'compact' : 'normal',
  });

  try {
    await verifier.render();
    confirmation = await signInWithPhoneNumber(instance, mobile, verifier);
    lastSend = Date.now();
    return mobile;
  } catch (error) {
    verifier.clear();
    verifier = undefined;
    throw error;
  }
}

export async function confirmCode(code: string): Promise<string> {
  if (!confirmation) throw new Error('Request a new code to continue.');
  const result = await confirmation.confirm(code);
  return result.user.getIdToken();
}

export async function clearPhoneSession(): Promise<void> {
  confirmation = undefined;
  if (verifier) {
    verifier.clear();
    verifier = undefined;
  }
  if (auth) await signOut(auth);
}

/**
 * Checks whether the given URL contains a Firebase Email Link sign-in action.
 * Never logs or mutates the URL.
 */
export function isInvitationEmailLink(href?: string): boolean {
  if (typeof window === 'undefined' || !isFirebaseConfigured) return false;
  const candidate = href ?? window.location.href;
  try {
    return isSignInWithEmailLink(getPhoneAuth(), candidate);
  } catch {
    return false;
  }
}

/**
 * Completes a Firebase Email Link sign-in strictly to obtain a fresh ID token
 * proving email inbox ownership for Super Admin invitation acceptance, then
 * immediately clears the ephemeral in-memory Firebase session so subsequent
 * Phone OTP verification never collides with an email-only Firebase user.
 */
export async function verifyInvitationEmailLink(email: string, href?: string): Promise<string> {
  if (typeof window === 'undefined') {
    throw new Error('Email link verification is browser-only.');
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Enter the exact work email address that received this invitation.');
  }
  const linkHref = href ?? window.location.href;
  const instance = getPhoneAuth();
  if (!isSignInWithEmailLink(instance, linkHref)) {
    throw new Error(
      'Open the sign-in link directly from your invitation email to verify your address.',
    );
  }
  try {
    const result = await signInWithEmailLink(instance, cleanEmail, linkHref);
    return await result.user.getIdToken();
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (code === 'auth/expired-action-code') {
      throw new Error(
        'This Firebase email sign-in link has expired. Ask your Super Admin to click Resend on your invitation to issue a fresh link.',
      );
    }
    if (code === 'auth/invalid-action-code') {
      throw new Error(
        'This email sign-in link is invalid or has already been used. Ask your Super Admin to resend your invitation.',
      );
    }
    if (code === 'auth/invalid-email') {
      throw new Error('Enter the exact work email address that received this invitation.');
    }
    throw new Error(
      'Could not verify the invitation email link. Confirm your work email or ask your Super Admin to resend the invitation.',
    );
  } finally {
    await signOut(instance).catch(() => undefined);
  }
}
