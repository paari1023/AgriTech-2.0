'use client';

import { CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Alert } from '@/components/ui';
import { useDashboardSession } from '@/lib/dashboard-session';
import { cn } from '@/lib/utils';
import type { RoleCode, UserProfile } from '@/types/auth';
import type { DriverProfile } from '@/types/driver';
import {
  isActiveDriverProfile,
  loadStoredProfileDetails,
  mergeUserProfile,
  saveStoredProfileDetails,
  type DriverProfileEditValues,
  type StoredUserProfileData,
  type UserProfileExtendedData,
  type UserProfileFormValues,
} from '../../profile-schema';
import { ProfileDriverCard } from './profile-driver-card';
import { ProfileEditModal } from './profile-edit-modal';
import { ProfileInfoCard } from './profile-info-card';
import { ProfileOverviewCard } from './profile-overview-card';

export type UserProfileViewProps = {
  /** Optional explicit user object; falls back to active DashboardSessionProvider context. */
  user?: UserProfile;
  /** Optional active role label key; falls back to active DashboardSessionProvider context. */
  activeRole?: RoleCode | string;
  /** Optional server-provided extended profile fields (address, district, city, NIC, avatar). */
  initialDetails?: UserProfileExtendedData;
  /** Optional driver profile loaded from the logistics API (shown only when user has driver role). */
  driverProfile?: DriverProfile | null;
  /** Loading state for the Driver Information section. */
  driverProfileLoading?: boolean;
  /** Error state for the Driver Information section. */
  driverProfileError?: string;
  /** Optional persistence handler for common profile updates. */
  onSave?: (values: UserProfileFormValues) => Promise<void> | void;
  /** Optional persistence handler for driver-specific updates. */
  onSaveDriver?: (values: DriverProfileEditValues) => Promise<void> | void;
  /** Optional upload handler for driver license verification documents. */
  onUploadDocument?: (documentType: 'licence_front' | 'licence_back', file: File) => Promise<void>;
  /** Optional signed-URL lookup handler for driver verification documents. */
  onViewDocument?: (docId: string) => Promise<string>;
  /** Optional delete handler for driver verification documents. */
  onDeleteDocument?: (docId: string) => Promise<void>;
  /** Optional upload/remove handler for profile pictures. */
  onAvatarChange?: (dataUrl: string | null, file: File | null) => Promise<string | void> | void;
  /** Set true to hide all editing controls. */
  readOnly?: boolean;
  /** Additional classes for the root container. */
  className?: string;
};

export function UserProfileView({
  user: userProp,
  activeRole: activeRoleProp,
  initialDetails,
  driverProfile,
  driverProfileLoading = false,
  driverProfileError = '',
  onSave,
  onSaveDriver,
  onUploadDocument,
  onViewDocument,
  onDeleteDocument,
  onAvatarChange,
  readOnly = false,
  className,
}: UserProfileViewProps) {
  const session = useDashboardSession();
  const user = userProp ?? session?.user ?? null;
  const activeRole = activeRoleProp ?? session?.activeRole;
  const isLocalMode = !onSave;
  const isDriver = isActiveDriverProfile(user, activeRole);

  const [storageRevision, setStorageRevision] = useState(0);
  const [avatarOverride, setAvatarOverride] = useState<string | null | undefined>(undefined);
  const [savedOverrides, setSavedOverrides] = useState<Partial<UserProfileFormValues> | null>(null);
  const [driverOverride, setDriverOverride] = useState<Partial<DriverProfile> | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const storedDetails = useMemo<StoredUserProfileData | null>(() => {
    if (!user || !isLocalMode) return null;
    void storageRevision;
    return loadStoredProfileDetails(user.id);
  }, [user, isLocalMode, storageRevision]);

  const displayProfile = useMemo(() => {
    if (!user) return null;
    const merged = mergeUserProfile(user, initialDetails, isLocalMode ? storedDetails : null);
    if (savedOverrides) {
      if (savedOverrides.name !== undefined) merged.name = savedOverrides.name;
      if (savedOverrides.email !== undefined) merged.email = savedOverrides.email;
      if (savedOverrides.nicNo !== undefined) merged.nicNo = savedOverrides.nicNo;
      if (savedOverrides.dateOfBirth !== undefined) merged.dateOfBirth = savedOverrides.dateOfBirth;
      if (savedOverrides.addressLine !== undefined) merged.addressLine = savedOverrides.addressLine;
      if (savedOverrides.district !== undefined) merged.district = savedOverrides.district;
      if (savedOverrides.city !== undefined) merged.city = savedOverrides.city;
    }
    if (avatarOverride !== undefined) {
      merged.avatarUrl = avatarOverride;
    }
    return merged;
  }, [user, initialDetails, isLocalMode, storedDetails, savedOverrides, avatarOverride]);

  const effectiveDriverProfile = useMemo<DriverProfile | null>(() => {
    if (!isDriver) return null;
    if (!driverProfile && !driverOverride) return null;
    return {
      ...(driverProfile ?? {
        userId: user?.id ?? '',
        name: displayProfile?.name ?? '',
        mobile: displayProfile?.mobile ?? '',
        email: displayProfile?.email ?? '',
        district: displayProfile?.district ?? '',
        city: displayProfile?.city ?? '',
        licenceNo: '',
        issuingAuthority: '',
        vehicleClass: '',
        licenceExpiry: null,
        verificationStatus: 'pending',
        isAvailable: false,
        locationSharingEnabled: false,
        documents: [],
      }),
      ...driverOverride,
    };
  }, [isDriver, driverProfile, driverOverride, user?.id, displayProfile]);

  if (!user || !displayProfile) {
    return (
      <Alert variant="warning">
        <strong className="font-semibold">Profile unavailable:</strong> Sign in to view and manage
        your AgriTech profile information.
      </Alert>
    );
  }

  async function handleModalSubmit(
    values: UserProfileFormValues,
    driverValues?: DriverProfileEditValues,
  ) {
    if (!user || !displayProfile) return;
    setStatusMessage(null);

    if (onSave) {
      await onSave(values);
      setSavedOverrides({
        name: values.name,
        email: values.email,
        nicNo: values.nicNo,
        dateOfBirth: values.dateOfBirth,
        addressLine: values.addressLine,
        district: values.district,
        city: values.city,
      });
    } else {
      const nextStored: StoredUserProfileData = {
        name: values.name,
        email: values.email,
        nicNo: values.nicNo,
        dateOfBirth: values.dateOfBirth,
        addressLine: values.addressLine,
        district: values.district,
        city: values.city,
        avatarUrl: displayProfile.avatarUrl ?? null,
      };
      saveStoredProfileDetails(user.id, nextStored);
      setStorageRevision((rev) => rev + 1);
    }

    if (isDriver && driverValues) {
      if (onSaveDriver) {
        await onSaveDriver(driverValues);
      }
      setDriverOverride({
        licenceNo: driverValues.licenceNo,
        vehicleClass: driverValues.vehicleClass,
        issuingAuthority: driverValues.issuingAuthority,
        licenceExpiry: driverValues.licenceExpiry,
        isAvailable: driverValues.isAvailable,
      });
    }

    setStatusMessage({
      tone: 'success',
      text: onSave
        ? 'Your profile changes have been saved.'
        : 'Your profile changes were saved in this browser.',
    });
  }

  async function handleAvatarChange(dataUrl: string | null, file: File | null) {
    if (!user || !displayProfile) return;
    setStatusMessage(null);

    if (onAvatarChange) {
      const returnedUrl = await onAvatarChange(dataUrl, file);
      setAvatarOverride(typeof returnedUrl === 'string' ? returnedUrl : dataUrl);
    } else {
      const nextStored: StoredUserProfileData = {
        ...storedDetails,
        name: displayProfile.name,
        email: displayProfile.email ?? '',
        nicNo: displayProfile.nicNo ?? '',
        dateOfBirth: displayProfile.dateOfBirth ?? '',
        addressLine: displayProfile.addressLine ?? '',
        district: displayProfile.district ?? '',
        city: displayProfile.city ?? '',
        avatarUrl: dataUrl,
      };
      saveStoredProfileDetails(user.id, nextStored);
      setStorageRevision((rev) => rev + 1);
      setAvatarOverride(dataUrl);
    }

    setStatusMessage({
      tone: 'success',
      text: dataUrl ? 'Profile picture updated.' : 'Profile picture removed.',
    });
  }

  return (
    <div className={cn('mx-auto flex w-full max-w-5xl flex-col gap-5', className)}>
      {statusMessage ? (
        <Alert
          variant={statusMessage.tone === 'success' ? 'success' : 'error'}
          className="flex items-center gap-2 rounded-2xl"
        >
          {statusMessage.tone === 'success' ? (
            <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />
          ) : null}
          <span>{statusMessage.text}</span>
        </Alert>
      ) : null}

      <ProfileOverviewCard
        profile={displayProfile}
        activeRole={activeRole}
        readOnly={readOnly}
        onEditClick={() => {
          setStatusMessage(null);
          setEditModalOpen(true);
        }}
        onAvatarChange={handleAvatarChange}
        onAvatarError={(text) => setStatusMessage({ tone: 'error', text })}
      />

      <ProfileInfoCard profile={displayProfile} activeRole={activeRole} />

      {isDriver ? (
        <ProfileDriverCard
          driverProfile={effectiveDriverProfile}
          loading={driverProfileLoading}
          error={driverProfileError}
          onUploadDocument={onUploadDocument}
          onViewDocument={onViewDocument}
          onDeleteDocument={onDeleteDocument}
        />
      ) : null}

      {!readOnly ? (
        <ProfileEditModal
          open={editModalOpen}
          onOpenChange={setEditModalOpen}
          profile={displayProfile}
          activeRole={activeRole}
          isDriver={isDriver}
          driverProfile={effectiveDriverProfile}
          isLocalMode={isLocalMode}
          onSubmitProfile={handleModalSubmit}
        />
      ) : null}
    </div>
  );
}
