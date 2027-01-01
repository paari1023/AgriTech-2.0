'use client';

import Link from 'next/link';
import { AlertCircle, ArrowRight, CheckCircle2, Clock, IdCard } from 'lucide-react';
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@/components/ui';
import { DocumentUploadCard } from '@/features/logistics/components/document-upload-card';
import { isLicenceExpired, resolveDriverVerificationDisplay } from '@/features/logistics/constants';
import type { DriverProfile } from '@/types/driver';
import { formatProfileDate } from '../../profile-schema';

export type ProfileDriverCardProps = {
  driverProfile?: DriverProfile | null;
  loading?: boolean;
  error?: string;
  onUploadDocument?: (documentType: 'licence_front' | 'licence_back', file: File) => Promise<void>;
  onViewDocument?: (docId: string) => Promise<string>;
  onDeleteDocument?: (docId: string) => Promise<void>;
};

const LICENCE_DOCUMENT_SLOTS = [
  {
    type: 'licence_front' as const,
    label: 'License — Front Side',
    description: 'Photo, name, license number, and categories.',
    fallbackName: 'License front',
  },
  {
    type: 'licence_back' as const,
    label: 'License — Back Side',
    description: 'Issue/expiry dates and endorsements.',
    fallbackName: 'License back',
  },
] as const;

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

export function ProfileDriverCard({
  driverProfile,
  loading = false,
  error = '',
  onUploadDocument,
  onViewDocument,
  onDeleteDocument,
}: ProfileDriverCardProps) {
  const verification = resolveDriverVerificationDisplay(driverProfile ?? null);
  const expired = isLicenceExpired(driverProfile?.licenceExpiry);
  const hasLicenceDetails = Boolean(
    driverProfile?.licenceNo ||
    driverProfile?.vehicleClass ||
    driverProfile?.issuingAuthority ||
    driverProfile?.licenceExpiry,
  );
  const canManageDocuments = Boolean(onUploadDocument && onViewDocument && onDeleteDocument);

  const verificationVariant: 'success' | 'warning' | 'danger' | 'neutral' =
    verification.chipClass === 'verified'
      ? 'success'
      : verification.chipClass === 'rejected'
        ? 'danger'
        : 'warning';

  return (
    <Card
      aria-label="Driver Information"
      className="rounded-[20px] border border-[#e4e8e0] bg-white shadow-[0_4px_18px_rgb(9_59_24_/_4%)]"
    >
      <CardHeader className="border-b border-[#edf0ea] px-6 py-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#edf4e9] text-[#124921]"
            >
              <IdCard size={18} />
            </span>
            <div>
              <CardTitle className="font-[var(--font-editorial),Fraunces,Georgia,serif] text-lg font-semibold text-[#093B18]">
                Driver Information
              </CardTitle>
              <CardDescription className="text-xs text-[#556358]">
                Commercial driving license details and current dispatch availability.
              </CardDescription>
            </div>
          </div>

          {!loading && driverProfile ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={verificationVariant} className="gap-1">
                {verification.state === 'verified' ? (
                  <CheckCircle2 size={12} aria-hidden="true" />
                ) : (
                  <Clock size={12} aria-hidden="true" />
                )}
                {verification.label}
              </Badge>
              <Badge variant={driverProfile.isAvailable ? 'success' : 'neutral'}>
                {driverProfile.isAvailable ? 'On Duty' : 'Off Duty'}
              </Badge>
            </div>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-5 px-6 py-5">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ) : error ? (
          <Alert variant="error" className="flex items-center gap-2 rounded-xl">
            <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </Alert>
        ) : driverProfile ? (
          <>
            {verification.state !== 'verified' ? (
              <div className="flex flex-col gap-3 rounded-xl border border-[#e7d6b5] bg-[#fef7e8] px-4 py-3.5 text-sm text-[#5e4214] sm:flex-row sm:items-center sm:justify-between">
                <p className="m-0">
                  <strong className="font-semibold">License verification:</strong>{' '}
                  {verification.missing && verification.missing.length > 0
                    ? `Missing ${verification.missing.join(', ')}. Complete these details and upload your license photos to get verified.`
                    : 'Your driving license is under review before you can accept delivery jobs.'}
                </p>
                {!canManageDocuments ? (
                  <Link
                    href="/dashboard/logistics?view=profile"
                    className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#124921] hover:underline"
                  >
                    Upload documents
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {driverProfile.licenceNo ? (
                <DetailItem label="Driving License Number" value={driverProfile.licenceNo} />
              ) : null}
              {driverProfile.vehicleClass ? (
                <DetailItem label="License Type / Class" value={driverProfile.vehicleClass} />
              ) : null}
              {driverProfile.issuingAuthority ? (
                <DetailItem label="Issuing Authority" value={driverProfile.issuingAuthority} />
              ) : null}
              {driverProfile.licenceExpiry ? (
                <div className="space-y-1">
                  <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6b776e]">
                    License Expiry Date
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="m-0 text-sm font-medium text-[#093B18]">
                      {formatProfileDate(driverProfile.licenceExpiry)}
                    </p>
                    {expired ? <Badge variant="danger">Expired</Badge> : null}
                  </div>
                </div>
              ) : null}
              <DetailItem
                label="Availability Status"
                value={driverProfile.isAvailable ? 'Available (On Duty)' : 'Unavailable (Off Duty)'}
              />
              <DetailItem
                label="Location Sharing"
                value={driverProfile.locationSharingEnabled ? 'Enabled' : 'Disabled'}
              />
            </div>

            {!hasLicenceDetails ? (
              <p className="m-0 rounded-xl border border-dashed border-[#d8dfd4] bg-[#fafbf8] px-4 py-4 text-sm text-[#556358]">
                No driving license details added yet. Click{' '}
                <strong className="font-semibold text-[#093B18]">Edit Profile</strong> to add your
                license number, class, and expiry date.
              </p>
            ) : null}

            {canManageDocuments ? (
              <div className="border-t border-[#edf0ea] pt-5">
                <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6b776e]">
                  License Verification Documents
                </p>
                <p className="m-0 mt-1 text-xs text-[#556358]">
                  Upload clear photos or PDF scans of both sides of your commercial driver&apos;s
                  license (JPG, PNG, or PDF, max 5 MB each). Files are stored privately.
                </p>
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {LICENCE_DOCUMENT_SLOTS.map((slot) => {
                    const existing =
                      driverProfile.documents?.find((d) => d.documentType === slot.type) ?? null;
                    return (
                      <DocumentUploadCard
                        key={slot.type}
                        documentType={slot.type}
                        label={slot.label}
                        description={slot.description}
                        existing={
                          existing
                            ? {
                                id: existing.id,
                                documentType: existing.documentType,
                                fileName:
                                  existing.fileName &&
                                  !/^[0-9a-f-]{16,}\.[a-z0-9]+$/i.test(existing.fileName)
                                    ? existing.fileName
                                    : slot.fallbackName,
                                status: existing.status,
                              }
                            : null
                        }
                        onUpload={async (file) => {
                          await onUploadDocument!(slot.type, file);
                        }}
                        onView={onViewDocument!}
                        onDelete={onDeleteDocument!}
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <p className="m-0 text-sm text-[#556358]">
            Driver details are not available yet. Click{' '}
            <strong className="font-semibold text-[#093B18]">Edit Profile</strong> to add your
            driving license information.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
