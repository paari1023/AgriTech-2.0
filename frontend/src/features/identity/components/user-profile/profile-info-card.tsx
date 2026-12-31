'use client';

import { Mail, Shield, User } from 'lucide-react';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import { roleLabels } from '../../constants';
import {
  formatAccountStatus,
  formatProfileDate,
  resolveActiveRole,
  type UserProfileDisplayData,
} from '../../profile-schema';
import { ProfileAvatar } from './profile-avatar';
import { RoleIcon } from './role-icon';

export type ProfileInfoCardProps = {
  profile: UserProfileDisplayData;
  activeRole?: string;
};

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6b776e]">
        {label}
      </p>
      <p className="m-0 text-sm font-medium text-[#093B18]">{value}</p>
    </div>
  );
}

export function ProfileInfoCard({ profile, activeRole }: ProfileInfoCardProps) {
  const statusInfo = formatAccountStatus(profile.status);
  const memberSince = formatProfileDate(profile.registeredAt);
  const formattedDob = formatProfileDate(profile.dateOfBirth);
  const formattedGender = profile.gender
    ? profile.gender.charAt(0).toUpperCase() + profile.gender.slice(1)
    : '';
  const hasAddress = Boolean(profile.addressLine || profile.district || profile.city);
  const formattedAddress = [profile.addressLine, profile.city, profile.district]
    .filter(Boolean)
    .join(', ');
  const effectiveRole = resolveActiveRole(profile.roles, activeRole);

  return (
    <Card className="rounded-[20px] border border-[#e4e8e0] bg-white shadow-[0_4px_18px_rgb(9_59_24_/_4%)]">
      <CardHeader className="border-b border-[#edf0ea] px-6 py-5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4e9] text-[#124921]"
          >
            <User size={18} />
          </span>
          <div>
            <CardTitle className="font-[var(--font-editorial),Fraunces,Georgia,serif] text-lg font-semibold text-[#093B18]">
              Personal &amp; Account Information
            </CardTitle>
            <CardDescription className="text-xs text-[#556358]">
              Verified personal, contact, and account details shared across your AgriTech
              workspaces.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6 px-6 py-6">
        {/* Personal Information */}
        <section aria-label="Personal Information" className="space-y-4">
          <div className="flex items-center gap-2 border-b border-[#edf0ea] pb-2">
            <User size={14} className="text-[#4c6f26]" aria-hidden="true" />
            <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.06em] text-[#556358]">
              Personal Information
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-1">
              <ProfileAvatar
                name={profile.name}
                avatarUrl={profile.avatarUrl}
                size="sm"
                editable={false}
              />
              <div className="min-w-0 space-y-0.5">
                <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6b776e]">
                  Full Name
                </p>
                <p className="m-0 truncate text-sm font-semibold text-[#093B18]">{profile.name}</p>
              </div>
            </div>

            {profile.nicNo ? <DetailItem label="NIC Number" value={profile.nicNo} /> : null}
            {formattedDob ? <DetailItem label="Date of Birth" value={formattedDob} /> : null}
            {formattedGender ? <DetailItem label="Gender" value={formattedGender} /> : null}
          </div>
        </section>

        {/* Contact Information */}
        <section aria-label="Contact Information" className="space-y-4">
          <div className="flex items-center gap-2 border-b border-[#edf0ea] pb-2">
            <Mail size={14} className="text-[#4c6f26]" aria-hidden="true" />
            <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.06em] text-[#556358]">
              Contact Information
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {profile.mobile ? <DetailItem label="Phone Number" value={profile.mobile} /> : null}
            {profile.email ? <DetailItem label="Email Address" value={profile.email} /> : null}

            <div className="space-y-1 sm:col-span-2">
              <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6b776e]">
                Residential Address
              </p>
              {hasAddress ? (
                <p className="m-0 text-sm font-medium text-[#093B18]">{formattedAddress}</p>
              ) : (
                <p className="m-0 rounded-xl border border-dashed border-[#d8dfd4] bg-[#fafbf8] px-4 py-3 text-xs text-[#556358]">
                  No residential address added yet. Click{' '}
                  <strong className="font-semibold text-[#093B18]">Edit Profile</strong> to add your
                  location.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Account Information */}
        <section aria-label="Account Information" className="space-y-4">
          <div className="flex items-center gap-2 border-b border-[#edf0ea] pb-2">
            <Shield size={14} className="text-[#4c6f26]" aria-hidden="true" />
            <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.06em] text-[#556358]">
              Account Information
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="space-y-1">
              <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6b776e]">
                Account Status
              </p>
              <div>
                <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
              </div>
            </div>

            {memberSince ? <DetailItem label="Account Created Date" value={memberSince} /> : null}

            <section
              aria-label="Assigned Roles"
              className="space-y-3 rounded-2xl border border-[#e4e8e0] bg-[#fafbf8] p-4 sm:col-span-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#556358]">
                  Assigned Roles
                </p>
                {profile.roles.length > 0 ? (
                  <span className="rounded-full border border-[#dde3d9] bg-white px-2 py-0.5 text-[11px] font-medium text-[#556358]">
                    {profile.roles.length} {profile.roles.length === 1 ? 'role' : 'roles'}
                  </span>
                ) : null}
              </div>

              {profile.roles.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {profile.roles.map((role) => {
                    const isActive = role === effectiveRole;
                    const label = roleLabels[role] ?? role.replaceAll('_', ' ');
                    return (
                      <span
                        key={role}
                        data-active={isActive ? 'true' : 'false'}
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
              ) : (
                <span className="text-sm text-[#6b776e]">No roles assigned</span>
              )}
            </section>

            {profile.assignments && profile.assignments.length > 0 ? (
              <div className="space-y-2 border-t border-[#edf0ea] pt-4 sm:col-span-2">
                <p className="m-0 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6b776e]">
                  <Shield size={13} aria-hidden="true" />
                  Administrative Scope
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {profile.assignments.map((assignment) => (
                    <div
                      key={assignment.id}
                      className="rounded-xl border border-[#e4e8e0] bg-[#fafbf8] px-3.5 py-2.5 text-xs text-[#093B18]"
                    >
                      <p className="m-0 font-semibold">
                        {roleLabels[assignment.roleCode] ??
                          assignment.roleCode.replaceAll('_', ' ')}
                      </p>
                      <p className="m-0 mt-0.5 text-[#556358]">
                        {[assignment.sectorName, assignment.unitName, assignment.scopeLevel]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </CardContent>
    </Card>
  );
}
