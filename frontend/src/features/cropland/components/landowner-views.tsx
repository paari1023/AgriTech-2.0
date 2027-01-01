'use client';

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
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
  Upload,
  User,
  Users,
} from 'lucide-react';
import { Badge, Button, Dropdown } from '@/components/ui';
import { GoogleAddressPicker } from '@/components/maps/google-address-picker';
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
} from '../lib/format';
import {
  ALLOWED_LAND_DOCUMENT_MIME_TYPES,
  MAX_LAND_DOCUMENT_BYTES,
  agreementDecisionSchema,
  createPlotSchema,
  plotAvailabilitySchema,
  updatePlotDetailsSchema,
  uploadPlotDocumentSchema,
  type PlotDocumentUploadPayload,
} from '../schemas';
import {
  useDecideLeaseAgreement,
  useRegisterLandPlot,
  useSetPlotAvailability,
  useUpdateLandPlotDetails,
  useUploadPlotDocument,
} from '../api/hooks';
import { ConfirmActionDialog } from './confirm-action-dialog';

export type LandownerPageId = 'overview' | 'plots' | 'leases' | 'transactions' | 'profile';

function shortLeaseCode(id: string): string {
  return `LSE-${id.slice(0, 6).toUpperCase()}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected document file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected document file.'));
    reader.readAsDataURL(file);
  });
}

function isSameUser(a: string | undefined, b: string | undefined): boolean {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
}

function composeThreeLineAddress(
  line1: string,
  line2: string,
  city: string,
  postal: string,
): string {
  return [line1, line2, city, postal]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
}

function validateSelectedDocFile(file: File): string | null {
  if (
    !ALLOWED_LAND_DOCUMENT_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_LAND_DOCUMENT_MIME_TYPES)[number],
    )
  ) {
    return 'Only PDF, JPEG, PNG, and WebP land verification files are supported.';
  }
  if (file.size === 0) {
    return 'The selected document file is empty.';
  }
  if (file.size > MAX_LAND_DOCUMENT_BYTES) {
    return 'Document file must be 5 MB or smaller.';
  }
  return null;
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
      return plot.landRegistrationDocName && plot.landOwnershipDocName
        ? { label: 'Pending Verification', tone: 'cl-badge-amber' }
        : { label: 'Upload Documents', tone: 'cl-badge-amber' };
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
    () => snapshot.plots.filter((p) => isSameUser(p.ownerId, currentUserId)),
    [snapshot.plots, currentUserId],
  );
  const ownerAgreements = useMemo(
    () =>
      snapshot.agreements.filter(
        (a) =>
          isSameUser(a.plotOwnerId, currentUserId) || ownPlots.some((plot) => plot.id === a.landId),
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
  const missingDocsPlots = useMemo(
    () =>
      ownPlots.filter(
        (p) =>
          p.verificationStatus !== 'verified' &&
          p.verificationStatus !== 'rejected' &&
          (!p.landRegistrationDocName || !p.landOwnershipDocName),
      ),
    [ownPlots],
  );
  const pendingApprovalPlots = useMemo(
    () =>
      ownPlots.filter(
        (p) =>
          p.verificationStatus !== 'verified' &&
          p.verificationStatus !== 'rejected' &&
          Boolean(p.landRegistrationDocName && p.landOwnershipDocName),
      ),
    [ownPlots],
  );
  const rejectedPlots = useMemo(
    () => ownPlots.filter((p) => p.verificationStatus === 'rejected'),
    [ownPlots],
  );
  const pendingVerificationPlots = ownPlots.length - verifiedPlots.length;

  const verificationSummarySub = useMemo(() => {
    if (ownPlots.length === 0) return 'Register a plot to verify';
    if (verifiedPlots.length === ownPlots.length) return 'All plots dual-verified';
    const parts: string[] = [];
    if (missingDocsPlots.length > 0) parts.push(`${missingDocsPlots.length} missing docs`);
    if (pendingApprovalPlots.length > 0)
      parts.push(`${pendingApprovalPlots.length} pending approval`);
    if (rejectedPlots.length > 0) parts.push(`${rejectedPlots.length} rejected`);
    return parts.join(' · ') || 'Land Registry & Environmental';
  }, [
    ownPlots.length,
    verifiedPlots.length,
    missingDocsPlots.length,
    pendingApprovalPlots.length,
    rejectedPlots.length,
  ]);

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
            {ownPlots.length === 0
              ? 'No Plots Yet'
              : `${verifiedPlots.length}/${ownPlots.length} Verified`}
          </p>
          <p className="cl-kpi-sub">{verificationSummarySub}</p>
        </article>
      </section>

      {/* Recent Land Plots & Lease Activity Table */}
      <section className="cl-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg">Recent Land Plots &amp; Lease Activity</h2>
          <button type="button" className="cl-btn-link" onClick={() => onNavigate('plots')}>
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
                        {plot.title}
                        {plot.parcelReference ? ` · ${plot.parcelReference}` : ''}
                      </td>
                      <td className="text-[#4a5347]">
                        {plot.locationAddress} ·{' '}
                        {formatExtentWithUnit(plot.extent, plot.extentUnit)}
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
  const updatePlotDetailsMutation = useUpdateLandPlotDetails();
  const setAvailabilityMutation = useSetPlotAvailability();
  const uploadPlotDocumentMutation = useUploadPlotDocument();
  const ownPlots = useMemo(
    () => snapshot.plots.filter((p) => isSameUser(p.ownerId, currentUserId)),
    [snapshot.plots, currentUserId],
  );
  const activeLeases = useMemo(
    () => snapshot.agreements.filter((a) => a.status === 'active'),
    [snapshot.agreements],
  );

  const [showRegisterForm, setShowRegisterForm] = useState(ownPlots.length === 0);
  const [regionId, setRegionId] = useState(snapshot.regions[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [addressInputMode, setAddressInputMode] = useState<'address' | 'map'>('address');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [addressCity, setAddressCity] = useState('');
  const [addressPostalCode, setAddressPostalCode] = useState('');
  const [mapAddress, setMapAddress] = useState('');
  const [locationPlaceId, setLocationPlaceId] = useState('');
  const [extent, setExtent] = useState('2.5');
  const [extentUnit, setExtentUnit] = useState<ExtentUnit>('acres');
  const [soilType, setSoilType] = useState<SoilType>('loamy');
  const [irrigationSource, setIrrigationSource] = useState<IrrigationSource>('canal');
  const [leaseRateLkr, setLeaseRateLkr] = useState('65000');
  const [minLeaseMonths, setMinLeaseMonths] = useState('4');
  const [maxLeaseMonths, setMaxLeaseMonths] = useState('18');
  const [description, setDescription] = useState('');
  const [regDocFile, setRegDocFile] = useState<File | null>(null);
  const [ownDocFile, setOwnDocFile] = useState<File | null>(null);
  const regDocInputRef = useRef<HTMLInputElement | null>(null);
  const ownDocInputRef = useRef<HTMLInputElement | null>(null);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'regionId' | 'title' | 'locationAddress', string>>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [busyPlotId, setBusyPlotId] = useState<string | null>(null);
  const [expandedPlotId, setExpandedPlotId] = useState<string | null>(null);
  const [editingTermsPlotId, setEditingTermsPlotId] = useState<string | null>(null);
  const [editLeaseRateLkr, setEditLeaseRateLkr] = useState('');
  const [editMinLeaseMonths, setEditMinLeaseMonths] = useState('');
  const [editMaxLeaseMonths, setEditMaxLeaseMonths] = useState('');
  const [editTermsError, setEditTermsError] = useState('');
  const [editingDetailsPlotId, setEditingDetailsPlotId] = useState<string | null>(null);
  const [editRegionId, setEditRegionId] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editAddressMode, setEditAddressMode] = useState<'address' | 'map'>('address');
  const [editAddressLine1, setEditAddressLine1] = useState('');
  const [editAddressLine2, setEditAddressLine2] = useState('');
  const [editAddressCity, setEditAddressCity] = useState('');
  const [editAddressPostalCode, setEditAddressPostalCode] = useState('');
  const [editMapAddress, setEditMapAddress] = useState('');
  const [editLocationPlaceId, setEditLocationPlaceId] = useState('');
  const [editExtent, setEditExtent] = useState('');
  const [editExtentUnit, setEditExtentUnit] = useState<ExtentUnit>('acres');
  const [editSoilType, setEditSoilType] = useState<SoilType>('loamy');
  const [editIrrigationSource, setEditIrrigationSource] = useState<IrrigationSource>('canal');
  const [editDescription, setEditDescription] = useState('');
  const [editRegDocFile, setEditRegDocFile] = useState<File | null>(null);
  const [editOwnDocFile, setEditOwnDocFile] = useState<File | null>(null);
  const editRegDocInputRef = useRef<HTMLInputElement | null>(null);
  const editOwnDocInputRef = useRef<HTMLInputElement | null>(null);
  const [editDetailsError, setEditDetailsError] = useState('');
  const [pendingUnlistPlot, setPendingUnlistPlot] = useState<LandPlot | null>(null);
  const [uploadingDocsPlotId, setUploadingDocsPlotId] = useState<string | null>(null);
  const [documentType, setDocumentType] = useState<'land_registration' | 'land_ownership'>(
    'land_registration',
  );
  const [selectedDocFile, setSelectedDocFile] = useState<File | null>(null);
  const [uploadDocError, setUploadDocError] = useState('');
  const docFileInputRef = useRef<HTMLInputElement | null>(null);

  const hasRegions = snapshot.regions.length > 0;
  const clearFieldError = (field: 'regionId' | 'title' | 'locationAddress') => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  async function toDocumentPayload(
    file: File | null,
  ): Promise<PlotDocumentUploadPayload | undefined> {
    if (!file) return undefined;
    const fileDataUrl = await readFileAsDataUrl(file);
    return {
      fileName: file.name,
      mimeType: file.type as (typeof ALLOWED_LAND_DOCUMENT_MIME_TYPES)[number],
      fileDataUrl,
    };
  }

  async function handleRegisterPlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    setFieldErrors({});
    if (!hasRegions) {
      setFormError(
        'Agro-ecological regions could not be loaded. Refresh the workspace before registering a plot.',
      );
      return;
    }
    const resolvedLocationAddress =
      addressInputMode === 'map'
        ? mapAddress.trim()
        : composeThreeLineAddress(addressLine1, addressLine2, addressCity, addressPostalCode);

    if (addressInputMode === 'address' && (!addressLine1.trim() || !addressCity.trim())) {
      setFieldErrors({
        locationAddress: 'Enter Street Address Line 1 and City / Town, or switch to Select on Map.',
      });
      setFormError('Enter Street Address Line 1 and City / Town, or switch to Select on Map.');
      return;
    }

    setSubmitting(true);
    try {
      const landRegistrationDoc = await toDocumentPayload(regDocFile);
      const landOwnershipDoc = await toDocumentPayload(ownDocFile);
      const parsed = createPlotSchema.safeParse({
        regionId,
        title,
        locationAddress: resolvedLocationAddress,
        addressLine1: addressInputMode === 'address' ? addressLine1.trim() : '',
        addressLine2: addressInputMode === 'address' ? addressLine2.trim() : '',
        addressCity: addressInputMode === 'address' ? addressCity.trim() : '',
        addressPostalCode: addressInputMode === 'address' ? addressPostalCode.trim() : '',
        locationPlaceId: addressInputMode === 'map' ? locationPlaceId : '',
        extent: Number(extent),
        extentUnit,
        soilType,
        irrigationSource,
        description,
        leaseRateLkr: Number(leaseRateLkr || '0'),
        minLeaseMonths: Number(minLeaseMonths),
        maxLeaseMonths: Number(maxLeaseMonths),
        landRegistrationDoc,
        landOwnershipDoc,
      });
      if (!parsed.success) {
        const nextFieldErrors: Partial<Record<'regionId' | 'title' | 'locationAddress', string>> =
          {};
        for (const issue of parsed.error.issues) {
          const key = issue.path[0];
          if (
            (key === 'regionId' || key === 'title' || key === 'locationAddress') &&
            !nextFieldErrors[key]
          ) {
            nextFieldErrors[key] = issue.message;
          }
        }
        setFieldErrors(nextFieldErrors);
        setFormError(parsed.error.issues[0]?.message ?? 'Please check all land plot fields.');
        return;
      }
      await registerPlotMutation.mutateAsync(parsed.data);
      setTitle('');
      setAddressLine1('');
      setAddressLine2('');
      setAddressCity('');
      setAddressPostalCode('');
      setMapAddress('');
      setLocationPlaceId('');
      setDescription('');
      setRegDocFile(null);
      setOwnDocFile(null);
      if (regDocInputRef.current) regDocInputRef.current.value = '';
      if (ownDocInputRef.current) ownDocInputRef.current.value = '';
      setFieldErrors({});
      setShowRegisterForm(false);
      onNotice(
        landRegistrationDoc && landOwnershipDoc
          ? 'Land plot registered with verification documents and automatically verified.'
          : 'Land plot registered. Upload your Land Registration and Land Ownership documents to complete verification.',
      );
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setSubmitting(false);
    }
  }

  function openEditPlotDetails(plot: LandPlot) {
    if (editingDetailsPlotId === plot.id) {
      setEditingDetailsPlotId(null);
      return;
    }
    setEditingDetailsPlotId(plot.id);
    setExpandedPlotId(null);
    setEditingTermsPlotId(null);
    setUploadingDocsPlotId(null);
    setEditRegionId(plot.regionId);
    setEditTitle(plot.title);
    const hasStructured = Boolean(plot.addressLine1 || plot.addressCity);
    setEditAddressMode(hasStructured ? 'address' : plot.locationPlaceId ? 'map' : 'address');
    setEditAddressLine1(plot.addressLine1 || plot.locationAddress || '');
    setEditAddressLine2(plot.addressLine2 || '');
    setEditAddressCity(plot.addressCity || '');
    setEditAddressPostalCode(plot.addressPostalCode || '');
    setEditMapAddress(plot.locationAddress || '');
    setEditLocationPlaceId(plot.locationPlaceId || '');
    setEditExtent(String(plot.extent));
    setEditExtentUnit(plot.extentUnit);
    setEditSoilType(plot.soilType);
    setEditIrrigationSource(plot.irrigationSource);
    setEditDescription(plot.description || '');
    setEditRegDocFile(null);
    setEditOwnDocFile(null);
    setEditDetailsError('');
    if (editRegDocInputRef.current) editRegDocInputRef.current.value = '';
    if (editOwnDocInputRef.current) editOwnDocInputRef.current.value = '';
  }

  async function handleSavePlotDetails(event: FormEvent<HTMLFormElement>, plot: LandPlot) {
    event.preventDefault();
    setEditDetailsError('');
    const resolvedAddress =
      editAddressMode === 'map'
        ? editMapAddress.trim()
        : composeThreeLineAddress(
            editAddressLine1,
            editAddressLine2,
            editAddressCity,
            editAddressPostalCode,
          );
    if (editAddressMode === 'address' && !editAddressLine1.trim()) {
      setEditDetailsError('Enter Street Address Line 1 or switch to Select on Map.');
      return;
    }
    setBusyPlotId(plot.id);
    try {
      const landRegistrationDoc = await toDocumentPayload(editRegDocFile);
      const landOwnershipDoc = await toDocumentPayload(editOwnDocFile);
      const parsed = updatePlotDetailsSchema.safeParse({
        regionId: editRegionId,
        title: editTitle,
        locationAddress: resolvedAddress,
        addressLine1: editAddressMode === 'address' ? editAddressLine1.trim() : '',
        addressLine2: editAddressMode === 'address' ? editAddressLine2.trim() : '',
        addressCity: editAddressMode === 'address' ? editAddressCity.trim() : '',
        addressPostalCode: editAddressMode === 'address' ? editAddressPostalCode.trim() : '',
        locationPlaceId: editAddressMode === 'map' ? editLocationPlaceId : '',
        extent: Number(editExtent),
        extentUnit: editExtentUnit,
        soilType: editSoilType,
        irrigationSource: editIrrigationSource,
        description: editDescription,
        leaseRateLkr: plot.leaseRateLkr,
        minLeaseMonths: plot.minLeaseMonths,
        maxLeaseMonths: plot.maxLeaseMonths,
        landRegistrationDoc,
        landOwnershipDoc,
      });
      if (!parsed.success) {
        setEditDetailsError(parsed.error.issues[0]?.message ?? 'Please check all plot fields.');
        return;
      }
      await updatePlotDetailsMutation.mutateAsync({ plotId: plot.id, payload: parsed.data });
      setEditingDetailsPlotId(null);
      setEditRegDocFile(null);
      setEditOwnDocFile(null);
      onNotice(`Updated details for "${parsed.data.title}".`);
      await onRefresh();
    } catch (problem) {
      setEditDetailsError(
        problem instanceof Error ? problem.message : 'Could not update land plot details.',
      );
      onError(problem);
    } finally {
      if (editRegDocInputRef.current) editRegDocInputRef.current.value = '';
      if (editOwnDocInputRef.current) editOwnDocInputRef.current.value = '';
      setBusyPlotId(null);
    }
  }

  function openEditLeaseTerms(plot: LandPlot) {
    setEditingTermsPlotId(plot.id);
    setExpandedPlotId(null);
    setEditingDetailsPlotId(null);
    setUploadingDocsPlotId(null);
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

  function resetDocFileInput() {
    if (docFileInputRef.current) {
      docFileInputRef.current.value = '';
    }
  }

  function openUploadDocuments(plotId: string) {
    setUploadingDocsPlotId((prev) => (prev === plotId ? null : plotId));
    setExpandedPlotId(null);
    setEditingDetailsPlotId(null);
    setEditingTermsPlotId(null);
    setDocumentType('land_registration');
    setSelectedDocFile(null);
    setUploadDocError('');
    resetDocFileInput();
  }

  function handleDocFileChange(event: ChangeEvent<HTMLInputElement>) {
    setUploadDocError('');
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedDocFile(null);
      return;
    }
    if (
      !ALLOWED_LAND_DOCUMENT_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_LAND_DOCUMENT_MIME_TYPES)[number],
      )
    ) {
      setSelectedDocFile(null);
      setUploadDocError('Only PDF, JPEG, PNG, and WebP land verification files are supported.');
      resetDocFileInput();
      return;
    }
    if (file.size === 0) {
      setSelectedDocFile(null);
      setUploadDocError('The selected document file is empty.');
      resetDocFileInput();
      return;
    }
    if (file.size > MAX_LAND_DOCUMENT_BYTES) {
      setSelectedDocFile(null);
      setUploadDocError('Document file must be 5 MB or smaller.');
      resetDocFileInput();
      return;
    }
    setSelectedDocFile(file);
  }

  async function handleUploadPlotDocument(event: FormEvent<HTMLFormElement>, plot: LandPlot) {
    event.preventDefault();
    setUploadDocError('');
    if (!selectedDocFile) {
      setUploadDocError('Select a Title Deed or Survey Plan file (PDF, JPG, PNG, or WebP).');
      return;
    }
    if (
      !ALLOWED_LAND_DOCUMENT_MIME_TYPES.includes(
        selectedDocFile.type as (typeof ALLOWED_LAND_DOCUMENT_MIME_TYPES)[number],
      )
    ) {
      setUploadDocError('Only PDF, JPEG, PNG, and WebP land verification files are supported.');
      setSelectedDocFile(null);
      resetDocFileInput();
      return;
    }
    if (selectedDocFile.size > MAX_LAND_DOCUMENT_BYTES) {
      setUploadDocError('Document file must be 5 MB or smaller.');
      setSelectedDocFile(null);
      resetDocFileInput();
      return;
    }
    setBusyPlotId(plot.id);
    try {
      const fileDataUrl = await readFileAsDataUrl(selectedDocFile);
      const parsed = uploadPlotDocumentSchema.safeParse({
        documentType,
        fileName: selectedDocFile.name,
        mimeType: selectedDocFile.type,
        fileDataUrl,
      });
      if (!parsed.success) {
        setUploadDocError(
          parsed.error.issues[0]?.message ?? 'Please select a valid verification document.',
        );
        return;
      }
      await uploadPlotDocumentMutation.mutateAsync({ plotId: plot.id, payload: parsed.data });
      setUploadingDocsPlotId(null);
      setSelectedDocFile(null);
      onNotice(
        `Land documents uploaded for "${plot.title}". Land Registry and Environmental verification are now approved.`,
      );
      await onRefresh();
    } catch (problem) {
      setUploadDocError(
        problem instanceof Error
          ? problem.message
          : 'Could not upload land verification documents.',
      );
      onError(problem);
    } finally {
      resetDocFileInput();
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
          {!hasRegions ? (
            <p className="cl-alert-box" role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              No agro-ecological regions are available. Refresh the workspace or try again before
              registering a land plot.
            </p>
          ) : null}
          {formError ? (
            <p className="cl-alert-box" role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {formError}
            </p>
          ) : null}
          <form
            noValidate
            className="grid gap-3.5 md:grid-cols-3"
            onSubmit={(e) => void handleRegisterPlot(e)}
          >
            <div className="grid gap-1">
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Agro-Ecological Region
                <select
                  className="cl-select"
                  value={regionId}
                  onChange={(e) => {
                    setRegionId(e.target.value);
                    clearFieldError('regionId');
                  }}
                  required
                  disabled={!hasRegions}
                  aria-invalid={Boolean(fieldErrors.regionId)}
                  aria-describedby={fieldErrors.regionId ? 'plot-region-error' : undefined}
                >
                  <option value="">Select an agro-ecological region</option>
                  {snapshot.regions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.regionName} ({r.season})
                    </option>
                  ))}
                </select>
              </label>
              {fieldErrors.regionId ? (
                <span
                  id="plot-region-error"
                  className="text-[11px] font-medium text-[#8d3e24]"
                  role="alert"
                >
                  {fieldErrors.regionId}
                </span>
              ) : null}
            </div>
            <div className="grid gap-1 md:col-span-2">
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Plot Title
                <input
                  className="cl-input"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    clearFieldError('title');
                  }}
                  placeholder="Kalawewa Left Bank Block B"
                  required
                  aria-invalid={Boolean(fieldErrors.title)}
                  aria-describedby={fieldErrors.title ? 'plot-title-error' : undefined}
                />
              </label>
              {fieldErrors.title ? (
                <span
                  id="plot-title-error"
                  className="text-[11px] font-medium text-[#8d3e24]"
                  role="alert"
                >
                  {fieldErrors.title}
                </span>
              ) : null}
            </div>
            <div className="grid gap-2.5 rounded-2xl border border-[#0f4021]/10 bg-[#faf8f2] p-3.5 md:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0f4021]">Location Address *</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={addressInputMode === 'address' ? 'cl-btn-primary' : 'cl-btn-outline'}
                    onClick={() => {
                      setAddressInputMode('address');
                      clearFieldError('locationAddress');
                    }}
                  >
                    Enter Address
                  </button>
                  <button
                    type="button"
                    className={addressInputMode === 'map' ? 'cl-btn-primary' : 'cl-btn-outline'}
                    onClick={() => {
                      setAddressInputMode('map');
                      clearFieldError('locationAddress');
                    }}
                  >
                    Select on Map
                  </button>
                </div>
              </div>
              {addressInputMode === 'address' ? (
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021] md:col-span-3">
                    Street Address Line 1 *
                    <input
                      className="cl-input"
                      value={addressLine1}
                      onChange={(e) => {
                        setAddressLine1(e.target.value);
                        clearFieldError('locationAddress');
                      }}
                      placeholder="Lot / parcel number, village, or road name"
                      required
                      aria-invalid={Boolean(fieldErrors.locationAddress)}
                      aria-describedby={
                        fieldErrors.locationAddress ? 'plot-location-error' : undefined
                      }
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                    Address Line 2 (Optional)
                    <input
                      className="cl-input"
                      value={addressLine2}
                      onChange={(e) => setAddressLine2(e.target.value)}
                      placeholder="Grama Niladhari / DS division"
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                    City / Town *
                    <input
                      className="cl-input"
                      value={addressCity}
                      onChange={(e) => {
                        setAddressCity(e.target.value);
                        clearFieldError('locationAddress');
                      }}
                      placeholder="e.g. Anuradhapura, Dambulla"
                      required
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                    Postal Code (Optional)
                    <input
                      className="cl-input"
                      value={addressPostalCode}
                      onChange={(e) => setAddressPostalCode(e.target.value)}
                      placeholder="e.g. 50000"
                    />
                  </label>
                </div>
              ) : (
                <GoogleAddressPicker
                  id="plot-register-map-location"
                  label="Search Location on Map *"
                  value={mapAddress}
                  placeholder="Search land plot address in Sri Lanka..."
                  showMapPin
                  onChange={(next) => {
                    setMapAddress(next.address);
                    setLocationPlaceId(next.placeId ?? '');
                    clearFieldError('locationAddress');
                  }}
                />
              )}
              {fieldErrors.locationAddress ? (
                <span
                  id="plot-location-error"
                  className="text-[11px] font-medium text-[#8d3e24]"
                  role="alert"
                >
                  {fieldErrors.locationAddress}
                </span>
              ) : null}
            </div>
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
            <div className="grid gap-3 rounded-2xl border border-[#0f4021]/10 bg-[#faf8f2] p-3.5 md:col-span-3 md:grid-cols-2">
              <div className="md:col-span-2">
                <p className="text-xs font-semibold text-[#0f4021]">
                  Verification Documents (Optional on registration — upload both to auto-verify)
                </p>
                <p className="mt-0.5 text-[11px] text-[#5d6658]">
                  Accepted formats: PDF, JPG, PNG, or WebP (max 5 MB each).
                </p>
              </div>
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Land Registration Document
                <input
                  ref={regDocInputRef}
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  aria-label="Land Registration Document"
                  className="cl-input"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (!file) {
                      setRegDocFile(null);
                      return;
                    }
                    const err = validateSelectedDocFile(file);
                    if (err) {
                      setFormError(err);
                      setRegDocFile(null);
                      if (regDocInputRef.current) regDocInputRef.current.value = '';
                      return;
                    }
                    setFormError('');
                    setRegDocFile(file);
                  }}
                />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Land Ownership Document
                <input
                  ref={ownDocInputRef}
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  aria-label="Land Ownership Document"
                  className="cl-input"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (!file) {
                      setOwnDocFile(null);
                      return;
                    }
                    const err = validateSelectedDocFile(file);
                    if (err) {
                      setFormError(err);
                      setOwnDocFile(null);
                      if (ownDocInputRef.current) ownDocInputRef.current.value = '';
                      return;
                    }
                    setFormError('');
                    setOwnDocFile(file);
                  }}
                />
              </label>
            </div>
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
              <button type="submit" disabled={submitting || !hasRegions} className="cl-btn-primary">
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
          const isEditingDetails = editingDetailsPlotId === plot.id;
          const isUploadingDocs = uploadingDocsPlotId === plot.id;
          return (
            <article
              key={plot.id}
              className="cl-card grid cursor-pointer gap-3.5 transition-colors hover:border-[#0f4021]/30"
              onClick={(event) => {
                const target = event.target as HTMLElement | null;
                if (target?.closest('button, a, input, select, textarea, form, label')) {
                  return;
                }
                setEditingDetailsPlotId(null);
                setEditingTermsPlotId(null);
                setUploadingDocsPlotId(null);
                setExpandedPlotId((prev) => (prev === plot.id ? null : plot.id));
              }}
            >
              <div>
                <h3 className="text-lg font-bold text-[#17231a]">
                  {plot.title}
                  {plot.parcelReference ? ` · ${plot.parcelReference}` : ''}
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
                      <strong className="font-semibold tabular-nums">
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
                  {!isVerified ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openUploadDocuments(plot.id)}
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      {isUploadingDocs ? 'Close Upload' : 'Upload Land Documents'}
                    </Button>
                  ) : null}
                  <Button variant="outline" size="sm" onClick={() => openEditPlotDetails(plot)}>
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    {isEditingDetails ? 'Close Edit' : 'Edit Details'}
                  </Button>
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
                  ) : null}
                </div>
              </div>

              {isUploadingDocs && !isVerified ? (
                <form
                  className="grid gap-3 rounded-2xl border border-[#0f4021]/15 bg-[#faf8f2] p-4 sm:grid-cols-2"
                  onSubmit={(e) => void handleUploadPlotDocument(e, plot)}
                >
                  <div className="sm:col-span-2">
                    <p className="text-sm font-semibold text-[#0f4021]">
                      Upload Land Verification Documents
                    </p>
                    <p className="mt-0.5 text-xs text-[#5d6658]">
                      Upload your Title Deed or Survey Plan (PDF, JPG, PNG, or WebP, max 5 MB) to
                      complete Land Registry and Environmental verification for &ldquo;{plot.title}
                      &rdquo;.
                    </p>
                  </div>
                  {uploadDocError ? (
                    <p className="cl-alert-box sm:col-span-2" role="alert">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {uploadDocError}
                    </p>
                  ) : null}
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                    Document Type
                    <select
                      className="cl-select"
                      value={documentType}
                      onChange={(e) =>
                        setDocumentType(e.target.value as 'land_registration' | 'land_ownership')
                      }
                      disabled={busyPlotId === plot.id}
                    >
                      <option value="land_registration">Land Registration Document</option>
                      <option value="land_ownership">Land Ownership Document</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                    Verification File (PDF / Image, max 5 MB)
                    <input
                      ref={docFileInputRef}
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      aria-label="Land verification document file"
                      className="cl-input"
                      onChange={handleDocFileChange}
                      disabled={busyPlotId === plot.id}
                    />
                  </label>
                  {selectedDocFile ? (
                    <p className="text-xs text-[#3a4439] sm:col-span-2">
                      Selected: <strong>{selectedDocFile.name}</strong> (
                      {(selectedDocFile.size / 1024).toFixed(1)} KB)
                    </p>
                  ) : null}
                  <div className="flex justify-end gap-2 sm:col-span-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setUploadingDocsPlotId(null);
                        setSelectedDocFile(null);
                        setUploadDocError('');
                        resetDocFileInput();
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={busyPlotId === plot.id}>
                      {busyPlotId === plot.id ? 'Uploading & Verifying…' : 'Upload & Verify Plot'}
                    </Button>
                  </div>
                </form>
              ) : null}

              {isEditingDetails ? (
                <form
                  className="grid gap-3 rounded-2xl border border-[#0f4021]/15 bg-[#faf8f2] p-4 md:grid-cols-3"
                  onSubmit={(e) => void handleSavePlotDetails(e, plot)}
                >
                  <div className="md:col-span-3">
                    <p className="text-sm font-semibold text-[#0f4021]">Edit Land Plot Details</p>
                    <p className="mt-0.5 text-xs text-[#5d6658]">
                      Update plot details, location address, or replace verification documents.
                    </p>
                  </div>
                  {editDetailsError ? (
                    <p className="cl-alert-box md:col-span-3" role="alert">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {editDetailsError}
                    </p>
                  ) : null}
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                    Agro-Ecological Region
                    <select
                      className="cl-select"
                      value={editRegionId}
                      onChange={(e) => setEditRegionId(e.target.value)}
                      required
                    >
                      {snapshot.regions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.regionName} ({r.season})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021] md:col-span-2">
                    Plot Title
                    <input
                      className="cl-input"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      required
                    />
                  </label>
                  <div className="grid gap-2.5 rounded-xl border border-[#0f4021]/10 bg-white p-3 md:col-span-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0f4021]">Location Address</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className={
                            editAddressMode === 'address' ? 'cl-btn-primary' : 'cl-btn-outline'
                          }
                          onClick={() => setEditAddressMode('address')}
                        >
                          Enter Address
                        </button>
                        <button
                          type="button"
                          className={
                            editAddressMode === 'map' ? 'cl-btn-primary' : 'cl-btn-outline'
                          }
                          onClick={() => setEditAddressMode('map')}
                        >
                          Select on Map
                        </button>
                      </div>
                    </div>
                    {editAddressMode === 'address' ? (
                      <div className="grid gap-2.5 md:grid-cols-3">
                        <label className="grid gap-1 text-xs font-semibold text-[#0f4021] md:col-span-3">
                          Street Address Line 1 *
                          <input
                            className="cl-input"
                            value={editAddressLine1}
                            onChange={(e) => setEditAddressLine1(e.target.value)}
                            required
                          />
                        </label>
                        <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                          Address Line 2 (Optional)
                          <input
                            className="cl-input"
                            value={editAddressLine2}
                            onChange={(e) => setEditAddressLine2(e.target.value)}
                          />
                        </label>
                        <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                          City / Town
                          <input
                            className="cl-input"
                            value={editAddressCity}
                            onChange={(e) => setEditAddressCity(e.target.value)}
                          />
                        </label>
                        <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                          Postal Code (Optional)
                          <input
                            className="cl-input"
                            value={editAddressPostalCode}
                            onChange={(e) => setEditAddressPostalCode(e.target.value)}
                          />
                        </label>
                      </div>
                    ) : (
                      <GoogleAddressPicker
                        id={`edit-plot-map-${plot.id}`}
                        label="Search Location on Map *"
                        value={editMapAddress}
                        placeholder="Search land plot address in Sri Lanka..."
                        showMapPin
                        onChange={(next) => {
                          setEditMapAddress(next.address);
                          setEditLocationPlaceId(next.placeId ?? '');
                        }}
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                      Extent
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        className="cl-input"
                        value={editExtent}
                        onChange={(e) => setEditExtent(e.target.value)}
                        required
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                      Unit
                      <select
                        className="cl-select"
                        value={editExtentUnit}
                        onChange={(e) => setEditExtentUnit(e.target.value as ExtentUnit)}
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
                      value={editSoilType}
                      onChange={(e) => setEditSoilType(e.target.value as SoilType)}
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
                      value={editIrrigationSource}
                      onChange={(e) => setEditIrrigationSource(e.target.value as IrrigationSource)}
                    >
                      {Object.entries(IRRIGATION_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid gap-2.5 rounded-xl border border-[#0f4021]/10 bg-white p-3 md:col-span-3 md:grid-cols-2">
                    <div className="md:col-span-2">
                      <p className="text-xs font-semibold text-[#0f4021]">
                        Verification Documents (Upload or Replace)
                      </p>
                    </div>
                    <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                      Land Registration Document{' '}
                      <span className="font-normal text-[#5d6658]">
                        ({plot.landRegistrationDocName || 'Not uploaded'})
                      </span>
                      <input
                        ref={editRegDocInputRef}
                        type="file"
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        aria-label="Edit Land Registration Document"
                        className="cl-input"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          if (!file) {
                            setEditRegDocFile(null);
                            return;
                          }
                          const err = validateSelectedDocFile(file);
                          if (err) {
                            setEditDetailsError(err);
                            setEditRegDocFile(null);
                            if (editRegDocInputRef.current) editRegDocInputRef.current.value = '';
                            return;
                          }
                          setEditDetailsError('');
                          setEditRegDocFile(file);
                        }}
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                      Land Ownership Document{' '}
                      <span className="font-normal text-[#5d6658]">
                        ({plot.landOwnershipDocName || 'Not uploaded'})
                      </span>
                      <input
                        ref={editOwnDocInputRef}
                        type="file"
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        aria-label="Edit Land Ownership Document"
                        className="cl-input"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          if (!file) {
                            setEditOwnDocFile(null);
                            return;
                          }
                          const err = validateSelectedDocFile(file);
                          if (err) {
                            setEditDetailsError(err);
                            setEditOwnDocFile(null);
                            if (editOwnDocInputRef.current) editOwnDocInputRef.current.value = '';
                            return;
                          }
                          setEditDetailsError('');
                          setEditOwnDocFile(file);
                        }}
                      />
                    </label>
                  </div>
                  <label className="grid gap-1 text-xs font-semibold text-[#0f4021] md:col-span-3">
                    Plot Description &amp; Boundary Notes
                    <textarea
                      rows={2}
                      className="cl-textarea"
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                    />
                  </label>
                  <div className="flex justify-end gap-2 md:col-span-3">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingDetailsPlotId(null)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={busyPlotId === plot.id}>
                      {busyPlotId === plot.id ? 'Saving…' : 'Save Plot Details'}
                    </Button>
                  </div>
                </form>
              ) : null}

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
                    <Button variant="outline" size="sm" onClick={() => setEditingTermsPlotId(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={busyPlotId === plot.id}>
                      {busyPlotId === plot.id ? 'Saving…' : 'Save Lease Terms'}
                    </Button>
                  </div>
                </form>
              ) : null}

              {isExpanded && !isEditingDetails && !isEditingTerms && !isUploadingDocs ? (
                <div className="grid gap-4 rounded-2xl border border-[#0f4021]/15 bg-[#faf8f2] p-4 text-xs text-[#3a4439]">
                  {/* Read-only Plot Details Section */}
                  <div className="grid gap-2.5">
                    <p className="text-sm font-semibold text-[#0f4021]">Land Plot Details</p>
                    <dl className="grid gap-2.5 rounded-xl border border-[#0f4021]/10 bg-white p-3.5 sm:grid-cols-3">
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Agro-Ecological Region</dt>
                        <dd className="mt-0.5">{plot.regionName || 'Registered Region'}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-semibold text-[#0f4021]">Location Address</dt>
                        <dd className="mt-0.5">{plot.locationAddress}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Extent</dt>
                        <dd className="mt-0.5">
                          {formatExtentWithUnit(plot.extent, plot.extentUnit)}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Soil Type</dt>
                        <dd className="mt-0.5">
                          {SOIL_TYPE_LABELS[plot.soilType] || plot.soilType}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Irrigation Source</dt>
                        <dd className="mt-0.5">
                          {IRRIGATION_LABELS[plot.irrigationSource] || plot.irrigationSource}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Land Registration Document</dt>
                        <dd className="mt-0.5">{plot.landRegistrationDocName || 'Not uploaded'}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Land Ownership Document</dt>
                        <dd className="mt-0.5">{plot.landOwnershipDocName || 'Not uploaded'}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Registered On</dt>
                        <dd className="mt-0.5">{formatShortDate(plot.createdAt)}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Land Registry Review</dt>
                        <dd className="mt-0.5">
                          {formatStatusBadge(plot.ownershipStatus)}
                          {plot.ownershipNotes ? ` — ${plot.ownershipNotes}` : ''}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="font-semibold text-[#0f4021]">Environmental Review</dt>
                        <dd className="mt-0.5">
                          {formatStatusBadge(plot.suitabilityStatus)}
                          {plot.suitabilityNotes ? ` — ${plot.suitabilityNotes}` : ''}
                        </dd>
                      </div>
                      {plot.description ? (
                        <div className="sm:col-span-3">
                          <dt className="font-semibold text-[#0f4021]">
                            Description &amp; Boundary Notes
                          </dt>
                          <dd className="mt-0.5">{plot.description}</dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>

                  {/* Read-only Lease Terms Section */}
                  <div className="grid gap-2.5">
                    <p className="text-sm font-semibold text-[#0f4021]">Lease Terms</p>
                    <dl className="grid gap-2.5 rounded-xl border border-[#0f4021]/10 bg-white p-3.5 sm:grid-cols-3">
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Lease Rate</dt>
                        <dd className="mt-0.5 font-medium text-[#17231a]">
                          LKR {Math.round(plot.leaseRateLkr).toLocaleString()} / season
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Minimum Lease Months</dt>
                        <dd className="mt-0.5">{plot.minLeaseMonths} months</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0f4021]">Maximum Lease Months</dt>
                        <dd className="mt-0.5">{plot.maxLeaseMonths} months</dd>
                      </div>
                    </dl>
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
