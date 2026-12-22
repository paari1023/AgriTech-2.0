'use client';

import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  useCreateCultivationPlan,
  useCropHarvests,
  useCropObservations,
  usePlotCropRecommendations,
  useRecordCropHarvest,
  useRecordCropObservation,
  useRegisterCrop,
  useReviewCultivationPlan,
  useUpdateCultivationPlan,
} from '../api/hooks';
import type { RoleCode } from '@/types/auth';
import type {
  Crop,
  CroplandAlert,
  CropRecommendation,
  CultivationPlan,
  GrowthStage,
  HarvestStatus,
  LandAgreement,
  LandPlot,
  LeafDiscoloration,
  QualityGrade,
  SeasonCode,
} from '@/types/cropland';
import {
  DISCOLORATION_LABELS,
  formatStatusBadge,
  GROWTH_STAGE_LABELS,
  OBSERVATION_STAGES,
  QUALITY_GRADE_LABELS,
  SEASON_OPTIONS,
} from '../constants';
import {
  createCropSchema,
  cultivationPlanSchema,
  MAX_PHOTO_BYTES,
  recordHarvestSchema,
  recordObservationSchema,
  reviewPlanSchema,
} from '../schemas';
import { CropLifecycleExtensionsPanel } from './crop-lifecycle-extensions';

type TenureOption = {
  key: string;
  landId: string;
  agreementId: string;
  label: string;
  maxExtent: number;
  unit: string;
};

export function CultivationPlanningPanel({
  currentUserId,
  activeRole,
  plots,
  agreements,
  plans,
  onNotice,
  onError,
}: {
  currentUserId: string;
  activeRole: RoleCode;
  plots: LandPlot[];
  agreements: LandAgreement[];
  plans: CultivationPlan[];
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (problem: unknown) => void;
}) {
  const isFarmer = activeRole === 'farmer';
  const isAgriOfficer = activeRole === 'agriculture_officer';
  const createPlanMutation = useCreateCultivationPlan();
  const updatePlanMutation = useUpdateCultivationPlan();
  const reviewPlanMutation = useReviewCultivationPlan();

  const tenureOptions = useMemo<TenureOption[]>(() => {
    const items: TenureOption[] = [];
    for (const plot of plots) {
      if (plot.ownerId === currentUserId && plot.verificationStatus === 'verified') {
        items.push({
          key: `own:${plot.id}`,
          landId: plot.id,
          agreementId: '',
          label: `Own Verified Plot · ${plot.title} (${plot.extent} ${plot.extentUnit})`,
          maxExtent: plot.extent,
          unit: plot.extentUnit,
        });
      }
    }
    for (const agreement of agreements) {
      if (agreement.farmerId === currentUserId && agreement.status === 'active') {
        items.push({
          key: `lease:${agreement.id}`,
          landId: agreement.landId,
          agreementId: agreement.id,
          label: `Active Lease · ${agreement.plotTitle || agreement.landId} (${agreement.requestedExtent} ${agreement.extentUnit || 'acres'})`,
          maxExtent: agreement.requestedExtent,
          unit: agreement.extentUnit || 'acres',
        });
      }
    }
    return items;
  }, [agreements, currentUserId, plots]);

  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [selectedTenureKey, setSelectedTenureKey] = useState<string>('');
  const [title, setTitle] = useState('');
  const [season, setSeason] = useState<SeasonCode>('Maha');
  const [cropProfileId, setCropProfileId] = useState('');
  const [selectedCropName, setSelectedCropName] = useState('');
  const [selectedVariety, setSelectedVariety] = useState('');
  const [plantingStartDate, setPlantingStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [plantingEndDate, setPlantingEndDate] = useState(() => {
    const end = new Date();
    end.setDate(end.getDate() + 7);
    return end.toISOString().slice(0, 10);
  });
  const [cultivableExtent, setCultivableExtent] = useState('2');
  const [irrigationPlan, setIrrigationPlan] = useState('');
  const [fertilizerPlan, setFertilizerPlan] = useState('');
  const [farmerNotes, setFarmerNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reviewingPlanId, setReviewingPlanId] = useState<string | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'approve' | 'request_revision' | 'reject'>(
    'approve',
  );
  const [officerNotes, setOfficerNotes] = useState('');

  const activeTenure =
    tenureOptions.find((item) => item.key === selectedTenureKey) ?? tenureOptions[0];
  const recommendationsQuery = usePlotCropRecommendations(
    activeTenure?.landId ?? '',
    season,
    Number(cultivableExtent) || undefined,
    isFarmer,
  );
  const recommendations = recommendationsQuery.data?.recommendations ?? [];

  function startEditingPlan(plan: CultivationPlan) {
    setEditingPlanId(plan.id);
    const matchingTenure = tenureOptions.find(
      (opt) =>
        opt.landId === plan.landId &&
        (plan.agreementId ? opt.agreementId === plan.agreementId : opt.agreementId === ''),
    );
    if (matchingTenure) setSelectedTenureKey(matchingTenure.key);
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

  function applyRecommendation(rec: CropRecommendation) {
    setCropProfileId(rec.cropProfileId);
    setSelectedCropName(rec.cropName);
    setSelectedVariety(rec.recommendedVarieties[0] ?? 'Standard');
  }

  async function savePlan(event: FormEvent<HTMLFormElement>, submitForReview: boolean) {
    event.preventDefault();
    setFormError('');

    if (!activeTenure) {
      setFormError('Verify a land plot or activate a land lease before creating a plan.');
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
      setFormError(
        parsed.error.issues[0]?.message ?? 'Please complete all cultivation plan fields.',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (editingPlanId) {
        await updatePlanMutation.mutateAsync({ planId: editingPlanId, payload: parsed.data });
        onNotice(
          submitForReview
            ? 'Revised cultivation plan resubmitted to Agriculture Officer.'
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
      setIrrigationPlan('');
      setFertilizerPlan('');
      setFarmerNotes('');
    } catch (problem) {
      onError(problem);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOfficerReview(plan: CultivationPlan) {
    const parsed = reviewPlanSchema.safeParse({
      decision: reviewDecision,
      notes: officerNotes,
    });
    if (!parsed.success) {
      onError(new Error(parsed.error.issues[0]?.message ?? 'Provide review notes.'));
      return;
    }
    setSubmitting(true);
    try {
      await reviewPlanMutation.mutateAsync({ planId: plan.id, payload: parsed.data });
      setReviewingPlanId(null);
      setOfficerNotes('');
      onNotice(
        `Cultivation plan "${plan.title}" marked ${formatStatusBadge(parsed.data.decision)}.`,
      );
    } catch (problem) {
      onError(problem);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {isFarmer ? (
        <section className="border-[#1f4d2b]/12 min-w-0 rounded-3xl border bg-white p-6 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-[#1f4d2b]">
              {editingPlanId ? 'Revise Cultivation Plan' : 'Create Cultivation Plan'}
            </h2>
            {editingPlanId ? (
              <button
                type="button"
                onClick={() => setEditingPlanId(null)}
                className="cursor-pointer text-xs font-semibold text-[#8d3e24] underline"
              >
                Cancel Edit
              </button>
            ) : null}
          </div>

          {tenureOptions.length === 0 ? (
            <p className="rounded-2xl bg-[#fbf6e9] p-4 text-sm text-[#6b4423]">
              You need either an active leased plot or your own dual-verified plot before planning
              cultivation.
            </p>
          ) : (
            <form className="grid min-w-0 gap-3.5" onSubmit={(e) => void savePlan(e, true)}>
              {formError ? (
                <p
                  className="rounded-2xl border border-[#c8623a] bg-[#fceae3]/60 px-4 py-2.5 text-sm text-[#8d3e24]"
                  role="alert"
                >
                  {formError}
                </p>
              ) : null}

              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Authorized Plot / Lease
                <select
                  disabled={Boolean(editingPlanId)}
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                  value={activeTenure?.key ?? ''}
                  onChange={(e) => setSelectedTenureKey(e.target.value)}
                >
                  {tenureOptions.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Season
                  <select
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                    value={season}
                    onChange={(e) => setSeason(e.target.value as SeasonCode)}
                  >
                    {SEASON_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Cultivable Area ({activeTenure?.unit ?? 'acres'})
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                    value={cultivableExtent}
                    onChange={(e) => setCultivableExtent(e.target.value)}
                    required
                  />
                </label>
              </div>

              {recommendations.length > 0 ? (
                <div className="min-w-0 rounded-2xl border border-[#4c8c3a]/25 bg-[#fbf6e9] p-3">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#1f4d2b]">
                    Agronomic Recommendations
                  </p>
                  <div className="grid gap-2">
                    {recommendations.slice(0, 3).map((rec) => (
                      <div
                        key={rec.cropProfileId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <strong className="text-[#1f4d2b]">
                            {rec.cropName} ({rec.score}/100)
                          </strong>
                          <span className="block text-[11px] text-[#6b4423]">
                            Est. {rec.expectedYieldKg.toLocaleString()} kg ·{' '}
                            {rec.standardDaysToHarvest} days
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => applyRecommendation(rec)}
                          className="shrink-0 cursor-pointer rounded-full bg-[#e9b949] px-3 py-1 text-xs font-semibold text-[#1f4d2b]"
                        >
                          Use {rec.cropName}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Plan Title
                <input
                  type="text"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                  placeholder="e.g. 2027 Maha Irrigated Paddy Plan"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Selected Crop
                  <input
                    type="text"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                    placeholder="Paddy"
                    value={selectedCropName}
                    onChange={(e) => setSelectedCropName(e.target.value)}
                    required
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Seed Variety
                  <input
                    type="text"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                    placeholder="Bg 352"
                    value={selectedVariety}
                    onChange={(e) => setSelectedVariety(e.target.value)}
                    required
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Planting Window Start
                  <input
                    type="date"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                    value={plantingStartDate}
                    onChange={(e) => setPlantingStartDate(e.target.value)}
                    required
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                  Planting Window End
                  <input
                    type="date"
                    className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                    value={plantingEndDate}
                    onChange={(e) => setPlantingEndDate(e.target.value)}
                    required
                  />
                </label>
              </div>

              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Irrigation Schedule
                <input
                  type="text"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                  placeholder="e.g. Canal rotation every 4 days"
                  value={irrigationPlan}
                  onChange={(e) => setIrrigationPlan(e.target.value)}
                />
              </label>

              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Fertilizer & Soil Nutrition Plan
                <input
                  type="text"
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                  placeholder="e.g. Basal TSP/MOP + split Urea applications"
                  value={fertilizerPlan}
                  onChange={(e) => setFertilizerPlan(e.target.value)}
                />
              </label>

              <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                Farmer Notes
                <textarea
                  rows={2}
                  className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-white px-3 py-2 text-sm"
                  value={farmerNotes}
                  onChange={(e) => setFarmerNotes(e.target.value)}
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="primary cursor-pointer disabled:opacity-60"
                >
                  {submitting
                    ? 'Submitting…'
                    : editingPlanId
                      ? 'Resubmit for Approval'
                      : 'Submit for Officer Approval'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={(e) => void savePlan(e as unknown as FormEvent<HTMLFormElement>, false)}
                  className="cursor-pointer rounded-full border border-[#1f4d2b]/30 bg-white px-4 py-2 text-xs font-semibold text-[#1f4d2b]"
                >
                  Save as Draft
                </button>
              </div>
            </form>
          )}
        </section>
      ) : null}

      <section
        className={`border-[#1f4d2b]/12 min-w-0 rounded-3xl border bg-white p-6 ${
          isFarmer ? 'lg:col-span-7' : 'lg:col-span-12'
        }`}
      >
        <h2 className="mb-1 text-xl font-bold text-[#1f4d2b]">
          {isAgriOfficer ? 'Agriculture Officer Plan Approval Queue' : 'Cultivation Plans'}
        </h2>
        <p className="mb-4 text-sm text-[#6b4423]">
          Approved plans unlock crop planting, photo disease diagnostics, and harvest tracking.
        </p>

        {plans.length === 0 ? (
          <p className="rounded-2xl bg-[#fbf6e9] p-5 text-sm text-[#6b4423]">
            No cultivation plans submitted yet.
          </p>
        ) : (
          <div className="grid gap-3.5">
            {plans.map((plan) => {
              const isPlanFarmer = plan.farmerId === currentUserId;
              const canEdit =
                isFarmer &&
                isPlanFarmer &&
                (plan.approvalStatus === 'draft' || plan.approvalStatus === 'revision_requested');
              const canReview =
                isAgriOfficer &&
                !isPlanFarmer &&
                (plan.approvalStatus === 'submitted' || plan.approvalStatus === 'pending');

              return (
                <article
                  key={plan.id}
                  className="border-[#1f4d2b]/12 rounded-2xl border bg-[#fbf6e9]/55 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#1f4d2b]">
                        {plan.title}{' '}
                        <span className="text-xs font-normal text-[#6b4423]">
                          (Rev #{plan.revisionNumber})
                        </span>
                      </h3>
                      <p className="text-xs text-[#6b4423]">
                        {plan.plotTitle || 'Verified Plot'} ·{' '}
                        <strong>{plan.selectedCropName}</strong> ({plan.selectedVariety}) ·{' '}
                        {plan.season} · {plan.cultivableExtent} {plan.extentUnit || 'acres'}
                      </p>
                    </div>
                    <span className="rounded-full border border-[#1f4d2b]/20 bg-white px-2.5 py-0.5 text-xs font-semibold text-[#1f4d2b]">
                      {formatStatusBadge(plan.approvalStatus)}
                    </span>
                  </div>

                  <div className="mt-2.5 grid gap-2 text-xs sm:grid-cols-3">
                    <div className="rounded-xl bg-white p-2.5">
                      <span className="block text-[11px] text-[#6b4423]">Planting Window</span>
                      <strong>
                        {plan.plantingStartDate} → {plan.plantingEndDate}
                      </strong>
                    </div>
                    <div className="rounded-xl bg-white p-2.5">
                      <span className="block text-[11px] text-[#6b4423]">Agronomic Score</span>
                      <strong>
                        {plan.aiSuggestedCrop} ({plan.aiRecommendationScore}/100)
                      </strong>
                    </div>
                    <div className="rounded-xl bg-white p-2.5">
                      <span className="block text-[11px] text-[#6b4423]">Projected Yield</span>
                      <strong>{plan.expectedYieldKg.toLocaleString()} kg</strong>
                    </div>
                  </div>

                  {plan.officerNotes ? (
                    <p className="mt-2.5 rounded-xl border border-[#e9b949] bg-white px-3 py-2 text-xs text-[#6b4423]">
                      <strong>Agriculture Officer Feedback:</strong> {plan.officerNotes}
                    </p>
                  ) : null}

                  <div className="mt-3 flex flex-wrap gap-2">
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => startEditingPlan(plan)}
                        className="cursor-pointer rounded-full bg-[#e9b949] px-3.5 py-1.5 text-xs font-semibold text-[#1f4d2b]"
                      >
                        {plan.approvalStatus === 'revision_requested'
                          ? 'Revise & Resubmit Plan'
                          : 'Edit Draft Plan'}
                      </button>
                    ) : null}

                    {canReview ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewingPlanId(reviewingPlanId === plan.id ? null : plan.id);
                          setOfficerNotes('');
                        }}
                        className="cursor-pointer rounded-full bg-[#1f4d2b] px-3.5 py-1.5 text-xs font-semibold text-[#fbf6e9]"
                      >
                        {reviewingPlanId === plan.id ? 'Close Review' : 'Review Cultivation Plan'}
                      </button>
                    ) : null}
                  </div>

                  {canReview && reviewingPlanId === plan.id ? (
                    <div className="mt-3 grid gap-2.5 rounded-2xl border border-[#1f4d2b]/15 bg-white p-3.5">
                      <label className="grid gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Review Decision
                        <select
                          aria-label="Plan review decision"
                          className="rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                          value={reviewDecision}
                          onChange={(e) =>
                            setReviewDecision(
                              e.target.value as 'approve' | 'request_revision' | 'reject',
                            )
                          }
                        >
                          <option value="approve">Approve Cultivation Plan</option>
                          <option value="request_revision">Request Farmer Revision</option>
                          <option value="reject">Reject Cultivation Plan</option>
                        </select>
                      </label>
                      <label className="grid gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Agriculture Officer Guidance / Revision Instructions
                        <textarea
                          rows={2}
                          className="rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                          placeholder="Agronomic approval remarks or required changes"
                          value={officerNotes}
                          onChange={(e) => setOfficerNotes(e.target.value)}
                        />
                      </label>
                      <div>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleOfficerReview(plan)}
                          className="primary cursor-pointer disabled:opacity-60"
                        >
                          Confirm Review Decision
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

export function CropMonitoringAndHarvestPanel({
  currentUserId,
  activeRole,
  plans,
  crops,
  alerts,
  onNotice,
  onError,
}: {
  currentUserId: string;
  activeRole: RoleCode;
  plans: CultivationPlan[];
  crops: Crop[];
  alerts: CroplandAlert[];
  onRefresh: () => Promise<void>;
  onNotice: (message: string) => void;
  onError: (problem: unknown) => void;
}) {
  const isFarmer = activeRole === 'farmer';
  const isAgriOfficer = activeRole === 'agriculture_officer';

  const approvedPlans = useMemo(
    () =>
      plans.filter((plan) => plan.farmerId === currentUserId && plan.approvalStatus === 'approved'),
    [currentUserId, plans],
  );

  const [planId, setPlanId] = useState(approvedPlans[0]?.id ?? '');
  const [plantedExtent, setPlantedExtent] = useState('2');
  const [plantedDate, setPlantedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [daysToHarvest, setDaysToHarvest] = useState('0');
  const [plantError, setPlantError] = useState('');
  const [plantingBusy, setPlantingBusy] = useState(false);

  const [selectedCropId, setSelectedCropId] = useState<string>(crops[0]?.id ?? '');
  const activeCrop = crops.find((c) => c.id === selectedCropId) ?? crops[0] ?? null;

  const registerCropMutation = useRegisterCrop();
  const recordObservationMutation = useRecordCropObservation();
  const recordHarvestMutation = useRecordCropHarvest();
  const observationsQuery = useCropObservations(activeCrop?.id ?? '');
  const harvestsQuery = useCropHarvests(activeCrop?.id ?? '');
  const observations = activeCrop ? (observationsQuery.data?.observations ?? []) : [];
  const harvests = activeCrop ? (harvestsQuery.data?.harvests ?? []) : [];

  const [stageObserved, setStageObserved] = useState<Exclude<GrowthStage, 'harvested'>>(() =>
    activeCrop && activeCrop.growthStage !== 'harvested' ? activeCrop.growthStage : 'vegetative',
  );
  const [leafDiscoloration, setLeafDiscoloration] = useState<LeafDiscoloration>('none');
  const [lesionCoveragePct, setLesionCoveragePct] = useState('0');
  const [canopyVigorPct, setCanopyVigorPct] = useState('92');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoName, setPhotoName] = useState('');
  const [obsNotes, setObsNotes] = useState('');
  const [obsError, setObsError] = useState('');
  const [obsBusy, setObsBusy] = useState(false);

  const [batchReference, setBatchReference] = useState('');
  const [harvestDate, setHarvestDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [actualQtyKg, setActualQtyKg] = useState('');
  const [lossQtyKg, setLossQtyKg] = useState('0');
  const [qualityGrade, setQualityGrade] = useState<QualityGrade>('A');
  const [harvestStatus, setHarvestStatus] = useState<HarvestStatus>('completed');
  const [harvestNotes, setHarvestNotes] = useState('');
  const [harvestError, setHarvestError] = useState('');
  const [harvestBusy, setHarvestBusy] = useState(false);

  function handlePhotoFileChange(event: ChangeEvent<HTMLInputElement>) {
    setObsError('');
    const file = event.target.files?.[0];
    if (!file) {
      setPhotoDataUrl('');
      setPhotoName('');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setObsError('Upload a JPEG, PNG, or WebP leaf/canopy photo.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setObsError('Photo must be 350 KB or smaller.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
        setPhotoName(file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handlePlantCrop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPlantError('');
    const targetPlan = approvedPlans.find((p) => p.id === (planId || approvedPlans[0]?.id));
    if (!targetPlan) {
      setPlantError('Approve a cultivation plan first.');
      return;
    }

    const parsed = createCropSchema.safeParse({
      planId: targetPlan.id,
      cropProfileId: targetPlan.cropProfileId ?? '',
      cropName: targetPlan.selectedCropName,
      variety: targetPlan.selectedVariety,
      plantedExtent: Number(plantedExtent),
      plantedDate,
      daysToHarvest: Number(daysToHarvest || '0'),
    });
    if (!parsed.success) {
      setPlantError(parsed.error.issues[0]?.message ?? 'Check crop planting inputs.');
      return;
    }

    setPlantingBusy(true);
    try {
      const created = await registerCropMutation.mutateAsync(parsed.data);
      setSelectedCropId(created.crop.id);
      onNotice(`Planted ${created.crop.cropName} (${created.crop.variety}) registered.`);
    } catch (problem) {
      onError(problem);
    } finally {
      setPlantingBusy(false);
    }
  }

  async function handleRecordObservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeCrop) return;
    setObsError('');

    const parsed = recordObservationSchema.safeParse({
      stageObserved,
      photoDataUrl,
      leafDiscoloration,
      lesionCoveragePct: Number(lesionCoveragePct),
      canopyVigorPct: Number(canopyVigorPct),
      notes: obsNotes,
    });
    if (!parsed.success) {
      setObsError(parsed.error.issues[0]?.message ?? 'Check observation inputs.');
      return;
    }

    setObsBusy(true);
    try {
      const result = await recordObservationMutation.mutateAsync({
        cropId: activeCrop.id,
        payload: parsed.data,
      });
      setPhotoDataUrl('');
      setPhotoName('');
      setObsNotes('');
      onNotice(
        result.observation.issueType === 'none'
          ? 'Healthy crop observation recorded and harvest forecast refreshed.'
          : `Diagnostic alert (${formatStatusBadge(result.observation.issueType)} · ${result.observation.severity}): ${result.observation.recommendedAction}`,
      );
    } catch (problem) {
      onError(problem);
    } finally {
      setObsBusy(false);
    }
  }

  async function handleRecordHarvest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeCrop) return;
    setHarvestError('');

    const parsed = recordHarvestSchema.safeParse({
      batchReference,
      harvestDate,
      actualQtyKg: Number(actualQtyKg),
      lossQtyKg: Number(lossQtyKg || '0'),
      surplusQtyKg: null,
      qualityGrade,
      harvestStatus,
      unit: 'kg',
      notes: harvestNotes,
    });
    if (!parsed.success) {
      setHarvestError(parsed.error.issues[0]?.message ?? 'Check harvest batch details.');
      return;
    }

    setHarvestBusy(true);
    try {
      await recordHarvestMutation.mutateAsync({ cropId: activeCrop.id, payload: parsed.data });
      setBatchReference('');
      setActualQtyKg('');
      setLossQtyKg('0');
      setHarvestNotes('');
      onNotice(`Harvest batch ${parsed.data.batchReference} recorded.`);
    } catch (problem) {
      onError(problem);
    } finally {
      setHarvestBusy(false);
    }
  }

  const canObserveActiveCrop =
    activeCrop !== null &&
    activeCrop.growthStage !== 'harvested' &&
    (isAgriOfficer || (isFarmer && activeCrop.farmerId === currentUserId));

  const canHarvestActiveCrop =
    activeCrop !== null &&
    activeCrop.growthStage !== 'harvested' &&
    isFarmer &&
    activeCrop.farmerId === currentUserId;

  return (
    <div className="grid gap-6">
      {alerts.length > 0 ? (
        <section
          aria-label="Harvest and crop health alerts"
          className="rounded-3xl border border-[#e9b949] bg-[#fdf3d7]/75 p-5"
        >
          <h2 className="mb-2 text-base font-bold text-[#1f4d2b]">
            Active Harvest & Crop Health Alerts ({alerts.length})
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {alerts.map((alert) => (
              <div
                key={alert.cropId}
                className="border-[#1f4d2b]/12 rounded-2xl border bg-white p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[#1f4d2b]">
                    {alert.cropName} ({alert.variety})
                  </strong>
                  <span className="rounded-full bg-[#fceae3] px-2 py-0.5 font-semibold text-[#8d3e24]">
                    {formatStatusBadge(alert.alertLevel)}
                  </span>
                </div>
                <p className="mt-1 text-[#6b4423]">{alert.alertMessage}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="grid min-w-0 content-start gap-6 lg:col-span-5">
          {isFarmer ? (
            <section className="border-[#1f4d2b]/12 min-w-0 rounded-3xl border bg-white p-6">
              <h2 className="mb-1 text-xl font-bold text-[#1f4d2b]">Plant Approved Crop</h2>
              <p className="mb-4 text-sm text-[#6b4423]">
                Register field planting from an Agriculture Officer-approved cultivation plan.
              </p>

              {approvedPlans.length === 0 ? (
                <p className="rounded-2xl bg-[#fbf6e9] p-4 text-sm text-[#6b4423]">
                  Once an Agriculture Officer approves your cultivation plan, you can register the
                  planted crop here.
                </p>
              ) : (
                <form className="grid min-w-0 gap-3" onSubmit={(e) => void handlePlantCrop(e)}>
                  {plantError ? (
                    <p
                      className="rounded-2xl border border-[#c8623a] bg-[#fceae3]/60 px-4 py-2 text-xs text-[#8d3e24]"
                      role="alert"
                    >
                      {plantError}
                    </p>
                  ) : null}

                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                    Approved Cultivation Plan
                    <select
                      className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                      value={planId || approvedPlans[0]?.id || ''}
                      onChange={(e) => setPlanId(e.target.value)}
                    >
                      {approvedPlans.map((plan) => (
                        <option key={plan.id} value={plan.id}>
                          {plan.title} · {plan.selectedCropName} ({plan.cultivableExtent}{' '}
                          {plan.extentUnit || 'acres'})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-3 gap-2.5">
                    <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                      Planted Area
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                        value={plantedExtent}
                        onChange={(e) => setPlantedExtent(e.target.value)}
                        required
                      />
                    </label>
                    <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                      Planted Date
                      <input
                        type="date"
                        className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-2.5 py-2 text-sm"
                        value={plantedDate}
                        onChange={(e) => setPlantedDate(e.target.value)}
                        required
                      />
                    </label>
                    <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                      Days (0=Auto)
                      <input
                        type="number"
                        min="0"
                        max="730"
                        className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                        value={daysToHarvest}
                        onChange={(e) => setDaysToHarvest(e.target.value)}
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={plantingBusy}
                    className="primary cursor-pointer disabled:opacity-60"
                  >
                    {plantingBusy ? 'Registering crop…' : 'Register Planted Crop'}
                  </button>
                </form>
              )}
            </section>
          ) : null}

          <section className="border-[#1f4d2b]/12 rounded-3xl border bg-white p-6">
            <h2 className="mb-3 text-xl font-bold text-[#1f4d2b]">Monitored Crops</h2>
            {crops.length === 0 ? (
              <p className="rounded-2xl bg-[#fbf6e9] p-4 text-sm text-[#6b4423]">
                No planted crops registered yet.
              </p>
            ) : (
              <div className="grid gap-2.5">
                {crops.map((crop) => {
                  const selected = activeCrop?.id === crop.id;
                  return (
                    <button
                      key={crop.id}
                      type="button"
                      onClick={() => {
                        setSelectedCropId(crop.id);
                        if (crop.growthStage !== 'harvested') {
                          setStageObserved(crop.growthStage);
                        }
                      }}
                      className={`grid cursor-pointer gap-1 rounded-2xl border p-3.5 text-left ${
                        selected
                          ? 'border-[#1f4d2b] bg-[#fbf6e9]'
                          : 'border-[#1f4d2b]/12 bg-white hover:bg-[#fbf6e9]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-sm text-[#1f4d2b]">
                          {crop.cropName} ({crop.variety})
                        </strong>
                        <span className="rounded-full bg-[#e9b949]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#1f4d2b]">
                          {GROWTH_STAGE_LABELS[crop.growthStage]}
                        </span>
                      </div>
                      <span className="text-xs text-[#6b4423]">
                        {crop.plotTitle || 'Plot'} · Forecast{' '}
                        <strong>{crop.predictedYieldKg.toLocaleString()} kg</strong> by{' '}
                        {crop.expectedHarvestDate}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="grid min-w-0 content-start gap-6 lg:col-span-7">
          {activeCrop ? (
            <>
              <section className="border-[#1f4d2b]/12 min-w-0 rounded-3xl border bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-[#1f4d2b]">
                      {activeCrop.cropName} ({activeCrop.variety})
                    </h2>
                    <p className="text-xs text-[#6b4423]">
                      Planted {activeCrop.plantedDate} · Expected Harvest{' '}
                      <strong>{activeCrop.expectedHarvestDate}</strong> · Predicted Yield{' '}
                      <strong>{activeCrop.predictedYieldKg.toLocaleString()} kg</strong>
                    </p>
                  </div>
                  <span className="rounded-full border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-1 text-xs font-semibold text-[#1f4d2b]">
                    Health: {formatStatusBadge(activeCrop.healthStatus)}
                  </span>
                </div>
                {activeCrop.alertMessage ? (
                  <p className="mt-3 rounded-2xl bg-[#fbf6e9] px-4 py-2.5 text-xs text-[#6b4423]">
                    {activeCrop.alertMessage}
                  </p>
                ) : null}

                {canObserveActiveCrop ? (
                  <form
                    className="mt-5 grid gap-3 border-t border-[#1f4d2b]/10 pt-4"
                    onSubmit={(e) => void handleRecordObservation(e)}
                  >
                    <h3 className="text-base font-bold text-[#1f4d2b]">
                      Growth Inspection & Photo Disease Detection
                    </h3>
                    {obsError ? (
                      <p
                        className="rounded-2xl border border-[#c8623a] bg-[#fceae3]/60 px-4 py-2 text-xs text-[#8d3e24]"
                        role="alert"
                      >
                        {obsError}
                      </p>
                    ) : null}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Observed Growth Stage
                        <select
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                          value={stageObserved}
                          onChange={(e) =>
                            setStageObserved(e.target.value as Exclude<GrowthStage, 'harvested'>)
                          }
                        >
                          {OBSERVATION_STAGES.map((stage) => (
                            <option key={stage} value={stage}>
                              {GROWTH_STAGE_LABELS[stage]}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Leaf / Canopy Symptom
                        <select
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                          value={leafDiscoloration}
                          onChange={(e) =>
                            setLeafDiscoloration(e.target.value as LeafDiscoloration)
                          }
                        >
                          {Object.entries(DISCOLORATION_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Lesion Coverage (%)
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                          value={lesionCoveragePct}
                          onChange={(e) => setLesionCoveragePct(e.target.value)}
                        />
                      </label>
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Canopy Vigor (%)
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                          value={canopyVigorPct}
                          onChange={(e) => setCanopyVigorPct(e.target.value)}
                        />
                      </label>
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Leaf Photo (JPEG/PNG/WebP)
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handlePhotoFileChange}
                          className="w-full min-w-0 text-xs text-[#6b4423]"
                        />
                      </label>
                    </div>

                    {photoName ? (
                      <p className="text-xs text-[#1f4d2b]">
                        Attached photo: <strong>{photoName}</strong>
                      </p>
                    ) : null}

                    <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                      Scouting Notes
                      <input
                        type="text"
                        className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                        placeholder="Field moisture, pest sightings, or treatment applied"
                        value={obsNotes}
                        onChange={(e) => setObsNotes(e.target.value)}
                      />
                    </label>

                    <div>
                      <button
                        type="submit"
                        disabled={obsBusy}
                        className="primary cursor-pointer disabled:opacity-60"
                      >
                        {obsBusy ? 'Analyzing observation…' : 'Analyze & Record Observation'}
                      </button>
                    </div>
                  </form>
                ) : null}

                {canHarvestActiveCrop ? (
                  <form
                    className="mt-5 grid gap-3 border-t border-[#1f4d2b]/10 pt-4"
                    onSubmit={(e) => void handleRecordHarvest(e)}
                  >
                    <h3 className="text-base font-bold text-[#1f4d2b]">Record Harvest Output</h3>
                    {harvestError ? (
                      <p
                        className="rounded-2xl border border-[#c8623a] bg-[#fceae3]/60 px-4 py-2 text-xs text-[#8d3e24]"
                        role="alert"
                      >
                        {harvestError}
                      </p>
                    ) : null}

                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Batch Reference
                        <input
                          type="text"
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                          placeholder="HRV-2027-001"
                          value={batchReference}
                          onChange={(e) => setBatchReference(e.target.value)}
                          required
                        />
                      </label>
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Harvest Date
                        <input
                          type="date"
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                          value={harvestDate}
                          onChange={(e) => setHarvestDate(e.target.value)}
                          required
                        />
                      </label>
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Completion
                        <select
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                          value={harvestStatus}
                          onChange={(e) => setHarvestStatus(e.target.value as HarvestStatus)}
                        >
                          <option value="completed">Final Harvest</option>
                          <option value="partial">Partial Picking</option>
                        </select>
                      </label>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Actual Harvest (kg)
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                          value={actualQtyKg}
                          onChange={(e) => setActualQtyKg(e.target.value)}
                          required
                        />
                      </label>
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Post-Harvest Loss (kg)
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 px-3 py-2 text-sm"
                          value={lossQtyKg}
                          onChange={(e) => setLossQtyKg(e.target.value)}
                        />
                      </label>
                      <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#1f4d2b]">
                        Quality Grade
                        <select
                          className="w-full min-w-0 rounded-xl border border-[#1f4d2b]/20 bg-[#fbf6e9] px-3 py-2 text-sm"
                          value={qualityGrade}
                          onChange={(e) => setQualityGrade(e.target.value as QualityGrade)}
                        >
                          {Object.entries(QUALITY_GRADE_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div>
                      <button
                        type="submit"
                        disabled={harvestBusy}
                        className="primary cursor-pointer disabled:opacity-60"
                      >
                        {harvestBusy ? 'Recording harvest…' : 'Record Harvest Batch'}
                      </button>
                    </div>
                  </form>
                ) : null}
              </section>

              <section className="border-[#1f4d2b]/12 rounded-3xl border bg-white p-6">
                <h3 className="mb-3 text-base font-bold text-[#1f4d2b]">
                  Diagnostic Observations ({observations.length}) & Harvest Batches (
                  {harvests.length})
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid content-start gap-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#6b4423]">
                      Growth & Disease Log
                    </p>
                    {observations.length === 0 ? (
                      <p className="text-xs text-[#6b4423]">No observations recorded yet.</p>
                    ) : (
                      observations.map((obs) => (
                        <div
                          key={obs.id}
                          className="rounded-2xl border border-[#1f4d2b]/10 bg-[#fbf6e9]/60 p-3 text-xs"
                        >
                          <div className="flex justify-between gap-2">
                            <strong className="text-[#1f4d2b]">
                              {GROWTH_STAGE_LABELS[obs.stageObserved]}
                            </strong>
                            <span>
                              {formatStatusBadge(obs.issueType)} (
                              {Math.round(obs.aiDetectionScore * 100)}
                              %)
                            </span>
                          </div>
                          <p className="mt-1 text-[#6b4423]">{obs.recommendedAction}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="grid content-start gap-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#6b4423]">
                      Recorded Harvests
                    </p>
                    {harvests.length === 0 ? (
                      <p className="text-xs text-[#6b4423]">No harvest batches recorded yet.</p>
                    ) : (
                      harvests.map((h) => (
                        <div
                          key={h.id}
                          className="rounded-2xl border border-[#1f4d2b]/10 bg-[#fbf6e9]/60 p-3 text-xs"
                        >
                          <div className="flex justify-between gap-2">
                            <strong className="text-[#1f4d2b]">{h.batchReference}</strong>
                            <span>
                              Grade {h.qualityGrade} · {formatStatusBadge(h.harvestStatus)}
                            </span>
                          </div>
                          <p className="mt-1 text-[#6b4423]">
                            Actual <strong>{h.actualQtyKg.toLocaleString()} kg</strong> (Predicted{' '}
                            {h.predictedQtyKg.toLocaleString()} kg · Surplus{' '}
                            {h.surplusQtyKg.toLocaleString()} kg) on {h.harvestDate}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </section>

              <CropLifecycleExtensionsPanel
                crop={activeCrop}
                harvests={harvests}
                currentUserId={currentUserId}
                activeRole={activeRole}
                syncToken={`${activeCrop.updatedAt}|${observations.length}|${harvests.length}`}
                onNotice={onNotice}
                onError={onError}
              />
            </>
          ) : (
            <section className="border-[#1f4d2b]/12 rounded-3xl border bg-white p-6">
              <p className="text-sm text-[#6b4423]">
                Select or register a planted crop to record growth stages, leaf disease inspection
                photos, and harvest output.
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
