import { z } from 'zod';
import { SRI_LANKAN_DISTRICTS } from '@/features/market/shared/types';
import type { UserProfile } from '@/types/auth';

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
export const ACCEPTED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const SRI_LANKAN_NIC_REGEX = /^(?:\d{9}[VXvx]|\d{12})$/;

export const SRI_LANKAN_LICENCE_CLASSES = [
  { value: 'A1', label: 'A1 — Light Motorcycles' },
  { value: 'A', label: 'A — Motorcycles' },
  { value: 'B1', label: 'B1 — Motor Tricycles' },
  { value: 'B', label: 'B — Dual Purpose / Cars' },
  { value: 'C1', label: 'C1 — Light Lorries' },
  { value: 'C', label: 'C — Heavy Lorries' },
  { value: 'CE', label: 'CE — Heavy Articulated Vehicles' },
  { value: 'D1', label: 'D1 — Light Motor Coaches' },
  { value: 'D', label: 'D — Motor Coaches' },
  { value: 'G1', label: 'G1 — Hand Tractors' },
  { value: 'G', label: 'G — Land Vehicles' },
  { value: 'J', label: 'J — Special Purpose Vehicles' },
] as const;

export const userProfileFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Enter your full name (at least 2 characters).')
    .max(100, 'Full name must be 100 characters or fewer.'),
  nicNo: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || SRI_LANKAN_NIC_REGEX.test(value),
      'Enter a valid Sri Lankan NIC number (9 digits + V/X or 12 digits).',
    ),
  dateOfBirth: z
    .string()
    .trim()
    .refine((value) => {
      if (value === '') return true;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const today = new Date().toISOString().slice(0, 10);
      return value <= today;
    }, 'Enter a valid date of birth (not in the future).'),
  email: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || z.string().email().safeParse(value).success,
      'Enter a valid email address.',
    ),
  mobile: z.string().trim(),
  addressLine: z.string().trim().max(240, 'Address must be 240 characters or fewer.'),
  district: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (SRI_LANKAN_DISTRICTS as readonly string[]).includes(value),
      'Select a valid district.',
    ),
  city: z.string().trim().max(100, 'City or nearest town must be 100 characters or fewer.'),
});

export const driverProfileFormSchema = userProfileFormSchema.extend({
  licenceNo: z.string().trim().max(64, 'License number must be 64 characters or fewer.'),
  vehicleClass: z
    .string()
    .trim()
    .max(120, 'Driving license class must be 120 characters or fewer.'),
  issuingAuthority: z
    .string()
    .trim()
    .max(160, 'Issuing authority must be 160 characters or fewer.'),
  licenceExpiry: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value),
      'Enter a valid license expiry date.',
    ),
  isAvailable: z.boolean(),
});

export type UserProfileFormValues = z.infer<typeof userProfileFormSchema>;
export type DriverProfileFormValues = z.infer<typeof driverProfileFormSchema>;

export type DriverProfileEditValues = {
  licenceNo: string;
  vehicleClass: string;
  issuingAuthority: string;
  licenceExpiry: string | null;
  isAvailable: boolean;
};

export type UserProfileExtendedData = {
  nicNo?: string;
  dateOfBirth?: string;
  gender?: string;
  addressLine?: string;
  district?: string;
  city?: string;
  avatarUrl?: string | null;
};

export type StoredUserProfileData = {
  name?: string;
  email?: string;
  nicNo?: string;
  dateOfBirth?: string;
  addressLine?: string;
  district?: string;
  city?: string;
  avatarUrl?: string | null;
  updatedAt?: string;
};

export type UserProfileDisplayData = UserProfile &
  UserProfileExtendedData & {
    updatedAt?: string;
  };

export function resolveActiveRole(roles: readonly string[], activeRole?: string | null): string {
  const candidate = activeRole?.trim() ?? '';
  if (candidate && roles.includes(candidate)) {
    return candidate;
  }
  return roles.length === 1 ? (roles[0] ?? '') : '';
}

export function isActiveDriverProfile(
  user?: UserProfile | null,
  activeRole?: string | null,
): boolean {
  if (!user || !user.roles.includes('driver')) return false;
  return resolveActiveRole(user.roles, activeRole) === 'driver';
}

export function getUserInitials(name?: string | null): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  if (parts.length === 0) return 'U';
  return parts.map((part) => part.charAt(0).toUpperCase()).join('');
}

export function formatAccountStatus(status?: string | null): {
  label: string;
  variant: 'success' | 'warning' | 'danger' | 'neutral';
} {
  const normalized = (status ?? '').trim().toLowerCase();
  switch (normalized) {
    case 'active':
      return { label: 'Active', variant: 'success' };
    case 'pending':
      return { label: 'Pending', variant: 'warning' };
    case 'suspended':
    case 'deactivated':
    case 'revoked':
      return { label: normalized.charAt(0).toUpperCase() + normalized.slice(1), variant: 'danger' };
    default:
      return {
        label: normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : 'Unknown',
        variant: 'neutral',
      };
  }
}

export function formatProfileDate(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const date = new Date(trimmed.length === 10 ? `${trimmed}T00:00:00` : trimmed);
  if (Number.isNaN(date.getTime())) return trimmed;
  return date.toLocaleDateString('en-LK', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function getProfileStorageKey(userId: string): string {
  return `agritech.profile.${userId}`;
}

export function loadStoredProfileDetails(userId: string): StoredUserProfileData | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = window.localStorage.getItem(getProfileStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as StoredUserProfileData;
  } catch {
    return null;
  }
}

export function saveStoredProfileDetails(userId: string, data: StoredUserProfileData): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(
      getProfileStorageKey(userId),
      JSON.stringify({
        ...data,
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    // Ignore storage quota or private-browsing errors cleanly.
  }
}

export function mergeUserProfile(
  user: UserProfile,
  extended?: UserProfileExtendedData | null,
  stored?: StoredUserProfileData | null,
): UserProfileDisplayData {
  return {
    ...user,
    name: stored?.name?.trim() || user.name,
    email: stored?.email !== undefined ? stored.email : user.email,
    nicNo: stored?.nicNo ?? (user.nicNo || extended?.nicNo || ''),
    dateOfBirth: stored?.dateOfBirth ?? (user.dateOfBirth || extended?.dateOfBirth || ''),
    gender: user.gender || extended?.gender || '',
    addressLine: stored?.addressLine ?? (user.addressLine || extended?.addressLine || ''),
    district: stored?.district ?? (user.district || extended?.district || ''),
    city: stored?.city ?? (user.city || extended?.city || ''),
    avatarUrl: stored?.avatarUrl !== undefined ? stored.avatarUrl : (extended?.avatarUrl ?? null),
    updatedAt: stored?.updatedAt,
  };
}

export function validateAvatarFile(file: File): string | null {
  if (!(ACCEPTED_AVATAR_TYPES as readonly string[]).includes(file.type)) {
    return 'Upload a JPG, PNG, or WebP image.';
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return 'Image size must be 2 MB or smaller.';
  }
  return null;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}
