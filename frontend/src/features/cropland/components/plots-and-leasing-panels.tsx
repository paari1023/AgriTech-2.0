'use client';

import { useState, type FormEvent } from 'react';
import type { RoleCode } from '@/types/auth';
import type {
  AgreementType,
  ExtentUnit,
  IrrigationSource,
  LandAgreement,
  LandPlot,
  RegionProfile,
  SoilType,
} from '@/types/cropland';
import {
  AGREEMENT_TYPE_LABELS,
  EXTENT_UNIT_LABELS,
  formatStatusBadge,
  IRRIGATION_LABELS,
  SOIL_TYPE_LABELS,
} from '../constants';
import {
  agreementDecisionSchema,
  createAgreementSchema,
  createPlotSchema,
  plotAvailabilitySchema,
  verifyOwnershipSchema,
  verifySuitabilitySchema,
} from '../schemas';
import {
  useDecideLeaseAgreement,
  useRegisterLandPlot,
  useRequestLeaseAgreement,
  useSetPlotAvailability,
  useVerifyPlotOwnership,
  useVerifyPlotSuitability,
  useWithdrawLeaseAgreement,
} from '../api/hooks';

function statusBadgeTone(status: string): string {
  switch (status) {
    case 'verified':
    case 'approved':
    case 'active':
      return 'bg-[#e6f3e3] text-[#1f4d2b] border-[#4c8c3a]/30';
    case 'restricted':
    case 'partially_verified':
    case 'pending':
      return 'bg-[#fdf3d7] text-[#6b4423] border-[#e9b949]/60';
    case 'rejected':
    case 'withdrawn':
      return 'bg-[#fceae3] text-[#8d3e24] border-[#c8623a]/40';
    default:
      return 'bg-[#f2e8cf] text-[#1a1a17] border-[#1f4d2b]/15';
  }
}

export function LandAndVerificationPanel({
  currentUserId,
  activeRole,
  regions,
  plots,
  onRefresh,
  onNotice,
  onError,
}: {
  currentUserId: string;
  activeRole: RoleCode;
  regions: RegionProfile[];
  plots: LandPlot[];
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (problem: unknown) => void;
}) {
  const registerPlotMutation = useRegisterLandPlot();
  const verifyOwnershipMutation = useVerifyPlotOwnership();
  const verifySuitabilityMutation = useVerifyPlotSuitability();
  const setAvailabilityMutation = useSetPlotAvailability();
  const canRegisterPlot = activeRole === 'landowner' || activeRole === 'farmer';
  const isLandRegistry = activeRole === 'land_registry_officer';
  const isEnvOfficer = activeRole === 'environmental_officer';

  const [regionId, setRegionId] = useState(regions[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [parcelReference, setParcelReference] = useState('');
  const [deedReference, setDeedReference] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [extent, setExtent] = useState('2.5');
  const [extentUnit, setExtentUnit] = useState<ExtentUnit>('acres');
  const [soilType, setSoilType] = useState<SoilType>('loamy');
  const [irrigationSource, setIrrigationSource] = useState<IrrigationSource>('canal');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [leaseRateLkr, setLeaseRateLkr] = useState('65000');
  const [minLeaseMonths, setMinLeaseMonths] = useState('4');
  const [maxLeaseMonths, setMaxLeaseMonths] = useState('18');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reviewPlotId, setReviewPlotId] = useState<string | null>(null);
  const [ownershipDecision, setOwnershipDecision] = useState<'verified' | 'rejected'>('verified');
  const [suitabilityDecision, setSuitabilityDecision] = useState<
    'approved' | 'restricted' | 'rejected'
  >('approved');
  const [reviewNotes, setReviewNotes] = useState('');
  const [busyPlotId, setBusyPlotId] = useState<string | null>(null);

  async function handleRegisterPlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');

    const selectedRegion = regionId || regions[0]?.id || '';
    const parsed = createPlotSchema.safeParse({
      regionId: selectedRegion,
      title,
      parcelReference,
      deedReference,
      locationAddress,
      extent: Number(extent),
      extentUnit,
      soilType,
      irrigationSource,
      latitude: latitude.trim() === '' ? null : Number(latitude),
      longitude: longitude.trim() === '' ? null : Number(longitude),
      description,
      leaseRateLkr: Number(leaseRateLkr || '0'),
      minLeaseMonths: Number(minLeaseMonths),
      maxLeaseMonths: Number(maxLeaseMonths),
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please verify all land plot fields.');
      return;
    }

    setSubmitting(true);
    try {
      await registerPlotMutation.mutateAsync(parsed.data);
      setTitle('');
      setParcelReference('');
      setDeedReference('');
      setLocationAddress('');
      setLatitude('');
      setLongitude('');
      setDescription('');
      onNotice('Land plot registered and queued for Land Registry & Environmental verification.');
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOwnershipReview(plot: LandPlot) {
    setFormError('');
    const parsed = verifyOwnershipSchema.safeParse({
      decision: ownershipDecision,
      notes: reviewNotes,
    });
    if (!parsed.success) {
      onError(new Error(parsed.error.issues[0]?.message ?? 'Check ownership review inputs.'));
      return;
    }
    setBusyPlotId(plot.id);
    try {
      await verifyOwnershipMutation.mutateAsync({ plotId: plot.id, payload: parsed.data });
      setReviewPlotId(null);
      setReviewNotes('');
      onNotice(`Ownership status for "${plot.title}" updated to ${parsed.data.decision}.`);
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setBusyPlotId(null);
    }
  }

  async function handleSuitabilityReview(plot: LandPlot) {
    setFormError('');
    const parsed = verifySuitabilitySchema.safeParse({
      decision: suitabilityDecision,
      notes: reviewNotes,
    });
    if (!parsed.success) {
      onError(new Error(parsed.error.issues[0]?.message ?? 'Check suitability review inputs.'));
      return;
    }
    setBusyPlotId(plot.id);
    try {
      await verifySuitabilityMutation.mutateAsync({ plotId: plot.id, payload: parsed.data });
      setReviewPlotId(null);
      setReviewNotes('');
      onNotice(`Environmental suitability for "${plot.title}" marked ${parsed.data.decision}.`);
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setBusyPlotId(null);
    }
  }

  async function handleToggleAvailability(plot: LandPlot, nextAvailable: boolean) {
    const parsed = plotAvailabilitySchema.safeParse({
      available: nextAvailable,
      leaseRateLkr: plot.leaseRateLkr,
      minLeaseMonths: plot.minLeaseMonths,
      maxLeaseMonths: plot.maxLeaseMonths,
    });
    if (!parsed.success) {
      onError(new Error(parsed.error.issues[0]?.message ?? 'Invalid lease availability terms.'));
      return;
    }
    setBusyPlotId(plot.id);
    try {
      await setAvailabilityMutation.mutateAsync({ plotId: plot.id, payload: parsed.data });
      onNotice(
        nextAvailable
          ? `"${plot.title}" is now published for farmer lease proposals.`
          : `"${plot.title}" has been unpublished from the lease marketplace.`,
      );
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setBusyPlotId(null);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {canRegisterPlot ? (
        <section className="border-[#1f4d2b]/12 min-w-0 rounded-3xl border bg-white p-6 lg:col-span-5">
          <h2 className="mb-1 text-xl font-bold text-[#1f4d2b]">Register Land Plot</h2>
          <p className="mb-4 text-sm text-[#6b4423]">
            Submit deed and soil details for dual verification by the Land Registry and
            Environmental Authority.
          </p>
          {formError ? (
            <p
              className="mb-4 rounded-2xl border border-[#c8623a] bg-[#fceae3]/60 px-4 py-2.5 text-sm text-[#8d3e24]"
              role="alert"
            >
              {formError}
            </p>
          ) : null}
          <form className="grid min-w-0 gap-3.5" onSubmit={(e) => void handleRegisterPlot(e)}>
            <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
              Agro-Ecological Region
              <select
                className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm text-[#1a1a17]"
                value={regionId || regions[0]?.id || ''}
                onChange={(e) => setRegionId(e.target.value)}
              >
                {regions.map((region) => (
                  <option key={region.id} value={region.id}>
                    {region.regionName} ({region.season} · pH {region.phLevel})
                  </option>
                ))}
              </select>
            </label>

            <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
              Plot Title
              <input
                type="text"
                className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                placeholder="e.g. Kalawewa Left Bank Block B"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Parcel Reference
                <input
                  type="text"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                  placeholder="ANP-2026-14"
                  value={parcelReference}
                  onChange={(e) => setParcelReference(e.target.value)}
                  required
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Title Deed Reference
                <input
                  type="text"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                  placeholder="LR-NC-88412"
                  value={deedReference}
                  onChange={(e) => setDeedReference(e.target.value)}
                  required
                />
              </label>
            </div>

            <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
              Location Address
              <input
                type="text"
                className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                placeholder="Village, DS Division, District"
                value={locationAddress}
                onChange={(e) => setLocationAddress(e.target.value)}
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Land Extent
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                  value={extent}
                  onChange={(e) => setExtent(e.target.value)}
                  required
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Unit
                <select
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm text-[#1a1a17]"
                  value={extentUnit}
                  onChange={(e) => setExtentUnit(e.target.value as ExtentUnit)}
                >
                  {Object.entries(EXTENT_UNIT_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Soil Type
                <select
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm text-[#1a1a17]"
                  value={soilType}
                  onChange={(e) => setSoilType(e.target.value as SoilType)}
                >
                  {Object.entries(SOIL_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Irrigation Source
                <select
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm text-[#1a1a17]"
                  value={irrigationSource}
                  onChange={(e) => setIrrigationSource(e.target.value as IrrigationSource)}
                >
                  {Object.entries(IRRIGATION_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Latitude (Optional)
                <input
                  type="number"
                  step="any"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                  placeholder="8.3114"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Longitude (Optional)
                <input
                  type="number"
                  step="any"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                  placeholder="80.4037"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Suggested Fee (LKR)
                <input
                  type="number"
                  min="0"
                  step="500"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                  value={leaseRateLkr}
                  onChange={(e) => setLeaseRateLkr(e.target.value)}
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Min Months
                <input
                  type="number"
                  min="1"
                  max="120"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                  value={minLeaseMonths}
                  onChange={(e) => setMinLeaseMonths(e.target.value)}
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Max Months
                <input
                  type="number"
                  min="1"
                  max="120"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                  value={maxLeaseMonths}
                  onChange={(e) => setMaxLeaseMonths(e.target.value)}
                />
              </label>
            </div>

            <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
              Plot Notes & Boundaries
              <textarea
                rows={2}
                className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm text-[#1a1a17]"
                placeholder="Access road, drainage, or boundary notes"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="primary mt-1 cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Registering plot…' : 'Register Land Plot'}
            </button>
          </form>
        </section>
      ) : null}

      <section
        className={`border-[#1f4d2b]/12 min-w-0 rounded-3xl border bg-white p-6 ${
          canRegisterPlot ? 'lg:col-span-7' : 'lg:col-span-12'
        }`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-[#1f4d2b]">
              {isLandRegistry
                ? 'Land Registry Ownership Verification Queue'
                : isEnvOfficer
                  ? 'Environmental Suitability Review Queue'
                  : 'Registered Land Plots & Verification Status'}
            </h2>
            <p className="text-sm text-[#6b4423]">
              Plots require both Land Registry deed verification and Environmental Authority
              suitability approval before lease publication or cultivation planning.
            </p>
          </div>
          <span className="rounded-full bg-[#fbf6e9] px-3 py-1 text-xs font-semibold text-[#1f4d2b]">
            {plots.length} {plots.length === 1 ? 'plot' : 'plots'}
          </span>
        </div>

        {plots.length === 0 ? (
          <p className="rounded-2xl bg-[#fbf6e9] p-5 text-sm text-[#6b4423]">
            No land plots match your current workspace view yet.
          </p>
        ) : (
          <div className="grid gap-4">
            {plots.map((plot) => {
              const isOwner = plot.ownerId === currentUserId;
              const canReviewOwnership = isLandRegistry && !isOwner;
              const canReviewSuitability = isEnvOfficer && !isOwner;
              const isReviewing = reviewPlotId === plot.id;

              return (
                <article
                  key={plot.id}
                  className="border-[#1f4d2b]/12 rounded-2xl border bg-[#fbf6e9]/55 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#1f4d2b]">{plot.title}</h3>
                      <p className="text-xs text-[#6b4423]">
                        Parcel <strong>{plot.parcelReference}</strong> · Deed{' '}
                        <strong>{plot.deedReference}</strong> · {plot.locationAddress}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeTone(
                          plot.verificationStatus,
                        )}`}
                      >
                        {formatStatusBadge(plot.verificationStatus)}
                      </span>
                      {plot.availability ? (
                        <span className="rounded-full bg-[#1f4d2b] px-2.5 py-0.5 text-xs font-semibold text-[#fbf6e9]">
                          Published for Lease
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2 text-xs text-[#1a1a17] sm:grid-cols-3">
                    <div className="rounded-xl bg-white p-2.5">
                      <span className="block text-[11px] text-[#6b4423]">Extent & Region</span>
                      <strong>
                        {plot.extent} {EXTENT_UNIT_LABELS[plot.extentUnit] ?? plot.extentUnit}
                      </strong>{' '}
                      · {plot.regionName || 'Assigned Region'}
                    </div>
                    <div className="rounded-xl bg-white p-2.5">
                      <span className="block text-[11px] text-[#6b4423]">Soil & Water</span>
                      <strong>{SOIL_TYPE_LABELS[plot.soilType] ?? plot.soilType}</strong> ·{' '}
                      {IRRIGATION_LABELS[plot.irrigationSource] ?? plot.irrigationSource}
                    </div>
                    <div className="rounded-xl bg-white p-2.5">
                      <span className="block text-[11px] text-[#6b4423]">Suggested Lease</span>
                      <strong>LKR {plot.leaseRateLkr.toLocaleString()}</strong> (
                      {plot.minLeaseMonths}–{plot.maxLeaseMonths} mo)
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                    <div className="rounded-xl border border-[#1f4d2b]/10 bg-white px-3 py-2">
                      <span className="text-[#6b4423]">Land Registry: </span>
                      <strong className="text-[#1f4d2b]">
                        {formatStatusBadge(plot.ownershipStatus)}
                      </strong>
                      {plot.ownershipNotes ? (
                        <p className="mt-0.5 text-[11px] text-[#6b4423]">{plot.ownershipNotes}</p>
                      ) : null}
                    </div>
                    <div className="rounded-xl border border-[#1f4d2b]/10 bg-white px-3 py-2">
                      <span className="text-[#6b4423]">Env Authority: </span>
                      <strong className="text-[#1f4d2b]">
                        {formatStatusBadge(plot.suitabilityStatus)}
                      </strong>
                      {plot.suitabilityNotes ? (
                        <p className="mt-0.5 text-[11px] text-[#6b4423]">{plot.suitabilityNotes}</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {isOwner && canRegisterPlot && plot.verificationStatus === 'verified' ? (
                      <button
                        type="button"
                        disabled={busyPlotId === plot.id}
                        onClick={() => void handleToggleAvailability(plot, !plot.availability)}
                        className="cursor-pointer rounded-full border border-[#1f4d2b] bg-[#1f4d2b] px-3.5 py-1.5 text-xs font-semibold text-[#fbf6e9] disabled:opacity-60"
                      >
                        {plot.availability ? 'Unpublish Lease Listing' : 'Publish for Leasing'}
                      </button>
                    ) : null}

                    {canReviewOwnership || canReviewSuitability ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewPlotId(isReviewing ? null : plot.id);
                          setReviewNotes('');
                        }}
                        className="cursor-pointer rounded-full border border-[#1f4d2b]/30 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1f4d2b]"
                      >
                        {isReviewing
                          ? 'Cancel Review'
                          : canReviewOwnership
                            ? 'Review Title Ownership'
                            : 'Evaluate Suitability'}
                      </button>
                    ) : null}
                  </div>

                  {isReviewing && (canReviewOwnership || canReviewSuitability) ? (
                    <div className="mt-3 grid gap-2.5 rounded-2xl border border-[#1f4d2b]/15 bg-white p-3.5">
                      {canReviewOwnership ? (
                        <label className="grid gap-1 text-xs font-semibold text-[#1f4d2b]">
                          Land Registry Ownership Decision
                          <select
                            aria-label="Ownership decision"
                            className="rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                            value={ownershipDecision}
                            onChange={(e) =>
                              setOwnershipDecision(e.target.value as 'verified' | 'rejected')
                            }
                          >
                            <option value="verified">Verified (Deed matches owner)</option>
                            <option value="rejected">Rejected (Discrepancy / Encumbrance)</option>
                          </select>
                        </label>
                      ) : (
                        <label className="grid gap-1 text-xs font-semibold text-[#1f4d2b]">
                          Environmental Suitability Decision
                          <select
                            aria-label="Suitability decision"
                            className="rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                            value={suitabilityDecision}
                            onChange={(e) =>
                              setSuitabilityDecision(
                                e.target.value as 'approved' | 'restricted' | 'rejected',
                              )
                            }
                          >
                            <option value="approved">Approved for Cultivation</option>
                            <option value="restricted">
                              Approved with Environmental Buffer Conditions
                            </option>
                            <option value="rejected">Rejected (Protected / Hazard Zone)</option>
                          </select>
                        </label>
                      )}

                      <label className="grid gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Official Verification Notes
                        <textarea
                          rows={2}
                          className="rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                          placeholder="Folio reference, buffer conditions, or rejection grounds"
                          value={reviewNotes}
                          onChange={(e) => setReviewNotes(e.target.value)}
                        />
                      </label>

                      <div>
                        <button
                          type="button"
                          disabled={busyPlotId === plot.id}
                          onClick={() =>
                            void (canReviewOwnership
                              ? handleOwnershipReview(plot)
                              : handleSuitabilityReview(plot))
                          }
                          className="primary cursor-pointer disabled:opacity-60"
                        >
                          {busyPlotId === plot.id ? 'Saving decision…' : 'Record Official Decision'}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export function LeasingAndAgreementsPanel({
  currentUserId,
  activeRole,
  marketPlots,
  agreements,
  onRefresh,
  onNotice,
  onError,
}: {
  currentUserId: string;
  activeRole: RoleCode;
  marketPlots: LandPlot[];
  agreements: LandAgreement[];
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (problem: unknown) => void;
}) {
  const requestLeaseMutation = useRequestLeaseAgreement();
  const decideLeaseMutation = useDecideLeaseAgreement();
  const withdrawLeaseMutation = useWithdrawLeaseAgreement();
  const isFarmer = activeRole === 'farmer';
  const [selectedPlotId, setSelectedPlotId] = useState<string>(marketPlots[0]?.id ?? '');
  const [agreementType, setAgreementType] = useState<AgreementType>('fixed_lease');
  const [requestedExtent, setRequestedExtent] = useState('2');
  const [leaseMonths, setLeaseMonths] = useState('6');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [proposedCrop, setProposedCrop] = useState('Paddy');
  const [fixedAmountLkr, setFixedAmountLkr] = useState('65000');
  const [profitSharePercentage, setProfitSharePercentage] = useState('0');
  const [description, setDescription] = useState('');
  const [proposalError, setProposalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');

  function handleAgreementTypeChange(next: AgreementType) {
    setAgreementType(next);
    if (next === 'fixed_lease') {
      setProfitSharePercentage('0');
      if (Number(fixedAmountLkr) <= 0) setFixedAmountLkr('65000');
    } else if (next === 'profit_share') {
      setFixedAmountLkr('0');
      if (Number(profitSharePercentage) <= 0) setProfitSharePercentage('25');
    } else {
      if (Number(fixedAmountLkr) <= 0) setFixedAmountLkr('40000');
      if (Number(profitSharePercentage) <= 0) setProfitSharePercentage('15');
    }
  }

  async function handleSubmitLeaseRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProposalError('');

    const targetLandId = selectedPlotId || marketPlots[0]?.id || '';
    const parsed = createAgreementSchema.safeParse({
      landId: targetLandId,
      agreementType,
      requestedExtent: Number(requestedExtent),
      leaseMonths: Number(leaseMonths),
      startDate,
      proposedCrop,
      description,
      fixedAmountLkr: Number(fixedAmountLkr || '0'),
      profitSharePercentage: Number(profitSharePercentage || '0'),
    });

    if (!parsed.success) {
      setProposalError(parsed.error.issues[0]?.message ?? 'Check lease proposal fields.');
      return;
    }

    setSubmitting(true);
    try {
      await requestLeaseMutation.mutateAsync(parsed.data);
      setDescription('');
      onNotice('Lease request submitted to the plot owner.');
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOwnerDecision(agreement: LandAgreement, decision: 'accept' | 'reject') {
    const parsed = agreementDecisionSchema.safeParse({
      decision,
      notes: decisionNotes,
    });
    if (!parsed.success) {
      onError(new Error(parsed.error.issues[0]?.message ?? 'Provide decision notes.'));
      return;
    }
    setDecidingId(agreement.id);
    try {
      await decideLeaseMutation.mutateAsync({ agreementId: agreement.id, payload: parsed.data });
      setDecisionNotes('');
      onNotice(
        decision === 'accept'
          ? 'Lease agreement approved and activated.'
          : 'Lease request declined.',
      );
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setDecidingId(null);
    }
  }

  async function handleWithdraw(agreement: LandAgreement) {
    setDecidingId(agreement.id);
    try {
      await withdrawLeaseMutation.mutateAsync(agreement.id);
      onNotice('Pending lease request withdrawn.');
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setDecidingId(null);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {isFarmer ? (
        <section className="border-[#1f4d2b]/12 min-w-0 rounded-3xl border bg-white p-6 lg:col-span-5">
          <h2 className="mb-1 text-xl font-bold text-[#1f4d2b]">Request a Verified Land Lease</h2>
          <p className="mb-4 text-sm text-[#6b4423]">
            Propose a fixed-fee, profit-share, or hybrid lease on verified available plots.
          </p>

          {marketPlots.length === 0 ? (
            <p className="rounded-2xl bg-[#fbf6e9] p-4 text-sm text-[#6b4423]">
              No verified lease plots from other landowners are currently published.
            </p>
          ) : (
            <form
              className="grid min-w-0 gap-3.5"
              onSubmit={(e) => void handleSubmitLeaseRequest(e)}
            >
              {proposalError ? (
                <p
                  className="rounded-2xl border border-[#c8623a] bg-[#fceae3]/60 px-4 py-2.5 text-sm text-[#8d3e24]"
                  role="alert"
                >
                  {proposalError}
                </p>
              ) : null}

              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Published Verified Plot
                <select
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                  value={selectedPlotId || marketPlots[0]?.id || ''}
                  onChange={(e) => setSelectedPlotId(e.target.value)}
                >
                  {marketPlots.map((plot) => (
                    <option key={plot.id} value={plot.id}>
                      {plot.title} ({plot.extent} {plot.extentUnit} · LKR{' '}
                      {plot.leaseRateLkr.toLocaleString()})
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Agreement Structure
                <select
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                  value={agreementType}
                  onChange={(e) => handleAgreementTypeChange(e.target.value as AgreementType)}
                >
                  {Object.entries(AGREEMENT_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-3 gap-2.5">
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Requested Area
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                    value={requestedExtent}
                    onChange={(e) => setRequestedExtent(e.target.value)}
                    required
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Months
                  <input
                    type="number"
                    min="1"
                    max="120"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                    value={leaseMonths}
                    onChange={(e) => setLeaseMonths(e.target.value)}
                    required
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Start Date
                  <input
                    type="date"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-2.5 py-2 text-sm"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                  />
                </label>
              </div>

              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Proposed Crop
                <input
                  type="text"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                  value={proposedCrop}
                  onChange={(e) => setProposedCrop(e.target.value)}
                  required
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                {agreementType !== 'profit_share' ? (
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Fixed Amount (LKR)
                    <input
                      type="number"
                      min="0"
                      step="500"
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                      value={fixedAmountLkr}
                      onChange={(e) => setFixedAmountLkr(e.target.value)}
                    />
                  </label>
                ) : null}
                {agreementType !== 'fixed_lease' ? (
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Profit Share (%)
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                      value={profitSharePercentage}
                      onChange={(e) => setProfitSharePercentage(e.target.value)}
                    />
                  </label>
                ) : null}
              </div>

              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Proposal Notes
                <textarea
                  rows={2}
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                  placeholder="Cultivation schedule and water maintenance commitment"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="primary cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Submitting proposal…' : 'Submit Lease Request'}
              </button>
            </form>
          )}
        </section>
      ) : null}

      <section
        className={`border-[#1f4d2b]/12 min-w-0 rounded-3xl border bg-white p-6 ${
          isFarmer ? 'lg:col-span-7' : 'lg:col-span-12'
        }`}
      >
        <h2 className="mb-1 text-xl font-bold text-[#1f4d2b]">Lease Requests & Agreements</h2>
        <p className="mb-4 text-sm text-[#6b4423]">
          Track pending lease negotiations and active cultivation tenure contracts.
        </p>

        {agreements.length === 0 ? (
          <p className="rounded-2xl bg-[#fbf6e9] p-5 text-sm text-[#6b4423]">
            No lease requests or agreements recorded yet.
          </p>
        ) : (
          <div className="grid gap-3.5">
            {agreements.map((agreement) => {
              const isPlotOwner = agreement.plotOwnerId === currentUserId;
              const isRequestingFarmer = agreement.farmerId === currentUserId;
              const isPending = agreement.status === 'pending';

              return (
                <article
                  key={agreement.id}
                  className="border-[#1f4d2b]/12 rounded-2xl border bg-[#fbf6e9]/55 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#1f4d2b]">
                        {agreement.plotTitle || 'Land Plot'} ({agreement.parcelReference || 'Ref'})
                      </h3>
                      <p className="text-xs text-[#6b4423]">
                        {AGREEMENT_TYPE_LABELS[agreement.agreementType]} ·{' '}
                        <strong>
                          {agreement.requestedExtent} {agreement.extentUnit || 'acres'}
                        </strong>{' '}
                        · {agreement.startDate} to {agreement.endDate} ({agreement.leaseMonths} mo)
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeTone(
                        agreement.status,
                      )}`}
                    >
                      {formatStatusBadge(agreement.status)}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-3 text-xs text-[#1a1a17]">
                    <span>
                      Proposed Crop: <strong>{agreement.proposedCrop}</strong>
                    </span>
                    {agreement.fixedAmountLkr > 0 ? (
                      <span>
                        Fixed Fee: <strong>LKR {agreement.fixedAmountLkr.toLocaleString()}</strong>
                      </span>
                    ) : null}
                    {agreement.profitSharePercentage > 0 ? (
                      <span>
                        Profit Share: <strong>{agreement.profitSharePercentage}%</strong>
                      </span>
                    ) : null}
                  </div>

                  {agreement.ownerNotes ? (
                    <p className="mt-2 rounded-xl bg-white px-3 py-2 text-xs text-[#6b4423]">
                      Owner notes: {agreement.ownerNotes}
                    </p>
                  ) : null}

                  {isPending && isPlotOwner ? (
                    <div className="mt-3 grid gap-2 rounded-xl bg-white p-3">
                      <input
                        type="text"
                        aria-label="Owner decision notes"
                        className="rounded-xl border border-[#1f4d2b]/20 px-3 py-1.5 text-xs"
                        placeholder="Decision notes (required if rejecting)"
                        value={decisionNotes}
                        onChange={(e) => setDecisionNotes(e.target.value)}
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={decidingId === agreement.id}
                          onClick={() => void handleOwnerDecision(agreement, 'accept')}
                          className="cursor-pointer rounded-full bg-[#1f4d2b] px-3.5 py-1.5 text-xs font-semibold text-[#fbf6e9] disabled:opacity-60"
                        >
                          Accept & Activate Lease
                        </button>
                        <button
                          type="button"
                          disabled={decidingId === agreement.id}
                          onClick={() => void handleOwnerDecision(agreement, 'reject')}
                          className="cursor-pointer rounded-full border border-[#c8623a] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#8d3e24] disabled:opacity-60"
                        >
                          Reject Request
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {isPending && isRequestingFarmer ? (
                    <div className="mt-3">
                      <button
                        type="button"
                        disabled={decidingId === agreement.id}
                        onClick={() => void handleWithdraw(agreement)}
                        className="cursor-pointer rounded-full border border-[#c8623a] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#8d3e24] disabled:opacity-60"
                      >
                        Withdraw Pending Request
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
