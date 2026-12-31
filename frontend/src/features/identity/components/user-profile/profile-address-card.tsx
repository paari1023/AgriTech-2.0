'use client';

import { MapPin } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import type { UserProfileDisplayData } from '../../profile-schema';

export type ProfileAddressCardProps = {
  profile: UserProfileDisplayData;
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

export function ProfileAddressCard({ profile }: ProfileAddressCardProps) {
  const hasAddress = Boolean(profile.addressLine || profile.district || profile.city);

  return (
    <Card className="rounded-[20px] border border-[#e4e8e0] bg-white shadow-[0_4px_18px_rgb(9_59_24_/_4%)]">
      <CardHeader className="border-b border-[#edf0ea] px-6 py-5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4e9] text-[#124921]"
          >
            <MapPin size={18} />
          </span>
          <div>
            <CardTitle className="font-[var(--font-editorial),Fraunces,Georgia,serif] text-lg font-semibold text-[#093B18]">
              Address Information
            </CardTitle>
            <CardDescription className="text-xs text-[#556358]">
              Location details for pickups, deliveries, and regional services.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="px-6 py-5">
        {hasAddress ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {profile.addressLine ? (
              <div className="sm:col-span-2">
                <DetailItem label="Address" value={profile.addressLine} />
              </div>
            ) : null}
            {profile.district ? <DetailItem label="District" value={profile.district} /> : null}
            {profile.city ? <DetailItem label="City / Nearest Town" value={profile.city} /> : null}
          </div>
        ) : (
          <p className="m-0 rounded-xl border border-dashed border-[#d8dfd4] bg-[#fafbf8] px-4 py-5 text-sm text-[#556358]">
            No address added yet. Click{' '}
            <strong className="font-semibold text-[#093B18]">Edit Profile</strong> to add your
            location.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
