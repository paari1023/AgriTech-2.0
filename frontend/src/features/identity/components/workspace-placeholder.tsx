'use client';

import { useRef } from 'react';
import {
  useDriverProfile,
  useSetDriverAvailability,
  useUpdateDriverProfile,
} from '@/features/logistics/api/hooks';
import { driverApi } from '@/features/logistics/services/driver-api';
import { ApiError } from '@/lib/api';
import { useDashboardSession } from '@/lib/dashboard-session';
import { getErrorMessage } from '@/lib/format';
import { useUpdateCurrentProfile } from '../api/hooks';
import {
  isActiveDriverProfile,
  loadStoredProfileDetails,
  saveStoredProfileDetails,
  type DriverProfileEditValues,
  type UserProfileFormValues,
} from '../profile-schema';
import { UserProfileView } from './user-profile';

export type IdentityWorkspacePlaceholderProps = {
  onUpdated?: () => void;
};

export function IdentityWorkspacePlaceholder({
  onUpdated,
}: IdentityWorkspacePlaceholderProps = {}) {
  const session = useDashboardSession();
  const user = session?.user;
  const isDriver = isActiveDriverProfile(user, session?.activeRole);

  const updateProfile = useUpdateCurrentProfile();
  const driverProfileQuery = useDriverProfile({ enabled: isDriver });
  const updateDriverProfile = useUpdateDriverProfile();
  const setDriverAvailability = useSetDriverAvailability();

  const stored = user ? loadStoredProfileDetails(user.id) : null;
  const driverProfile = driverProfileQuery.data?.profile ?? null;
  const latestCommonRef = useRef<{ name: string; email: string } | null>(null);

  async function handleSave(values: UserProfileFormValues) {
    latestCommonRef.current = { name: values.name, email: values.email };
    try {
      await updateProfile.mutateAsync({
        name: values.name,
        email: values.email,
        nicNo: values.nicNo,
        dateOfBirth: values.dateOfBirth,
        addressLine: values.addressLine,
        district: values.district,
        city: values.city,
      });
    } catch (problem) {
      if (
        problem instanceof ApiError &&
        problem.status === 400 &&
        /request body is invalid/i.test(problem.message)
      ) {
        // Older Go backend binary still running with DisallowUnknownFields();
        // fall back to saving the core name and email fields.
        await updateProfile.mutateAsync({
          name: values.name,
          email: values.email,
        });
      } else {
        throw problem;
      }
    }
    if (user) {
      const existing = loadStoredProfileDetails(user.id);
      saveStoredProfileDetails(user.id, {
        ...existing,
        nicNo: values.nicNo,
        dateOfBirth: values.dateOfBirth,
        addressLine: values.addressLine,
        district: values.district,
        city: values.city,
      });
    }
    if (!isDriver) {
      onUpdated?.();
    }
  }

  async function handleSaveDriver(values: DriverProfileEditValues) {
    if (!isDriver) return;
    await updateDriverProfile.mutateAsync({
      name: latestCommonRef.current?.name ?? session?.user.name ?? driverProfile?.name ?? '',
      email: latestCommonRef.current?.email ?? session?.user.email ?? driverProfile?.email ?? '',
      licenceNo: values.licenceNo,
      vehicleClass: values.vehicleClass,
      issuingAuthority: values.issuingAuthority,
      licenceExpiry: values.licenceExpiry,
    });
    if (driverProfile && values.isAvailable !== driverProfile.isAvailable) {
      await setDriverAvailability.mutateAsync(values.isAvailable);
    }
    await driverProfileQuery.refetch();
    onUpdated?.();
  }

  async function handleUploadDocument(documentType: 'licence_front' | 'licence_back', file: File) {
    await driverApi.uploadDocument(documentType, file);
    await driverProfileQuery.refetch();
    onUpdated?.();
  }

  async function handleViewDocument(docId: string) {
    const res = await driverApi.getDocumentSignedUrl(docId);
    return res.url;
  }

  async function handleDeleteDocument(docId: string) {
    await driverApi.deleteDocument(docId);
    await driverProfileQuery.refetch();
    onUpdated?.();
  }

  return (
    <UserProfileView
      initialDetails={
        stored
          ? {
              nicNo: stored.nicNo,
              dateOfBirth: stored.dateOfBirth,
              addressLine: stored.addressLine,
              district: stored.district,
              city: stored.city,
              avatarUrl: stored.avatarUrl,
            }
          : undefined
      }
      driverProfile={isDriver ? driverProfile : null}
      driverProfileLoading={isDriver && driverProfileQuery.isPending}
      driverProfileError={
        isDriver && driverProfileQuery.error
          ? getErrorMessage(driverProfileQuery.error, 'Could not load driver information.')
          : ''
      }
      onSave={handleSave}
      onSaveDriver={isDriver ? handleSaveDriver : undefined}
      onUploadDocument={isDriver ? handleUploadDocument : undefined}
      onViewDocument={isDriver ? handleViewDocument : undefined}
      onDeleteDocument={isDriver ? handleDeleteDocument : undefined}
      onAvatarChange={(dataUrl) => {
        if (!user) return;
        const existing = loadStoredProfileDetails(user.id);
        saveStoredProfileDetails(user.id, { ...existing, avatarUrl: dataUrl });
      }}
    />
  );
}
