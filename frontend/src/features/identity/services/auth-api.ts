import type {
  AuthConfig,
  AuthSuccess,
  AvailabilityResponse,
  MeResponse,
  PhoneChallenge,
} from '@/types/auth';
import { api } from '@/lib/api';

export const getAuthConfig = (signal?: AbortSignal) =>
  api.get<AuthConfig>('/api/auth/config', { signal });

export const checkRegistrationAvailability = (mobile: string) =>
  api.post<AvailabilityResponse>('/api/auth/registration/availability', { mobile });

export const verifyFirebaseToken = (idToken: string, purpose: 'registration' | 'recovery') =>
  api.post<PhoneChallenge>('/api/auth/firebase-verify', { idToken, purpose });

export const registerAccount = (payload: {
  challenge: string;
  name: string;
  password: string;
  confirmPassword: string;
  roles: string[];
}) => api.post<AuthSuccess>('/api/auth/register', payload);

export const loginAccount = (payload: { mobile: string; password: string }) =>
  api.post<AuthSuccess>('/api/auth/login', payload);

export const completeRecovery = (payload: {
  challenge: string;
  password: string;
  confirmPassword: string;
}) => api.post<{ ok: boolean }>('/api/auth/recover/complete', payload);

export const getCurrentUser = (signal?: AbortSignal) =>
  api.get<MeResponse>('/api/auth/me', { signal });

export const updateCurrentProfile = (payload: {
  name: string;
  email: string;
  nicNo?: string;
  dateOfBirth?: string;
  addressLine?: string;
  district?: string;
  city?: string;
}) => api.put<MeResponse>('/api/v1/identity/profile', payload);

export const logout = () => api.post<{ ok: boolean }>('/api/auth/logout', {});
