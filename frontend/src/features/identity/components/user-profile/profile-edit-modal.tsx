'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, IdCard, Save, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Select,
  SubmitButton,
} from '@/components/ui';
import { isLicenceExpired } from '@/features/logistics/constants';
import { SRI_LANKAN_DISTRICTS } from '@/features/market/shared/types';
import { useDashboardSession } from '@/lib/dashboard-session';
import type { DriverProfile } from '@/types/driver';
import { roleLabels } from '../../constants';
import {
  driverProfileFormSchema,
  resolveActiveRole,
  SRI_LANKAN_LICENCE_CLASSES,
  userProfileFormSchema,
  type DriverProfileEditValues,
  type DriverProfileFormValues,
  type UserProfileDisplayData,
  type UserProfileFormValues,
} from '../../profile-schema';
import { RoleIcon } from './role-icon';

export type ProfileEditModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: UserProfileDisplayData;
  activeRole?: string;
  isDriver: boolean;
  driverProfile?: DriverProfile | null;
  isLocalMode?: boolean;
  onSubmitProfile: (
    common: UserProfileFormValues,
    driver?: DriverProfileEditValues,
  ) => Promise<void>;
};

export function ProfileEditModal({
  open,
  onOpenChange,
  profile,
  activeRole,
  isDriver,
  driverProfile,
  isLocalMode = false,
  onSubmitProfile,
}: ProfileEditModalProps) {
  const session = useDashboardSession();
  const currentActiveRole = resolveActiveRole(profile.roles, activeRole ?? session?.activeRole);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const savedExpiry = driverProfile?.licenceExpiry ?? '';

  const form = useForm<DriverProfileFormValues>({
    resolver: zodResolver(
      isDriver ? driverProfileFormSchema : userProfileFormSchema,
    ) as unknown as Resolver<DriverProfileFormValues>,
    defaultValues: {
      name: profile.name ?? '',
      nicNo: profile.nicNo ?? '',
      dateOfBirth: profile.dateOfBirth ?? '',
      email: profile.email ?? '',
      mobile: profile.mobile ?? '',
      addressLine: profile.addressLine ?? '',
      district: profile.district ?? '',
      city: profile.city ?? '',
      licenceNo: driverProfile?.licenceNo ?? '',
      vehicleClass: driverProfile?.vehicleClass ?? '',
      issuingAuthority: driverProfile?.issuingAuthority ?? '',
      licenceExpiry: driverProfile?.licenceExpiry ?? '',
      isAvailable: driverProfile?.isAvailable ?? false,
    },
  });

  const { isDirty, isSubmitting } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset({
      name: profile.name ?? '',
      nicNo: profile.nicNo ?? '',
      dateOfBirth: profile.dateOfBirth ?? '',
      email: profile.email ?? '',
      mobile: profile.mobile ?? '',
      addressLine: profile.addressLine ?? '',
      district: profile.district ?? '',
      city: profile.city ?? '',
      licenceNo: driverProfile?.licenceNo ?? '',
      vehicleClass: driverProfile?.vehicleClass ?? '',
      issuingAuthority: driverProfile?.issuingAuthority ?? '',
      licenceExpiry: driverProfile?.licenceExpiry ?? '',
      isAvailable: driverProfile?.isAvailable ?? false,
    });
    setConfirmDiscard(false);
    setSubmitError('');
    // Reset only when modal opens or underlying saved record changes while opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profile.id, driverProfile?.userId]);

  const currentVehicleClass = form.watch('vehicleClass');
  const hasCustomVehicleClass =
    Boolean(currentVehicleClass) &&
    !SRI_LANKAN_LICENCE_CLASSES.some((option) => option.value === currentVehicleClass);

  function requestClose() {
    if (isSubmitting) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    setSubmitError('');
    onOpenChange(false);
  }

  function forceDiscard() {
    form.reset();
    setConfirmDiscard(false);
    setSubmitError('');
    onOpenChange(false);
  }

  async function handleFormSubmit(values: DriverProfileFormValues) {
    setSubmitError('');

    if (isDriver) {
      const nextExpiry = values.licenceExpiry.trim();
      if (nextExpiry && nextExpiry !== savedExpiry && isLicenceExpired(nextExpiry)) {
        form.setError('licenceExpiry', {
          type: 'manual',
          message: 'License expiry date cannot be in the past.',
        });
        return;
      }
    }

    const common: UserProfileFormValues = {
      name: values.name.trim(),
      nicNo: values.nicNo.trim().toUpperCase(),
      dateOfBirth: values.dateOfBirth.trim(),
      email: values.email.trim(),
      mobile: values.mobile.trim(),
      addressLine: values.addressLine.trim(),
      district: values.district.trim(),
      city: values.city.trim(),
    };

    const driver: DriverProfileEditValues | undefined = isDriver
      ? {
          licenceNo: values.licenceNo.trim(),
          vehicleClass: values.vehicleClass.trim(),
          issuingAuthority: values.issuingAuthority.trim(),
          licenceExpiry: values.licenceExpiry.trim() || null,
          isAvailable: values.isAvailable,
        }
      : undefined;

    try {
      await onSubmitProfile(common, driver);
      setConfirmDiscard(false);
      onOpenChange(false);
    } catch (problem) {
      setSubmitError(
        problem instanceof Error
          ? problem.message
          : 'Could not save your profile changes. Please try again.',
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          requestClose();
        } else {
          onOpenChange(true);
        }
      }}
    >
      <DialogContent
        className="max-h-[88vh] max-w-2xl overflow-y-auto rounded-[22px] border border-[#e4e8e0] bg-[#fbfaf4] p-0 shadow-2xl"
        onEscapeKeyDown={(event) => {
          if (isDirty || isSubmitting) {
            event.preventDefault();
            requestClose();
          }
        }}
        onPointerDownOutside={(event) => {
          if (isDirty || isSubmitting) {
            event.preventDefault();
            requestClose();
          }
        }}
      >
        <div className="border-b border-[#e4e8e0] bg-white px-6 py-5">
          <DialogHeader className="mb-0">
            <DialogTitle className="font-[var(--font-editorial),Fraunces,Georgia,serif] text-2xl font-semibold text-[#093B18]">
              Edit Profile
            </DialogTitle>
            <DialogDescription className="text-sm text-[#556358]">
              Update your account details
              {isDriver ? ' and commercial driver license information' : ''}.
            </DialogDescription>
          </DialogHeader>
        </div>

        <form onSubmit={form.handleSubmit(handleFormSubmit)} noValidate className="space-y-5 p-6">
          {submitError ? (
            <Alert variant="error" className="rounded-xl">
              {submitError}
            </Alert>
          ) : null}

          {confirmDiscard ? (
            <div
              role="alertdialog"
              aria-label="Unsaved changes confirmation"
              className="flex flex-col gap-3 rounded-xl border border-[#e7d6b5] bg-[#fef7e8] p-4 text-sm text-[#5e4214] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  size={17}
                  className="mt-0.5 shrink-0 text-[#9c5b10]"
                  aria-hidden="true"
                />
                <div>
                  <p className="m-0 font-semibold">You have unsaved changes.</p>
                  <p className="m-0 text-xs">Discard your edits and close this window?</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full bg-white"
                  onClick={() => setConfirmDiscard(false)}
                >
                  Keep Editing
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  className="rounded-full"
                  onClick={forceDiscard}
                >
                  Discard Changes
                </Button>
              </div>
            </div>
          ) : null}

          {/* Common Profile Section */}
          <section
            aria-labelledby="edit-common-profile-heading"
            className="rounded-2xl border border-[#e4e8e0] bg-white p-5"
          >
            <div className="mb-4 flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#edf4e9] text-[#124921]"
              >
                <User size={16} />
              </span>
              <div>
                <h3
                  id="edit-common-profile-heading"
                  className="m-0 text-sm font-semibold text-[#093B18]"
                >
                  Common Profile Information
                </h3>
                <p className="m-0 text-xs text-[#556358]">
                  Personal details, contact info, and address.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="Full name"
                htmlFor="edit-profile-name"
                required
                error={form.formState.errors.name?.message}
              >
                <Input
                  id="edit-profile-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  hasError={Boolean(form.formState.errors.name)}
                  {...form.register('name')}
                />
              </FormField>

              <FormField
                label="NIC number"
                htmlFor="edit-profile-nic"
                hint="9 digits + V/X or 12 digits"
                error={form.formState.errors.nicNo?.message}
              >
                <Input
                  id="edit-profile-nic"
                  type="text"
                  placeholder="e.g., 199512345678 or 951234567V"
                  hasError={Boolean(form.formState.errors.nicNo)}
                  {...form.register('nicNo')}
                />
              </FormField>

              <FormField
                label="Date of birth"
                htmlFor="edit-profile-dob"
                error={form.formState.errors.dateOfBirth?.message}
              >
                <Input
                  id="edit-profile-dob"
                  type="date"
                  hasError={Boolean(form.formState.errors.dateOfBirth)}
                  {...form.register('dateOfBirth')}
                />
              </FormField>

              <FormField
                label="Email address"
                htmlFor="edit-profile-email"
                error={form.formState.errors.email?.message}
              >
                <Input
                  id="edit-profile-email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  hasError={Boolean(form.formState.errors.email)}
                  {...form.register('email')}
                />
              </FormField>

              <FormField
                label="Phone number"
                htmlFor="edit-profile-mobile"
                hint="Verified sign-in number"
              >
                <Input
                  id="edit-profile-mobile"
                  type="tel"
                  disabled
                  autoComplete="tel"
                  {...form.register('mobile')}
                />
              </FormField>

              <FormField
                label="Address"
                htmlFor="edit-profile-address"
                error={form.formState.errors.addressLine?.message}
                className="sm:col-span-2"
              >
                <Input
                  id="edit-profile-address"
                  type="text"
                  autoComplete="street-address"
                  placeholder="Street address, building, or landmark"
                  hasError={Boolean(form.formState.errors.addressLine)}
                  {...form.register('addressLine')}
                />
              </FormField>

              <FormField
                label="District"
                htmlFor="edit-profile-district"
                error={form.formState.errors.district?.message}
              >
                <Select
                  id="edit-profile-district"
                  hasError={Boolean(form.formState.errors.district)}
                  {...form.register('district')}
                >
                  <option value="">Select a district</option>
                  {SRI_LANKAN_DISTRICTS.map((district) => (
                    <option key={district} value={district}>
                      {district}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField
                label="City or nearest town"
                htmlFor="edit-profile-city"
                error={form.formState.errors.city?.message}
              >
                <Input
                  id="edit-profile-city"
                  type="text"
                  autoComplete="address-level2"
                  placeholder="e.g., Peradeniya, Matale, Galle"
                  hasError={Boolean(form.formState.errors.city)}
                  {...form.register('city')}
                />
              </FormField>

              <section
                aria-label="Profile Roles"
                className="space-y-2.5 rounded-2xl border border-[#e4e8e0] bg-[#fafbf8] p-4 sm:col-span-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="m-0 text-xs font-semibold text-[#093B18]">Assigned roles</p>
                  {currentActiveRole ? (
                    <span className="text-[11px] font-medium text-[#556358]">
                      Active workspace:{' '}
                      <strong className="font-semibold text-[#124921]">
                        {roleLabels[currentActiveRole] ?? currentActiveRole.replaceAll('_', ' ')}
                      </strong>
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {profile.roles.map((role) => {
                    const isActive = role === currentActiveRole;
                    const label = roleLabels[role] ?? role.replaceAll('_', ' ');
                    return (
                      <span
                        key={role}
                        data-active={isActive ? 'true' : 'false'}
                        aria-current={isActive ? 'true' : undefined}
                        className={
                          isActive
                            ? 'inline-flex items-center gap-2 rounded-full border border-[#bfd8af] bg-[#e9f3e2] px-3.5 py-1.5 text-xs font-semibold text-[#0f421d] shadow-[0_1px_2px_rgb(9_59_24_/_6%)]'
                            : 'inline-flex items-center gap-1.5 rounded-full border border-[#dde3d9] bg-white px-3.5 py-1.5 text-xs font-medium text-[#3f5143]'
                        }
                      >
                        <RoleIcon role={role} size={13} />
                        <span>{label}</span>
                        {isActive ? (
                          <span className="rounded-full bg-[#124921] px-2 py-0.5 text-[10px] font-semibold leading-none text-white">
                            Active
                          </span>
                        ) : null}
                      </span>
                    );
                  })}
                </div>
                <p className="m-0 text-[11px] text-[#6b776e]">
                  Role permissions cannot be changed here. Additional roles require registration or
                  authorized approval.
                </p>
              </section>
            </div>
          </section>

          {/* Driver-Only Section */}
          {isDriver ? (
            <section
              aria-labelledby="edit-driver-info-heading"
              className="rounded-2xl border border-[#d6e2cf] bg-white p-5"
            >
              <div className="mb-4 flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#edf4e9] text-[#124921]"
                >
                  <IdCard size={16} />
                </span>
                <div>
                  <h3
                    id="edit-driver-info-heading"
                    className="m-0 text-sm font-semibold text-[#093B18]"
                  >
                    Driver Information
                  </h3>
                  <p className="m-0 text-xs text-[#556358]">
                    Commercial license details and availability status.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  label="Driving license number"
                  htmlFor="edit-driver-licence-no"
                  error={form.formState.errors.licenceNo?.message}
                >
                  <Input
                    id="edit-driver-licence-no"
                    type="text"
                    placeholder="e.g., B1234567"
                    hasError={Boolean(form.formState.errors.licenceNo)}
                    {...form.register('licenceNo')}
                  />
                </FormField>

                <FormField
                  label="Driving license type / class"
                  htmlFor="edit-driver-vehicle-class"
                  error={form.formState.errors.vehicleClass?.message}
                >
                  <Select
                    id="edit-driver-vehicle-class"
                    hasError={Boolean(form.formState.errors.vehicleClass)}
                    {...form.register('vehicleClass')}
                  >
                    <option value="">Select license class</option>
                    {hasCustomVehicleClass ? (
                      <option value={currentVehicleClass}>{currentVehicleClass}</option>
                    ) : null}
                    {SRI_LANKAN_LICENCE_CLASSES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </FormField>

                <FormField
                  label="Issuing authority"
                  htmlFor="edit-driver-issuing-authority"
                  error={form.formState.errors.issuingAuthority?.message}
                >
                  <Input
                    id="edit-driver-issuing-authority"
                    type="text"
                    placeholder="Department of Motor Traffic, Sri Lanka"
                    hasError={Boolean(form.formState.errors.issuingAuthority)}
                    {...form.register('issuingAuthority')}
                  />
                </FormField>

                <FormField
                  label="License expiry date"
                  htmlFor="edit-driver-licence-expiry"
                  error={form.formState.errors.licenceExpiry?.message}
                >
                  <Input
                    id="edit-driver-licence-expiry"
                    type="date"
                    hasError={Boolean(form.formState.errors.licenceExpiry)}
                    {...form.register('licenceExpiry')}
                  />
                </FormField>

                <FormField
                  label="Driver availability"
                  htmlFor="edit-driver-availability"
                  className="sm:col-span-2"
                >
                  <Select
                    id="edit-driver-availability"
                    value={form.watch('isAvailable') ? 'available' : 'unavailable'}
                    onChange={(event) => {
                      form.setValue('isAvailable', event.target.value === 'available', {
                        shouldDirty: true,
                      });
                    }}
                  >
                    <option value="available">Available (On Duty)</option>
                    <option value="unavailable">Unavailable (Off Duty)</option>
                  </Select>
                </FormField>
              </div>
            </section>
          ) : null}

          <DialogFooter className="flex-col-reverse items-stretch justify-between gap-3 border-t border-[#e4e8e0] pt-4 sm:flex-row sm:items-center">
            <p className="m-0 text-xs text-[#6b776e]">
              {isLocalMode
                ? 'Changes are saved in this browser until backend sync is configured.'
                : 'Changes are saved to your AgriTech account immediately.'}
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="md"
                className="rounded-full px-5"
                onClick={requestClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <SubmitButton
                isSubmitting={isSubmitting}
                submittingText="Saving…"
                className="rounded-full bg-[#124921] px-6 text-white hover:bg-[#0d3a1a]"
                leftIcon={<Save size={15} aria-hidden="true" />}
              >
                Save Changes
              </SubmitButton>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
