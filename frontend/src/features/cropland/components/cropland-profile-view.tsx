'use client';

import Link from 'next/link';
import { ArrowUpRight, BadgeCheck, Phone, ShieldCheck, UserCheck } from 'lucide-react';
import { roleLabels } from '@/features/identity/constants';
import { scopedModulesForRole } from '@/features/dashboard/constants';
import { moduleLabels } from '@/features/dashboard/types';
import type { RoleCode, UserProfile } from '@/types/auth';

export function CroplandProfileView({
  user,
  activeRole,
  roles,
  onSwitchRole,
}: {
  user: UserProfile;
  activeRole: 'farmer' | 'landowner';
  roles: RoleCode[];
  onSwitchRole: (role: RoleCode) => void;
}) {
  const roleModules = scopedModulesForRole(activeRole, user.assignments);

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>Profile &amp; Verification</h1>
          <p className="cl-page-subtitle">
            Review your verified AgriTech account identity, assigned roles, and connected workspace
            modules.
          </p>
        </div>
        <span className="cl-badge cl-badge-green">
          <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Verified {roleLabels[activeRole]}
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="cl-card grid gap-4 lg:col-span-7">
          <div className="flex items-center gap-3.5">
            <span className="cropland-avatar h-14 w-14 text-lg" aria-hidden="true">
              {user.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((p) => p.charAt(0).toUpperCase())
                .join('')}
            </span>
            <div>
              <h2 className="text-xl">{user.name}</h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-[#5d6658]">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                {user.mobile}
              </p>
            </div>
          </div>

          <dl className="grid gap-3 border-t border-[#0f4021]/10 pt-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-[#5d6658]">
                Account Status
              </dt>
              <dd className="mt-1">
                <span className="cl-badge cl-badge-green">{user.status || 'Active'}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-[#5d6658]">
                Active Workspace Role
              </dt>
              <dd className="mt-1 text-sm font-semibold text-[#17231a]">
                {roleLabels[activeRole]}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-[#5d6658]">
                Assigned Platform Roles
              </dt>
              <dd className="mt-2 flex flex-wrap gap-2">
                {roles.map((role) => {
                  const isCurrent = role === activeRole;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => onSwitchRole(role)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        isCurrent
                          ? 'border-[#0f4021] bg-[#0f4021] text-white'
                          : 'border-[#0f4021]/20 bg-[#fffdf8] text-[#0f4021] hover:bg-[#edf5e7]'
                      }`}
                    >
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {roleLabels[role]}
                    </button>
                  );
                })}
              </dd>
            </div>
          </dl>
        </section>

        <section className="cl-card grid content-start gap-4 lg:col-span-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#1f5c2d]" aria-hidden="true" />
            <h2 className="text-lg">Connected Modules</h2>
          </div>
          <p className="text-sm text-[#5d6658]">
            Jump directly to other modules authorized for your {roleLabels[activeRole]} role.
          </p>
          <div className="grid gap-2">
            {roleModules.map((mod) => (
              <Link
                key={mod}
                href={`/dashboard/${mod}`}
                className="flex items-center justify-between rounded-xl border border-[#0f4021]/10 bg-[#faf8f2] px-3.5 py-2.5 text-sm font-semibold text-[#0f4021] transition hover:bg-[#edf5e7]"
              >
                <span>{moduleLabels[mod]}</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
