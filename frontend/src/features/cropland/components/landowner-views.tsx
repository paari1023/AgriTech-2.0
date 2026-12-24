'use client';

import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CircleDollarSign,
  Droplets,
  ExternalLink,
  Layers,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Pencil,
  Plus,
  Search,
  Sprout,
  Sun,
  User,
  Users,
} from 'lucide-react';
import { Badge, Button, Dropdown } from '@/components/ui';
import type {
  CroplandWorkspaceSnapshot,
  ExtentUnit,
  IrrigationSource,
  LandAgreement,
  LandPlot,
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
  firstNameOf,
  formatExtentUnit,
  formatExtentWithUnit,
  formatPersonContact,
  formatShortDate,
  resolveUserRegionLabel,
} from '../lib/format';
import { agreementDecisionSchema, createPlotSchema, plotAvailabilitySchema } from '../schemas';
import { useDecideLeaseAgreement, useRegisterLandPlot, useSetPlotAvailability } from '../api/hooks';
import { ConfirmActionDialog } from './confirm-action-dialog';

export type LandownerPageId = 'overview' | 'plots' | 'leases' | 'transactions' | 'profile';

function shortLeaseCode(id: string): string {
  return `LSE-${id.slice(0, 6).toUpperCase()}`;
}

function plotVerificationLabel(plot: LandPlot): { label: string; tone: string } {
  switch (plot.verificationStatus) {
    case 'verified':
      return { label: 'Dual Verified', tone: 'cl-badge-green' };
    case 'partially_verified':
      return { label: 'Partially Verified', tone: 'cl-badge-amber' };
    case 'rejected':
      return { label: 'Verification Rejected', tone: 'cl-badge-rose' };
    default:
      return { label: 'Pending Deed Review', tone: 'cl-badge-amber' };
  }
}

/* ============================================================================
 * 1. LANDOWNER OVERVIEW (Mockup 7)
 * ============================================================================ */
export function LandownerOverviewView({
  userName,
  currentUserId,
  snapshot,
  onNavigate,
}: {
  userName: string;
  currentUserId: string;
  snapshot: CroplandWorkspaceSnapshot;
  onNavigate: (page: LandownerPageId) => void;
}) {
  const ownPlots = useMemo(
    () => snapshot.plots.filter((p) => p.ownerId === currentUserId),
    [snapshot.plots, currentUserId],
  );
  const ownerAgreements = useMemo(
    () =>
      snapshot.agreements.filter(
        (a) => a.plotOwnerId === currentUserId || ownPlots.some((plot) => plot.id === a.landId),
      ),
    [snapshot.agreements, currentUserId, ownPlots],
  );
  const activeLeases = useMemo(
    () => ownerAgreements.filter((a) => a.status === 'active'),
    [ownerAgreements],
  );
  const pendingRequests = useMemo(
    () => ownerAgreements.filter((a) => a.status === 'pending'),
    [ownerAgreements],
  );
  const verifiedPlots = useMemo(
    () => ownPlots.filter((p) => p.verificationStatus === 'verified'),
    [ownPlots],
  );
  const pendingVerificationPlots = ownPlots.length - verifiedPlots.length;

  const recordedIncomeLkr = useMemo(
    () =>
      ownerAgreements
        .filter((a) => a.status === 'active' || a.status === 'completed')
        .reduce((sum, a) => sum + (a.fixedAmountLkr || 0), 0),
    [ownerAgreements],
  );
  const heldIncomeLkr = useMemo(
    () => activeLeases.reduce((sum, a) => sum + (a.fixedAmountLkr || 0), 0),
    [activeLeases],
  );

  const primaryLease = activeLeases[0];

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>Welcome back, {firstNameOf(userName)}!</h1>
          <p className="cl-page-subtitle">
            Monitor your registered land plots, dual verification status, active lease agreements,
            and recorded lease payouts.
          </p>
        </div>
        <span className="cl-region-pill">
          <Sun className="h-4 w-4 text-[#d69e2e]" aria-hidden="true" />
          {resolveUserRegionLabel(snapshot, currentUserId, 'landowner')}
        </span>
      </div>

      {/* Active Lease Hero Card */}
      <section className="cl-hero-card" aria-label="Active lease spotlight">
        <div className="min-w-0 flex-1">
          <span className="cl-hero-eyebrow">
            <span className="cropland-live-dot" aria-hidden="true" />
            {primaryLease ? 'ACTIVE LEASE · IN PROGRESS' : 'LANDOWNER PORTFOLIO'}
          </span>
          {primaryLease ? (
            <>
              <p className="cl-hero-title">
                {shortLeaseCode(primaryLease.id)} ·{' '}
                {primaryLease.plotTitle || primaryLease.parcelReference || 'Registered Plot'} (
                {formatExtentWithUnit(primaryLease.requestedExtent, primaryLease.extentUnit)})
              </p>
              <p className="cl-hero-meta">
                {formatPersonContact(
                  primaryLease.farmerName,
                  primaryLease.farmerPhone,
                  'Tenant Farmer',
                )}{' '}
                · Tenure until {formatShortDate(primaryLease.endDate)} ·{' '}
                {AGREEMENT_TYPE_LABELS[primaryLease.agreementType]}
              </p>
            </>
          ) : (
            <>
              <p className="cl-hero-title">Register &amp; publish verified farmland for lease</p>
              <p className="cl-hero-meta">
                Once Land Registry and Environmental Authority verify your plot, publish it to
                receive farmer lease proposals.
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className="cl-btn-primary" onClick={() => onNavigate('leases')}>
            View Active Lease
          </button>
          <button type="button" className="cl-btn-outline" onClick={() => onNavigate('plots')}>
            Manage Plots
          </button>
        </div>
      </section>

      {/* 4 KPI Cards */}
      <section className="cl-kpi-grid" aria-label="Landowner summary">
        <article className="cl-kpi-card">
          <p className="cl-kpi-label">Registered Land Plots</p>
          <p className="cl-kpi-value">
            {ownPlots.length} {ownPlots.length === 1 ? 'Plot' : 'Plots'}
          </p>
          <p className="cl-kpi-sub">
            {verifiedPlots.length} dual-verified · {pendingVerificationPlots} pending
          </p>
        </article>
        <article className="cl-kpi-card">
          <p className="cl-kpi-label">Pending Lease Requests</p>
          <p className="cl-kpi-value">
            {pendingRequests.length} {pendingRequests.length === 1 ? 'New Request' : 'New Requests'}
          </p>
          <p className="cl-kpi-sub">
            {pendingRequests[0]
              ? `${shortLeaseCode(pendingRequests[0].id)} · ${pendingRequests[0].parcelReference || pendingRequests[0].plotTitle || 'Parcel'}`
              : 'No requests awaiting decision'}
          </p>
        </article>
        <article className="cl-kpi-card">
          <p className="cl-kpi-label">Recorded Lease Income</p>
          <p className="cl-kpi-value">LKR {Math.round(recordedIncomeLkr).toLocaleString()}</p>
          <p className="cl-kpi-sub">
            + LKR {Math.round(heldIncomeLkr).toLocaleString()} active tenure
          </p>
        </article>
        <article className="cl-kpi-card">
          <p className="cl-kpi-label">Authority Verification</p>
          <p className="cl-kpi-value">
            {ownPlots.length > 0 && verifiedPlots.length === ownPlots.length
              ? 'Dual Verified'
              : `${verifiedPlots.length}/${ownPlots.length} Verified`}
          </p>
          <p className="cl-kpi-sub">Land Registry &amp; Environmental</p>
        </article>
      </section>

      {/* Recent Land Plots & Lease Activity Table */}
      <section className="cl-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg">Recent Land Plots &amp; Lease Activity</h2>
          <button
            type="button"
            className="text-xs font-semibold text-[#0f4021] hover:underline"
            onClick={() => onNavigate('plots')}
          >
            Manage all plots →
          </button>
        </div>

        {ownPlots.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#0f4021]/20 bg-[#faf8f2] p-6 text-center">
            <p className="font-semibold text-[#0f4021]">No land plots registered yet</p>
            <p className="mt-1 text-sm text-[#5d6658]">
              Register your first parcel with deed and soil details to begin dual authority
              verification.
            </p>
            <button
              type="button"
              className="cl-btn-primary mt-4"
              onClick={() => onNavigate('plots')}
            >
              Register Land Plot
            </button>
          </div>
        ) : (
          <div className="cl-table-wrap">
            <table className="cl-table">
              <thead>
                <tr>
                  <th>Plot / Ref</th>
                  <th>Location &amp; Extent</th>
                  <th>Verification</th>
                  <th>Status</th>
                  <th>Lease Fee / Rate</th>
                </tr>
              </thead>
              <tbody>
                {ownPlots.map((plot) => {
                  const ver = plotVerificationLabel(plot);
                  const activeLease = activeLeases.find((a) => a.landId === plot.id);
                  return (
                    <tr
                      key={plot.id}
                      className="cl-clickable-row"
                      onClick={() => onNavigate('plots')}
                    >
                      <td className="font-semibold text-[#17231a]">
                        {plot.title} · {plot.parcelReference}
                      </td>
                      <td className="text-[#4a5347]">
                        {plot.locationAddress} · {formatExtentWithUnit(plot.extent, plot.extentUnit)}
                      </td>
                      <td>
                        <span className={`cl-badge ${ver.tone}`}>{ver.label}</span>
                      </td>
                      <td>
                        {activeLease ? (
                          <span className="cl-badge cl-badge-green">
                            Leased ({shortLeaseCode(activeLease.id)})
                          </span>
                        ) : plot.availability ? (
                          <span className="cl-badge cl-badge-green">Available</span>
                        ) : (
                          <span className="cl-badge cl-badge-neutral">Draft / Pending</span>
                        )}
                      </td>
                      <td className="font-semibold text-[#17231a]">
                        LKR {Math.round(plot.leaseRateLkr).toLocaleString()} / season
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ============================================================================
 * 2. LANDOWNER MY LAND PLOTS (Mockup 4)
 * ============================================================================ */
export function LandownerPlotsView({
  currentUserId,
  snapshot,
  onRefresh,
  onNotice,
  onError,
  onNavigate,
}: {
  currentUserId: string;
  snapshot: CroplandWorkspaceSnapshot;
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (problem: unknown) => void;
  onNavigate: (page: LandownerPageId) => void;
}) {
  const registerPlotMutation = useRegisterLandPlot();
  const setAvailabilityMutation = useSetPlotAvailability();
  const ownPlots = useMemo(
    () => snapshot.plots.filter((p) => p.ownerId === currentUserId),
    [snapshot.plots, currentUserId],
  );
  const activeLeases = useMemo(
    () => snapshot.agreements.filter((a) => a.status === 'active'),
    [snapshot.agreements],
  );

  const [showRegisterForm, setShowRegisterForm] = useState(ownPlots.length === 0);
  const [regionId, setRegionId] = useState(snapshot.regions[0]?.id ?? '');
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
  const [busyPlotId, setBusyPlotId] = useState<string | null>(null);
  const [expandedPlotId, setExpandedPlotId] = useState<string | null>(null);
  const [editingTermsPlotId, setEditingTermsPlotId] = useState<string | null>(null);
  const [editLeaseRateLkr, setEditLeaseRateLkr] = useState('');
  const [editMinLeaseMonths, setEditMinLeaseMonths] = useState('');
  const [editMaxLeaseMonths, setEditMaxLeaseMonths] = useState('');
  const [editTermsError, setEditTermsError] = useState('');
  const [pendingUnlistPlot, setPendingUnlistPlot] = useState<LandPlot | null>(null);

  async function handleRegisterPlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    const selectedRegion = regionId || snapshot.regions[0]?.id || '';
    const parsedLat = latitude.trim() === '' ? null : Number(latitude);
    const parsedLng = longitude.trim() === '' ? null : Number(longitude);
    if (
      (parsedLat !== null && Number.isNaN(parsedLat)) ||
      (parsedLng !== null && Number.isNaN(parsedLng))
    ) {
      setFormError('Latitude and longitude must be valid numbers.');
      return;
    }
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
      latitude: parsedLat,
      longitude: parsedLng,
      description,
      leaseRateLkr: Number(leaseRateLkr || '0'),
      minLeaseMonths: Number(minLeaseMonths),
      maxLeaseMonths: Number(maxLeaseMonths),
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check all land plot fields.');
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
      setShowRegisterForm(false);
      onNotice('Land plot registered and queued for Land Registry & Environmental verification.');
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setSubmitting(false);
    }
  }

  function openEditLeaseTerms(plot: LandPlot) {
    setEditingTermsPlotId(plot.id);
    setEditLeaseRateLkr(String(plot.leaseRateLkr));
    setEditMinLeaseMonths(String(plot.minLeaseMonths));
    setEditMaxLeaseMonths(String(plot.maxLeaseMonths));
    setEditTermsError('');
  }

  async function handleSaveLeaseTerms(event: FormEvent<HTMLFormElement>, plot: LandPlot) {
    event.preventDefault();
    setEditTermsError('');
    const parsed = plotAvailabilitySchema.safeParse({
      available: plot.availability,
      leaseRateLkr: Number(editLeaseRateLkr),
      minLeaseMonths: Number(editMinLeaseMonths),
      maxLeaseMonths: Number(editMaxLeaseMonths),
    });
    if (!parsed.success) {
      setEditTermsError(parsed.error.issues[0]?.message ?? 'Please check the lease terms.');
      return;
    }
    setBusyPlotId(plot.id);
    try {
      await setAvailabilityMutation.mutateAsync({ plotId: plot.id, payload: parsed.data });
      setEditingTermsPlotId(null);
      onNotice(`Lease terms updated for "${plot.title}".`);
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
          ? `"${plot.title}" is now listed for farmer lease proposals.`
          : `"${plot.title}" has been unlisted from the lease marketplace.`,
      );
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setBusyPlotId(null);
    }
  }

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>My Land Plots</h1>
          <p className="cl-page-subtitle">
            Manage your registered farmland, dual verification status, and lease availability.
          </p>
        </div>
        <button
          type="button"
          className="cl-btn-primary"
          onClick={() => setShowRegisterForm((v) => !v)}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Register Land Plot
        </button>
      </div>

      {showRegisterForm ? (
        <section className="cl-card grid gap-4" aria-label="Register Land Plot">
          <div className="flex items-center justify-between">
            <div>
              <h2>Register Land Plot</h2>
              <p className="mt-0.5 text-xs text-[#5d6658]">
                Submit deed and soil details for dual Land Registry and Environmental verification.
              </p>
            </div>
            <button
              type="button"
              className="cl-btn-outline"
              onClick={() => setShowRegisterForm(false)}
            >
              Close
            </button>
          </div>
          {formError ? (
            <p className="cl-alert-box" role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {formError}
            </p>
          ) : null}
          <form
            className="grid gap-3.5 md:grid-cols-3"
            onSubmit={(e) => void handleRegisterPlot(e)}
          >
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Agro-Ecological Region
              <select
                className="cl-select"
                value={regionId || snapshot.regions[0]?.id || ''}
                onChange={(e) => setRegionId(e.target.value)}
              >
                {snapshot.regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.regionName} ({r.season})
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Plot Title
              <input
                className="cl-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Kalawewa Left Bank Block B"
                required
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Parcel Reference
              <input
                className="cl-input"
                value={parcelReference}
                onChange={(e) => setParcelReference(e.target.value)}
                placeholder="PLT-204"
                required
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Title Deed Reference
              <input
                className="cl-input"
                value={deedReference}
                onChange={(e) => setDeedReference(e.target.value)}
                placeholder="LR-NC-88412"
                required
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021] md:col-span-2">
              Location Address
              <input
                className="cl-input"
                value={locationAddress}
                onChange={(e) => setLocationAddress(e.target.value)}
                placeholder="Galnewa, Anuradhapura"
                required
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Extent
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  className="cl-input"
                  value={extent}
                  onChange={(e) => setExtent(e.target.value)}
                  required
                />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Unit
                <select
                  className="cl-select"
                  value={extentUnit}
                  onChange={(e) => setExtentUnit(e.target.value as ExtentUnit)}
                >
                  {Object.entries(EXTENT_UNIT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Soil Type
              <select
                className="cl-select"
                value={soilType}
                onChange={(e) => setSoilType(e.target.value as SoilType)}
              >
                {Object.entries(SOIL_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Irrigation Source
              <select
                className="cl-select"
                value={irrigationSource}
                onChange={(e) => setIrrigationSource(e.target.value as IrrigationSource)}
              >
                {Object.entries(IRRIGATION_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Lease Rate (LKR / season)
              <input
                type="number"
                min="0"
                className="cl-input"
                value={leaseRateLkr}
                onChange={(e) => setLeaseRateLkr(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Min Lease Months
              <input
                type="number"
                min="1"
                max="120"
                className="cl-input"
                value={minLeaseMonths}
                onChange={(e) => setMinLeaseMonths(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Max Lease Months
              <input
                type="number"
                min="1"
                max="120"
                className="cl-input"
                value={maxLeaseMonths}
                onChange={(e) => setMaxLeaseMonths(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Latitude (Optional)
              <input
                type="number"
                step="any"
                min="-90"
                max="90"
                className="cl-input"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                placeholder="8.3114"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Longitude (Optional)
              <input
                type="number"
                step="any"
                min="-180"
                max="180"
                className="cl-input"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                placeholder="80.4037"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021] md:col-span-3">
              Plot Description &amp; Boundary Notes (Optional)
              <textarea
                rows={2}
                className="cl-textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Access road, drainage channels, soil history, or boundary landmarks"
              />
            </label>
            <div className="flex justify-end md:col-span-3">
              <button type="submit" disabled={submitting} className="cl-btn-primary">
                {submitting ? 'Registering…' : 'Register Land Plot'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {/* Plot Cards Stack (Mockup 4) */}
      <div className="grid gap-4">
        {ownPlots.map((plot) => {
          const isVerified = plot.verificationStatus === 'verified';
          const plotActiveLeases = activeLeases.filter((a) => a.landId === plot.id);
          const activeLease = plotActiveLeases[0];
          const leasedExtent = plotActiveLeases.reduce(
            (sum, lease) => sum + (lease.requestedExtent || 0),
            0,
          );
          const remainingExtent = Math.max(0, Number((plot.extent - leasedExtent).toFixed(2)));
          const isExpanded = expandedPlotId === plot.id;
          const isEditingTerms = editingTermsPlotId === plot.id;
          return (
            <article key={plot.id} className="cl-card grid gap-3.5">
              <div>
                <h3 className="text-lg font-bold text-[#17231a]">
                  {plot.title} · {plot.parcelReference}
                </h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5d6658]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {plot.locationAddress}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatExtentWithUnit(plot.extent, plot.extentUnit)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    {SOIL_TYPE_LABELS[plot.soilType] || plot.soilType} Soil
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
                    {IRRIGATION_LABELS[plot.irrigationSource] || plot.irrigationSource}
                  </span>
                </div>
              </div>

              {/* Verification + Lease Status / Toggle Row */}
              <div className="flex flex-wrap items-center gap-3">
                {isVerified ? (
                  <span className="cl-badge cl-badge-green">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {activeLease
                      ? 'Dual Verified (Land Registry & Environmental)'
                      : 'Dual Verified'}
                  </span>
                ) : (
                  <span className={`cl-badge ${plotVerificationLabel(plot).tone}`}>
                    {plotVerificationLabel(plot).label}
                  </span>
                )}

                {activeLease ? (
                  <span className="cl-badge cl-badge-amber">
                    {remainingExtent > 0
                      ? `Partially Leased (${leasedExtent}/${plot.extent} ${formatExtentUnit(plot.extentUnit)})`
                      : `Leased Out (Until ${formatShortDate(activeLease.endDate)})`}
                  </span>
                ) : null}

                {isVerified ? (
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#17231a]">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={plot.availability}
                      aria-label={`List ${plot.title} for lease`}
                      disabled={busyPlotId === plot.id}
                      className="cl-switch"
                      onClick={() => {
                        if (plot.availability) {
                          setPendingUnlistPlot(plot);
                        } else {
                          void handleToggleAvailability(plot, true);
                        }
                      }}
                    >
                      <span className="cl-switch-thumb" />
                    </button>
                    <span>
                      {plot.availability
                        ? remainingExtent > 0 && activeLease
                          ? `Listed (${remainingExtent} ${formatExtentUnit(plot.extentUnit)} open)`
                          : 'Listed for Lease'
                        : 'Unlisted'}
                    </span>
                  </div>
                ) : null}
              </div>

              {/* Footer Rate + CTA */}
              <div className="flex flex-wrap items-end justify-between gap-3 border-t border-[#0f4021]/10 pt-3">
                <div>
                  {isVerified ? (
                    <p className="text-base text-[#17231a]">
                      Rate:{' '}
                      <strong className="font-extrabold">
                        LKR {Math.round(plot.leaseRateLkr).toLocaleString()} / season
                      </strong>
                    </p>
                  ) : null}
                  <p className="mt-0.5 text-xs text-[#5d6658]">
                    {activeLease
                      ? `Leased to ${formatPersonContact(activeLease.farmerName, activeLease.farmerPhone, 'Tenant Farmer')} · ${AGREEMENT_TYPE_LABELS[activeLease.agreementType]}`
                      : !isVerified
                        ? `Awaiting Land Registry (${formatStatusBadge(plot.ownershipStatus)}) & Environmental (${formatStatusBadge(plot.suitabilityStatus)}) verification · Registered ${formatShortDate(plot.createdAt)}`
                        : `Min ${plot.minLeaseMonths} mo – Max ${plot.maxLeaseMonths} mo · Deed ${plot.deedReference}`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isVerified ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        isEditingTerms ? setEditingTermsPlotId(null) : openEditLeaseTerms(plot)
                      }
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      {isEditingTerms ? 'Close Terms' : 'Edit Lease Terms'}
                    </Button>
                  ) : null}
                  {activeLease ? (
                    <button
                      type="button"
                      className="cl-btn-outline"
                      onClick={() => onNavigate('leases')}
                    >
                      View Lease Details
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="cl-btn-outline"
                      onClick={() => setExpandedPlotId(isExpanded ? null : plot.id)}
                    >
                      {isVerified ? 'Plot Details' : 'Verification Details'}
                    </button>
                  )}
                </div>
              </div>

              {isEditingTerms ? (
                <form
                  className="grid gap-3 rounded-2xl border border-[#0f4021]/15 bg-[#faf8f2] p-4 sm:grid-cols-3"
                  onSubmit={(e) => void handleSaveLeaseTerms(e, plot)}
                >
                  {editTermsError ? (
                    <p className="cl-alert-box sm:col-span-3" role="alert">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {editTermsError}
                    </p>
                  ) : null}
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                    Lease Rate (LKR / season)
                    <input
                      type="number"
                      min="0"
                      className="cl-input"
                      value={editLeaseRateLkr}
                      onChange={(e) => setEditLeaseRateLkr(e.target.value)}
                      required
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                    Minimum Lease Months
                    <input
                      type="number"
                      min="1"
                      max="120"
                      className="cl-input"
                      value={editMinLeaseMonths}
                      onChange={(e) => setEditMinLeaseMonths(e.target.value)}
                      required
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                    Maximum Lease Months
                    <input
                      type="number"
                      min="1"
                      max="120"
                      className="cl-input"
                      value={editMaxLeaseMonths}
                      onChange={(e) => setEditMaxLeaseMonths(e.target.value)}
                      required
                    />
                  </label>
                  <div className="flex justify-end gap-2 sm:col-span-3">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingTermsPlotId(null)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={busyPlotId === plot.id}>
                      {busyPlotId === plot.id ? 'Saving…' : 'Save Lease Terms'}
                    </Button>
                  </div>
                </form>
              ) : null}

              {isExpanded ? (
                <div className="grid gap-2 rounded-2xl border border-[#0f4021]/10 bg-[#faf8f2] p-4 text-xs text-[#3a4439] sm:grid-cols-2">
                  <div>
                    <strong>Deed Reference:</strong> {plot.deedReference}
                  </div>
                  <div>
                    <strong>Region:</strong> {plot.regionName || 'Registered Region'}
                  </div>
                  {plot.latitude != null && plot.longitude != null ? (
                    <div>
                      <strong>Coordinates:</strong> {plot.latitude.toFixed(4)},{' '}
                      {plot.longitude.toFixed(4)}
                    </div>
                  ) : null}
                  {plot.description ? (
                    <div>
                      <strong>Description:</strong> {plot.description}
                    </div>
                  ) : null}
                  <div>
                    <strong>Land Registry Review:</strong> {formatStatusBadge(plot.ownershipStatus)}{' '}
                    {plot.ownershipNotes ? `— ${plot.ownershipNotes}` : ''}
                  </div>
                  <div>
                    <strong>Environmental Review:</strong>{' '}
                    {formatStatusBadge(plot.suitabilityStatus)}{' '}
                    {plot.suitabilityNotes ? `— ${plot.suitabilityNotes}` : ''}
                  </div>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      <ConfirmActionDialog
        open={Boolean(pendingUnlistPlot)}
        title="Unlist Plot from Lease Marketplace?"
        description={
          pendingUnlistPlot
            ? `"${pendingUnlistPlot.title}" will be hidden from farmers looking for available land. Existing active leases will not be affected.`
            : ''
        }
        confirmLabel="Unlist Plot"
        variant="danger"
        busy={busyPlotId === pendingUnlistPlot?.id}
        onCancel={() => setPendingUnlistPlot(null)}
        onConfirm={() => {
          if (!pendingUnlistPlot) return;
          const target = pendingUnlistPlot;
          void handleToggleAvailability(target, false).finally(() => setPendingUnlistPlot(null));
        }}
      />
    </div>
  );
}

/* ============================================================================
 * 3. LANDOWNER LEASES & AGREEMENTS (Mockup 5)
 * ============================================================================ */
export function LandownerLeasesView({
  currentUserId,
  snapshot,
  onRefresh,
  onNotice,
  onError,
}: {
  currentUserId: string;
  snapshot: CroplandWorkspaceSnapshot;
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (problem: unknown) => void;
}) {
  const decideLeaseMutation = useDecideLeaseAgreement();
  const ownPlotIds = useMemo(
    () => new Set(snapshot.plots.filter((p) => p.ownerId === currentUserId).map((p) => p.id)),
    [snapshot.plots, currentUserId],
  );
  const ownerAgreements = useMemo(
    () =>
      snapshot.agreements.filter(
        (a) => a.plotOwnerId === currentUserId || ownPlotIds.has(a.landId),
      ),
    [snapshot.agreements, currentUserId, ownPlotIds],
  );

  const pendingCount = ownerAgreements.filter((a) => a.status === 'pending').length;
  const activeCount = ownerAgreements.filter((a) => a.status === 'active').length;

  const [tab, setTab] = useState<'all' | 'pending' | 'active'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [declineNotes, setDeclineNotes] = useState('');
  const [inspectAgreementId, setInspectAgreementId] = useState<string | null>(null);

  const visibleAgreements = useMemo(
    () =>
      ownerAgreements.filter((a) => {
        if (tab === 'pending') return a.status === 'pending';
        if (tab === 'active') return a.status === 'active';
        return true;
      }),
    [ownerAgreements, tab],
  );

  async function decide(agreement: LandAgreement, decision: 'accept' | 'reject', notes: string) {
    const parsed = agreementDecisionSchema.safeParse({ decision, notes });
    if (!parsed.success) {
      onError(new Error(parsed.error.issues[0]?.message ?? 'Provide a reason for declining.'));
      return;
    }
    setBusyId(agreement.id);
    try {
      await decideLeaseMutation.mutateAsync({ agreementId: agreement.id, payload: parsed.data });
      setDecliningId(null);
      setDeclineNotes('');
      onNotice(
        decision === 'accept'
          ? `Lease ${shortLeaseCode(agreement.id)} approved and activated.`
          : `Lease request ${shortLeaseCode(agreement.id)} declined.`,
      );
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>Leases &amp; Agreements</h1>
          <p className="cl-page-subtitle">
            Review incoming farmer lease requests and manage active cultivation tenures.
          </p>
        </div>
        <span className="cl-region-pill">
          <Sun className="h-4 w-4 text-[#d69e2e]" aria-hidden="true" />
          {resolveUserRegionLabel(snapshot, currentUserId, 'landowner')}
        </span>
      </div>

      {/* Filter Tabs (Mockup 5) */}
      <div className="flex flex-wrap gap-2 border-b border-[#0f4021]/10 pb-3" role="tablist">
        {(
          [
            ['all', 'All Leases', ownerAgreements.length],
            ['pending', 'Pending Requests', pendingCount],
            ['active', 'Active Tenures', activeCount],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              tab === id
                ? 'bg-[#e4f0d8] text-[#0f4021]'
                : 'text-[#5d6658] hover:bg-[#f0efe9] hover:text-[#17231a]'
            }`}
          >
            <span>{label}</span>
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold text-[#1f5c2d]">
              {count}
            </span>
          </button>
        ))}
      </div>

      {/* Agreement Cards Stack */}
      <div className="grid gap-4">
        {visibleAgreements.length === 0 ? (
          <section className="cl-card text-center">
            <p className="font-semibold text-[#0f4021]">No lease agreements in this view</p>
            <p className="mt-1 text-sm text-[#5d6658]">
              Publish a verified plot to start receiving farmer lease requests.
            </p>
          </section>
        ) : (
          visibleAgreements.map((agr) => {
            const isPending = agr.status === 'pending';
            const isActive = agr.status === 'active';
            const isDeclining = decliningId === agr.id;
            const isInspecting = inspectAgreementId === agr.id;

            return (
              <article key={agr.id} className="cl-card grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0f4021]/10 pb-3">
                  <h3 className="text-base font-bold text-[#17231a]">
                    {isPending
                      ? `Incoming Lease Request · ${shortLeaseCode(agr.id)}`
                      : isActive
                        ? `Active Lease · In Progress · ${shortLeaseCode(agr.id)}`
                        : `Lease Agreement · ${shortLeaseCode(agr.id)}`}
                  </h3>
                  {isPending ? (
                    <span className="cl-badge cl-badge-green">New request · verified farmer</span>
                  ) : isActive ? (
                    <span className="cl-badge cl-badge-green">Active Tenure</span>
                  ) : (
                    <span className="cl-badge cl-badge-neutral">
                      {formatStatusBadge(agr.status)}
                    </span>
                  )}
                </div>

                <div className="grid gap-2.5 text-sm">
                  <div className="grid grid-cols-[150px_1fr] items-center gap-2">
                    <span className="inline-flex items-center gap-2 text-xs text-[#5d6658]">
                      <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      Plot:
                    </span>
                    <span className="font-medium text-[#17231a]">
                      {agr.plotTitle || agr.parcelReference || 'Registered Plot'} (
                      {agr.parcelReference || 'Verified Parcel'} ·{' '}
                      {formatExtentWithUnit(agr.requestedExtent, agr.extentUnit)})
                    </span>
                  </div>
                  <div className="grid grid-cols-[150px_1fr] items-center gap-2">
                    <span className="inline-flex items-center gap-2 text-xs text-[#5d6658]">
                      {isPending ? (
                        <User className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {isPending ? 'Applicant:' : 'Tenant Farmer:'}
                    </span>
                    <span className="text-[#17231a]">
                      {formatPersonContact(agr.farmerName, agr.farmerPhone, 'Verified Farmer')}
                      {agr.agreedDate ? ` · Signed ${formatShortDate(agr.agreedDate)}` : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-[150px_1fr] items-center gap-2">
                    <span className="inline-flex items-center gap-2 text-xs text-[#5d6658]">
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      Lease Type:
                    </span>
                    <span className="text-[#17231a]">
                      {AGREEMENT_TYPE_LABELS[agr.agreementType]} · {agr.leaseMonths} Months (
                      {formatShortDate(agr.startDate)} → {formatShortDate(agr.endDate)})
                    </span>
                  </div>
                  <div className="grid grid-cols-[150px_1fr] items-center gap-2">
                    <span className="inline-flex items-center gap-2 text-xs text-[#5d6658]">
                      {isPending ? (
                        <CircleDollarSign className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {isPending ? 'Proposed Fee:' : 'Cultivation Focus:'}
                    </span>
                    <span className="font-bold text-[#17231a]">
                      {isPending
                        ? agr.fixedAmountLkr > 0
                          ? `LKR ${Math.round(agr.fixedAmountLkr).toLocaleString()} / season`
                          : `${agr.profitSharePercentage}% harvest profit share`
                        : `${agr.proposedCrop} · ${
                            agr.fixedAmountLkr > 0
                              ? `LKR ${Math.round(agr.fixedAmountLkr).toLocaleString()}`
                              : `${agr.profitSharePercentage}% profit share`
                          }`}
                    </span>
                  </div>
                </div>

                {isDeclining ? (
                  <div className="grid gap-2.5 rounded-2xl border border-[#c8623a]/30 bg-[#fceae3]/40 p-4">
                    <label className="grid gap-1 text-xs font-semibold text-[#8d3e24]">
                      Reason for declining (minimum 5 characters)
                      <input
                        className="cl-input"
                        value={declineNotes}
                        onChange={(e) => setDeclineNotes(e.target.value)}
                        placeholder="e.g. Plot reserved for Maha seasonal maintenance"
                      />
                    </label>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        className="cl-btn-outline"
                        onClick={() => {
                          setDecliningId(null);
                          setDeclineNotes('');
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyId === agr.id}
                        className="cl-btn-primary"
                        onClick={() => void decide(agr, 'reject', declineNotes)}
                      >
                        Confirm Decline
                      </button>
                    </div>
                  </div>
                ) : null}

                {isInspecting ? (
                  <div className="grid gap-2 rounded-2xl border border-[#0f4021]/10 bg-[#faf8f2] p-4 text-xs text-[#3a4439]">
                    <p>
                      <strong>Proposed Crop:</strong> {agr.proposedCrop}
                    </p>
                    <p>
                      <strong>Description:</strong>{' '}
                      {agr.description || 'Standard cultivation lease'}
                    </p>
                    {agr.ownerNotes ? (
                      <p>
                        <strong>Owner Notes:</strong> {agr.ownerNotes}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                  {isPending ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === agr.id}
                        className="cl-btn-primary"
                        onClick={() =>
                          void decide(agr, 'accept', 'Approved via Landowner workspace')
                        }
                      >
                        {busyId === agr.id ? 'Processing…' : 'Approve Lease'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === agr.id}
                        className="cl-btn-outline"
                        onClick={() => setDecliningId(isDeclining ? null : agr.id)}
                      >
                        Decline
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="cl-btn-outline"
                      onClick={() => setInspectAgreementId(isInspecting ? null : agr.id)}
                    >
                      {isInspecting ? 'Hide Agreement' : 'View Agreement & Handover'}
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. LANDOWNER TRANSACTIONS LEDGER (Mockup 6)
 * ============================================================================ */
export function LandownerTransactionsView({
  currentUserId,
  snapshot,
}: {
  currentUserId: string;
  snapshot: CroplandWorkspaceSnapshot;
}) {
  const ownPlotIds = useMemo(
    () => new Set(snapshot.plots.filter((p) => p.ownerId === currentUserId).map((p) => p.id)),
    [snapshot.plots, currentUserId],
  );
  const ownerAgreements = useMemo(
    () =>
      snapshot.agreements.filter(
        (a) => a.plotOwnerId === currentUserId || ownPlotIds.has(a.landId),
      ),
    [snapshot.agreements, currentUserId, ownPlotIds],
  );

  const [query, setQuery] = useState('');
  const [dateRange, setDateRange] = useState<'all' | '30d' | 'year'>('all');
  const [statusChip, setStatusChip] = useState<'all' | 'held' | 'released' | 'paid_out'>('all');
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
  const [referenceNow] = useState(() => Date.now());

  const earnedAgreements = useMemo(
    () => ownerAgreements.filter((a) => a.status === 'active' || a.status === 'completed'),
    [ownerAgreements],
  );
  const pendingOffers = useMemo(
    () => ownerAgreements.filter((a) => a.status === 'pending'),
    [ownerAgreements],
  );

  function ledgerStatusFor(agr: LandAgreement): 'held' | 'paid_out' {
    return agr.status === 'completed' ? 'paid_out' : 'held';
  }

  const filteredLedger = useMemo(() => {
    return earnedAgreements.filter((agr) => {
      const lStatus = ledgerStatusFor(agr);
      if (statusChip === 'held' && lStatus !== 'held') return false;
      if (statusChip === 'paid_out' && lStatus !== 'paid_out') return false;
      if (statusChip === 'released' && lStatus !== 'paid_out') return false;

      if (dateRange !== 'all') {
        const ts = Date.parse(agr.agreedDate || agr.createdAt);
        if (!Number.isNaN(ts)) {
          const ageDays = (referenceNow - ts) / 86_400_000;
          if (dateRange === '30d' && ageDays > 30) return false;
          if (dateRange === 'year' && ageDays > 365) return false;
        }
      }

      if (!query.trim()) return true;
      const hay =
        `${shortLeaseCode(agr.id)} ${agr.parcelReference ?? ''} ${agr.plotTitle ?? ''} ${agr.farmerName ?? ''} ${agr.farmerPhone ?? ''}`.toLowerCase();
      return hay.includes(query.trim().toLowerCase());
    });
  }, [earnedAgreements, statusChip, dateRange, query, referenceNow]);

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>Transactions</h1>
          <p className="cl-page-subtitle">
            Track recorded lease income, held escrow funds, and completed payouts in LKR.
          </p>
        </div>
        <span className="cl-region-pill">
          <Sun className="h-4 w-4 text-[#d69e2e]" aria-hidden="true" />
          {resolveUserRegionLabel(snapshot, currentUserId, 'landowner')}
        </span>
      </div>

      {/* Main Card: Lease Earnings & Payout Ledger (Mockup 6) */}
      <section className="cl-card grid gap-4">
        <h2 className="text-lg">Lease Earnings &amp; Payout Ledger</h2>

        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b7566]"
              aria-hidden="true"
            />
            <input
              className="cl-input pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search lease ID or plot reference..."
            />
          </div>
          <Dropdown
            aria-label="Filter by date range"
            className="w-full min-w-0 md:col-span-3"
            value={dateRange}
            onChange={(val) => setDateRange(val as 'all' | '30d' | 'year')}
            options={[
              { value: 'all', label: 'All Dates' },
              { value: '30d', label: 'Last 30 Days' },
              { value: 'year', label: 'Past 12 Months' },
            ]}
          />
          <Dropdown
            aria-label="Filter by payment status"
            className="w-full min-w-0 md:col-span-3"
            value={statusChip}
            onChange={(val) => setStatusChip(val as 'all' | 'held' | 'released' | 'paid_out')}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'held', label: 'Held' },
              { value: 'released', label: 'Released' },
              { value: 'paid_out', label: 'Paid Out' },
            ]}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', 'All Records'],
              ['held', 'Held'],
              ['released', 'Released'],
              ['paid_out', 'Paid Out'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusChip(id)}
              className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition ${
                statusChip === id
                  ? 'border-[#4c8c3a]/40 bg-[#e6f3e3] text-[#1f5c2d]'
                  : 'border-[#0f4021]/15 bg-white text-[#4a5347] hover:bg-[#faf8f2]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="cl-table-wrap">
          <table className="cl-table">
            <thead>
              <tr>
                <th>Lease / Plot</th>
                <th>Tenant Farmer</th>
                <th>Date</th>
                <th>Amount</th>
                <th>Payment Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredLedger.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-sm text-[#5d6658]">
                    No lease payout records match your filter.
                  </td>
                </tr>
              ) : (
                filteredLedger.map((agr) => {
                  const status = ledgerStatusFor(agr);
                  const expanded = selectedReceiptId === agr.id;
                  return (
                    <tr key={agr.id}>
                      <td className="font-semibold text-[#17231a]">
                        {shortLeaseCode(agr.id)} · {agr.parcelReference || agr.plotTitle}
                      </td>
                      <td className="text-[#4a5347]">
                        {formatPersonContact(agr.farmerName, agr.farmerPhone, 'Tenant Farmer')}
                      </td>
                      <td className="text-[#4a5347]">
                        {formatShortDate(agr.agreedDate || agr.startDate)}
                      </td>
                      <td className="font-bold text-[#17231a]">
                        {agr.fixedAmountLkr > 0
                          ? `+ LKR ${Math.round(agr.fixedAmountLkr).toLocaleString()}`
                          : `${agr.profitSharePercentage}% share`}
                      </td>
                      <td>
                        {status === 'held' ? (
                          <Badge variant="warning">Held</Badge>
                        ) : (
                          <Badge variant="success">Paid Out</Badge>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => setSelectedReceiptId(expanded ? null : agr.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#1f5c2d] hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          {status === 'held' ? 'Policy Info' : 'View Receipt'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {selectedReceiptId ? (
          <div className="rounded-2xl border border-[#0f4021]/10 bg-[#faf8f2] p-4 text-xs text-[#3a4439]">
            <p className="font-semibold text-[#0f4021]">
              Agreement Record {shortLeaseCode(selectedReceiptId)}
            </p>
            <p className="mt-1">
              Lease terms are recorded against the verified plot agreement. External payment gateway
              settlement is handled by the Payment module once connected.
            </p>
          </div>
        ) : null}
      </section>

      {/* Bottom Card: Pending Lease Offers (Not Yet Earned) (Mockup 6) */}
      <section className="cl-card grid gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#17231a]">
            Pending Lease Offers (Not Yet Earned)
          </h3>
          <span className="cl-badge cl-badge-amber">Awaiting Approval</span>
        </div>
        {pendingOffers.length === 0 ? (
          <p className="text-xs text-[#5d6658]">No pending lease offers awaiting approval.</p>
        ) : (
          <div className="grid gap-1.5">
            {pendingOffers.map((offer) => (
              <p key={offer.id} className="text-xs text-[#5d6658]">
                {shortLeaseCode(offer.id)} · {offer.parcelReference || offer.plotTitle} ·{' '}
                {offer.fixedAmountLkr > 0
                  ? `LKR ${Math.round(offer.fixedAmountLkr).toLocaleString()} offered`
                  : `${offer.profitSharePercentage}% profit share offered`}{' '}
                · awaiting landowner approval, not earned, not paid
              </p>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
