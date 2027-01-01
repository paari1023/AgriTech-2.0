'use client';

import { Mail, Pencil, Phone, ShieldCheck } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';
import { roleLabels } from '../../constants';
import {
  formatAccountStatus,
  resolveActiveRole,
  type UserProfileDisplayData,
} from '../../profile-schema';
import { ProfileAvatar } from './profile-avatar';
import { RoleIcon } from './role-icon';

export type ProfileOverviewCardProps = {
  profile: UserProfileDisplayData;
  activeRole?: string;
  readOnly?: boolean;
  onEditClick: () => void;
  onAvatarChange?: (dataUrl: string | null, file: File | null) => void | Promise<void>;
  onAvatarError?: (message: string) => void;
};

export function ProfileOverviewCard({
  profile,
  activeRole,
  readOnly = false,
  onEditClick,
  onAvatarChange,
  onAvatarError,
}: ProfileOverviewCardProps) {
  const statusInfo = formatAccountStatus(profile.status);
  const effectiveRole = resolveActiveRole(profile.roles, activeRole);
  const activeRoleLabel = effectiveRole
    ? (roleLabels[effectiveRole] ?? effectiveRole.replaceAll('_', ' '))
    : '';

  return (
    <Card className="rounded-[20px] border border-[#e4e8e0] bg-white p-6 shadow-[0_4px_18px_rgb(9_59_24_/_4%)] sm:p-7">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
          <ProfileAvatar
            name={profile.name}
            avatarUrl={profile.avatarUrl}
            size="lg"
            editable={!readOnly}
            onChange={onAvatarChange}
            onError={onAvatarError}
          />

          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="m-0 font-[var(--font-editorial),Fraunces,Georgia,serif] text-2xl font-semibold tracking-tight text-[#093B18] sm:text-[28px]">
                {profile.name}
              </h2>
              <Badge variant={statusInfo.variant} className="gap-1">
                <ShieldCheck size={12} aria-hidden="true" />
                {statusInfo.label}
              </Badge>
            </div>

            {effectiveRole ? (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  aria-label={`Active role: ${activeRoleLabel}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#cfe0c2] bg-[#edf5e8] px-3 py-1 text-xs font-semibold text-[#124921]"
                >
                  <RoleIcon role={effectiveRole} />
                  <span>{activeRoleLabel}</span>
                </span>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#4a5d4e]">
              {profile.mobile ? (
                <span className="inline-flex items-center gap-1.5">
                  <Phone size={14} className="text-[#4c6f26]" aria-hidden="true" />
                  {profile.mobile}
                </span>
              ) : null}
              {profile.email ? (
                <span className="inline-flex items-center gap-1.5">
                  <Mail size={14} className="text-[#4c6f26]" aria-hidden="true" />
                  {profile.email}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {!readOnly ? (
          <div className="lg:shrink-0">
            <Button
              type="button"
              variant="primary"
              size="md"
              className="rounded-full bg-[#124921] px-6 text-white shadow-sm hover:bg-[#0d3a1a]"
              leftIcon={<Pencil size={15} aria-hidden="true" />}
              onClick={onEditClick}
            >
              Edit Profile
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
