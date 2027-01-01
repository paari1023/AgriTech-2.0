import { api } from '@/lib/api';
import type {
  AgronomicTask,
  Crop,
  CroplandWorkspaceSnapshot,
  CropObservation,
  CropRecommendation,
  CropTimeline,
  CultivationPlan,
  Harvest,
  HarvestPassport,
  InputApplication,
  LandAgreement,
  LandPlot,
  PHIStatus,
  SoilReading,
} from '@/types/cropland';
import type {
  AgreementDecisionPayload,
  CreateAgreementPayload,
  CreateCropPayload,
  CreateInputApplicationPayload,
  CreatePlotPayload,
  CreateSoilReadingPayload,
  CreateTaskPayload,
  CultivationPlanPayload,
  PlotAvailabilityPayload,
  RecordHarvestPayload,
  RecordObservationPayload,
  ReviewPlanPayload,
  UpdatePlotDetailsPayload,
  UpdateTaskStatusPayload,
  UploadPlotDocumentPayload,
  VerifyOwnershipPayload,
  VerifySuitabilityPayload,
} from '../schemas';

export const getCroplandWorkspace = (signal?: AbortSignal) =>
  api.get<CroplandWorkspaceSnapshot>('/api/cropland/workspace', { signal });

export const listPlots = (availableOnly = false, signal?: AbortSignal) =>
  api.get<{ plots: LandPlot[] }>(
    `/api/cropland/plots${availableOnly ? '?availableOnly=true' : ''}`,
    { signal },
  );

export const registerLandPlot = (payload: CreatePlotPayload) =>
  api.post<{ plot: LandPlot }>('/api/cropland/plots', payload);

export const updateLandPlotDetails = (plotId: string, payload: UpdatePlotDetailsPayload) =>
  api.patch<{ plot: LandPlot }>(`/api/cropland/plots/${encodeURIComponent(plotId)}`, payload);

export const verifyPlotOwnership = (plotId: string, payload: VerifyOwnershipPayload) =>
  api.post<{ plot: LandPlot }>(
    `/api/cropland/plots/${encodeURIComponent(plotId)}/verify-ownership`,
    payload,
  );

export const verifyPlotSuitability = (plotId: string, payload: VerifySuitabilityPayload) =>
  api.post<{ plot: LandPlot }>(
    `/api/cropland/plots/${encodeURIComponent(plotId)}/verify-suitability`,
    payload,
  );

export const uploadPlotDocument = (plotId: string, payload: UploadPlotDocumentPayload) =>
  api.post<{ plot: LandPlot }>(
    `/api/cropland/plots/${encodeURIComponent(plotId)}/documents`,
    payload,
  );

export const setPlotAvailability = (plotId: string, payload: PlotAvailabilityPayload) =>
  api.post<{ plot: LandPlot }>(
    `/api/cropland/plots/${encodeURIComponent(plotId)}/availability`,
    payload,
  );

export const getPlotCropRecommendations = (
  plotId: string,
  season: string,
  extent?: number,
  signal?: AbortSignal,
) => {
  const params = new URLSearchParams();
  if (season) params.set('season', season);
  if (extent && extent > 0) params.set('extent', String(extent));
  const query = params.toString();
  return api.get<{ recommendations: CropRecommendation[] }>(
    `/api/cropland/plots/${encodeURIComponent(plotId)}/recommendations${query ? `?${query}` : ''}`,
    { signal },
  );
};

export const requestLeaseAgreement = (payload: CreateAgreementPayload) =>
  api.post<{ agreement: LandAgreement }>('/api/cropland/agreements', payload);

export const decideLeaseAgreement = (agreementId: string, payload: AgreementDecisionPayload) =>
  api.post<{ agreement: LandAgreement }>(
    `/api/cropland/agreements/${encodeURIComponent(agreementId)}/decision`,
    payload,
  );

export const withdrawLeaseAgreement = (agreementId: string) =>
  api.post<{ agreement: LandAgreement }>(
    `/api/cropland/agreements/${encodeURIComponent(agreementId)}/withdraw`,
    {},
  );

export const createCultivationPlan = (payload: CultivationPlanPayload) =>
  api.post<{ plan: CultivationPlan }>('/api/cropland/plans', payload);

export const updateCultivationPlan = (planId: string, payload: CultivationPlanPayload) =>
  api.patch<{ plan: CultivationPlan }>(
    `/api/cropland/plans/${encodeURIComponent(planId)}`,
    payload,
  );

export const reviewCultivationPlan = (planId: string, payload: ReviewPlanPayload) =>
  api.post<{ plan: CultivationPlan }>(
    `/api/cropland/plans/${encodeURIComponent(planId)}/review`,
    payload,
  );

export const registerCrop = (payload: CreateCropPayload) =>
  api.post<{ crop: Crop }>('/api/cropland/crops', payload);

export const listCropObservations = (cropId: string, signal?: AbortSignal) =>
  api.get<{ observations: CropObservation[] }>(
    `/api/cropland/crops/${encodeURIComponent(cropId)}/observations`,
    { signal },
  );

export const recordCropObservation = (cropId: string, payload: RecordObservationPayload) =>
  api.post<{ observation: CropObservation; crop: Crop }>(
    `/api/cropland/crops/${encodeURIComponent(cropId)}/observations`,
    payload,
  );

export const listCropHarvests = (cropId: string, signal?: AbortSignal) =>
  api.get<{ harvests: Harvest[] }>(`/api/cropland/crops/${encodeURIComponent(cropId)}/harvests`, {
    signal,
  });

export const recordCropHarvest = (cropId: string, payload: RecordHarvestPayload) =>
  api.post<{ harvest: Harvest; crop: Crop }>(
    `/api/cropland/crops/${encodeURIComponent(cropId)}/harvests`,
    payload,
  );

export const listCropTasks = (cropId: string, signal?: AbortSignal) =>
  api.get<{ tasks: AgronomicTask[] }>(`/api/cropland/crops/${encodeURIComponent(cropId)}/tasks`, {
    signal,
  });

export const createCropTask = (cropId: string, payload: CreateTaskPayload) =>
  api.post<{ task: AgronomicTask }>(
    `/api/cropland/crops/${encodeURIComponent(cropId)}/tasks`,
    payload,
  );

export const updateTaskStatus = (taskId: string, payload: UpdateTaskStatusPayload) =>
  api.patch<{ task: AgronomicTask }>(
    `/api/cropland/tasks/${encodeURIComponent(taskId)}/status`,
    payload,
  );

export const listPlotSoilReadings = (plotId: string, signal?: AbortSignal) =>
  api.get<{ readings: SoilReading[] }>(
    `/api/cropland/plots/${encodeURIComponent(plotId)}/soil-readings`,
    { signal },
  );

export const recordPlotSoilReading = (plotId: string, payload: CreateSoilReadingPayload) =>
  api.post<{ reading: SoilReading }>(
    `/api/cropland/plots/${encodeURIComponent(plotId)}/soil-readings`,
    payload,
  );

export const listCropInputs = (cropId: string, signal?: AbortSignal) =>
  api.get<{ inputs: InputApplication[]; phiStatus: PHIStatus }>(
    `/api/cropland/crops/${encodeURIComponent(cropId)}/inputs`,
    { signal },
  );

export const recordCropInput = (cropId: string, payload: CreateInputApplicationPayload) =>
  api.post<{ input: InputApplication; phiStatus: PHIStatus }>(
    `/api/cropland/crops/${encodeURIComponent(cropId)}/inputs`,
    payload,
  );

export const getCropTimeline = (cropId: string, signal?: AbortSignal) =>
  api.get<{ timeline: CropTimeline }>(
    `/api/cropland/crops/${encodeURIComponent(cropId)}/timeline`,
    { signal },
  );

export const getHarvestPassport = (harvestId: string, signal?: AbortSignal) =>
  api.get<{ passport: HarvestPassport }>(
    `/api/cropland/harvests/${encodeURIComponent(harvestId)}/passport`,
    { signal },
  );
