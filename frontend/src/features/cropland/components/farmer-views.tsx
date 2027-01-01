'use client';

import { useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bug,
  Camera,
  CheckCircle2,
  Leaf,
  MapPin,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { Badge } from '@/components/ui';
import type {
  AgreementType,
  Crop,
  CroplandWorkspaceSnapshot,
  CultivationPlan,
  GrowthStage,
  HarvestStatus,
  LandAgreement,
  LeafDiscoloration,
  QualityGrade,
  SeasonCode,
} from '@/types/cropland';
import {
  AGREEMENT_TYPE_LABELS,
  DISCOLORATION_LABELS,
  formatStatusBadge,
  GROWTH_STAGE_LABELS,
  IRRIGATION_LABELS,
  OBSERVATION_STAGES,
  QUALITY_GRADE_LABELS,
  SEASON_OPTIONS,
  SOIL_TYPE_LABELS,
} from '../constants';
import {
  diagnosticBadgeVariant,
  firstNameOf,
  formatExtentUnit,
  formatExtentWithUnit,
  formatFileSizeKb,
  formatPersonContact,
  formatShortDate,
  resolveCropExtentUnit,
} from '../lib/format';
import { prepareLeafPhotoForUpload } from '../lib/image-compression';
import {
  createAgreementSchema,
  createCropSchema,
  cultivationPlanSchema,
  recordHarvestSchema,
  recordObservationSchema,
} from '../schemas';
import {
  useCreateCultivationPlan,
  useCropHarvests,
  useCropObservations,
  useCropTimeline,
  usePlotCropRecommendations,
  useRecordCropHarvest,
  useRecordCropObservation,
  useRegisterCrop,
  useRequestLeaseAgreement,
  useUpdateCultivationPlan,
  useWithdrawLeaseAgreement,
} from '../api/hooks';
import { ConfirmActionDialog } from './confirm-action-dialog';
import { CropLifecycleExtensionsPanel } from './crop-lifecycle-extensions';

export type FarmerPageId =
  'overview' | 'plans' | 'monitoring' | 'leasing' | 'transactions' | 'profile';

const OBSERVATION_STAGE_RANK: Record<Exclude<GrowthStage, 'harvested'>, number> = {
  germination: 1,
  vegetative: 2,
  flowering: 3,
  fruiting: 4,
  maturation: 5,
  harvest_ready: 6,
};

function defaultStageForCrop(stage?: GrowthStage): Exclude<GrowthStage, 'harvested'> {
  if (!stage || stage === 'harvested') return 'vegetative';
  return stage;
}

function daysBetween(startIso: string, endDate = new Date()): number {
  const start = Date.parse(`${startIso}T00:00:00Z`);
  if (Number.isNaN(start)) return 0;
  return Math.max(0, Math.floor((endDate.getTime() - start) / 86_400_000));
}

function daysUntil(targetIso: string, fromDate = new Date()): number {
  const target = Date.parse(`${targetIso}T00:00:00Z`);
  if (Number.isNaN(target)) return 0;
  return Math.ceil((target - fromDate.getTime()) / 86_400_000);
}

/* ============================================================================
 * 1. FARMER OVERVIEW (Mockup 2)
 * ============================================================================ */
export function FarmerOverviewView({
  userName,
  currentUserId,
  snapshot,
  onNavigate,
  onSelectCrop,
}: {
  userName: string;
  currentUserId: string;
  snapshot: CroplandWorkspaceSnapshot;
  onNavigate: (page: FarmerPageId) => void;
  onSelectCrop: (cropId: string) => void;
}) {
  const ownPlots = useMemo(
    () => snapshot.plots.filter((p) => p.ownerId === currentUserId),
    [snapshot.plots, currentUserId],
  );
  const activeLeases = useMemo(
    () => snapshot.agreements.filter((a) => a.farmerId === currentUserId && a.status === 'active'),
    [snapshot.agreements, currentUserId],
  );
  const farmerPlans = useMemo(
    () => snapshot.plans.filter((p) => p.farmerId === currentUserId),
    [snapshot.plans, currentUserId],
  );
  const approvedPlans = useMemo(
    () => farmerPlans.filter((p) => p.approvalStatus === 'approved'),
    [farmerPlans],
  );
  const pendingPlans = useMemo(
    () =>
      farmerPlans.filter((p) => p.approvalStatus === 'submitted' || p.approvalStatus === 'pending'),
    [farmerPlans],
  );
  const farmerCrops = useMemo(
    () => snapshot.crops.filter((c) => !c.farmerId || c.farmerId === currentUserId),
    [snapshot.crops, currentUserId],
  );
  const activeCrops = useMemo(
    () => farmerCrops.filter((c) => c.growthStage !== 'harvested'),
    [farmerCrops],
  );

  const primaryCrop = activeCrops[0] ?? farmerCrops[0];
  const primaryPlan =
    approvedPlans.find((p) => p.id === primaryCrop?.planId) ?? approvedPlans[0] ?? farmerPlans[0];

  const totalExpectedHarvestKg = useMemo(() => {
    if (activeCrops.length > 0) {
      return activeCrops.reduce((sum, c) => sum + (c.predictedYieldKg || 0), 0);
    }
    return approvedPlans.reduce((sum, p) => sum + (p.expectedYieldKg || 0), 0);
  }, [activeCrops, approvedPlans]);

  const nearestDaysToHarvest = useMemo(() => {
    if (activeCrops.length === 0) return null;
    return Math.min(...activeCrops.map((c) => Math.max(0, daysUntil(c.expectedHarvestDate))));
  }, [activeCrops]);

  const activeCropCountByPlotId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const crop of activeCrops) {
      const plotId = crop.landId || snapshot.plans.find((p) => p.id === crop.planId)?.landId || '';
      if (!plotId) continue;
      counts.set(plotId, (counts.get(plotId) ?? 0) + 1);
    }
    return counts;
  }, [activeCrops, snapshot.plans]);

  const uniqueActivePlots = useMemo(() => {
    const byId = new Map<
      string,
      {
        id: string;
        title: string;
        parcelReference?: string;
        locationAddress: string;
        extent: number;
        extentUnit: Crop['extentUnit'];
        ownership: 'Owned' | 'Leased';
        ownerContact?: string;
        cropCount: number;
      }
    >();

    for (const plot of ownPlots) {
      byId.set(plot.id, {
        id: plot.id,
        title: plot.title,
        parcelReference: plot.parcelReference,
        locationAddress: plot.locationAddress,
        extent: plot.extent,
        extentUnit: plot.extentUnit,
        ownership: 'Owned',
        cropCount: activeCropCountByPlotId.get(plot.id) ?? 0,
      });
    }

    for (const agr of activeLeases) {
      const existing = byId.get(agr.landId);
      if (existing) {
        if (existing.ownership === 'Leased') {
          existing.extent = Number((existing.extent + (agr.requestedExtent || 0)).toFixed(2));
        }
        continue;
      }
      const linkedPlot = snapshot.plots.find((p) => p.id === agr.landId);
      byId.set(agr.landId, {
        id: agr.landId,
        title: agr.plotTitle || linkedPlot?.title || 'Leased Plot',
        parcelReference: agr.parcelReference || linkedPlot?.parcelReference,
        locationAddress: linkedPlot?.locationAddress || '',
        extent: agr.requestedExtent,
        extentUnit: agr.extentUnit || linkedPlot?.extentUnit || 'acres',
        ownership: 'Leased',
        ownerContact:
          agr.plotOwnerName || agr.plotOwnerPhone
            ? formatPersonContact(agr.plotOwnerName, agr.plotOwnerPhone, 'Landowner')
            : undefined,
        cropCount: activeCropCountByPlotId.get(agr.landId) ?? 0,
      });
    }

    return Array.from(byId.values());
  }, [ownPlots, activeLeases, snapshot.plots, activeCropCountByPlotId]);

  const uniqueOwnedCount = useMemo(
    () => uniqueActivePlots.filter((p) => p.ownership === 'Owned').length,
    [uniqueActivePlots],
  );
  const uniqueLeasedCount = useMemo(
    () => uniqueActivePlots.filter((p) => p.ownership === 'Leased').length,
    [uniqueActivePlots],
  );
  const totalActivePlots = uniqueActivePlots.length;
  const elapsedPrimaryDays = primaryCrop
    ? Math.min(primaryCrop.daysToHarvest || 110, Math.max(1, daysBetween(primaryCrop.plantedDate)))
    : 0;

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>Welcome back, {firstNameOf(userName)}!</h1>
          <p className="cl-page-subtitle">
            Track your active leased plots, officer-approved cultivation plans, crop health alerts,
            and harvests.
          </p>
        </div>
      </div>

      {/* Active Cultivation Hero Card */}
      <section className="cl-hero-card" aria-label="Active cultivation spotlight">
        <div className="min-w-0 flex-1">
          <span className="cl-hero-eyebrow">
            <span className="cropland-live-dot" aria-hidden="true" />
            {primaryCrop ? 'ACTIVE CULTIVATION · IN PROGRESS' : 'READY FOR CULTIVATION'}
          </span>
          {primaryCrop ? (
            <>
              <p className="cl-hero-title">
                {primaryCrop.planTitle || 'Cultivation Plan'} · {primaryCrop.cropName} (
                {primaryCrop.variety}) · {primaryCrop.plotTitle || 'Assigned Plot'} (
                {formatExtentWithUnit(
                  primaryCrop.plantedExtent,
                  resolveCropExtentUnit(primaryCrop, snapshot.plots, snapshot.plans),
                )}
                )
              </p>
              <p className="cl-hero-meta">
                Officer Approved · Day {elapsedPrimaryDays} of {primaryCrop.daysToHarvest || 105} ·
                Next action: {primaryCrop.alertMessage || 'Continue scheduled field monitoring'}
              </p>
            </>
          ) : primaryPlan ? (
            <>
              <p className="cl-hero-title">
                {primaryPlan.title} · {primaryPlan.selectedCropName} ({primaryPlan.selectedVariety})
              </p>
              <p className="cl-hero-meta">
                Status: {formatStatusBadge(primaryPlan.approvalStatus)} · Plot:{' '}
                {primaryPlan.plotTitle || primaryPlan.landId} · Season: {primaryPlan.season}
              </p>
            </>
          ) : (
            <>
              <p className="cl-hero-title">Start your seasonal cultivation workflow</p>
              <p className="cl-hero-meta">
                Browse verified land plots to lease or submit a new cultivation plan for Agriculture
                Officer approval.
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            className="cl-btn-primary"
            onClick={() => {
              if (primaryCrop) onSelectCrop(primaryCrop.id);
              onNavigate('monitoring');
            }}
          >
            Log Crop Inspection
          </button>
          <button type="button" className="cl-btn-outline" onClick={() => onNavigate('plans')}>
            View Cultivation Plan
          </button>
        </div>
      </section>

      {/* 4 KPI Summary Cards */}
      <section className="cl-kpi-grid" aria-label="Farmer workspace summary">
        <article className="cl-kpi-card">
          <p className="cl-kpi-label">Active Crops</p>
          <p className="cl-kpi-value tabular-nums">
            {activeCrops.length} {activeCrops.length === 1 ? 'Crop' : 'Crops'}
          </p>
          <p className="cl-kpi-sub tabular-nums">
            Across {totalActivePlots} {totalActivePlots === 1 ? 'plot' : 'plots'} ·{' '}
            {uniqueLeasedCount} leased · {uniqueOwnedCount} own land
          </p>
        </article>
        <article className="cl-kpi-card">
          <p className="cl-kpi-label">Cultivation Plans</p>
          <p className="cl-kpi-value">{approvedPlans.length} Approved</p>
          <p className="cl-kpi-sub">{pendingPlans.length} awaiting officer review</p>
        </article>
        <article className="cl-kpi-card">
          <p className="cl-kpi-label">Crop Health Alerts</p>
          <p className="cl-kpi-value">
            {snapshot.alerts.length}{' '}
            {snapshot.alerts.length === 1 ? 'Active Alert' : 'Active Alerts'}
          </p>
          <p className="cl-kpi-sub">
            {snapshot.alerts[0]?.alertMessage || 'No active disease or overdue alerts'}
          </p>
        </article>
        <article className="cl-kpi-card">
          <p className="cl-kpi-label">Expected Harvest</p>
          <p className="cl-kpi-value">{Math.round(totalExpectedHarvestKg).toLocaleString()} kg</p>
          <p className="cl-kpi-sub">
            {nearestDaysToHarvest !== null
              ? `Est. in ${nearestDaysToHarvest} days`
              : 'Plant an approved plan to forecast'}
          </p>
        </article>
      </section>

      {/* Listed Plots Card (deduplicated by plot, 1 plot -> many crops) */}
      <section className="cl-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg">Listed Plots</h2>
            <span className="text-xs font-medium tabular-nums text-[#5d6658]">
              ({uniqueLeasedCount} leased · {uniqueOwnedCount} own land)
            </span>
          </div>
          <button type="button" className="cl-btn-link" onClick={() => onNavigate('leasing')}>
            View my leases →
          </button>
        </div>

        {uniqueActivePlots.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#0f4021]/20 bg-[#faf8f2] p-6 text-center">
            <p className="font-semibold text-[#0f4021]">No active plots yet</p>
            <p className="mt-1 text-sm text-[#5d6658]">
              Lease a verified land plot or register your own farmland to start cultivation
              planning.
            </p>
            <button
              type="button"
              className="cl-btn-primary mt-4"
              onClick={() => onNavigate('leasing')}
            >
              Browse Available Land
            </button>
          </div>
        ) : (
          <div className="mt-4 grid gap-3">
            {uniqueActivePlots.map((plot) => (
              <div
                key={plot.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0f4021]/10 bg-[#faf8f2] px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#17231a]">
                    {plot.title}
                    {plot.parcelReference ? ` · ${plot.parcelReference}` : ''}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-[#5d6658]">
                    {plot.locationAddress ? `${plot.locationAddress} · ` : ''}
                    {formatExtentWithUnit(plot.extent, plot.extentUnit)}
                    {plot.ownerContact ? ` · Owner: ${plot.ownerContact}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="cl-badge cl-badge-neutral tabular-nums">
                    {plot.cropCount} {plot.cropCount === 1 ? 'crop' : 'crops'}
                  </span>
                  <Badge variant={plot.ownership === 'Owned' ? 'success' : 'warning'}>
                    {plot.ownership}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* My Active Crops Table */}
      <section className="cl-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg">My Active Crops</h2>
            <span className="text-xs font-medium tabular-nums text-[#5d6658]">
              ({activeCrops.length} active {activeCrops.length === 1 ? 'crop' : 'crops'})
            </span>
          </div>
        </div>

        {farmerCrops.length === 0 && approvedPlans.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#0f4021]/20 bg-[#faf8f2] p-6 text-center">
            <p className="font-semibold text-[#0f4021]">No active crops recorded yet</p>
            <p className="mt-1 text-sm text-[#5d6658]">
              Create and get a cultivation plan approved, then register planted crops to track
              growth stages and harvests here.
            </p>
            <button
              type="button"
              className="cl-btn-primary mt-4"
              onClick={() => onNavigate('plans')}
            >
              Add Cultivation Plan
            </button>
          </div>
        ) : (
          <div className="cl-table-wrap">
            <table className="cl-table">
              <thead>
                <tr>
                  <th>Crop &amp; Parent Plot</th>
                  <th>Planted Extent</th>
                  <th>Stage</th>
                  <th>Health Status</th>
                  <th>Harvest Window</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {farmerCrops.map((crop) => {
                  const elapsed = Math.max(1, daysBetween(crop.plantedDate));
                  const remaining = Math.max(0, daysUntil(crop.expectedHarvestDate));
                  const needsAction = crop.healthStatus !== 'healthy' || crop.alertLevel !== 'none';
                  const parentPlot = snapshot.plots.find((p) => p.id === crop.landId);
                  const cropExtentUnit = resolveCropExtentUnit(
                    crop,
                    snapshot.plots,
                    snapshot.plans,
                  );
                  return (
                    <tr
                      key={crop.id}
                      className="cl-clickable-row"
                      onClick={() => {
                        onSelectCrop(crop.id);
                        onNavigate('monitoring');
                      }}
                    >
                      <td>
                        <p className="font-semibold text-[#17231a]">
                          {crop.cropName} ({crop.variety})
                        </p>
                        <p className="text-xs text-[#5d6658]">
                          {crop.plotTitle || parentPlot?.title || 'Plot'}
                          {parentPlot?.parcelReference ? ` · ${parentPlot.parcelReference}` : ''}
                        </p>
                      </td>
                      <td className="whitespace-nowrap tabular-nums text-[#4a5347]">
                        {formatExtentWithUnit(crop.plantedExtent, cropExtentUnit)}
                      </td>
                      <td className="whitespace-nowrap">
                        <Badge variant="neutral">
                          {GROWTH_STAGE_LABELS[crop.growthStage] ||
                            formatStatusBadge(crop.growthStage)}
                        </Badge>
                        <span className="ml-1.5 text-xs tabular-nums text-[#5d6658]">
                          Day {elapsed}
                        </span>
                      </td>
                      <td>
                        {needsAction ? (
                          <span className="cl-badge cl-badge-amber">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            {crop.healthStatus === 'healthy'
                              ? 'Action Required'
                              : formatStatusBadge(crop.healthStatus)}
                          </span>
                        ) : (
                          <span className="cl-badge cl-badge-green">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Healthy
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap tabular-nums text-[#4a5347]">
                        {formatShortDate(crop.expectedHarvestDate)} ({remaining} days)
                      </td>
                      <td>
                        <button
                          type="button"
                          className="cl-btn-link"
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelectCrop(crop.id);
                            onNavigate('monitoring');
                          }}
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {approvedPlans
                  .filter((plan) => !farmerCrops.some((crop) => crop.planId === plan.id))
                  .map((plan) => (
                    <tr
                      key={plan.id}
                      className="cl-clickable-row"
                      onClick={() => onNavigate('monitoring')}
                    >
                      <td>
                        <p className="font-semibold text-[#17231a]">
                          {plan.selectedCropName} ({plan.selectedVariety})
                        </p>
                        <p className="text-xs text-[#5d6658]">
                          {plan.plotTitle || 'Verified Plot'} · Field Prep
                        </p>
                      </td>
                      <td className="whitespace-nowrap tabular-nums text-[#4a5347]">
                        {formatExtentWithUnit(plan.cultivableExtent, plan.extentUnit)}
                      </td>
                      <td>
                        <Badge variant="neutral">Field Prep</Badge>
                      </td>
                      <td>
                        <span className="cl-badge cl-badge-blue">Officer Approved</span>
                      </td>
                      <td className="whitespace-nowrap text-[#4a5347]">
                        Starts {formatShortDate(plan.plantingStartDate)}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="cl-btn-link"
                          onClick={(event) => {
                            event.stopPropagation();
                            onNavigate('monitoring');
                          }}
                        >
                          Plant
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ============================================================================
 * 2. FARMER CULTIVATION PLANS (Mockup 3)
 * ============================================================================ */
export function FarmerPlansView({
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
  onNavigate: (page: FarmerPageId) => void;
}) {
  const createPlanMutation = useCreateCultivationPlan();
  const updatePlanMutation = useUpdateCultivationPlan();
  const tenureOptions = useMemo(() => {
    const items: Array<{
      key: string;
      landId: string;
      agreementId: string;
      label: string;
      maxExtent: number;
      unit: string;
    }> = [];
    for (const plot of snapshot.plots) {
      if (plot.ownerId === currentUserId && plot.verificationStatus === 'verified') {
        items.push({
          key: `own:${plot.id}`,
          landId: plot.id,
          agreementId: '',
          label: `Own Verified Plot · ${plot.title} (${formatExtentWithUnit(plot.extent, plot.extentUnit)})`,
          maxExtent: plot.extent,
          unit: plot.extentUnit,
        });
      }
    }
    for (const agreement of snapshot.agreements) {
      if (agreement.farmerId === currentUserId && agreement.status === 'active') {
        items.push({
          key: `lease:${agreement.id}`,
          landId: agreement.landId,
          agreementId: agreement.id,
          label: `Active Lease · ${agreement.plotTitle || agreement.parcelReference || 'Leased Plot'} (${formatExtentWithUnit(agreement.requestedExtent, agreement.extentUnit)})`,
          maxExtent: agreement.requestedExtent,
          unit: agreement.extentUnit || 'acres',
        });
      }
    }
    return items;
  }, [snapshot.agreements, snapshot.plots, currentUserId]);

  const farmerPlans = useMemo(
    () => snapshot.plans.filter((p) => p.farmerId === currentUserId),
    [snapshot.plans, currentUserId],
  );

  const [showBuilder, setShowBuilder] = useState(farmerPlans.length === 0);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [selectedTenureKey, setSelectedTenureKey] = useState('');
  const [title, setTitle] = useState('');
  const [season, setSeason] = useState<SeasonCode>('Maha');
  const [cropProfileId, setCropProfileId] = useState('');
  const [selectedCropName, setSelectedCropName] = useState('');
  const [selectedVariety, setSelectedVariety] = useState('');
  const [plantingStartDate, setPlantingStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [plantingEndDate, setPlantingEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [cultivableExtent, setCultivableExtent] = useState(() =>
    String(Math.min(2, tenureOptions[0]?.maxExtent ?? 2)),
  );
  const [irrigationPlan, setIrrigationPlan] = useState('');
  const [fertilizerPlan, setFertilizerPlan] = useState('');
  const [farmerNotes, setFarmerNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const activeTenure = tenureOptions.find((t) => t.key === selectedTenureKey) ?? tenureOptions[0];
  const recommendationsQuery = usePlotCropRecommendations(
    activeTenure?.landId ?? '',
    season,
    Number(cultivableExtent) || undefined,
    showBuilder,
  );
  const recommendations = recommendationsQuery.data?.recommendations ?? [];

  function openEdit(plan: CultivationPlan) {
    setShowBuilder(true);
    setEditingPlanId(plan.id);
    const match = tenureOptions.find(
      (opt) =>
        opt.landId === plan.landId &&
        (plan.agreementId ? opt.agreementId === plan.agreementId : opt.agreementId === ''),
    );
    if (match) setSelectedTenureKey(match.key);
    setTitle(plan.title);
    setSeason(plan.season);
    setCropProfileId(plan.cropProfileId ?? '');
    setSelectedCropName(plan.selectedCropName);
    setSelectedVariety(plan.selectedVariety);
    setPlantingStartDate(plan.plantingStartDate);
    setPlantingEndDate(plan.plantingEndDate);
    setCultivableExtent(String(plan.cultivableExtent));
    setIrrigationPlan(plan.irrigationPlan);
    setFertilizerPlan(plan.fertilizerPlan);
    setFarmerNotes(plan.farmerNotes);
    setFormError('');
  }

  async function savePlan(event: FormEvent<HTMLFormElement>, submitForReview: boolean) {
    event.preventDefault();
    setFormError('');
    if (!activeTenure) {
      setFormError('Verify an owned plot or activate a land lease before creating a plan.');
      return;
    }
    const parsedExtent = Number(cultivableExtent);
    if (parsedExtent > activeTenure.maxExtent) {
      setFormError(
        `Cultivable extent cannot exceed ${formatExtentWithUnit(activeTenure.maxExtent, activeTenure.unit)} for this plot.`,
      );
      return;
    }
    const parsed = cultivationPlanSchema.safeParse({
      landId: activeTenure.landId,
      agreementId: activeTenure.agreementId,
      title,
      season,
      cropProfileId,
      selectedCropName,
      selectedVariety,
      plantingStartDate,
      plantingEndDate,
      cultivableExtent: Number(cultivableExtent),
      irrigationPlan,
      fertilizerPlan,
      farmerNotes,
      submitForReview,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please check all cultivation plan fields.');
      return;
    }
    setSubmitting(true);
    try {
      if (editingPlanId) {
        await updatePlanMutation.mutateAsync({ planId: editingPlanId, payload: parsed.data });
        onNotice(
          submitForReview
            ? 'Cultivation plan updated and submitted to Agriculture Officer.'
            : 'Draft cultivation plan updated.',
        );
      } else {
        await createPlanMutation.mutateAsync(parsed.data);
        onNotice(
          submitForReview
            ? 'Cultivation plan submitted for Agriculture Officer approval.'
            : 'Cultivation plan saved as draft.',
        );
      }
      setEditingPlanId(null);
      setTitle('');
      setSelectedCropName('');
      setSelectedVariety('');
      setIrrigationPlan('');
      setFertilizerPlan('');
      setFarmerNotes('');
      setShowBuilder(false);
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>Cultivation Plans</h1>
          <p className="cl-page-subtitle">
            Submit seasonal planting plans for Agriculture Officer approval before starting
            fieldwork.
          </p>
        </div>
        <button
          type="button"
          className="cl-btn-primary"
          onClick={() => {
            setEditingPlanId(null);
            setShowBuilder((open) => !open);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Cultivation Plan
        </button>
      </div>

      {showBuilder ? (
        <section className="cl-card grid gap-4" aria-label="Cultivation plan editor">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2>{editingPlanId ? 'Edit Cultivation Plan' : 'New Seasonal Cultivation Plan'}</h2>
              <p className="mt-1 text-sm text-[#5d6658]">
                Pick a verified plot or active lease, review agronomic crop recommendations, and
                submit for officer sign-off.
              </p>
            </div>
          </div>

          {formError ? (
            <p className="cl-alert-box" role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {formError}
            </p>
          ) : null}

          {tenureOptions.length > 0 ? (
            <form className="grid gap-4" onSubmit={(e) => void savePlan(e, true)}>
              <div className="grid gap-3.5 md:grid-cols-3">
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021] md:col-span-2">
                  Verified Plot / Active Lease
                  <select
                    className="cl-select"
                    value={activeTenure?.key ?? ''}
                    onChange={(e) => {
                      const nextKey = e.target.value;
                      setSelectedTenureKey(nextKey);
                      const nextTenure = tenureOptions.find((item) => item.key === nextKey);
                      if (nextTenure && Number(cultivableExtent) > nextTenure.maxExtent) {
                        setCultivableExtent(String(nextTenure.maxExtent));
                      }
                    }}
                  >
                    {tenureOptions.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Season
                  <select
                    className="cl-select"
                    value={season}
                    onChange={(e) => setSeason(e.target.value as SeasonCode)}
                  >
                    {SEASON_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {recommendations.length > 0 ? (
                <div className="rounded-xl border border-[#4c8c3a]/25 bg-[#eef6ea] p-4">
                  <p className="flex items-center gap-2 text-xs font-semibold text-[#1f5c2d]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Agronomic Recommendations
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {recommendations.slice(0, 4).map((rec) => (
                      <button
                        key={rec.cropProfileId}
                        type="button"
                        onClick={() => {
                          setCropProfileId(rec.cropProfileId);
                          setSelectedCropName(rec.cropName);
                          setSelectedVariety(rec.recommendedVarieties[0] ?? 'Standard');
                        }}
                        className="rounded-lg border border-[#0f4021]/20 bg-white px-3 py-1.5 text-xs font-medium tabular-nums text-[#0f4021] transition-colors hover:bg-[#0f4021] hover:text-white"
                      >
                        Use {rec.cropName} · Score {Math.round(rec.score)}% (
                        {Math.round(rec.expectedYieldKg).toLocaleString()} kg)
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3.5 md:grid-cols-3">
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Plan Title
                  <input
                    className="cl-input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Maha 2026/27 Paddy Plan"
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Crop Name
                  <input
                    className="cl-input"
                    value={selectedCropName}
                    onChange={(e) => setSelectedCropName(e.target.value)}
                    placeholder="e.g. Paddy"
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Seed Variety
                  <input
                    className="cl-input"
                    value={selectedVariety}
                    onChange={(e) => setSelectedVariety(e.target.value)}
                    placeholder="e.g. Bg 352"
                    required
                  />
                </label>
              </div>

              <div className="grid gap-3.5 md:grid-cols-3">
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Planting Start Date
                  <input
                    type="date"
                    className="cl-input"
                    value={plantingStartDate}
                    onChange={(e) => setPlantingStartDate(e.target.value)}
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Planting End Date
                  <input
                    type="date"
                    className="cl-input"
                    value={plantingEndDate}
                    onChange={(e) => setPlantingEndDate(e.target.value)}
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Cultivable Extent ({formatExtentUnit(activeTenure?.unit)})
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max={activeTenure?.maxExtent}
                    className="cl-input"
                    value={cultivableExtent}
                    onChange={(e) => setCultivableExtent(e.target.value)}
                    required
                  />
                </label>
              </div>

              <div className="grid gap-3.5 md:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Irrigation Schedule
                  <input
                    className="cl-input"
                    value={irrigationPlan}
                    onChange={(e) => setIrrigationPlan(e.target.value)}
                    placeholder="e.g. Tank canal rotation every 5 days"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Fertilizer Plan
                  <input
                    className="cl-input"
                    value={fertilizerPlan}
                    onChange={(e) => setFertilizerPlan(e.target.value)}
                    placeholder="e.g. DOA recommended NPK basal + top dressing"
                  />
                </label>
              </div>

              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Farmer Notes &amp; Revision Response (Optional)
                <textarea
                  rows={2}
                  className="cl-textarea"
                  value={farmerNotes}
                  onChange={(e) => setFarmerNotes(e.target.value)}
                  placeholder="Add field remarks or explain changes made in response to Agriculture Officer feedback"
                />
              </label>

              <div className="flex flex-wrap justify-end gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  className="cl-btn-outline"
                  onClick={(e) => {
                    const form = e.currentTarget.form;
                    if (form) {
                      void savePlan(
                        { preventDefault: () => undefined } as FormEvent<HTMLFormElement>,
                        false,
                      );
                    }
                  }}
                >
                  Save Draft
                </button>
                <button type="submit" disabled={submitting} className="cl-btn-primary">
                  {submitting ? 'Saving…' : 'Submit for Officer Review'}
                </button>
              </div>
            </form>
          ) : null}
        </section>
      ) : null}

      {/* Plan Cards List (Mockup 3) */}
      <div className="grid gap-4">
        {farmerPlans.length === 0 ? (
          <section className="cl-card text-center">
            <p className="font-semibold text-[#0f4021]">No cultivation plans submitted yet</p>
            <p className="mt-1 text-sm text-[#5d6658]">
              Use &ldquo;New Cultivation Plan&rdquo; above to draft and submit your first seasonal
              plan.
            </p>
          </section>
        ) : (
          farmerPlans.map((plan) => {
            const approved = plan.approvalStatus === 'approved';
            const editable =
              plan.approvalStatus === 'draft' || plan.approvalStatus === 'revision_requested';
            return (
              <article key={plan.id} className="cl-card grid gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-[#17231a]">
                      {plan.title} · {plan.selectedCropName} ({plan.selectedVariety})
                    </h3>
                    <p className="mt-0.5 text-sm text-[#5d6658]">
                      Plot: {plan.plotTitle || plan.parcelReference || 'Verified Plot'} (
                      {formatExtentWithUnit(plan.cultivableExtent, plan.extentUnit)})
                    </p>
                  </div>
                  {approved ? (
                    <span className="cl-badge cl-badge-green">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Officer Approved
                    </span>
                  ) : plan.approvalStatus === 'rejected' ? (
                    <span className="cl-badge cl-badge-rose">Rejected</span>
                  ) : plan.approvalStatus === 'revision_requested' ? (
                    <span className="cl-badge cl-badge-amber">Revision Requested</span>
                  ) : plan.approvalStatus === 'draft' ? (
                    <span className="cl-badge cl-badge-neutral">Draft</span>
                  ) : (
                    <span className="cl-badge cl-badge-amber">Pending Officer Review</span>
                  )}
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[#0f4021]/10 pt-3 text-sm text-[#3a4439]">
                  <span>
                    Season: <strong>{plan.season}</strong>
                  </span>
                  <span>
                    Start: <strong>{formatShortDate(plan.plantingStartDate)}</strong>
                  </span>
                  <span>
                    Est. Yield:{' '}
                    <strong>{Math.round(plan.expectedYieldKg).toLocaleString()} kg</strong>
                  </span>
                  {plan.irrigationPlan ? (
                    <span>
                      Irrigation: <strong>{plan.irrigationPlan}</strong>
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-[#5d6658]">
                    {approved
                      ? 'Unlocks field planting, photo disease diagnostics, and harvest logging'
                      : plan.officerNotes || 'Awaiting Agriculture Officer agronomic review'}
                  </p>
                  {approved ? (
                    <button
                      type="button"
                      className="cl-btn-outline"
                      onClick={() => onNavigate('monitoring')}
                    >
                      View Full Schedule
                    </button>
                  ) : editable ? (
                    <button type="button" className="cl-btn-outline" onClick={() => openEdit(plan)}>
                      {plan.approvalStatus === 'revision_requested'
                        ? 'Revise & Resubmit'
                        : 'Edit Draft'}
                    </button>
                  ) : (
                    <span className="text-xs font-semibold text-[#5d6658]">
                      Rev #{plan.revisionNumber}
                    </span>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Bottom CTA Banner (Mockup 3) */}
      <section className="cl-hero-card">
        <div>
          <h3 className="text-base font-bold text-[#17231a]">Find a Verified Land Plot to Lease</h3>
          <p className="mt-1 text-sm text-[#5d6658]">
            Looking for additional cultivation space? Browse verified plots with dual Land Registry
            &amp; Environmental suitability approval.
          </p>
        </div>
        <button type="button" className="cl-btn-primary" onClick={() => onNavigate('leasing')}>
          Browse Available Land
        </button>
      </section>
    </div>
  );
}

/* ============================================================================
 * 3. FARMER CROP GROWTH & HARVESTS (Mockup 1)
 * ============================================================================ */
export function FarmerMonitoringView({
  currentUserId,
  snapshot,
  selectedCropId,
  onSelectCrop,
  onRefresh,
  onNotice,
  onError,
}: {
  currentUserId: string;
  snapshot: CroplandWorkspaceSnapshot;
  selectedCropId: string;
  onSelectCrop: (cropId: string) => void;
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (problem: unknown) => void;
}) {
  const farmerCrops = useMemo(
    () => snapshot.crops.filter((c) => !c.farmerId || c.farmerId === currentUserId),
    [snapshot.crops, currentUserId],
  );
  const approvedPlans = useMemo(
    () =>
      snapshot.plans.filter((p) => p.farmerId === currentUserId && p.approvalStatus === 'approved'),
    [snapshot.plans, currentUserId],
  );

  const selectedCrop: Crop | undefined =
    farmerCrops.find((c) => c.id === selectedCropId) ?? farmerCrops[0];

  const cropId = selectedCrop?.id ?? '';
  const observationsQuery = useCropObservations(cropId, Boolean(selectedCrop));
  const harvestsQuery = useCropHarvests(cropId, Boolean(selectedCrop));
  const timelineQuery = useCropTimeline(cropId, Boolean(selectedCrop));
  const recordObservationMutation = useRecordCropObservation();
  const recordHarvestMutation = useRecordCropHarvest();
  const registerCropMutation = useRegisterCrop();
  const observations = observationsQuery.data?.observations ?? [];
  const harvests = harvestsQuery.data?.harvests ?? [];
  const timeline = timelineQuery.data?.timeline ?? null;

  // Plant new crop modal/drawer state
  const [showPlantForm, setShowPlantForm] = useState(false);
  const [plantPlanId, setPlantPlanId] = useState(approvedPlans[0]?.id ?? '');
  const selectedPlantPlan =
    approvedPlans.find((p) => p.id === (plantPlanId || approvedPlans[0]?.id)) ?? approvedPlans[0];
  const [plantedExtent, setPlantedExtent] = useState(() =>
    String(approvedPlans[0]?.cultivableExtent ?? 2.5),
  );
  const [plantedDate, setPlantedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [daysToHarvest, setDaysToHarvest] = useState('110');

  // AI Photo Disease Diagnostic / Observation state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoFileName, setPhotoFileName] = useState('');
  const [photoSummary, setPhotoSummary] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [stageObservedOverride, setStageObservedOverride] = useState<{
    cropId: string;
    stage: Exclude<GrowthStage, 'harvested'>;
  } | null>(null);
  const [leafDiscoloration, setLeafDiscoloration] = useState<LeafDiscoloration>('none');
  const [lesionCoveragePct, setLesionCoveragePct] = useState('0');
  const [canopyVigorPct, setCanopyVigorPct] = useState('88');
  const [obsNotes, setObsNotes] = useState('');
  const [scanning, setScanning] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState('');
  const [showStageControls, setShowStageControls] = useState(false);

  const minStageForSelectedCrop = defaultStageForCrop(selectedCrop?.growthStage);
  const minStageRank = OBSERVATION_STAGE_RANK[minStageForSelectedCrop];
  const stageObserved: Exclude<GrowthStage, 'harvested'> =
    stageObservedOverride &&
    stageObservedOverride.cropId === cropId &&
    OBSERVATION_STAGE_RANK[stageObservedOverride.stage] >= minStageRank
      ? stageObservedOverride.stage
      : minStageForSelectedCrop;

  // Harvest form state
  const [showHarvestForm, setShowHarvestForm] = useState(false);
  const [batchReference, setBatchReference] = useState('');
  const [harvestDate, setHarvestDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [actualQtyKg, setActualQtyKg] = useState('');
  const [lossQtyKg, setLossQtyKg] = useState('0');
  const [surplusQtyKg, setSurplusQtyKg] = useState('');
  const [harvestUnit, setHarvestUnit] = useState<'kg' | 'mt'>('kg');
  const [qualityGrade, setQualityGrade] = useState<QualityGrade>('A');
  const [harvestStatus, setHarvestStatus] = useState<HarvestStatus>('completed');
  const [harvestNotes, setHarvestNotes] = useState('');
  const [harvestError, setHarvestError] = useState('');
  const [submittingHarvest, setSubmittingHarvest] = useState(false);
  const [pendingFinalHarvestPayload, setPendingFinalHarvestPayload] = useState<
    import('../schemas').RecordHarvestPayload | null
  >(null);

  async function handleLeafFile(file: File | undefined) {
    if (!file) return;
    setPhotoError('');
    setDiagnosticError('');
    setCompressingPhoto(true);
    try {
      const prepared = await prepareLeafPhotoForUpload(file);
      setPhotoDataUrl(prepared.dataUrl);
      setPhotoFileName(file.name);
      setPhotoSummary(
        prepared.wasCompressed
          ? `Optimized from ${formatFileSizeKb(prepared.originalBytes)} to ${formatFileSizeKb(prepared.compressedBytes)}`
          : formatFileSizeKb(prepared.compressedBytes),
      );
    } catch (problem) {
      const msg =
        problem instanceof Error
          ? problem.message
          : 'Unable to prepare the selected leaf photo for upload.';
      setPhotoError(msg);
      onError(new Error(msg));
    } finally {
      setCompressingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function onFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    void handleLeafFile(event.target.files?.[0]);
  }

  function onDropFile(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void handleLeafFile(event.dataTransfer.files?.[0]);
  }

  async function runDiagnosticScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCrop) return;
    setDiagnosticError('');
    if (selectedCrop.growthStage === 'harvested') {
      const msg = 'Cannot record growth observations after final harvest is completed.';
      setDiagnosticError(msg);
      onError(new Error(msg));
      return;
    }
    const parsed = recordObservationSchema.safeParse({
      stageObserved,
      photoDataUrl,
      leafDiscoloration,
      lesionCoveragePct: Number(lesionCoveragePct),
      canopyVigorPct: Number(canopyVigorPct),
      notes: obsNotes,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Check diagnostic observation inputs.';
      setDiagnosticError(msg);
      onError(new Error(msg));
      return;
    }
    setScanning(true);
    try {
      const res = await recordObservationMutation.mutateAsync({
        cropId: selectedCrop.id,
        payload: parsed.data,
      });
      setPhotoDataUrl('');
      setPhotoFileName('');
      setPhotoSummary('');
      setPhotoError('');
      setObsNotes('');
      setShowStageControls(false);
      onNotice(
        `Diagnostic scan complete: ${formatStatusBadge(res.observation.issueType)} (${Math.round(res.observation.aiDetectionScore * 100)}% confidence).`,
      );
      await onRefresh();
    } catch (problem) {
      const msg =
        problem instanceof Error ? problem.message : 'Diagnostic scan could not be completed.';
      setDiagnosticError(msg);
      onError(problem);
    } finally {
      setScanning(false);
    }
  }

  async function handlePlantCrop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetPlanId = plantPlanId || approvedPlans[0]?.id || '';
    const plan = approvedPlans.find((p) => p.id === targetPlanId);
    const parsedExtent = Number(plantedExtent);
    if (plan && parsedExtent > plan.cultivableExtent) {
      onError(
        new Error(
          `Planted extent cannot exceed the approved plan limit (${formatExtentWithUnit(plan.cultivableExtent, plan.extentUnit)}).`,
        ),
      );
      return;
    }
    const parsed = createCropSchema.safeParse({
      planId: targetPlanId,
      cropProfileId: plan?.cropProfileId ?? '',
      cropName: plan?.selectedCropName ?? '',
      variety: plan?.selectedVariety ?? '',
      plantedExtent: parsedExtent,
      plantedDate,
      daysToHarvest: Number(daysToHarvest || '0'),
    });
    if (!parsed.success) {
      onError(new Error(parsed.error.issues[0]?.message ?? 'Verify crop planting fields.'));
      return;
    }
    try {
      const res = await registerCropMutation.mutateAsync(parsed.data);
      setShowPlantForm(false);
      onSelectCrop(res.crop.id);
      onNotice(`Planted crop ${res.crop.cropName} (${res.crop.variety}) registered.`);
      await onRefresh();
    } catch (problem) {
      onError(problem);
    }
  }

  async function executeRecordHarvest(payload: import('../schemas').RecordHarvestPayload) {
    if (!selectedCrop) return;
    setSubmittingHarvest(true);
    try {
      await recordHarvestMutation.mutateAsync({
        cropId: selectedCrop.id,
        payload,
      });
      setBatchReference('');
      setActualQtyKg('');
      setLossQtyKg('0');
      setSurplusQtyKg('');
      setHarvestUnit('kg');
      setHarvestNotes('');
      setHarvestError('');
      setShowHarvestForm(false);
      onNotice(`Harvest batch ${payload.batchReference} recorded.`);
      await onRefresh();
    } catch (problem) {
      onError(problem);
    } finally {
      setSubmittingHarvest(false);
    }
  }

  async function handleRecordHarvest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCrop) return;
    setHarvestError('');
    if (selectedCrop.growthStage === 'harvested') {
      const msg = 'Final harvest has already been recorded for this crop.';
      setHarvestError(msg);
      onError(new Error(msg));
      return;
    }
    if (selectedCrop.plantedDate && harvestDate < selectedCrop.plantedDate) {
      const msg = `Harvest date cannot be earlier than the planted date (${selectedCrop.plantedDate}).`;
      setHarvestError(msg);
      onError(new Error(msg));
      return;
    }
    const parsedSurplus = surplusQtyKg.trim() === '' ? null : Number(surplusQtyKg);
    if (parsedSurplus !== null && Number.isNaN(parsedSurplus)) {
      setHarvestError('Surplus quantity must be a valid number.');
      return;
    }
    const parsed = recordHarvestSchema.safeParse({
      batchReference,
      harvestDate,
      actualQtyKg: Number(actualQtyKg),
      lossQtyKg: Number(lossQtyKg || '0'),
      surplusQtyKg: parsedSurplus,
      qualityGrade,
      harvestStatus,
      unit: harvestUnit,
      notes: harvestNotes,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Verify harvest output fields.';
      setHarvestError(msg);
      onError(new Error(msg));
      return;
    }
    if (parsed.data.harvestStatus === 'completed') {
      setPendingFinalHarvestPayload(parsed.data);
      return;
    }
    await executeRecordHarvest(parsed.data);
  }

  const totalDays = selectedCrop?.daysToHarvest || 110;
  const elapsedDays = selectedCrop
    ? Math.min(totalDays, Math.max(1, daysBetween(selectedCrop.plantedDate)))
    : 0;
  const progressPct =
    selectedCrop?.growthStage === 'harvested'
      ? 100
      : Math.min(100, Math.max(5, Math.round((elapsedDays / totalDays) * 100)));

  const latestObservation = observations[0];

  // Build 4-stage milestone rows (uses live timeline milestones if available)
  const stageMilestones = useMemo(() => {
    const d1 = Math.round(totalDays * 0.18);
    const d2 = Math.round(totalDays * 0.55);
    const d3 = Math.round(totalDays * 0.82);
    const fallback = [
      { range: `Day 1–${d1}`, label: 'Land Prep & Seedling', status: 'completed' as const },
      { range: `Day ${d1 + 1}–${d2}`, label: 'Vegetative Stage', status: 'current' as const },
      {
        range: `Day ${d2 + 1}–${d3}`,
        label: 'Panicle Initiation / Flowering',
        status: 'upcoming' as const,
      },
      {
        range: `Day ${d3 + 1}–${totalDays}`,
        label: 'Maturity & Harvest',
        status: 'upcoming' as const,
      },
    ];
    if (!timeline?.milestones?.length) return fallback;
    return timeline.milestones.slice(0, 4).map((m, idx) => ({
      range: fallback[idx]?.range ?? `Stage ${idx + 1}`,
      label:
        m.stage === 'seedling'
          ? 'Land Prep & Seedling'
          : m.stage === 'vegetative'
            ? 'Vegetative Stage'
            : m.stage === 'flowering'
              ? 'Panicle Initiation / Flowering'
              : 'Maturity & Harvest',
      status: m.status,
    }));
  }, [timeline, totalDays]);

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>Crop Growth &amp; Harvests</h1>
          <p className="cl-page-subtitle">
            Record growth stages, upload leaf photos for AI disease diagnostics, and log harvest
            output.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {approvedPlans.length > 0 ? (
            <button
              type="button"
              className="cl-btn-primary"
              onClick={() => {
                setShowPlantForm((v) => {
                  const next = !v;
                  if (next && selectedPlantPlan) {
                    setPlantedExtent(String(selectedPlantPlan.cultivableExtent));
                  }
                  return next;
                });
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Plant Crop
            </button>
          ) : null}
        </div>
      </div>

      {showPlantForm ? (
        <section className="cl-card grid gap-4">
          <div className="flex items-center justify-between">
            <h2>Register Planted Crop</h2>
            <button
              type="button"
              className="cl-btn-outline"
              onClick={() => setShowPlantForm(false)}
            >
              Close
            </button>
          </div>
          <form className="grid gap-3.5 md:grid-cols-4" onSubmit={(e) => void handlePlantCrop(e)}>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021] md:col-span-2">
              Approved Cultivation Plan
              <select
                className="cl-select"
                value={plantPlanId || approvedPlans[0]?.id || ''}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setPlantPlanId(nextId);
                  const nextPlan = approvedPlans.find((p) => p.id === nextId);
                  if (nextPlan) {
                    setPlantedExtent(String(nextPlan.cultivableExtent));
                  }
                }}
              >
                {approvedPlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} · {p.selectedCropName} ({p.selectedVariety})
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Planted Extent ({formatExtentUnit(selectedPlantPlan?.extentUnit)})
              <input
                type="number"
                step="0.1"
                min="0.1"
                max={selectedPlantPlan?.cultivableExtent}
                className="cl-input"
                value={plantedExtent}
                onChange={(e) => setPlantedExtent(e.target.value)}
                required
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Planted Date
              <input
                type="date"
                className="cl-input"
                value={plantedDate}
                onChange={(e) => setPlantedDate(e.target.value)}
                required
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Days to Harvest
              <input
                type="number"
                min="14"
                max="730"
                className="cl-input"
                value={daysToHarvest}
                onChange={(e) => setDaysToHarvest(e.target.value)}
              />
            </label>
            <div className="flex items-end md:col-span-3">
              <button type="submit" className="cl-btn-primary">
                Register Planted Crop
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {farmerCrops.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Select monitored crop">
          {farmerCrops.map((crop) => (
            <button
              key={crop.id}
              type="button"
              role="tab"
              aria-selected={crop.id === selectedCrop?.id}
              onClick={() => onSelectCrop(crop.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                crop.id === selectedCrop?.id
                  ? 'bg-[#0f4021] text-white'
                  : 'border border-[#0f4021]/15 bg-white text-[#0f4021] hover:bg-[#edf5e7]'
              }`}
            >
              {crop.cropName} ({crop.variety}) · {crop.plotTitle || 'Plot'}
            </button>
          ))}
        </div>
      ) : null}

      {!selectedCrop ? (
        <section className="cl-card py-10 text-center">
          <Leaf className="mx-auto h-8 w-8 text-[#1f5c2d]" aria-hidden="true" />
          <h2 className="mt-3">No Monitored Crops Yet</h2>
          <p className="mt-1 text-sm text-[#5d6658]">
            Once an Agriculture Officer approves your cultivation plan, register your planted crop
            to unlock growth tracking, AI leaf disease diagnostics, and harvest logging.
          </p>
        </section>
      ) : (
        <>
          {/* 2-Column Main Grid (Mockup 1) */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left Card: Monitored Crops */}
            <section className="cl-card flex flex-col justify-between gap-5 lg:col-span-7">
              <div className="grid gap-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg">Monitored Crops</h2>
                  <span className="cl-badge cl-badge-amber">
                    {selectedCrop.growthStage === 'harvested' ? 'Harvested' : 'In Progress'}
                  </span>
                </div>

                <div className="border-t border-[#0f4021]/10 pt-4">
                  <h3 className="text-base font-bold text-[#17231a]">
                    {selectedCrop.cropName} ({selectedCrop.variety}) ·{' '}
                    {selectedCrop.plotTitle || 'Assigned Plot'}
                  </h3>
                  <p className="mt-1 text-xs text-[#5d6658]">
                    {formatExtentWithUnit(
                      selectedCrop.plantedExtent,
                      resolveCropExtentUnit(selectedCrop, snapshot.plots, snapshot.plans),
                    )}{' '}
                    · Planted: {formatShortDate(selectedCrop.plantedDate)} · Estimated Harvest:{' '}
                    {formatShortDate(selectedCrop.expectedHarvestDate)}
                  </p>
                </div>

                {/* Progress Bar */}
                <div className="grid gap-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#17231a]">
                      Day {elapsedDays} / {totalDays} ·{' '}
                      {GROWTH_STAGE_LABELS[selectedCrop.growthStage] ||
                        formatStatusBadge(selectedCrop.growthStage)}
                    </span>
                    <span className="text-[#1f5c2d]">{progressPct}%</span>
                  </div>
                  <div className="cl-progress-track">
                    <div className="cl-progress-fill" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>

                {/* Active Alert */}
                {selectedCrop.alertLevel !== 'none' || selectedCrop.alertMessage ? (
                  <div className="cl-alert-box" role="status">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {selectedCrop.alertLevel !== 'none' ? '1 Active Alert: ' : ''}
                      {selectedCrop.alertMessage || 'Check lower leaves for early spots'}
                    </span>
                  </div>
                ) : null}

                {/* 4-Stage Milestone Breakdown */}
                <div className="grid gap-3 border-t border-[#0f4021]/10 pt-4">
                  {stageMilestones.map((row) => {
                    const isCurrent = row.status === 'current';
                    const isDone = row.status === 'completed';
                    return (
                      <div
                        key={row.label}
                        className={`flex items-center justify-between gap-3 text-sm ${
                          isCurrent ? 'font-semibold text-[#17231a]' : 'text-[#4a5347]'
                        }`}
                      >
                        <div className="flex items-center gap-4">
                          <span className="w-24 text-xs tabular-nums text-[#5d6658]">
                            {row.range}
                          </span>
                          <span>{row.label}</span>
                        </div>
                        {isDone ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1f5c2d]">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Completed
                          </span>
                        ) : isCurrent ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums text-[#1f5c2d]">
                            <span className="cropland-live-dot" aria-hidden="true" />
                            Active · Day {elapsedDays}
                          </span>
                        ) : (
                          <span className="text-xs text-[#7c8477]">Upcoming</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Action Buttons */}
              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                <button
                  type="button"
                  className="cl-btn-primary w-full"
                  onClick={() => setShowStageControls((v) => !v)}
                >
                  Update Growth Stage
                </button>
                <button
                  type="button"
                  disabled={selectedCrop.growthStage === 'harvested'}
                  className="cl-btn-outline w-full"
                  onClick={() => setShowHarvestForm((v) => !v)}
                >
                  Log Harvest Output
                </button>
              </div>
            </section>

            {/* Right Card: AI Photo Disease Diagnostic */}
            <section className="cl-card flex flex-col justify-between gap-4 lg:col-span-5">
              <form className="grid gap-4" onSubmit={(e) => void runDiagnosticScan(e)}>
                <div>
                  <h2 className="text-lg">AI Photo Disease Diagnostic</h2>
                  <p className="mt-1 text-xs text-[#5d6658]">
                    Snap and upload crop leaves to diagnose fungal, bacterial, or pest issues.
                  </p>
                </div>

                {photoError || diagnosticError ? (
                  <p className="cl-alert-box" role="alert">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {photoError || diagnosticError}
                  </p>
                ) : null}

                {/* Dropzone */}
                <div
                  className={`cl-dropzone ${dragging ? 'dragging' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDropFile}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={onFileInputChange}
                  />
                  {compressingPhoto ? (
                    <p className="text-xs font-semibold text-[#1f5c2d]" role="status">
                      Optimizing leaf photo for upload…
                    </p>
                  ) : photoDataUrl ? (
                    <div className="grid place-items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoDataUrl}
                        alt="Uploaded crop leaf preview"
                        className="h-24 w-24 rounded-xl object-cover shadow-sm"
                      />
                      <span className="text-xs font-semibold text-[#1f5c2d]">
                        Ready: {photoFileName}
                        {photoSummary ? ` (${photoSummary})` : ''}
                      </span>
                    </div>
                  ) : (
                    <>
                      <Camera className="h-7 w-7 text-[#6b7566]" aria-hidden="true" />
                      <p className="text-sm font-bold text-[#17231a]">
                        Upload Leaf Photo for Instant Check
                      </p>
                      <p className="text-xs text-[#6b7566]">
                        Drag and drop or click to browse (JPEG, PNG, WebP · large mobile photos are
                        auto-resized)
                      </p>
                    </>
                  )}
                </div>

                {/* Compact Stage & Symptom controls (expanded on click or when photo selected) */}
                {showStageControls || photoDataUrl ? (
                  <div className="grid gap-2.5 rounded-2xl border border-[#0f4021]/10 bg-[#faf8f2] p-3.5 sm:grid-cols-2">
                    <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                      Growth Stage
                      <select
                        className="cl-select"
                        value={stageObserved}
                        onChange={(e) =>
                          setStageObservedOverride({
                            cropId,
                            stage: e.target.value as Exclude<GrowthStage, 'harvested'>,
                          })
                        }
                      >
                        {OBSERVATION_STAGES.map((st) => (
                          <option
                            key={st}
                            value={st}
                            disabled={OBSERVATION_STAGE_RANK[st] < minStageRank}
                          >
                            {GROWTH_STAGE_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                      Leaf Discoloration
                      <select
                        className="cl-select"
                        value={leafDiscoloration}
                        onChange={(e) => setLeafDiscoloration(e.target.value as LeafDiscoloration)}
                      >
                        {Object.entries(DISCOLORATION_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                      Lesion Coverage (%)
                      <input
                        type="number"
                        min="0"
                        max="100"
                        className="cl-input"
                        value={lesionCoveragePct}
                        onChange={(e) => setLesionCoveragePct(e.target.value)}
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                      Canopy Vigor (%)
                      <input
                        type="number"
                        min="0"
                        max="100"
                        className="cl-input"
                        value={canopyVigorPct}
                        onChange={(e) => setCanopyVigorPct(e.target.value)}
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-[#0f4021] sm:col-span-2">
                      Field Notes
                      <input
                        className="cl-input"
                        value={obsNotes}
                        onChange={(e) => setObsNotes(e.target.value)}
                        placeholder="Optional observation notes"
                      />
                    </label>
                  </div>
                ) : null}

                {/* Recent Inspection Card */}
                <div className="rounded-2xl border border-[#0f4021]/10 bg-[#fffdf8] p-3.5">
                  <div className="flex items-start gap-3">
                    {latestObservation?.photoDataUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={latestObservation.photoDataUrl}
                        alt="Recent crop leaf inspection"
                        className="h-14 w-14 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-[#e6f3e3] text-[#1f5c2d]">
                        <Leaf className="h-6 w-6" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#17231a]">
                        Recent Inspection: {selectedCrop.cropName} ({selectedCrop.variety})
                      </p>
                      {latestObservation ? (
                        <>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant={diagnosticBadgeVariant(
                                latestObservation.issueType,
                                latestObservation.severity,
                              )}
                            >
                              {formatStatusBadge(latestObservation.issueType)}
                              {latestObservation.severity && latestObservation.severity !== 'none'
                                ? ` · ${formatStatusBadge(latestObservation.severity)}`
                                : ''}
                            </Badge>
                            <span className="text-[11px] font-medium text-[#5d6658]">
                              {Math.round(latestObservation.aiDetectionScore * 100)}% confidence ·
                              Checked {formatShortDate(latestObservation.observedDate)}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-[#5d6658]">
                            {latestObservation.recommendedAction ||
                              'No leaf blast, bacterial blight, or brown spot detected.'}
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-xs text-[#5d6658]">
                          No leaf diagnostic scans recorded yet. Upload a leaf photo or run a stage
                          inspection below.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    scanning || compressingPhoto || selectedCrop.growthStage === 'harvested'
                  }
                  className="cl-btn-primary w-full"
                >
                  <Bug className="h-4 w-4" aria-hidden="true" />
                  {scanning
                    ? 'Running Diagnostic Scan…'
                    : compressingPhoto
                      ? 'Optimizing Photo…'
                      : 'Run Diagnostic Scan'}
                </button>
              </form>
            </section>
          </div>

          {/* Inline Harvest Output Form */}
          {showHarvestForm ? (
            <section className="cl-card grid gap-4" aria-label="Log harvest output form">
              <div className="flex items-center justify-between">
                <div>
                  <h2>Log Harvest Output</h2>
                  <p className="mt-0.5 text-xs text-[#5d6658]">
                    Pre-Harvest Interval (PHI) compliance is automatically verified before saving.
                  </p>
                </div>
                <button
                  type="button"
                  className="cl-btn-outline"
                  onClick={() => setShowHarvestForm(false)}
                >
                  Close
                </button>
              </div>
              {harvestError ? (
                <p className="cl-alert-box" role="alert">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {harvestError}
                </p>
              ) : null}
              <form
                className="grid gap-3.5 md:grid-cols-3"
                onSubmit={(e) => void handleRecordHarvest(e)}
              >
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Batch Reference
                  <input
                    className="cl-input"
                    value={batchReference}
                    onChange={(e) => setBatchReference(e.target.value)}
                    placeholder="HRV-2027-001"
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Harvest Date
                  <input
                    type="date"
                    min={selectedCrop.plantedDate || undefined}
                    className="cl-input"
                    value={harvestDate}
                    onChange={(e) => setHarvestDate(e.target.value)}
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Unit
                  <select
                    className="cl-select"
                    value={harvestUnit}
                    onChange={(e) => setHarvestUnit(e.target.value as 'kg' | 'mt')}
                  >
                    <option value="kg">Kilograms (kg)</option>
                    <option value="mt">Metric Tons (mt)</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Actual Harvest ({harvestUnit})
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    className="cl-input"
                    value={actualQtyKg}
                    onChange={(e) => setActualQtyKg(e.target.value)}
                    required
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Post-Harvest Loss ({harvestUnit})
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    className="cl-input"
                    value={lossQtyKg}
                    onChange={(e) => setLossQtyKg(e.target.value)}
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Marketable Surplus ({harvestUnit}, Optional)
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    className="cl-input"
                    value={surplusQtyKg}
                    onChange={(e) => setSurplusQtyKg(e.target.value)}
                    placeholder="Auto-calculated if blank"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Quality Grade
                  <select
                    className="cl-select"
                    value={qualityGrade}
                    onChange={(e) => setQualityGrade(e.target.value as QualityGrade)}
                  >
                    {Object.entries(QUALITY_GRADE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                  Harvest Status
                  <select
                    className="cl-select"
                    value={harvestStatus}
                    onChange={(e) => setHarvestStatus(e.target.value as HarvestStatus)}
                  >
                    <option value="partial">Partial Harvest</option>
                    <option value="completed">Completed Harvest</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold text-[#0f4021] md:col-span-3">
                  Harvest Notes (Optional)
                  <textarea
                    rows={2}
                    className="cl-textarea"
                    value={harvestNotes}
                    onChange={(e) => setHarvestNotes(e.target.value)}
                    placeholder="Moisture level, crate count, grading remarks, or storage handoff notes"
                  />
                </label>
                <div className="md:col-span-3">
                  <button type="submit" disabled={submittingHarvest} className="cl-btn-primary">
                    {submittingHarvest ? 'Recording…' : 'Record Harvest Batch'}
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          {/* Seasonal Tasks, Soil/PHI Ledger, Timeline & Batch Passports */}
          <CropLifecycleExtensionsPanel
            crop={selectedCrop}
            harvests={harvests}
            currentUserId={currentUserId}
            activeRole="farmer"
            syncToken={selectedCrop?.id ?? ''}
            onNotice={onNotice}
            onError={onError}
          />

          <ConfirmActionDialog
            open={Boolean(pendingFinalHarvestPayload)}
            title="Confirm Final Harvest?"
            description={
              pendingFinalHarvestPayload
                ? `Recording batch ${pendingFinalHarvestPayload.batchReference} as a Completed Harvest will mark ${selectedCrop.cropName} (${selectedCrop.variety}) as Harvested and lock further growth observations or input applications.`
                : ''
            }
            confirmLabel="Confirm Final Harvest"
            variant="primary"
            busy={submittingHarvest}
            onCancel={() => setPendingFinalHarvestPayload(null)}
            onConfirm={() => {
              if (!pendingFinalHarvestPayload) return;
              const payload = pendingFinalHarvestPayload;
              setPendingFinalHarvestPayload(null);
              void executeRecordHarvest(payload);
            }}
          />
        </>
      )}
    </div>
  );
}

/* ============================================================================
 * 4. FARMER LEASING & AVAILABLE LAND
 * ============================================================================ */
export function FarmerLeasingView({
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
  const requestLeaseMutation = useRequestLeaseAgreement();
  const withdrawLeaseMutation = useWithdrawLeaseAgreement();

  const availableMarketPlots = useMemo(
    () =>
      snapshot.marketPlots.filter(
        (p) =>
          p.verificationStatus === 'verified' &&
          p.availability &&
          p.ownerId.toLowerCase() !== currentUserId.toLowerCase(),
      ),
    [snapshot.marketPlots, currentUserId],
  );

  const [selectedLandId, setSelectedLandId] = useState(availableMarketPlots[0]?.id ?? '');
  const selectedMarketPlot =
    availableMarketPlots.find((p) => p.id === selectedLandId) ?? availableMarketPlots[0];
  const [agreementType, setAgreementType] = useState<AgreementType>('fixed_lease');
  const [requestedExtent, setRequestedExtent] = useState(
    String(selectedMarketPlot ? Math.min(2, selectedMarketPlot.extent) : 1),
  );
  const [leaseMonths, setLeaseMonths] = useState(String(selectedMarketPlot?.minLeaseMonths ?? 6));
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [proposedCrop, setProposedCrop] = useState('Paddy');
  const [fixedAmountLkr, setFixedAmountLkr] = useState(
    String(selectedMarketPlot?.leaseRateLkr || 65000),
  );
  const [profitSharePercentage, setProfitSharePercentage] = useState('0');
  const [description, setDescription] = useState('');
  const [leaseFormError, setLeaseFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pendingWithdrawAgreement, setPendingWithdrawAgreement] = useState<LandAgreement | null>(
    null,
  );
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);

  const farmerAgreements = useMemo(
    () => snapshot.agreements.filter((a) => a.farmerId === currentUserId),
    [snapshot.agreements, currentUserId],
  );

  function handleSelectPlot(plotId: string) {
    setSelectedLandId(plotId);
    setLeaseFormError('');
    const chosen = availableMarketPlots.find((p) => p.id === plotId);
    if (chosen) {
      setRequestedExtent(String(Math.min(2, chosen.extent)));
      setLeaseMonths(String(chosen.minLeaseMonths));
      if (agreementType !== 'profit_share') {
        setFixedAmountLkr(String(chosen.leaseRateLkr || 65000));
      }
    }
  }

  function handleAgreementTypeChange(nextType: AgreementType) {
    setAgreementType(nextType);
    setLeaseFormError('');
    if (nextType === 'fixed_lease') {
      setProfitSharePercentage('0');
      if (Number(fixedAmountLkr) <= 0) {
        setFixedAmountLkr(String(selectedMarketPlot?.leaseRateLkr || 65000));
      }
    } else if (nextType === 'profit_share') {
      setFixedAmountLkr('0');
      if (Number(profitSharePercentage) <= 0) setProfitSharePercentage('25');
    } else {
      if (Number(fixedAmountLkr) <= 0) {
        setFixedAmountLkr(String(selectedMarketPlot?.leaseRateLkr || 40000));
      }
      if (Number(profitSharePercentage) <= 0) setProfitSharePercentage('15');
    }
  }

  async function submitLeaseRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLeaseFormError('');
    if (!selectedMarketPlot) {
      const msg =
        'Select a verified plot published by another landowner before requesting a lease.';
      setLeaseFormError(msg);
      onError(new Error(msg));
      return;
    }
    if (selectedMarketPlot.ownerId.toLowerCase() === currentUserId.toLowerCase()) {
      const msg = 'You cannot request a lease on a plot you already own.';
      setLeaseFormError(msg);
      onError(new Error(msg));
      return;
    }
    const parsedExtent = Number(requestedExtent);
    const parsedMonths = Number(leaseMonths);
    if (parsedExtent > selectedMarketPlot.extent) {
      const msg = `Requested extent cannot exceed plot extent (${formatExtentWithUnit(selectedMarketPlot.extent, selectedMarketPlot.extentUnit)}).`;
      setLeaseFormError(msg);
      onError(new Error(msg));
      return;
    }
    if (
      parsedMonths < selectedMarketPlot.minLeaseMonths ||
      parsedMonths > selectedMarketPlot.maxLeaseMonths
    ) {
      const msg = `Lease duration must be between ${selectedMarketPlot.minLeaseMonths} and ${selectedMarketPlot.maxLeaseMonths} months for this plot.`;
      setLeaseFormError(msg);
      onError(new Error(msg));
      return;
    }
    const parsed = createAgreementSchema.safeParse({
      landId: selectedMarketPlot.id,
      agreementType,
      requestedExtent: parsedExtent,
      leaseMonths: parsedMonths,
      startDate,
      proposedCrop,
      description,
      fixedAmountLkr: agreementType === 'profit_share' ? 0 : Number(fixedAmountLkr || '0'),
      profitSharePercentage:
        agreementType === 'fixed_lease' ? 0 : Number(profitSharePercentage || '0'),
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Please check lease proposal details.';
      setLeaseFormError(msg);
      onError(new Error(msg));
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

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>Available Verified Land</h1>
          <p className="cl-page-subtitle">
            Browse plots verified by both Land Registry and Environmental Authority, submit lease
            proposals, and track your active tenures.
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="cl-card grid content-start gap-4 lg:col-span-7">
          <h2 className="text-lg">Verified Plots Open for Lease</h2>
          {availableMarketPlots.length === 0 ? (
            <p className="text-sm text-[#5d6658]">
              No verified plots from other landowners are currently published for lease.
            </p>
          ) : (
            <div className="grid gap-3">
              {availableMarketPlots.map((plot) => {
                const isSelected = selectedMarketPlot?.id === plot.id;
                return (
                  <article
                    key={plot.id}
                    className={`rounded-2xl border p-4 transition ${
                      isSelected
                        ? 'border-[#0f4021] bg-[#f3f8ef]'
                        : 'border-[#0f4021]/10 bg-[#fffdf8]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#17231a]">
                          {plot.title}
                          {plot.parcelReference ? ` · ${plot.parcelReference}` : ''}
                        </h3>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5d6658]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                            {plot.locationAddress}
                          </span>
                          <span>· {formatExtentWithUnit(plot.extent, plot.extentUnit)}</span>
                          <span>· {SOIL_TYPE_LABELS[plot.soilType] || plot.soilType}</span>
                          <span>
                            · {IRRIGATION_LABELS[plot.irrigationSource] || plot.irrigationSource}
                          </span>
                        </p>
                        {plot.ownerName || plot.ownerPhone ? (
                          <p className="mt-1 text-xs text-[#5d6658]">
                            Owner:{' '}
                            {formatPersonContact(plot.ownerName, plot.ownerPhone, 'Landowner')}
                          </p>
                        ) : null}
                      </div>
                      <span className="cl-badge cl-badge-green">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Dual Verified
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#0f4021]/10 pt-2.5 text-xs">
                      <span className="font-semibold text-[#17231a]">
                        LKR {Math.round(plot.leaseRateLkr).toLocaleString()} / season ·{' '}
                        {plot.minLeaseMonths}–{plot.maxLeaseMonths} months
                      </span>
                      <button
                        type="button"
                        className={isSelected ? 'cl-btn-primary' : 'cl-btn-outline'}
                        onClick={() => handleSelectPlot(plot.id)}
                      >
                        {isSelected ? 'Selected' : 'Select Plot'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="cl-card grid content-start gap-4 lg:col-span-5">
          <h2 className="text-lg">Request a Verified Land Lease</h2>
          {leaseFormError ? (
            <p className="cl-alert-box" role="alert">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {leaseFormError}
            </p>
          ) : null}
          <form className="grid gap-3" onSubmit={(e) => void submitLeaseRequest(e)}>
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Agreement Type
              <select
                className="cl-select"
                value={agreementType}
                onChange={(e) => handleAgreementTypeChange(e.target.value as AgreementType)}
                disabled={!selectedMarketPlot}
              >
                {Object.entries(AGREEMENT_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Requested Extent ({formatExtentUnit(selectedMarketPlot?.extentUnit)})
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max={selectedMarketPlot?.extent}
                  className="cl-input"
                  value={requestedExtent}
                  onChange={(e) => setRequestedExtent(e.target.value)}
                  disabled={!selectedMarketPlot}
                  required
                />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Duration (Months
                {selectedMarketPlot
                  ? `: ${selectedMarketPlot.minLeaseMonths}–${selectedMarketPlot.maxLeaseMonths}`
                  : ''}
                )
                <input
                  type="number"
                  min={selectedMarketPlot?.minLeaseMonths ?? 1}
                  max={selectedMarketPlot?.maxLeaseMonths ?? 120}
                  className="cl-input"
                  value={leaseMonths}
                  onChange={(e) => setLeaseMonths(e.target.value)}
                  disabled={!selectedMarketPlot}
                  required
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Start Date
                <input
                  type="date"
                  className="cl-input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  disabled={!selectedMarketPlot}
                  required
                />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Proposed Crop
                <input
                  className="cl-input"
                  value={proposedCrop}
                  onChange={(e) => setProposedCrop(e.target.value)}
                  disabled={!selectedMarketPlot}
                  required
                />
              </label>
            </div>
            {agreementType !== 'profit_share' ? (
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Fixed Lease Fee (LKR)
                <input
                  type="number"
                  min="1"
                  className="cl-input"
                  value={fixedAmountLkr}
                  onChange={(e) => setFixedAmountLkr(e.target.value)}
                  disabled={!selectedMarketPlot}
                  required
                />
              </label>
            ) : null}
            {agreementType !== 'fixed_lease' ? (
              <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
                Profit Share (%)
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="100"
                  className="cl-input"
                  value={profitSharePercentage}
                  onChange={(e) => setProfitSharePercentage(e.target.value)}
                  disabled={!selectedMarketPlot}
                  required
                />
              </label>
            ) : null}
            <label className="grid gap-1 text-xs font-semibold text-[#0f4021]">
              Proposal Notes (Optional)
              <textarea
                rows={2}
                className="cl-textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Cultivation schedule, irrigation care, or handover terms"
                disabled={!selectedMarketPlot}
              />
            </label>
            <button
              type="submit"
              disabled={submitting || !selectedMarketPlot}
              className="cl-btn-primary"
            >
              {submitting ? 'Submitting Proposal…' : 'Submit Lease Request'}
            </button>
          </form>
        </section>
      </div>

      <section className="cl-card grid gap-3">
        <h2 className="text-lg">My Lease Requests &amp; Active Tenures</h2>
        {farmerAgreements.length === 0 ? (
          <p className="text-sm text-[#5d6658]">
            No lease requests or active tenures recorded yet.
          </p>
        ) : (
          <div className="grid gap-3">
            {farmerAgreements.map((agr) => (
              <div
                key={agr.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0f4021]/10 bg-[#faf8f2] px-4 py-3"
              >
                <div>
                  <p className="text-sm font-bold text-[#17231a]">
                    {agr.plotTitle || agr.parcelReference || 'Land Plot'} · {agr.proposedCrop} (
                    {formatExtentWithUnit(agr.requestedExtent, agr.extentUnit)})
                  </p>
                  <p className="mt-0.5 text-xs text-[#5d6658]">
                    {formatShortDate(agr.startDate)} → {formatShortDate(agr.endDate)} ·{' '}
                    {AGREEMENT_TYPE_LABELS[agr.agreementType]}
                    {agr.plotOwnerName || agr.plotOwnerPhone
                      ? ` · Owner: ${formatPersonContact(agr.plotOwnerName, agr.plotOwnerPhone, 'Landowner')}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <Badge
                    variant={
                      agr.status === 'active'
                        ? 'success'
                        : agr.status === 'pending'
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {formatStatusBadge(agr.status)}
                  </Badge>
                  {agr.status === 'pending' ? (
                    <button
                      type="button"
                      className="cl-btn-outline"
                      disabled={withdrawingId === agr.id}
                      onClick={() => setPendingWithdrawAgreement(agr)}
                    >
                      Withdraw
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmActionDialog
        open={Boolean(pendingWithdrawAgreement)}
        title="Withdraw Lease Request?"
        description={
          pendingWithdrawAgreement
            ? `Your pending lease proposal for ${pendingWithdrawAgreement.plotTitle || pendingWithdrawAgreement.parcelReference || 'this plot'} (${pendingWithdrawAgreement.proposedCrop}) will be cancelled and removed from the landowner's review queue.`
            : ''
        }
        confirmLabel="Withdraw Lease"
        variant="danger"
        busy={withdrawingId === pendingWithdrawAgreement?.id}
        onCancel={() => setPendingWithdrawAgreement(null)}
        onConfirm={() => {
          if (!pendingWithdrawAgreement) return;
          const targetId = pendingWithdrawAgreement.id;
          setWithdrawingId(targetId);
          void withdrawLeaseMutation
            .mutateAsync(targetId)
            .then(async () => {
              setPendingWithdrawAgreement(null);
              onNotice('Pending lease request withdrawn.');
              await onRefresh();
            })
            .catch(onError)
            .finally(() => setWithdrawingId(null));
        }}
      />
    </div>
  );
}

/* ============================================================================
 * 5. FARMER TRANSACTIONS LEDGER
 * ============================================================================ */
export function FarmerTransactionsView({
  currentUserId,
  snapshot,
}: {
  currentUserId: string;
  snapshot: CroplandWorkspaceSnapshot;
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'completed'>(
    'all',
  );

  const agreements = useMemo(
    () =>
      snapshot.agreements.filter((a) => {
        if (a.farmerId !== currentUserId) return false;
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (!query.trim()) return true;
        const hay =
          `${a.id} ${a.plotTitle ?? ''} ${a.parcelReference ?? ''} ${a.proposedCrop}`.toLowerCase();
        return hay.includes(query.trim().toLowerCase());
      }),
    [snapshot.agreements, currentUserId, query, statusFilter],
  );

  return (
    <div className="grid gap-5">
      <div className="cl-page-header">
        <div>
          <h1>Transactions</h1>
          <p className="cl-page-subtitle">
            Review recorded lease commitments, active tenure fees, and pending lease proposals in
            LKR.
          </p>
        </div>
      </div>

      <section className="cl-card grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg">Lease Commitments &amp; Agreement Ledger</h2>
          <div className="relative w-full sm:w-72">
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
        </div>

        <div className="flex flex-wrap gap-2">
          {(['all', 'active', 'pending', 'completed'] as const).map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setStatusFilter(chip)}
              className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition ${
                statusFilter === chip
                  ? 'border-[#4c8c3a]/40 bg-[#e6f3e3] text-[#1f5c2d]'
                  : 'border-[#0f4021]/15 bg-white text-[#4a5347] hover:bg-[#faf8f2]'
              }`}
            >
              {chip === 'all' ? 'All Records' : formatStatusBadge(chip)}
            </button>
          ))}
        </div>

        <div className="cl-table-wrap">
          <table className="cl-table">
            <thead>
              <tr>
                <th>Lease / Plot</th>
                <th>Crop &amp; Terms</th>
                <th>Start Date</th>
                <th>Amount (LKR)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {agreements.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-sm text-[#5d6658]">
                    No lease agreement transactions match your filter.
                  </td>
                </tr>
              ) : (
                agreements.map((agr) => (
                  <tr key={agr.id}>
                    <td className="font-semibold text-[#17231a]">
                      LSE-{agr.id.slice(0, 6).toUpperCase()} ·{' '}
                      {agr.parcelReference || agr.plotTitle}
                    </td>
                    <td className="text-[#4a5347]">
                      {agr.proposedCrop} · {AGREEMENT_TYPE_LABELS[agr.agreementType]}
                    </td>
                    <td className="text-[#4a5347]">{formatShortDate(agr.startDate)}</td>
                    <td className="font-semibold text-[#17231a]">
                      {agr.fixedAmountLkr > 0
                        ? `LKR ${Math.round(agr.fixedAmountLkr).toLocaleString()}`
                        : `${agr.profitSharePercentage}% share`}
                    </td>
                    <td>
                      <Badge
                        variant={
                          agr.status === 'active' || agr.status === 'completed'
                            ? 'success'
                            : agr.status === 'pending'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {formatStatusBadge(agr.status)}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
